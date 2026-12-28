import mongoose from 'mongoose';
import { extractYouTubeId } from '../lib/podcastUtils.js';

const PodcastSchema = new mongoose.Schema({
  title: {
    type: String,
    required: true,
  },

  youtubeUrl: {
    type: String,
    required: true,
  },

  youtubeId: {
    type: String,
    required: true,
  },

  publishDate: {
    type: Date,
  },

  createdAt: {
    type: Date,
    default: Date.now,
  },
});


PodcastSchema.pre('validate', function () {
  if (this.youtubeUrl) {
    this.youtubeId = extractYouTubeId(this.youtubeUrl);
  }
});

// Additive indexes for latest podcasts queries (preserving legacy createdAt index)
PodcastSchema.index({ createdAt: -1 });
PodcastSchema.index({ publishDate: -1, createdAt: -1 });

const Podcast =
  mongoose.models.Podcast || mongoose.model('Podcast', PodcastSchema);

export default Podcast;
