import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import dbConnect from "@/lib/db";
import Blog from "@/models/Blog";
import { verifyToken } from "@/middlewares/auth";
import { verifyAdmin } from "@/middlewares/verifyAdmin";
import { serializeBlogListItems } from "@/lib/blogServerData";

// POST /api/blog - Admin only
export async function POST(request) {
  try {
    // Verify authentication
    const authResult = await verifyToken(request);

    if (authResult instanceof NextResponse) {
      return authResult; // Return auth error
    }

    // Verify admin role
    const adminCheck = verifyAdmin(authResult);
    if (adminCheck) {
      return adminCheck; // Return forbidden error
    }

    const body = await request.json();
    const { title, author, content, publishDate } = body;

    if (!title || !author || !content) {
      return NextResponse.json(
        {
          success: false,
          message: "Title, author, and content are required",
        },
        { status: 400 }
      );
    }

    await dbConnect();

    const blogData = {
      title,
      author,
      content,
    };

    // Add publishDate if provided, otherwise it will use default (Date.now)
    if (publishDate) {
      blogData.publishDate = new Date(publishDate);
    }

    const blog = await Blog.create(blogData);
    revalidatePath("/");
    revalidatePath("/blogs");

    return NextResponse.json(
      {
        success: true,
        message: "Blog created successfully",
        blog,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Error creating blog:", error);
    return NextResponse.json(
      {
        success: false,
        message: "Server error while creating blog",
      },
      { status: 500 }
    );
  }
}

// GET /api/blog - Public (lean projection with server-computed excerpts, excludes comments)
export async function GET() {
  try {
    await dbConnect();

    const rawBlogs = await Blog.find()
      .select("title author content publishDate createdAt likes legacyLikesCount viewCount")
      .sort({ publishDate: -1, createdAt: -1 })
      .lean();

    const blogs = serializeBlogListItems(rawBlogs);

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
    console.error("Error fetching blogs:", error);
    return NextResponse.json(
      {
        success: false,
        message: "Server error while fetching blogs",
      },
      { status: 500 }
    );
  }
}
