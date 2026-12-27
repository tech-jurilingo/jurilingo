import { NextResponse } from "next/server";
import dbConnect from "@/lib/db";
import User from "@/models/User";
import EmailOtp from "@/models/EmailOtp";
import OtpRateLimit from "@/models/OtpRateLimit";
import { sendRegistrationOtpEmail } from "@/lib/brevo";
import { ensureOtpIndexes } from "@/lib/otpIndexes";
import { getClientIp, validateRegistrationInput } from "@/lib/otpUtils";
import { requestRegistrationOtp } from "@/lib/otpService";

export const runtime = "nodejs";

export async function POST(request) {
  try {
    const body = await request.json().catch(() => null);
    const { data, error } = validateRegistrationInput(body, {
      requireOtp: false,
    });

    if (error) {
      return NextResponse.json({ message: error }, { status: 400 });
    }

    await dbConnect();
    await ensureOtpIndexes();

    const result = await requestRegistrationOtp({
      name: data.name,
      email: data.email,
      ip: getClientIp(request),
      UserModel: User,
      EmailOtpModel: EmailOtp,
      RateLimitModel: OtpRateLimit,
      sendOtpEmail: sendRegistrationOtpEmail,
    });

    if (!result.ok) {
      const headers = result.retryAfterSeconds
        ? { "Retry-After": String(result.retryAfterSeconds) }
        : undefined;

      return NextResponse.json(
        {
          message: result.message,
          ...(result.retryAfterSeconds
            ? { retryAfterSeconds: result.retryAfterSeconds }
            : {}),
        },
        { status: result.status, headers }
      );
    }

    return NextResponse.json(
      {
        message: result.message,
        expiresInMinutes: result.expiresInMinutes,
        resendCooldownSeconds: result.resendCooldownSeconds,
      },
      { status: 200 }
    );
  } catch {
    // Log generic message only; never log secrets, API keys, or OTPs
    console.error("OTP request processing error");
    return NextResponse.json(
      { message: "Something went wrong. Please try again." },
      { status: 500 }
    );
  }
}
