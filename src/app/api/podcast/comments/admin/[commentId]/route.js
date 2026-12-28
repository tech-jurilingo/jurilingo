import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import mongoose from "mongoose";
import dbConnect from "@/lib/db";
import Podcast from "@/models/Podcast";
import PodcastComment from "@/models/PodcastComment";
import { verifyToken } from "@/middlewares/auth";
import { verifyAdmin } from "@/middlewares/verifyAdmin";
import { ensurePodcastEngagementIndexes } from "@/lib/podcastEngagementIndexes";

export const runtime = "nodejs";

const PRIVATE_NO_STORE = { "Cache-Control": "private, no-store" };

// DELETE /api/podcast/comments/admin/[commentId]
// Admin only: remove any inappropriate podcast comment and sync parent counter.
export async function DELETE(request, { params }) {
  try {
    const authResult = await verifyToken(request);
    if (authResult instanceof NextResponse) {
      return authResult;
    }

    const adminCheck = verifyAdmin(authResult);
    if (adminCheck) {
      return adminCheck;
    }

    const { commentId } = await params;

    if (!mongoose.Types.ObjectId.isValid(commentId)) {
      return NextResponse.json(
        { success: false, message: "Invalid comment ID" },
        { status: 400, headers: PRIVATE_NO_STORE }
      );
    }

    await dbConnect();
    await ensurePodcastEngagementIndexes();

    const deleted = await PodcastComment.findByIdAndDelete(commentId);
    if (!deleted) {
      return NextResponse.json(
        { success: false, message: "Comment not found" },
        { status: 404, headers: PRIVATE_NO_STORE }
      );
    }

    const podcastId = deleted.podcast ? String(deleted.podcast) : "";
    let commentsCount = 0;

    if (podcastId && mongoose.Types.ObjectId.isValid(podcastId)) {
      commentsCount = await PodcastComment.countDocuments({ podcast: podcastId });
      await Podcast.updateOne({ _id: podcastId }, { $set: { commentsCount } });
      revalidatePath(`/podcasts/${podcastId}`);
    }

    return NextResponse.json(
      {
        success: true,
        message: "Comment removed successfully",
        deletedId: String(commentId),
        podcastId,
        commentsCount,
      },
      { headers: PRIVATE_NO_STORE }
    );
  } catch (error) {
    console.error("Admin delete podcast comment error:", error);
    return NextResponse.json(
      { success: false, message: "Unable to delete comment" },
      { status: 500, headers: PRIVATE_NO_STORE }
    );
  }
}
