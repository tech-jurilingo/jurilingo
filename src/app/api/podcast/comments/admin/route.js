import { NextResponse } from "next/server";
import mongoose from "mongoose";
import dbConnect from "@/lib/db";
import PodcastComment from "@/models/PodcastComment";
import { verifyToken } from "@/middlewares/auth";
import { verifyAdmin } from "@/middlewares/verifyAdmin";
import { ensurePodcastEngagementIndexes } from "@/lib/podcastEngagementIndexes";
import {
  escapePodcastRegex,
  sanitizePodcastSearchQuery,
} from "@/lib/podcastUtils";
import {
  PODCAST_ADMIN_COMMENTS_DEFAULT_LIMIT,
  PODCAST_ADMIN_COMMENTS_MAX_LIMIT,
  parsePaginationParams,
  serializeAdminPodcastComment,
} from "@/lib/podcastEngagementUtils";

export const runtime = "nodejs";

const PRIVATE_NO_STORE = { "Cache-Control": "private, no-store" };

// GET /api/podcast/comments/admin?page=1&limit=15&q=...&podcastId=...
// Admin only: paginated moderation queue across all podcasts.
export async function GET(request) {
  try {
    const authResult = await verifyToken(request);
    if (authResult instanceof NextResponse) {
      return authResult;
    }

    const adminCheck = verifyAdmin(authResult);
    if (adminCheck) {
      return adminCheck;
    }

    await dbConnect();
    await ensurePodcastEngagementIndexes();

    const { searchParams } = new URL(request.url);
    const { page, limit, skip } = parsePaginationParams(searchParams, {
      defaultLimit: PODCAST_ADMIN_COMMENTS_DEFAULT_LIMIT,
      maxLimit: PODCAST_ADMIN_COMMENTS_MAX_LIMIT,
    });

    const filter = {};
    const podcastIdParam = (searchParams.get("podcastId") || "").trim();
    if (podcastIdParam) {
      if (!mongoose.Types.ObjectId.isValid(podcastIdParam)) {
        return NextResponse.json(
          { success: false, message: "Invalid podcast ID filter" },
          { status: 400, headers: PRIVATE_NO_STORE }
        );
      }
      filter.podcast = podcastIdParam;
    }

    const cleanQuery = sanitizePodcastSearchQuery(searchParams.get("q") || "");
    if (cleanQuery) {
      filter.text = {
        $regex: escapePodcastRegex(cleanQuery),
        $options: "i",
      };
    }

    const [docs, totalCount] = await Promise.all([
      PodcastComment.find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip(skip)
        .limit(limit)
        .populate("podcast", "title category")
        .populate("user", "name email role")
        .lean(),
      PodcastComment.countDocuments(filter),
    ]);

    const comments = docs.map(serializeAdminPodcastComment).filter(Boolean);

    return NextResponse.json(
      {
        success: true,
        comments,
        totalCount,
        page,
        limit,
        hasMore: skip + comments.length < totalCount,
      },
      { headers: PRIVATE_NO_STORE }
    );
  } catch (error) {
    console.error("Admin fetch podcast comments error:", error);
    return NextResponse.json(
      { success: false, message: "Unable to load podcast comments" },
      { status: 500, headers: PRIVATE_NO_STORE }
    );
  }
}
