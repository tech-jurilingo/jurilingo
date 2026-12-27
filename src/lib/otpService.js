import {
  EMAIL_RATE_LIMIT_MAX,
  EMAIL_RATE_LIMIT_WINDOW_MS,
  GLOBAL_RATE_LIMIT_MAX,
  GLOBAL_RATE_LIMIT_WINDOW_MS,
  IP_RATE_LIMIT_MAX,
  IP_RATE_LIMIT_WINDOW_MS,
  OTP_EXPIRY_MINUTES,
  OTP_EXPIRY_MS,
  OTP_MAX_ATTEMPTS,
  OTP_RESEND_COOLDOWN_MS,
  UNKNOWN_IP_RATE_LIMIT_MAX,
  UNKNOWN_IP_RATE_LIMIT_WINDOW_MS,
  escapeRegex,
  generateSixDigitOtp,
  hashOtp,
  normalizeEmail,
  parseValidIp,
  timingSafeEqualHex,
} from "./otpUtils.js";

/**
 * Atomically checks and increments (or resets if expired) a fixed-window rate-limit
 * counter using a single MongoDB aggregation-pipeline findOneAndUpdate.
 *
 * Because the window expiry check, reset, and increment happen inside ONE document-level
 * write lock, concurrent requests on a new or expired window cannot overwrite `count`
 * back to 1 or exceed `maxRequests`.
 */
export async function consumeRateLimit({
  RateLimitModel,
  key,
  maxRequests,
  windowMs,
  now = new Date(),
}) {
  const nextWindowEnd = new Date(now.getTime() + windowMs);

  const pipeline = [
    {
      $set: {
        key,
        count: {
          $cond: [
            { $gt: ["$windowEndsAt", now] },
            { $add: [{ $ifNull: ["$count", 0] }, 1] },
            1,
          ],
        },
        windowEndsAt: {
          $cond: [
            { $gt: ["$windowEndsAt", now] },
            "$windowEndsAt",
            nextWindowEnd,
          ],
        },
      },
    },
  ];

  let doc;
  try {
    doc = await RateLimitModel.findOneAndUpdate({ key }, pipeline, {
      upsert: true,
      new: true,
      updatePipeline: true,
    });
  } catch (err) {
    // Only possible race is two brand-new simultaneous upserts colliding on unique `key`.
    // Retry the exact same atomic pipeline update once; the document now exists.
    if (err?.code === 11000) {
      doc = await RateLimitModel.findOneAndUpdate({ key }, pipeline, {
        upsert: false,
        new: true,
        updatePipeline: true,
      });
    } else {
      throw err;
    }
  }

  if (!doc) {
    return { allowed: false, retryAfterSeconds: 60 };
  }

  if (doc.count > maxRequests) {
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((new Date(doc.windowEndsAt).getTime() - now.getTime()) / 1000)
    );
    return { allowed: false, retryAfterSeconds };
  }

  return { allowed: true, remaining: maxRequests - doc.count };
}

/**
 * Case-insensitive check for an existing registered user email.
 */
export async function findExistingUserByEmail(UserModel, rawEmail) {
  const email = normalizeEmail(rawEmail);
  if (!email) return null;
  return UserModel.findOne({
    email: { $regex: `^${escapeRegex(email)}$`, $options: "i" },
  });
}

/**
 * Validates global, per-IP, and per-email rate limits, checks duplicate email,
 * atomically claims the 60-second resend cooldown lock, stores an HMAC-SHA256
 * hashed OTP, and sends the verification email via Brevo.
 */
