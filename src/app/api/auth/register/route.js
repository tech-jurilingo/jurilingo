import { NextResponse } from "next/server";
import dbConnect from "@/lib/db";
import User from "@/models/User";
import EmailOtp from "@/models/EmailOtp";
import jwt from "jsonwebtoken";
import { cookies } from "next/headers";
import { ensureOtpIndexes } from "@/lib/otpIndexes";
import {
  assertJwtSecretConfigured,
  validateRegistrationInput,
} from "@/lib/otpUtils";
import {
  findExistingUserByEmail,
  verifyAndConsumeOtp,
} from "@/lib/otpService";

export const runtime = "nodejs";

export async function POST(request) {
  try {
    const body = await request.json().catch(() => null);

    // Strictly require registration fields AND a valid 6-digit OTP
    const { data, error } = validateRegistrationInput(body, {
      requireOtp: true,
    });

    if (error) {
      return NextResponse.json({ message: error }, { status: 400 });
    }

    // Verify JWT_SECRET_KEY BEFORE consuming OTP or creating a user
    const jwtSecret = assertJwtSecretConfigured();

    const { name, phonenumber, email, password, otp } = data;

    await dbConnect();
    await ensureOtpIndexes();

    // Prevent duplicate registration before consuming OTP
    const existingUser = await findExistingUserByEmail(User, email);
    if (existingUser) {
      return NextResponse.json(
        { message: "User already exists" },
        { status: 400 }
      );
    }

    // Atomically verify and consume the OTP (cannot be reused across concurrent requests)
    const otpCheck = await verifyAndConsumeOtp({
      email,
      otp,
      EmailOtpModel: EmailOtp,
    });

    if (!otpCheck.ok) {
      return NextResponse.json(
        { message: otpCheck.message },
        { status: otpCheck.status }
      );
    }

    const user = new User({
      name,
      phonenumber,
      email,
      password,
      role: "competitor",
    });

    await user.save();

    const token = jwt.sign(
      { userId: user.id, role: user.role },
      jwtSecret,
      { expiresIn: "7d" }
    );

    const cookieStore = await cookies();
    cookieStore.set("auth_token", token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      maxAge: 86400000,
      sameSite: "lax",
    });

    return NextResponse.json(
      { message: "User registered OK" },
      { status: 200 }
    );
  } catch (err) {
    if (err?.code === 11000) {
      return NextResponse.json(
        { message: "User already exists" },
        { status: 400 }
      );
    }

    // Never log sensitive request fields, passwords, or OTPs
    console.error("User registration error occurred");
    return NextResponse.json(
      { message: "Something went wrong" },
      { status: 500 }
    );
  }
}
