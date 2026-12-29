
import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import mongoose from "mongoose";
import dbConnect from "@/lib/db";
import Blog from "@/models/Blog";
import { verifyToken } from "@/middlewares/auth";
import { toggleBlogLikeAtomic } from "@/lib/blogLikesServer";

// POST /api/blog/by-id/[id]/like
// Registered users can like or unlike a blog.
export async function POST(request, { params }) {
  try {
    const authResult = await verifyToken(request);

    if (authResult instanceof NextResponse) {
      return authResult;
    }

    const { id } = await params;
    const userId = authResult.userId;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json(
        { success: false, message: "Invalid blog ID" },
        { status: 400 }
      );
    }

    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return NextResponse.json(
        { success: false, message: "Invalid user ID" },
        { status: 401 }
      );
    }

    await dbConnect();

    const result = await toggleBlogLikeAtomic(Blog, id, userId);

    if (!result.found) {
      return NextResponse.json(
        { success: false, message: "Blog not found" },
        { status: 404 }
      );
    }

    revalidatePath("/");
    revalidatePath("/blogs");
    revalidatePath(`/blogs/view/${id}`);

    return NextResponse.json(
      {
        success: true,
        liked: result.liked,
        likes: result.likes,
        legacyLikesCount: result.legacyLikesCount,
        likesCount: result.likesCount,
        likeCount: result.likesCount,
        message: result.liked
          ? "Blog liked successfully"
          : "Blog unliked successfully",
      },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (error) {
    console.error("Blog like error:", error);

    return NextResponse.json(
      { success: false, message: "Server error while updating like" },
      { status: 500 }
    );
  }
}
