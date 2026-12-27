import EmailOtp from "@/models/EmailOtp";
import OtpRateLimit from "@/models/OtpRateLimit";

const GLOBAL_CACHE_KEY = "__jurilingoOtpIndexesPromise";

/**
 * Ensures unique and TTL indexes for EmailOtp and OtpRateLimit exist in MongoDB
 * before processing requests. Runs once per serverless process lifetime and resets
 * automatically if a transient DB error occurs.
 */
export async function ensureOtpIndexes() {
  if (!globalThis[GLOBAL_CACHE_KEY]) {
    globalThis[GLOBAL_CACHE_KEY] = Promise.all([
      EmailOtp.createIndexes(),
      OtpRateLimit.createIndexes(),
    ]).catch((err) => {
      globalThis[GLOBAL_CACHE_KEY] = null;
      throw err;
    });
  }
  await globalThis[GLOBAL_CACHE_KEY];
}
