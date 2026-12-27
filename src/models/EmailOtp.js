import mongoose from "mongoose";

/**
 * Temporary registration email OTP storage.
 * Stores ONLY the HMAC-SHA256 hash of the OTP (never plaintext OTP or password).
 * Automatically removed by MongoDB TTL index once expiresAt passes.
 */
const EmailOtpSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    otpHash: {
      type: String,
      required: true,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    attempts: {
      type: Number,
      default: 0,
      min: 0,
    },
    lastSentAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  }
);

// MongoDB TTL index removes expired OTP documents automatically
EmailOtpSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const EmailOtp =
  mongoose.models.EmailOtp || mongoose.model("EmailOtp", EmailOtpSchema);

export default EmailOtp;
