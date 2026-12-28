import PodcastLike from "@/models/PodcastLike";
import PodcastComment from "@/models/PodcastComment";
import PodcastView from "@/models/PodcastView";
import OtpRateLimit from "@/models/OtpRateLimit";

const GLOBAL_CACHE_KEY = "__jurilingoPodcastEngagementIndexesPromise";

/**
 * Ensures unique and TTL indexes for PodcastLike, PodcastComment, PodcastView,
 * and OtpRateLimit exist in MongoDB before processing engagement requests.
 * Runs once per serverless process lifetime and resets cleanly on transient DB errors.
 */
export async function ensurePodcastEngagementIndexes() {
  if (!globalThis[GLOBAL_CACHE_KEY]) {
    globalThis[GLOBAL_CACHE_KEY] = Promise.all([
      PodcastLike.createIndexes(),
      PodcastComment.createIndexes(),
      PodcastView.createIndexes(),
      OtpRateLimit.createIndexes(),
    ]).catch((err) => {
      globalThis[GLOBAL_CACHE_KEY] = null;
      throw err;
    });
  }
  await globalThis[GLOBAL_CACHE_KEY];
}
