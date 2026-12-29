import { NextResponse } from "next/server";
import dbConnect from "@/lib/db";
import Blog from "@/models/Blog";
import { extractPlainText } from "@/lib/eventUtils";
import { normalizeBlogLikes } from "@/lib/blogLikes";

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const parsedLimit = parseInt(searchParams.get("limit") || "3", 10);
    const limit = Number.isFinite(parsedLimit)
      ? Math.min(Math.max(parsedLimit, 1), 12)
      : 3;

    await dbConnect();

    const rawBlogs = await Blog.find()
      .select("title author content publishDate createdAt likes legacyLikesCount viewCount")
      .sort({ publishDate: -1, createdAt: -1 })
      .limit(limit)
      .lean();

    const blogs = rawBlogs.map((blog) => {
      const plain = extractPlainText(blog.content || "");
      const excerpt =
        plain.length > 150 ? `${plain.slice(0, 150).trimEnd()}...` : plain;
      const { likesCount } = normalizeBlogLikes(blog);

      return {
        _id: String(blog._id),
        title: blog.title,
        author: blog.author,
        publishDate: blog.publishDate || blog.createdAt,
        excerpt,
        likesCount,
        viewCount: blog.viewCount || 0,
      };
    });

    return NextResponse.json(
      {
        success: true,
        blogs,
      },
      {
        headers: {
          "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300",
        },
      }
    );
  } catch (error) {
    console.error("Error fetching recent blogs:", error);
    return NextResponse.json(
      {
        success: false,
        message: "Server error while fetching recent blogs",
      },
      { status: 500 }
    );
  }
}
