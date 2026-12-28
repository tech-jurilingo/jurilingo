import mongoose from "mongoose";

/**
 * Deduplicated PodcastView records with 24-hour TTL expiry.
 * Prevents repeated refreshes and concurrent requests from artificially inflating view counts
 * while keeping collection storage permanently bounded.
 */
const PodcastViewSchema = new mongoose.Schema(
  {
    podcast: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Podcast",
      required: true,
    },
    viewerKey: {
      type: String,
      required: true,
      trim: true,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
  },
  {
    versionKey: false,
  }
);

// Unique compound index ensures atomic deduplication across concurrent view requests
PodcastViewSchema.index({ podcast: 1, viewerKey: 1 }, { unique: true });
// TTL index automatically purges expired deduplication windows
PodcastViewSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const PodcastView =
  mongoose.models.PodcastView ||
  mongoose.model("PodcastView", PodcastViewSchema);

export default PodcastView;
