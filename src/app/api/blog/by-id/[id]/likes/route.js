
import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import mongoose from "mongoose";
import dbConnect from "@/lib/db";
import Blog from "@/models/Blog";
import { verifyToken } from "@/middlewares/auth";
import { toggleBlogLikeAtomic } from "@/lib/blogLikesServer";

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
        { success: false, message: "Invalid blog or user ID" },
        { status: 400 }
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
        likeCount: result.likesCount,
        likesCount: result.likesCount,
      },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (error) {
    console.error("Toggle blog like error:", error);

    return NextResponse.json(
      { success: false, message: "Unable to update like" },
      { status: 500 }
    );
  }
}
