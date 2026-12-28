import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import mongoose from "mongoose";
import dbConnect from "@/lib/db";
import Podcast from "@/models/Podcast";
import PodcastComment from "@/models/PodcastComment";
import OtpRateLimit from "@/models/OtpRateLimit";
import { verifyToken } from "@/middlewares/auth";
import { consumeRateLimit } from "@/lib/otpService";
import { getClientIp } from "@/lib/otpUtils";
import { ensurePodcastEngagementIndexes } from "@/lib/podcastEngagementIndexes";
import {
  PODCAST_COMMENTS_DEFAULT_LIMIT,
  PODCAST_COMMENTS_MAX_LIMIT,
  PODCAST_COMMENT_IP_RATE_LIMIT,
  PODCAST_COMMENT_USER_RATE_LIMIT,
  parsePaginationParams,
  sanitizePodcastComment,
  serializePublicPodcastComment,
} from "@/lib/podcastEngagementUtils";

export const runtime = "nodejs";

const PRIVATE_NO_STORE = { "Cache-Control": "private, no-store" };

// GET /api/podcast/by-id/[id]/comments?page=1&limit=12
// Public paginated comments list (never loads unbounded collection or exposes sensitive user info).
export async function GET(request, { params }) {
  try {
    const { id } = await params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json(
        { success: false, message: "Invalid podcast ID" },
        { status: 400, headers: PRIVATE_NO_STORE }
      );
    }

    await dbConnect();
    await ensurePodcastEngagementIndexes();

    const podcastExists = await Podcast.exists({ _id: id });
    if (!podcastExists) {
      return NextResponse.json(
        { success: false, message: "Podcast not found" },
        { status: 404, headers: PRIVATE_NO_STORE }
      );
    }

    const { searchParams } = new URL(request.url);
    const { page, limit, skip } = parsePaginationParams(searchParams, {
      defaultLimit: PODCAST_COMMENTS_DEFAULT_LIMIT,
      maxLimit: PODCAST_COMMENTS_MAX_LIMIT,
    });

    let currentUserId = null;
    const authResult = await verifyToken(request);
    if (!(authResult instanceof NextResponse)) {
      currentUserId = authResult.userId;
    }

    const [docs, totalCount] = await Promise.all([
      PodcastComment.find({ podcast: id })
        .sort({ createdAt: -1, _id: -1 })
        .skip(skip)
        .limit(limit)
        .populate("user", "name role")
        .lean(),
      PodcastComment.countDocuments({ podcast: id }),
    ]);

    const comments = docs
      .map((doc) => serializePublicPodcastComment(doc, currentUserId))
      .filter(Boolean);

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
    console.error("Fetch podcast comments error:", error);
    return NextResponse.json(
      { success: false, message: "Unable to load comments" },
      { status: 500, headers: PRIVATE_NO_STORE }
    );
  }
}

// POST /api/podcast/by-id/[id]/comments
// Authenticated users only: submit a sanitized comment with per-user & per-IP rate limiting.
export async function POST(request, { params }) {
  try {
    const authResult = await verifyToken(request);
    if (authResult instanceof NextResponse) {
      return authResult;
    }

    const { id } = await params;
    const userId = authResult.userId;

    if (
      !mongoose.Types.ObjectId.isValid(id) ||
      !mongoose.Types.ObjectId.isValid(userId)
    ) {
      return NextResponse.json(
        { success: false, message: "Invalid podcast or user ID" },
        { status: 400, headers: PRIVATE_NO_STORE }
      );
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json(
        { success: false, message: "Invalid request payload" },
        { status: 400, headers: PRIVATE_NO_STORE }
      );
    }

    const sanitized = sanitizePodcastComment(body.text);
    if (sanitized.error) {
      return NextResponse.json(
        { success: false, message: sanitized.error },
        { status: 400, headers: PRIVATE_NO_STORE }
      );
    }

    await dbConnect();
    await ensurePodcastEngagementIndexes();

    const clientIp = getClientIp(request);
    const [userLimit, ipLimit] = await Promise.all([
      consumeRateLimit({
        RateLimitModel: OtpRateLimit,
        key: `pod-comment:user:${userId}`,
        maxRequests: PODCAST_COMMENT_USER_RATE_LIMIT.max,
        windowMs: PODCAST_COMMENT_USER_RATE_LIMIT.windowMs,
      }),
      consumeRateLimit({
        RateLimitModel: OtpRateLimit,
        key: `pod-comment:ip:${clientIp}`,
        maxRequests: PODCAST_COMMENT_IP_RATE_LIMIT.max,
        windowMs: PODCAST_COMMENT_IP_RATE_LIMIT.windowMs,
      }),
    ]);

    if (!userLimit.allowed || !ipLimit.allowed) {
      const retryAfter = Math.max(
        userLimit.retryAfterSeconds || 0,
        ipLimit.retryAfterSeconds || 0,
        1
      );
      return NextResponse.json(
        {
          success: false,
          message:
            "You are posting comments too quickly. Please wait a few minutes and try again.",
        },
        {
          status: 429,
          headers: {
            ...PRIVATE_NO_STORE,
            "Retry-After": String(retryAfter),
          },
        }
      );
    }

    const podcastExists = await Podcast.exists({ _id: id });
    if (!podcastExists) {
      return NextResponse.json(
        { success: false, message: "Podcast not found" },
        { status: 404, headers: PRIVATE_NO_STORE }
      );
    }

    const created = await PodcastComment.create({
      podcast: id,
      user: userId,
      text: sanitized.text,
    });

    const [populated, commentsCount] = await Promise.all([
      PodcastComment.findById(created._id).populate("user", "name role").lean(),
      PodcastComment.countDocuments({ podcast: id }),
    ]);

    await Podcast.updateOne({ _id: id }, { $set: { commentsCount } });
    revalidatePath(`/podcasts/${id}`);

    return NextResponse.json(
      {
        success: true,
        message: "Comment posted successfully",
        comment: serializePublicPodcastComment(populated, userId),
        commentsCount,
      },
      { status: 201, headers: PRIVATE_NO_STORE }
    );
  } catch (error) {
    console.error("Create podcast comment error:", error);
    return NextResponse.json(
      { success: false, message: "Unable to post comment" },
      { status: 500, headers: PRIVATE_NO_STORE }
    );
  }
}
