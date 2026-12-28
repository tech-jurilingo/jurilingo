
import mongoose from "mongoose";

const AttachmentSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      trim: true,
    },
    url: {
      type: String,
      required: true,
    },
    fileType: {
      type: String,
      default: "link",
    },
    // Optional: set only for files uploaded directly to MongoDB GridFS
    fileId: {
      type: String,
    },
    size: {
      type: Number,
    },
  },
  { _id: false }
);

const AnnouncementSchema = new mongoose.Schema({
  title: {
    type: String,
    required: true,
    trim: true,
  },

  type: {
    type: String,
    required: true,
  },

  linkUrl: {
    type: String,
    default: "",
  },

  description: {
    type: String,
    default: "",
  },

  buttonText: {
    type: String,
    default: "Read More",
  },

  imageUrl: {
    type: String,
    default: "",
  },

  attachments: {
    type: [AttachmentSchema],
    default: [],
  },

  isFeatured: {
    type: Boolean,
    default: false,
  },

  // Publication status. Existing documents without this field are
  // treated as "published" so legacy announcements remain visible.
  status: {
    type: String,
    enum: ["published", "draft", "unpublished"],
    default: "published",
  },

  createdAt: {
    type: Date,
    default: Date.now,
  },

  updatedAt: {
    type: Date,
  },
});

// Additive index for public featured/latest announcement queries
AnnouncementSchema.index({ status: 1, isFeatured: -1, createdAt: -1 });

export default mongoose.models.Announcement ||
  mongoose.model("Announcement", AnnouncementSchema);
