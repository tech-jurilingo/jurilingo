
import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import dbConnect from "@/lib/db";
import Announcement from "@/models/Announcement";
import { verifyToken } from "@/middlewares/auth";
import { verifyAdmin } from "@/middlewares/verifyAdmin";
import { sanitizeAnnouncementInput } from "@/lib/announcementFiles";

// Public visibility rule: legacy documents without a status are published.
const PUBLIC_FILTER = { status: { $nin: ["draft", "unpublished"] } };

// POST /api/announcement - Admin only
export async function POST(request) {
  try {
    // Verify authentication
    const authResult = await verifyToken(request);

    if (authResult instanceof NextResponse) {
      return authResult;
    }

    // Verify admin role
    const adminCheck = verifyAdmin(authResult);

    if (adminCheck) {
      return adminCheck;
    }

    const body = await request.json().catch(() => null);

    const { data, error } = sanitizeAnnouncementInput(body);

    if (error) {
      return NextResponse.json(
        {
          success: false,
          message: error,
        },
        { status: 400 }
      );
    }

    await dbConnect();

    const announcement = await Announcement.create({
      ...data,
      updatedAt: new Date(),
    });
    revalidatePath("/");
    revalidatePath("/announcements");

    return NextResponse.json(
      {
        success: true,
        message: "Announcement created successfully",
        announcement,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Error creating announcement:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Server error while creating announcement",
      },
      { status: 500 }
    );
  }
}

// GET /api/announcement - Public (published only)
// GET /api/announcement?scope=admin - Admin only (all statuses)
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const limitParam = searchParams.get("limit");
    const scope = searchParams.get("scope");

    let filter = PUBLIC_FILTER;

    if (scope === "admin") {
      const authResult = await verifyToken(request);

      if (authResult instanceof NextResponse) {
        return authResult;
      }

      const adminCheck = verifyAdmin(authResult);

      if (adminCheck) {
        return adminCheck;
      }

      filter = {};
    }

    await dbConnect();

    let query = Announcement.find(filter).sort({
      isFeatured: -1,
      createdAt: -1,
    });

    if (limitParam !== "all") {
      const limit = parseInt(limitParam, 10) || 10;
      query = query.limit(Math.min(Math.max(limit, 1), 100));
    }

    const announcements = await query.lean();

    return NextResponse.json(
      {
        success: true,
        announcements,
      },
      {
        // Strictly never cache admin responses publicly
        headers: {
          "Cache-Control":
            scope === "admin"
              ? "private, no-store"
              : "public, s-maxage=60, stale-while-revalidate=300",
        },
      }
    );
  } catch (error) {
    console.error("Error fetching announcements:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Server error while fetching announcements",
      },
      { status: 500 }
    );
  }
}
