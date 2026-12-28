import mongoose from "mongoose";

/**
 * Normalized PodcastLike collection (avoids unbounded arrays on Podcast documents).
 * Enforces one like per (podcast, user) pair via a unique compound index.
 */
const PodcastLikeSchema = new mongoose.Schema(
  {
    podcast: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Podcast",
      required: true,
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    versionKey: false,
  }
);

// Unique constraint prevents duplicate likes even under concurrent requests
PodcastLikeSchema.index({ podcast: 1, user: 1 }, { unique: true });
PodcastLikeSchema.index({ user: 1, createdAt: -1 });

const PodcastLike =
  mongoose.models.PodcastLike ||
  mongoose.model("PodcastLike", PodcastLikeSchema);

export default PodcastLike;
