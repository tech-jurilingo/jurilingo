import dbConnect from "./db.js";
import Announcement from "../models/Announcement.js";
import Blog from "../models/Blog.js";
import Competition from "../models/Competition.js";
import Podcast from "../models/Podcast.js";
import { extractPlainText } from "./eventUtils.js";
import { normalizeBlogLikes } from "./blogLikes.js";
import { resolveEventIsPaid, toPublicEventObject } from "./paymentUtils.js";
import {
  buildPodcastSortPipeline,
  extractYouTubeId,
  resolvePodcastSpotifyData,
} from "./podcastUtils.js";

const PUBLIC_ANNOUNCEMENT_FILTER = {
  status: { $nin: ["draft", "unpublished"] },
};

/**
 * Serializes public announcements for homepage rendering.
 * Strictly excludes draft and unpublished announcements and private/admin metadata.
 */
export function serializeHomepageAnnouncements(rawDocs = []) {
  return (rawDocs || [])
    .filter((doc) => doc && doc.status !== "draft" && doc.status !== "unpublished")
    .map((doc) => ({
      _id: String(doc._id),
      title: String(doc.title || ""),
      type: String(doc.type || "Announcement"),
      description: String(doc.description || ""),
      linkUrl: String(doc.linkUrl || ""),
      buttonText: String(doc.buttonText || "Explore Now"),
      imageUrl: String(doc.imageUrl || ""),
      isFeatured: Boolean(doc.isFeatured),
      createdAt: doc.createdAt ? new Date(doc.createdAt).toISOString() : null,
    }));
}

/**
 * Serializes latest published blogs for homepage cards (clean plain-text excerpt,
 * no full HTML article body or comments payload).
 */
export function serializeHomepageBlogs(rawDocs = []) {
  return (rawDocs || []).map((blog) => {
    const plain = extractPlainText(blog.content || "");
    const excerpt =
      plain.length > 150 ? `${plain.slice(0, 150).trimEnd()}...` : plain;

    const { likesCount } = normalizeBlogLikes(blog);

    return {
      _id: String(blog._id),
      title: String(blog.title || ""),
      author: String(blog.author || "JuriLingo"),
      publishDate: (blog.publishDate || blog.createdAt)
        ? new Date(blog.publishDate || blog.createdAt).toISOString()
        : null,
      excerpt,
      likesCount,
      viewCount: Number(blog.viewCount) || 0,
    };
  });
}

/**
 * Serializes active, non-expired public events for the homepage.
 * Strictly strips all restricted access links, participant emails, and waitlist details.
 */
export function serializeHomepageEvents(rawDocs = [], now = new Date()) {
  const startOfToday = new Date(now);
  startOfToday.setUTCHours(0, 0, 0, 0);

  return (rawDocs || [])
    .filter((doc) => {
      if (!doc || doc.status !== "active") return false;
      if (!doc.endDate) return false;
      const end = new Date(doc.endDate);
      return !Number.isNaN(end.getTime()) && end >= startOfToday;
    })
    .map((doc) => {
      const safe = toPublicEventObject(doc, {
        includeRestrictedForAdmin: false,
        isAdminViewer: false,
      });
      const plain = extractPlainText(safe.description || "");
      const excerpt =
        plain.length > 130 ? `${plain.slice(0, 130).trimEnd()}...` : plain;

      return {
        _id: String(safe._id),
        title: String(safe.title || ""),
        excerpt,
        startDate: safe.startDate ? new Date(safe.startDate).toISOString() : null,
        endDate: safe.endDate ? new Date(safe.endDate).toISOString() : null,
        registrationStartDate: safe.registrationStartDate
          ? new Date(safe.registrationStartDate).toISOString()
          : null,
        registrationEndDate: safe.registrationEndDate
          ? new Date(safe.registrationEndDate).toISOString()
          : null,
        registrationFee: Number(safe.registrationFee) || 0,
        isPaid: resolveEventIsPaid(safe),
        registrationOpen: Boolean(safe.registrationOpen),
        participantsCount: Array.isArray(safe.participants)
          ? safe.participants.length
          : 0,
      };
    });
}

/**
 * Serializes latest podcasts/videos for the homepage.
 */
export function serializeHomepagePodcasts(rawDocs = []) {
  return (rawDocs || []).map((pod) => {
    const youtubeId = pod.youtubeId || extractYouTubeId(pod.youtubeUrl || "");
    const spotify = resolvePodcastSpotifyData(pod);

    return {
      _id: String(pod._id),
      title: String(pod.title || ""),
      youtubeUrl: String(pod.youtubeUrl || ""),
      youtubeId: String(youtubeId || ""),
      spotifyUrl: spotify.spotifyUrl,
      spotifyId: spotify.spotifyId,
      spotifyType: spotify.spotifyType,
      publishDate: pod.publishDate
        ? new Date(pod.publishDate).toISOString()
        : null,
      createdAt: pod.createdAt ? new Date(pod.createdAt).toISOString() : null,
    };
  });
}

/**
 * Fetches all homepage sections in a single parallel MongoDB round-trip.
 * Gracefully falls back when MONGODB_URI is not configured (e.g., build time).
 */
export async function getHomepageData() {
  if (!process.env.MONGODB_URI) {
    return {
      loadedFromServer: false,
      announcements: null,
      blogs: [],
      events: null,
      podcasts: null,
    };
  }

  try {
    await dbConnect();

    const now = new Date();
    const startOfToday = new Date(now);
    startOfToday.setUTCHours(0, 0, 0, 0);

    const [rawAnnouncements, rawBlogs, rawEvents, rawPodcasts] =
      await Promise.all([
        Announcement.find(PUBLIC_ANNOUNCEMENT_FILTER)
          .select("title type description linkUrl buttonText imageUrl isFeatured status createdAt")
          .sort({ isFeatured: -1, createdAt: -1 })
          .limit(10)
          .lean(),

        Blog.find()
          .select("title author content publishDate createdAt likes legacyLikesCount viewCount")
          .sort({ publishDate: -1, createdAt: -1 })
          .limit(3)
          .lean(),

        Competition.find({
          status: "active",
          endDate: { $gte: startOfToday },
        })
          .select(
            "title description startDate endDate registrationStartDate registrationEndDate registrationFee isPaid registrationOpen status participants +restrictedAccessLinks"
          )
          .sort({ startDate: 1, endDate: 1 })
          .limit(3)
          .lean(),

        Podcast.aggregate(buildPodcastSortPipeline({ limit: 3 })),
      ]);

    return {
      loadedFromServer: true,
      announcements: serializeHomepageAnnouncements(rawAnnouncements),
      blogs: serializeHomepageBlogs(rawBlogs),
      events: serializeHomepageEvents(rawEvents, now),
      podcasts: serializeHomepagePodcasts(rawPodcasts),
    };
  } catch (error) {
    console.error("Homepage server data load error:", error?.message || "Unknown");
    return {
      loadedFromServer: false,
      announcements: null,
      blogs: [],
      events: null,
      podcasts: null,
    };
  }
}