export async function requestRegistrationOtp({
  name,
  email: rawEmail,
  ip = "unknown",
  now = new Date(),
  UserModel,
  EmailOtpModel,
  RateLimitModel,
  sendOtpEmail,
  otpGenerator = generateSixDigitOtp,
}) {
  const email = normalizeEmail(rawEmail);
  const validatedIp = parseValidIp(ip) || "unknown";

  // 1. Global OTP send ceiling (protects Brevo quota even under distributed abuse)
  const globalLimit = await consumeRateLimit({
    RateLimitModel,
    key: "global:otp-send",
    maxRequests: GLOBAL_RATE_LIMIT_MAX,
    windowMs: GLOBAL_RATE_LIMIT_WINDOW_MS,
    now,
  });

  if (!globalLimit.allowed) {
    return {
      ok: false,
      status: 429,
      retryAfterSeconds: globalLimit.retryAfterSeconds,
      message:
        "Verification service is temporarily busy. Please try again shortly.",
    };
  }

  // 2. Per-IP rate limit (stricter bucket when client IP is unavailable)
  const isUnknownIp = validatedIp === "unknown";
  const ipLimit = await consumeRateLimit({
    RateLimitModel,
    key: `ip:${validatedIp}`,
    maxRequests: isUnknownIp ? UNKNOWN_IP_RATE_LIMIT_MAX : IP_RATE_LIMIT_MAX,
    windowMs: isUnknownIp
      ? UNKNOWN_IP_RATE_LIMIT_WINDOW_MS
      : IP_RATE_LIMIT_WINDOW_MS,
    now,
  });

  if (!ipLimit.allowed) {
    return {
      ok: false,
      status: 429,
      retryAfterSeconds: ipLimit.retryAfterSeconds,
      message:
        "Too many verification code requests from this network. Please try again later.",
    };
  }

  // 3. Reject already-registered emails without sending an OTP
  const existingUser = await findExistingUserByEmail(UserModel, email);
  if (existingUser) {
    return {
      ok: false,
      status: 400,
      message: "User already exists",
    };
  }

  // 4. Fast pre-check for 60s cooldown so normal retries don't burn hourly email quota
  const existingOtp = await EmailOtpModel.findOne({ email });
  if (existingOtp?.lastSentAt) {
    const elapsedMs =
      now.getTime() - new Date(existingOtp.lastSentAt).getTime();
    if (elapsedMs < OTP_RESEND_COOLDOWN_MS) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((OTP_RESEND_COOLDOWN_MS - elapsedMs) / 1000)
      );
      return {
        ok: false,
        status: 429,
        retryAfterSeconds,
        message: `Please wait ${retryAfterSeconds} seconds before requesting another verification code.`,
      };
    }
  }

  // 5. Per-email hourly rate limit (atomic)
  const emailLimit = await consumeRateLimit({
    RateLimitModel,
    key: `email:${email}`,
    maxRequests: EMAIL_RATE_LIMIT_MAX,
    windowMs: EMAIL_RATE_LIMIT_WINDOW_MS,
    now,
  });

  if (!emailLimit.allowed) {
    return {
      ok: false,
      status: 429,
      retryAfterSeconds: emailLimit.retryAfterSeconds,
      message:
        "Too many verification codes requested for this email address. Please try again later.",
    };
  }

  // 6. Generate cryptographically random 6-digit OTP and compute HMAC-SHA256 hash
  const otp = otpGenerator();
  const otpHash = hashOtp(email, otp);
  const expiresAt = new Date(now.getTime() + OTP_EXPIRY_MS);
  const cooldownCutoff = new Date(now.getTime() - OTP_RESEND_COOLDOWN_MS);

  // 7. Atomically claim the cooldown slot and store ONLY the HMAC hash.
  // If two simultaneous requests race for the same email, only ONE satisfies the
  // conditional filter; the second hits the unique `email` index (E11000) and is rejected.
  let claimedOtp = null;
  try {
    claimedOtp = await EmailOtpModel.findOneAndUpdate(
      {
        email,
        $or: [
          { lastSentAt: { $exists: false } },
          { lastSentAt: { $lte: cooldownCutoff } },
        ],
      },
      {
        $set: {
          email,
          otpHash,
          expiresAt,
          attempts: 0,
          lastSentAt: now,
        },
      },
      { upsert: true, new: true }
    );
  } catch (err) {
    if (err?.code === 11000) {
      claimedOtp = null;
    } else {
      throw err;
    }
  }

  if (!claimedOtp) {
    const current = await EmailOtpModel.findOne({ email });
    const elapsedMs = current?.lastSentAt
      ? now.getTime() - new Date(current.lastSentAt).getTime()
      : 0;
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((OTP_RESEND_COOLDOWN_MS - elapsedMs) / 1000)
    );
    return {
      ok: false,
      status: 429,
      retryAfterSeconds,
      message: `Please wait ${retryAfterSeconds} seconds before requesting another verification code.`,
    };
  }

  // 8. Send email via Brevo; roll back stored OTP if email delivery fails
  try {
    await sendOtpEmail({
      toEmail: email,
      toName: name,
      otp,
      expiryMinutes: OTP_EXPIRY_MINUTES,
    });
  } catch {
    await EmailOtpModel.deleteOne({ email, otpHash });
    return {
      ok: false,
      status: 502,
      message:
        "Unable to send verification email at the moment. Please try again shortly.",
    };
  }

  return {
    ok: true,
    status: 200,
    expiresInMinutes: OTP_EXPIRY_MINUTES,
    resendCooldownSeconds: Math.floor(OTP_RESEND_COOLDOWN_MS / 1000),
    message: "Verification code sent to your email address.",
  };
}

