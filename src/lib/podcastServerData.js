import { cache } from "react";
import mongoose from "mongoose";
import dbConnect from "./db.js";
import Podcast from "../models/Podcast.js";
import PodcastComment from "../models/PodcastComment.js";
import {
  extractYouTubeId,
  resolvePodcastSpotifyData,
  sanitizePodcastDescription,
  validatePodcastCategory,
} from "./podcastUtils.js";
import {
  PODCAST_COMMENTS_DEFAULT_LIMIT,
  serializePublicPodcastComment,
} from "./podcastEngagementUtils.js";

/**
 * Serializes a Podcast document into a safe public detail object.
 * Exposes only public episode fields (never internal/admin metadata).
 */
export function serializePodcastDetail(doc) {
  if (!doc) return null;

  const youtubeUrl =
    typeof doc.youtubeUrl === "string" ? doc.youtubeUrl.trim() : "";
  const youtubeId = String(doc.youtubeId || extractYouTubeId(youtubeUrl) || "");
  const spotify = resolvePodcastSpotifyData(doc);
  const category =
    typeof doc.category === "string" ? doc.category.trim() : "";
  const sanitizedDesc = sanitizePodcastDescription(doc.description || "");
  const description = !sanitizedDesc.error ? sanitizedDesc.description : "";

  return {
    _id: String(doc._id),
    title: String(doc.title || ""),
    category,
    ...(description ? { description } : {}),
    youtubeUrl,
    youtubeId,
    spotifyUrl: spotify.spotifyUrl,
    spotifyId: spotify.spotifyId,
    spotifyType: spotify.spotifyType,
    likesCount: Math.max(0, Number(doc.likesCount) || 0),
    commentsCount: Math.max(0, Number(doc.commentsCount) || 0),
    viewsCount: Math.max(0, Number(doc.viewsCount) || 0),
    publishDate: doc.publishDate
      ? new Date(doc.publishDate).toISOString()
      : null,
    createdAt: doc.createdAt ? new Date(doc.createdAt).toISOString() : null,
  };
}

/**
 * React.cache()-deduplicated server loader shared between
 * /podcasts/[id]/page.jsx generateMetadata() and the page component
 * so a single MongoDB read serves both metadata and page content.
 */
export const getPodcastDetailById = cache(async (id) => {
  if (
    !id ||
    !mongoose.Types.ObjectId.isValid(id) ||
    !process.env.MONGODB_URI
  ) {
    return null;
  }

  try {
    await dbConnect();
    const doc = await Podcast.findById(id).lean();
    if (!doc) return null;
    return serializePodcastDetail(doc);
  } catch (error) {
    console.error("Server podcast detail load error:", error?.message || "Unknown");
    return null;
  }
});

/**
 * Fetches up to `limit` related podcasts on the server:
 * - Always excludes the current podcast ID.
 * - Uses effective publication-date sorting (publishDate || createdAt).
 * - Filters by matching category when available (leveraging category+date index).
 * - Falls back gracefully to latest other episodes when uncategorized or no category match exists.
 */
export async function getRelatedPodcasts(podcast, limit = 3) {
  if (
    !podcast?._id ||
    !mongoose.Types.ObjectId.isValid(podcast._id) ||
    !process.env.MONGODB_URI
  ) {
    return { items: [], matchType: "latest" };
  }

  const currentObjectId = new mongoose.Types.ObjectId(podcast._id);
  const safeLimit = Math.min(Math.max(Number(limit) || 3, 1), 6);

  const runRelatedQuery = async (matchFilter) => {
    const docs = await Podcast.aggregate([
      { $match: matchFilter },
      {
        $addFields: {
          effectivePublishDate: { $ifNull: ["$publishDate", "$createdAt"] },
        },
      },
      {
        $sort: {
          effectivePublishDate: -1,
          createdAt: -1,
          _id: -1,
        },
      },
      {
        $project: {
          title: 1,
          category: 1,
          youtubeUrl: 1,
          youtubeId: 1,
          spotifyUrl: 1,
          spotifyId: 1,
          spotifyType: 1,
          publishDate: 1,
          createdAt: 1,
        },
      },
      { $limit: safeLimit },
    ]);

    return docs.map(serializePodcastDetail).filter(Boolean);
  };

  try {
    await dbConnect();

    const checkedCategory = validatePodcastCategory(podcast.category);
    if (!checkedCategory.error && !checkedCategory.empty) {
      const sameCategoryItems = await runRelatedQuery({
        _id: { $ne: currentObjectId },
        category: checkedCategory.category,
      });

      if (sameCategoryItems.length > 0) {
        return { items: sameCategoryItems, matchType: "category" };
      }
    }

    const latestOthers = await runRelatedQuery({
      _id: { $ne: currentObjectId },
    });

    return { items: latestOthers, matchType: "latest" };
  } catch (error) {
    console.error("Server related podcasts load error:", error?.message || "Unknown");
    return { items: [], matchType: "latest" };
  }
}

/**
 * Fetches the initial paginated page of public comments for SSR on /podcasts/[id]
 * (avoids loading the full comment collection and eliminates client loading waterfalls).
 */
export async function getInitialPodcastComments(
  podcastId,
  limit = PODCAST_COMMENTS_DEFAULT_LIMIT
) {
  if (
    !podcastId ||
    !mongoose.Types.ObjectId.isValid(podcastId) ||
    !process.env.MONGODB_URI
  ) {
    return { comments: [], totalCount: 0, hasMore: false };
  }

  try {
    await dbConnect();

    const [docs, totalCount] = await Promise.all([
      PodcastComment.find({ podcast: podcastId })
        .sort({ createdAt: -1, _id: -1 })
        .limit(limit)
        .populate("user", "name role")
        .lean(),
      PodcastComment.countDocuments({ podcast: podcastId }),
    ]);

    const comments = docs
      .map((doc) => serializePublicPodcastComment(doc, null))
      .filter(Boolean);

    return {
      comments,
      totalCount,
      hasMore: comments.length < totalCount,
    };
  } catch (error) {
    console.error("Server podcast comments load error:", error?.message || "Unknown");
    return { comments: [], totalCount: 0, hasMore: false };
  }
}
