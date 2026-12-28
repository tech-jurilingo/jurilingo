import mongoose from "mongoose";

/**
 * Normalized PodcastComment collection (avoids unbounded arrays on Podcast documents
 * and enables fast paginated queries and global admin comment moderation).
 */
const PodcastCommentSchema = new mongoose.Schema(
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
    text: {
      type: String,
      required: true,
      trim: true,
      maxlength: 1500,
    },
    editedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// Fast paginated episode comment listing
PodcastCommentSchema.index({ podcast: 1, createdAt: -1, _id: -1 });
// Fast global admin moderation queue
PodcastCommentSchema.index({ createdAt: -1, _id: -1 });
// Fast user lookup
PodcastCommentSchema.index({ user: 1, createdAt: -1 });

const PodcastComment =
  mongoose.models.PodcastComment ||
  mongoose.model("PodcastComment", PodcastCommentSchema);

export default PodcastComment;
