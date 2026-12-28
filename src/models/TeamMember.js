
import mongoose from "mongoose";

const TeamMemberSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },

    role: {
      type: String,
      required: true,
      trim: true,
    },

    bio: {
      type: String,
      required: true,
      trim: true,
    },

    imagePath: {
      type: String,
      required: true,
    },

    displayOrder: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: true,
  }
);

// Additive index for ordered public team profile queries
TeamMemberSchema.index({ displayOrder: 1, createdAt: 1 });

export default mongoose.models.TeamMember ||
  mongoose.model("TeamMember", TeamMemberSchema);
