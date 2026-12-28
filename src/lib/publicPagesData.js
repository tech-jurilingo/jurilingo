import dbConnect from "./db.js";
import Announcement from "../models/Announcement.js";
import Podcast from "../models/Podcast.js";
import TeamMember from "../models/TeamMember.js";
import {
  buildPodcastExcerpt,
  buildPodcastSortPipeline,
  extractYouTubeId,
  resolvePodcastSpotifyData,
} from "./podcastUtils.js";

const PUBLIC_ANNOUNCEMENT_FILTER = {
  status: { $nin: ["draft", "unpublished"] },
};

export function serializePublicAnnouncements(rawDocs = []) {
  return (rawDocs || [])
    .filter((doc) => doc && doc.status !== "draft" && doc.status !== "unpublished")
    .map((doc) => ({
      _id: String(doc._id),
      title: String(doc.title || ""),
      type: String(doc.type || "General"),
      description: String(doc.description || ""),
      linkUrl: String(doc.linkUrl || ""),
      buttonText: String(doc.buttonText || "Read More"),
      imageUrl: String(doc.imageUrl || ""),
      isFeatured: Boolean(doc.isFeatured),
      attachments: Array.isArray(doc.attachments)
        ? doc.attachments.map((file) => ({
            name: String(file.name || ""),
            url: String(file.url || ""),
            fileType: String(file.fileType || "link"),
            ...(file.size ? { size: Number(file.size) } : {}),
          }))
        : [],
      createdAt: doc.createdAt ? new Date(doc.createdAt).toISOString() : null,
      updatedAt: doc.updatedAt ? new Date(doc.updatedAt).toISOString() : null,
    }));
}

export async function getPublicAnnouncementsList() {
  if (!process.env.MONGODB_URI) return null;

  try {
    await dbConnect();
    const raw = await Announcement.find(PUBLIC_ANNOUNCEMENT_FILTER)
      .sort({ isFeatured: -1, createdAt: -1 })
      .lean();
    return serializePublicAnnouncements(raw);
  } catch (error) {
    console.error("Server announcements load error:", error?.message || "Unknown");
    return null;
  }
}

export async function getPublicPodcastsList() {
  if (!process.env.MONGODB_URI) return null;

  try {
    await dbConnect();
    const raw = await Podcast.aggregate(
      buildPodcastSortPipeline({ includeDescription: true })
    );

    return raw.map((p) => {
      const spotify = resolvePodcastSpotifyData(p);
      return {
        _id: String(p._id),
        title: String(p.title || ""),
        category: typeof p.category === "string" ? p.category : "",
        excerpt: buildPodcastExcerpt(p.description || ""),
        youtubeUrl: String(p.youtubeUrl || ""),
        youtubeId: String(p.youtubeId || extractYouTubeId(p.youtubeUrl || "")),
        spotifyUrl: spotify.spotifyUrl,
        spotifyId: spotify.spotifyId,
        spotifyType: spotify.spotifyType,
        likesCount: Math.max(0, Number(p.likesCount) || 0),
        viewsCount: Math.max(0, Number(p.viewsCount) || 0),
        publishDate: p.publishDate ? new Date(p.publishDate).toISOString() : null,
        createdAt: p.createdAt ? new Date(p.createdAt).toISOString() : null,
      };
    });
  } catch (error) {
    console.error("Server podcasts load error:", error?.message || "Unknown");
    return null;
  }
}

export async function getPublicTeamMembers() {
  if (!process.env.MONGODB_URI) return null;

  try {
    await dbConnect();
    const raw = await TeamMember.find()
      .sort({ displayOrder: 1, createdAt: 1 })
      .lean();

    return raw.map((m) => ({
      _id: String(m._id),
      name: String(m.name || ""),
      role: String(m.role || ""),
      bio: String(m.bio || ""),
      imagePath: String(m.imagePath || ""),
      displayOrder: Number(m.displayOrder) || 0,
    }));
  } catch (error) {
    console.error("Server team members load error:", error?.message || "Unknown");
    return null;
  }
}
