import crypto from "crypto";
import net from "net";

export const OTP_EXPIRY_MS = 10 * 60 * 1000; // 10 minutes
export const OTP_EXPIRY_MINUTES = 10;
export const OTP_RESEND_COOLDOWN_MS = 60 * 1000; // 60 seconds
export const OTP_MAX_ATTEMPTS = 5;

// Per-email, per-IP, unknown-IP, and global rate limits
export const EMAIL_RATE_LIMIT_MAX = 5;
export const EMAIL_RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000; // 5 per hour per email

export const IP_RATE_LIMIT_MAX = 10;
export const IP_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000; // 10 per 15 minutes per IP

export const UNKNOWN_IP_RATE_LIMIT_MAX = 5;
export const UNKNOWN_IP_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000; // 5 per 15 minutes if IP unavailable

export const GLOBAL_RATE_LIMIT_MAX = 100;
export const GLOBAL_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000; // 100 per 15 minutes globally

const MIN_OTP_SECRET_LENGTH = 16;
const MIN_JWT_SECRET_LENGTH = 8;
const OTP_KEY_DERIVATION_DOMAIN = "jurilingo:email-otp:hmac:v1";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const OTP_REGEX = /^\d{6}$/;

export function normalizeEmail(email) {
  if (typeof email !== "string") return "";
  return email.trim().toLowerCase();
}

export function escapeRegex(value = "") {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Validates that JWT_SECRET_KEY is configured before completing user registration.
 */
export function assertJwtSecretConfigured() {
  const jwtSecret = process.env.JWT_SECRET_KEY;
  if (
    !jwtSecret ||
    typeof jwtSecret !== "string" ||
    jwtSecret.trim().length < MIN_JWT_SECRET_LENGTH
  ) {
    throw new Error("JWT_SECRET_UNCONFIGURED");
  }
  return jwtSecret.trim();
}

/**
 * Returns the server-side HMAC key for OTP hashing.
 * - Uses OTP_SECRET independently when configured (enforcing >= 16 characters).
 * - Otherwise derives a domain-separated 256-bit key from JWT_SECRET_KEY via HMAC-SHA256
 *   so the raw JWT signing key is never reused directly for OTP hashing.
 */
export function getOtpHmacKey() {
  const rawOtpSecret = process.env.OTP_SECRET;
  if (typeof rawOtpSecret === "string" && rawOtpSecret.trim().length > 0) {
    const trimmed = rawOtpSecret.trim();
    if (trimmed.length < MIN_OTP_SECRET_LENGTH) {
      throw new Error("OTP_SECRET_TOO_SHORT");
    }
    return trimmed;
  }

  const rawJwtSecret = process.env.JWT_SECRET_KEY;
  if (
    !rawJwtSecret ||
    typeof rawJwtSecret !== "string" ||
    rawJwtSecret.trim().length < MIN_JWT_SECRET_LENGTH
  ) {
    throw new Error("OTP_SECRET_UNCONFIGURED");
  }

  return crypto
    .createHmac("sha256", rawJwtSecret.trim())
    .update(OTP_KEY_DERIVATION_DOMAIN)
    .digest();
}

/**
 * Generates a cryptographically secure 6-digit numeric OTP.
 */
export function generateSixDigitOtp() {
  return crypto.randomInt(100000, 1000000).toString();
}

/**
 * Computes an HMAC-SHA256 digest binding the OTP to the normalized email address
 * using the server-side OTP HMAC key.
 */
export function hashOtp(email, otp) {
  const normalized = normalizeEmail(email);
  const key = getOtpHmacKey();
  return crypto
    .createHmac("sha256", key)
    .update(`${normalized}:${String(otp).trim()}`)
    .digest("hex");
}

/**
 * Constant-time hex string comparison to prevent timing side-channels.
 */
export function timingSafeEqualHex(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  if (a.length !== b.length || a.length === 0) return false;
  const bufA = Buffer.from(a, "hex");
  const bufB = Buffer.from(b, "hex");
  if (bufA.length !== bufB.length || bufA.length === 0) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Normalizes and validates a single IP candidate using Node's net.isIP.
 * Strips IPv4-mapped IPv6 prefix (::ffff:) and rejects malformed/spoofed strings.
 */
export function parseValidIp(candidate) {
  if (typeof candidate !== "string") return null;
  let value = candidate.trim();
  if (!value || value.length > 64) return null;

  if (value.toLowerCase().startsWith("::ffff:")) {
    const v4Part = value.slice(7);
    if (net.isIP(v4Part) === 4) {
      value = v4Part;
    }
  }

  return net.isIP(value) !== 0 ? value : null;
}

function extractIpFromHeaderList(headerValue, { rightmost = true } = {}) {
  if (typeof headerValue !== "string" || !headerValue.trim()) return null;
  const parts = headerValue.split(",");
  if (rightmost) {
    for (let i = parts.length - 1; i >= 0; i--) {
      const valid = parseValidIp(parts[i]);
      if (valid) return valid;
    }
  } else {
    for (let i = 0; i < parts.length; i++) {
      const valid = parseValidIp(parts[i]);
      if (valid) return valid;
    }
  }
  return null;
}

/**
 * Extracts a trusted client IP address resistant to X-Forwarded-For spoofing:
 * 1. x-vercel-forwarded-for (set exclusively by Vercel Edge, rightmost valid IP)
 * 2. cf-connecting-ip (set by Cloudflare Edge, if present)
 * 3. x-real-ip (overwritten by Vercel/reverse proxy)
 * 4. x-forwarded-for (rightmost valid IP appended by the trusted proxy — never index 0)
 * 5. Fallback "unknown" (subject to stricter unknown-IP + global limits)
 */
export function getClientIp(request) {
  if (!request?.headers) return "unknown";

  const vercelIp = extractIpFromHeaderList(
    request.headers.get("x-vercel-forwarded-for"),
    { rightmost: true }
  );
  if (vercelIp) return vercelIp;

  const cfIp = parseValidIp(request.headers.get("cf-connecting-ip"));
  if (cfIp) return cfIp;

  const realIp = parseValidIp(request.headers.get("x-real-ip"));
  if (realIp) return realIp;

  const forwardedRightmost = extractIpFromHeaderList(
    request.headers.get("x-forwarded-for"),
    { rightmost: true }
  );
  if (forwardedRightmost) return forwardedRightmost;

  return "unknown";
}

/**
 * Validates registration fields (preserving existing validation rules).
 * When requireOtp is true, also enforces a valid 6-digit OTP format.
 */
export function validateRegistrationInput(body, { requireOtp = false } = {}) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { error: "Invalid request payload" };
  }

  const name = typeof body.name === "string" ? body.name.trim() : "";
  const phonenumber =
    typeof body.phonenumber === "string" ? body.phonenumber.trim() : "";
  const email = normalizeEmail(body.email);
  const password = typeof body.password === "string" ? body.password : "";

  if (!name) {
    return { error: "Name is required" };
  }

  if (!phonenumber) {
    return { error: "Phone number is required" };
  }

  if (!email || email.length > 254 || !EMAIL_REGEX.test(email)) {
    return { error: "A valid email address is required" };
  }

  if (!password || password.length < 6) {
    return { error: "Password with 6 or more characters required" };
  }

  let otp = "";
  if (requireOtp) {
    otp = typeof body.otp === "string" ? body.otp.trim() : "";
    if (!OTP_REGEX.test(otp)) {
      return { error: "A valid 6-digit verification code is required" };
    }
  }

  return {
    data: {
      name,
      phonenumber,
      email,
      password,
      ...(requireOtp ? { otp } : {}),
    },
  };
}
