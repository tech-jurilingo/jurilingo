import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import mongoose from "mongoose";
import dbConnect from "@/lib/db";
import Podcast from "@/models/Podcast";
import PodcastComment from "@/models/PodcastComment";
import OtpRateLimit from "@/models/OtpRateLimit";
import { verifyToken } from "@/middlewares/auth";
import { consumeRateLimit } from "@/lib/otpService";
import { ensurePodcastEngagementIndexes } from "@/lib/podcastEngagementIndexes";
import {
  PODCAST_COMMENT_MUTATE_RATE_LIMIT,
  sanitizePodcastComment,
  serializePublicPodcastComment,
} from "@/lib/podcastEngagementUtils";

export const runtime = "nodejs";

const PRIVATE_NO_STORE = { "Cache-Control": "private, no-store" };

// PATCH /api/podcast/by-id/[id]/comments/[commentId]
// Strictly author-only: users may edit ONLY their own comment.
export async function PATCH(request, { params }) {
  try {
    const authResult = await verifyToken(request);
    if (authResult instanceof NextResponse) {
      return authResult;
    }

    const { id, commentId } = await params;
    const userId = authResult.userId;

    if (
      !mongoose.Types.ObjectId.isValid(id) ||
      !mongoose.Types.ObjectId.isValid(commentId) ||
      !mongoose.Types.ObjectId.isValid(userId)
    ) {
      return NextResponse.json(
        { success: false, message: "Invalid podcast or comment ID" },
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

    const rateCheck = await consumeRateLimit({
      RateLimitModel: OtpRateLimit,
      key: `pod-comment-mut:user:${userId}`,
      maxRequests: PODCAST_COMMENT_MUTATE_RATE_LIMIT.max,
      windowMs: PODCAST_COMMENT_MUTATE_RATE_LIMIT.windowMs,
    });

    if (!rateCheck.allowed) {
      return NextResponse.json(
        {
          success: false,
          message: "Too many comment updates. Please wait and try again.",
        },
        {
          status: 429,
          headers: {
            ...PRIVATE_NO_STORE,
            "Retry-After": String(rateCheck.retryAfterSeconds),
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

    const comment = await PodcastComment.findOne({
      _id: commentId,
      podcast: id,
    });

    if (!comment) {
      return NextResponse.json(
        { success: false, message: "Comment not found" },
        { status: 404, headers: PRIVATE_NO_STORE }
      );
    }

    if (String(comment.user) !== String(userId)) {
      return NextResponse.json(
        { success: false, message: "Forbidden: you can only edit your own comments" },
        { status: 403, headers: PRIVATE_NO_STORE }
      );
    }

    comment.text = sanitized.text;
    comment.editedAt = new Date();
    await comment.save();

    const populated = await PodcastComment.findById(comment._id)
      .populate("user", "name role")
      .lean();

    revalidatePath(`/podcasts/${id}`);

    return NextResponse.json(
      {
        success: true,
        message: "Comment updated successfully",
        comment: serializePublicPodcastComment(populated, userId),
      },
      { headers: PRIVATE_NO_STORE }
    );
  } catch (error) {
    console.error("Edit podcast comment error:", error);
    return NextResponse.json(
      { success: false, message: "Unable to update comment" },
      { status: 500, headers: PRIVATE_NO_STORE }
    );
  }
}

// DELETE /api/podcast/by-id/[id]/comments/[commentId]
// Author OR Admin only: users may delete their own comments; admins may delete any comment.
export async function DELETE(request, { params }) {
  try {
    const authResult = await verifyToken(request);
    if (authResult instanceof NextResponse) {
      return authResult;
    }

    const { id, commentId } = await params;
    const userId = authResult.userId;
    const isAdmin = authResult.role === "admin";

    if (
      !mongoose.Types.ObjectId.isValid(id) ||
      !mongoose.Types.ObjectId.isValid(commentId) ||
      !mongoose.Types.ObjectId.isValid(userId)
    ) {
      return NextResponse.json(
        { success: false, message: "Invalid podcast or comment ID" },
        { status: 400, headers: PRIVATE_NO_STORE }
      );
    }

    await dbConnect();
    await ensurePodcastEngagementIndexes();

    const rateCheck = await consumeRateLimit({
      RateLimitModel: OtpRateLimit,
      key: `pod-comment-mut:user:${userId}`,
      maxRequests: PODCAST_COMMENT_MUTATE_RATE_LIMIT.max,
      windowMs: PODCAST_COMMENT_MUTATE_RATE_LIMIT.windowMs,
    });

    if (!rateCheck.allowed) {
      return NextResponse.json(
        {
          success: false,
          message: "Too many comment actions. Please wait and try again.",
        },
        {
          status: 429,
          headers: {
            ...PRIVATE_NO_STORE,
            "Retry-After": String(rateCheck.retryAfterSeconds),
          },
        }
      );
    }

    const comment = await PodcastComment.findOne({
      _id: commentId,
      podcast: id,
    });

    if (!comment) {
      return NextResponse.json(
        { success: false, message: "Comment not found" },
        { status: 404, headers: PRIVATE_NO_STORE }
      );
    }

    const isOwner = String(comment.user) === String(userId);
    if (!isOwner && !isAdmin) {
      return NextResponse.json(
        {
          success: false,
          message: "Forbidden: you can only delete your own comments",
        },
        { status: 403, headers: PRIVATE_NO_STORE }
      );
    }

    await PodcastComment.deleteOne({ _id: comment._id });

    const commentsCount = await PodcastComment.countDocuments({ podcast: id });
    await Podcast.updateOne({ _id: id }, { $set: { commentsCount } });
    revalidatePath(`/podcasts/${id}`);

    return NextResponse.json(
      {
        success: true,
        message: "Comment deleted successfully",
        deletedId: String(commentId),
        commentsCount,
      },
      { headers: PRIVATE_NO_STORE }
    );
  } catch (error) {
    console.error("Delete podcast comment error:", error);
    return NextResponse.json(
      { success: false, message: "Unable to delete comment" },
      { status: 500, headers: PRIVATE_NO_STORE }
    );
  }
}
