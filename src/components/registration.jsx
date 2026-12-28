"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { Eye, EyeOff, Mail, ArrowLeft, Loader2 } from "lucide-react";

const Registration = () => {
  const [formData, setFormData] = useState({
    fullName: "",
    email: "",
    phone: "",
    password: "",
    confirmPassword: "",
  });
  const [step, setStep] = useState("details"); // "details" | "verify"
  const [otp, setOtp] = useState("");
  const [resendCooldown, setResendCooldown] = useState(0);
  const [infoMessage, setInfoMessage] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();

  const colors = {
    teal: "#005F63",
    gold: "#E3B65B",
    bg: "#F5F5F0",
  };

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    setError("");
  };

  const handleOtpChange = (e) => {
    const digitsOnly = e.target.value.replace(/\D/g, "").slice(0, 6);
    setOtp(digitsOnly);
    setError("");
  };

  // Step 1: Validate registration form & send verification OTP via Brevo
  const handleSendOtp = async (e) => {
    e.preventDefault();
    setError("");
    setInfoMessage("");

    const { fullName, email, phone, password, confirmPassword } = formData;

    if (password.length < 6) {
      setError("Password must be at least 6 characters long.");
      return;
    }

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setIsSubmitting(true);

    try {
      const res = await fetch("/api/auth/register/send-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: fullName.trim(),
          phonenumber: phone.trim(),
          email: email.trim().toLowerCase(),
          password,
        }),
      });

      const data = await res.json().catch(() => null);

      if (!res.ok) {
        setError(data?.message || "Unable to send verification code.");
        if (data?.retryAfterSeconds) {
          setResendCooldown(Number(data.retryAfterSeconds));
        }
        setIsSubmitting(false);
        return;
      }

      setOtp("");
      setResendCooldown(Number(data?.resendCooldownSeconds) || 60);
      setInfoMessage(
        `We sent a 6-digit verification code to ${email.trim().toLowerCase()}. It expires in ${
          data?.expiresInMinutes || 10
        } minutes.`
      );
      setStep("verify");
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Resend OTP while on Step 2
  const handleResendOtp = async () => {
    if (resendCooldown > 0 || isResending) return;

    setError("");
    setInfoMessage("");
    setIsResending(true);

    const { fullName, email, phone, password } = formData;

    try {
      const res = await fetch("/api/auth/register/send-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: fullName.trim(),
          phonenumber: phone.trim(),
          email: email.trim().toLowerCase(),
          password,
        }),
      });

      const data = await res.json().catch(() => null);

      if (!res.ok) {
        setError(data?.message || "Unable to resend verification code.");
        if (data?.retryAfterSeconds) {
          setResendCooldown(Number(data.retryAfterSeconds));
        }
        return;
      }

      setOtp("");
      setResendCooldown(Number(data?.resendCooldownSeconds) || 60);
      setInfoMessage(
        `A new 6-digit verification code has been sent to ${email
          .trim()
          .toLowerCase()}.`
      );
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setIsResending(false);
    }
  };

  // Step 2: Verify OTP & complete account creation
  const handleVerifyAndRegister = async (e) => {
    e.preventDefault();
    setError("");

    const cleanedOtp = otp.trim();
    if (!/^\d{6}$/.test(cleanedOtp)) {
      setError("Please enter the 6-digit verification code sent to your email.");
      return;
    }

    const { fullName, email, phone, password } = formData;
    setIsSubmitting(true);

    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: fullName.trim(),
          phonenumber: phone.trim(),
          email: email.trim().toLowerCase(),
          password,
          otp: cleanedOtp,
        }),
      });

      const data = await res.json().catch(() => null);

      if (!res.ok) {
        setError(data?.message || "Verification failed.");
        setIsSubmitting(false);
        return;
      }

      // User registered & auth_token cookie set by API -> go home
      router.push("/");
      router.refresh();
    } catch {
      setError("Something went wrong. Please try again.");
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="min-h-screen w-full flex flex-col items-center justify-center py-12 px-4"
      style={{ backgroundColor: colors.bg }}
    >
      <div>
        <Image
          src="/logo3.png"
          alt="JuriLingo Logo"
          width={120}
          height={120}
          priority
          className="transform group-hover:scale-110 transition-transform duration-300"
        />
      </div>

      <div className="text-center mb-8">
        <h2 className="text-3xl font-extrabold text-[#002B36] mb-2">
          {step === "verify" ? "Verify your email" : "Create your account"}
        </h2>
        <p className="text-[#C59D5F] font-medium">
          Or{" "}
          <Link href="/auth/login" className="hover:underline">
            sign in if you already have an account
          </Link>
        </p>
      </div>

      {/* Form Card */}
      <div className="w-full max-w-md bg-white rounded-lg shadow-md p-8">
        {step === "details" ? (
          <div key="step-details" className="jl-tab-panel">
            <h3 className="text-xl font-bold text-[#002B36] mb-6">
              Account Information
            </h3>

            <form onSubmit={handleSendOtp} className="space-y-5">
              {/* Full Name */}
              <div>
                <label className="block text-sm font-bold text-gray-700 mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  name="fullName"
                  value={formData.fullName}
                  onChange={handleChange}
                  className="jl-input w-full px-3 py-2 border border-gray-300 rounded focus:outline-none focus:ring-2 focus:ring-[#005F63] focus:border-transparent"
                  required
                />
              </div>

              {/* Email Address */}
              <div>
                <label className="block text-sm font-bold text-gray-700 mb-1">
                  Email Address
                </label>
                <input
                  type="email"
                  name="email"
                  value={formData.email}
                  onChange={handleChange}
                  className="jl-input w-full px-3 py-2 border border-gray-300 rounded focus:outline-none focus:ring-2 focus:ring-[#005F63] focus:border-transparent"
                  required
                />
              </div>

              {/* Phone Number */}
              <div>
                <label className="block text-sm font-bold text-gray-700 mb-1">
                  Phone Number
                </label>
                <input
                  type="tel"
                  name="phone"
                  value={formData.phone}
                  onChange={handleChange}
                  className="jl-input w-full px-3 py-2 border border-gray-300 rounded focus:outline-none focus:ring-2 focus:ring-[#005F63] focus:border-transparent"
                  required
                />
              </div>

              {/* Password */}
              <div>
                <label className="block text-sm font-bold text-gray-700 mb-1">
                  Password
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? "text" : "password"}
                    name="password"
                    value={formData.password}
                    onChange={handleChange}
                    className="jl-input w-full px-3 py-2 pr-10 border border-gray-300 rounded focus:outline-none focus:ring-2 focus:ring-[#005F63] focus:border-transparent"
                    required
                  />
                  <button
                    type="button"
                    className="absolute inset-y-0 right-0 pr-3 flex items-center text-gray-500 hover:text-gray-700 transition-colors cursor-pointer"
                    onClick={() => setShowPassword(!showPassword)}
                  >
                    {showPassword ? <EyeOff size={20} /> : <Eye size={20} />}
                  </button>
                </div>
              </div>

              {/* Confirm Password */}
              <div>
                <label className="block text-sm font-bold text-gray-700 mb-1">
                  Confirm Password
                </label>
                <div className="relative">
                  <input
                    type={showConfirmPassword ? "text" : "password"}
                    name="confirmPassword"
                    value={formData.confirmPassword}
                    onChange={handleChange}
                    className="jl-input w-full px-3 py-2 pr-10 border border-gray-300 rounded focus:outline-none focus:ring-2 focus:ring-[#005F63] focus:border-transparent"
                    required
                  />
                  <button
                    type="button"
                    className="absolute inset-y-0 right-0 pr-3 flex items-center text-gray-500 hover:text-gray-700 transition-colors cursor-pointer"
                    onClick={() =>
                      setShowConfirmPassword(!showConfirmPassword)
                    }
                  >
                    {showConfirmPassword ? (
                      <EyeOff size={20} />
                    ) : (
                      <Eye size={20} />
                    )}
                  </button>
                </div>
              </div>

              {/* Error */}
              {error && (
                <p className="text-sm text-red-600 bg-red-50 border border-red-100 rounded px-3 py-2">
                  {error}
                </p>
              )}

              {/* Submit Button */}
              <button
                type="submit"
                disabled={isSubmitting}
                className="jl-btn w-full py-3 rounded font-bold text-white text-lg mt-4 hover:brightness-110 shadow-sm hover:shadow-md disabled:opacity-60 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2"
                style={{ backgroundColor: colors.teal }}
              >
                {isSubmitting && <Loader2 size={18} className="animate-spin" />}
                {isSubmitting ? "Sending Code..." : "Send Verification Code"}
              </button>
            </form>
          </div>
        ) : (
          <div key="step-verify" className="jl-tab-panel">
            <button
              type="button"
              onClick={() => {
                setStep("details");
                setOtp("");
                setError("");
                setInfoMessage("");
              }}
              className="group inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-[#005F63] mb-4 transition-colors"
            >
              <ArrowLeft size={16} className="transition-transform duration-200 group-hover:-translate-x-0.5" />
              Edit Details / Change Email
            </button>

            <div className="flex items-center gap-2 mb-3">
              <Mail size={20} className="text-[#005F63]" />
              <h3 className="text-xl font-bold text-[#002B36]">
                Email Verification
              </h3>
            </div>

            {infoMessage && (
              <p className="text-sm text-[#005F63] bg-[#F5F5F0] border border-[#005F63]/20 rounded px-3 py-2.5 mb-5 leading-relaxed">
                {infoMessage}
              </p>
            )}

            <form onSubmit={handleVerifyAndRegister} className="space-y-5">
              <div>
                <label
                  htmlFor="registration-otp"
                  className="block text-sm font-bold text-gray-700 mb-1"
                >
                  6-Digit Verification Code
                </label>
                <input
                  id="registration-otp"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  placeholder="Enter 6-digit code"
                  value={otp}
                  onChange={handleOtpChange}
                  className="jl-input w-full px-3 py-3 border border-gray-300 rounded text-center text-2xl font-mono tracking-[0.4em] text-[#002B36] focus:outline-none focus:ring-2 focus:ring-[#005F63] focus:border-transparent"
                  required
                />
              </div>

              {error && (
                <p className="text-sm text-red-600 bg-red-50 border border-red-100 rounded px-3 py-2">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={isSubmitting || otp.length !== 6}
                className="jl-btn w-full py-3 rounded font-bold text-white text-lg hover:brightness-110 shadow-sm hover:shadow-md disabled:opacity-60 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2"
                style={{ backgroundColor: colors.teal }}
              >
                {isSubmitting && <Loader2 size={18} className="animate-spin" />}
                {isSubmitting ? "Verifying..." : "Verify & Register"}
              </button>

              <div className="text-center pt-1">
                <button
                  type="button"
                  onClick={handleResendOtp}
                  disabled={resendCooldown > 0 || isResending}
                  className="text-sm font-semibold text-[#005F63] hover:underline disabled:text-gray-400 disabled:no-underline disabled:cursor-not-allowed transition-colors"
                >
                  {isResending
                    ? "Resending code..."
                    : resendCooldown > 0
                    ? `Resend code in ${resendCooldown}s`
                    : "Resend verification code"}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Footer Links */}
        <div className="mt-8 text-center text-sm text-gray-500 border-t pt-6">
          <p>By registering, you agree to our</p>
          <div className="flex justify-center gap-1 mt-1">
            <Link
              href="/terms"
              style={{ color: colors.gold }}
              className="hover:underline"
            >
              Terms of Service
            </Link>
            <span>and</span>
            <Link
              href="/privacy"
              style={{ color: colors.gold }}
              className="hover:underline"
            >
              Privacy Policy
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Registration;
