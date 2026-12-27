import mongoose from "mongoose";

/**
 * MongoDB-backed rate-limit bucket for OTP requests (per-email and per-IP).
 * Works across Vercel serverless instances and auto-expires via TTL index.
 */
const OtpRateLimitSchema = new mongoose.Schema({
  key: {
    type: String,
    required: true,
    unique: true,
    trim: true,
  },
  count: {
    type: Number,
    required: true,
    default: 1,
    min: 0,
  },
  windowEndsAt: {
    type: Date,
    required: true,
  },
});

// Automatically clean up expired rate-limit windows
OtpRateLimitSchema.index({ windowEndsAt: 1 }, { expireAfterSeconds: 0 });

const OtpRateLimit =
  mongoose.models.OtpRateLimit ||
  mongoose.model("OtpRateLimit", OtpRateLimitSchema);

export default OtpRateLimit;
