import mongoose from 'mongoose';
import {
  PODCAST_CATEGORIES,
  extractYouTubeId,
  parseSpotifyPodcastUrl,
  sanitizePodcastDescription,
  validatePodcastCategory,
} from '../lib/podcastUtils.js';

const PodcastSchema = new mongoose.Schema({
  title: {
    type: String,
    required: true,
  },

  category: {
    type: String,
    enum: [...PODCAST_CATEGORIES, ''],
    default: '',
  },

  description: {
    type: String,
    default: '',
  },

  youtubeUrl: {
    type: String,
    default: '',
  },

  youtubeId: {
    type: String,
    default: '',
  },

  spotifyUrl: {
    type: String,
    default: '',
  },

  spotifyId: {
    type: String,
    default: '',
  },

  spotifyType: {
    type: String,
    enum: ['episode', 'show', ''],
    default: '',
  },

  publishDate: {
    type: Date,
  },

  likesCount: {
    type: Number,
    default: 0,
    min: 0,
  },

  commentsCount: {
    type: Number,
    default: 0,
    min: 0,
  },

  viewsCount: {
    type: Number,
    default: 0,
    min: 0,
  },

  createdAt: {
    type: Date,
    default: Date.now,
  },
});

PodcastSchema.pre('validate', function () {
  if (typeof this.youtubeUrl === 'string' && this.youtubeUrl.trim()) {
    this.youtubeUrl = this.youtubeUrl.trim();
    this.youtubeId = extractYouTubeId(this.youtubeUrl);
    if (!this.youtubeId) {
      this.invalidate('youtubeUrl', 'Invalid YouTube URL');
    }
  } else {
    this.youtubeUrl = '';
    this.youtubeId = '';
  }

  if (typeof this.spotifyUrl === 'string' && this.spotifyUrl.trim()) {
    const parsedSpotify = parseSpotifyPodcastUrl(this.spotifyUrl);
    if (parsedSpotify.error) {
      this.invalidate('spotifyUrl', parsedSpotify.error);
    } else {
      this.spotifyUrl = parsedSpotify.spotifyUrl;
      this.spotifyId = parsedSpotify.spotifyId;
      this.spotifyType = parsedSpotify.spotifyType;
    }
  } else {
    this.spotifyUrl = '';
    this.spotifyId = '';
    this.spotifyType = '';
  }

  if (this.category !== undefined && this.category !== null && this.category !== '') {
    const checkedCategory = validatePodcastCategory(this.category);
    if (checkedCategory.error) {
      this.invalidate('category', checkedCategory.error);
    } else {
      this.category = checkedCategory.category;
    }
  } else {
    this.category = '';
  }

  if (this.description !== undefined && this.description !== null && this.description !== '') {
    const checkedDesc = sanitizePodcastDescription(this.description);
    if (checkedDesc.error) {
      this.invalidate('description', checkedDesc.error);
    } else {
      this.description = checkedDesc.description;
    }
  } else {
    this.description = '';
  }

  if (!this.youtubeId && !this.spotifyId) {
    this.invalidate(
      'youtubeUrl',
      'At least one valid YouTube URL or Spotify URL is required.'
    );
  }
});

// Additive indexes for latest podcasts and category-filtered queries
PodcastSchema.index({ createdAt: -1 });
PodcastSchema.index({ publishDate: -1, createdAt: -1 });
PodcastSchema.index({ category: 1, publishDate: -1, createdAt: -1 });

const Podcast =
  mongoose.models.Podcast || mongoose.model('Podcast', PodcastSchema);

export default Podcast;