/**
 * Atomically verifies and consumes an email OTP so concurrent or repeated requests
 * can NEVER reuse the same OTP.
 */
export async function verifyAndConsumeOtp({
  email: rawEmail,
  otp,
  now = new Date(),
  EmailOtpModel,
}) {
  const email = normalizeEmail(rawEmail);
  const expectedHash = hashOtp(email, otp);

  // Atomic single-use consume: only succeeds if email & HMAC match, unexpired, and under attempt cap
  const consumed = await EmailOtpModel.findOneAndDelete({
    email,
    otpHash: expectedHash,
    expiresAt: { $gt: now },
    attempts: { $lt: OTP_MAX_ATTEMPTS },
  });

  if (consumed && timingSafeEqualHex(consumed.otpHash, expectedHash)) {
    return { ok: true };
  }

  // Determine exact failure reason and track failed attempts safely
  const existing = await EmailOtpModel.findOne({ email });
  if (!existing) {
    return {
      ok: false,
      status: 400,
      message: "Invalid or expired verification code. Please request a new code.",
    };
  }

  if (new Date(existing.expiresAt).getTime() <= now.getTime()) {
    await EmailOtpModel.deleteOne({ _id: existing._id });
    return {
      ok: false,
      status: 400,
      message: "Verification code has expired. Please request a new code.",
    };
  }

  if (existing.attempts >= OTP_MAX_ATTEMPTS) {
    await EmailOtpModel.deleteOne({ _id: existing._id });
    return {
      ok: false,
      status: 429,
      message:
        "Too many incorrect verification attempts. Please request a new code.",
    };
  }

  const updated = await EmailOtpModel.findOneAndUpdate(
    { _id: existing._id },
    { $inc: { attempts: 1 } },
    { new: true }
  );

  if (!updated) {
    return {
      ok: false,
      status: 400,
      message: "Invalid or expired verification code. Please request a new code.",
    };
  }

  if (updated.attempts >= OTP_MAX_ATTEMPTS) {
    await EmailOtpModel.deleteOne({ _id: existing._id });
    return {
      ok: false,
      status: 429,
      message:
        "Too many incorrect verification attempts. Please request a new code.",
    };
  }

  const remaining = OTP_MAX_ATTEMPTS - updated.attempts;
  return {
    ok: false,
    status: 400,
    message: `Invalid verification code. ${remaining} attempt${
      remaining === 1 ? "" : "s"
    } remaining.`,
  };
}
