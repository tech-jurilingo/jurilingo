
import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import dbConnect from "@/lib/db";
import TeamMember from "@/models/TeamMember";
import { verifyToken } from "@/middlewares/auth";
import { verifyAdmin } from "@/middlewares/verifyAdmin";

// GET /api/team - Public (cached)
// GET /api/team?scope=admin - Admin only (uncached, fresh after mutations)
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const scope = searchParams.get("scope");

    if (scope === "admin") {
      const authResult = await verifyToken(request);
      if (authResult instanceof NextResponse) {
        return authResult;
      }

      const adminCheck = verifyAdmin(authResult);
      if (adminCheck) {
        return adminCheck;
      }
    }

    await dbConnect();

    const members = await TeamMember.find()
      .sort({
        displayOrder: 1,
        createdAt: 1,
      })
      .lean();

    return NextResponse.json(
      {
        success: true,
        members,
      },
      {
        headers: {
          "Cache-Control":
            scope === "admin"
              ? "private, no-store"
              : "public, s-maxage=300, stale-while-revalidate=600",
        },
      }
    );
  } catch (error) {
    console.error("Error fetching team members:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Failed to fetch team members.",
      },
      { status: 500 }
    );
  }
}

// POST /api/team - Admin only
export async function POST(request) {
  try {
    const authResult = await verifyToken(request);

    if (authResult instanceof NextResponse) {
      return authResult;
    }

    const adminCheck = verifyAdmin(authResult);

    if (adminCheck) {
      return adminCheck;
    }

    const body = await request.json();
    const { name, role, bio, imagePath, displayOrder } = body;

    if (!name?.trim() || !role?.trim() || !bio?.trim() || !imagePath?.trim()) {
      return NextResponse.json(
        {
          success: false,
          message: "Name, role, bio and profile image are required.",
        },
        { status: 400 }
      );
    }

    await dbConnect();

    const member = await TeamMember.create({
      name: name.trim(),
      role: role.trim(),
      bio: bio.trim(),
      imagePath: imagePath.trim(),
      displayOrder: Number.isFinite(Number(displayOrder))
        ? Number(displayOrder)
        : 0,
    });
    revalidatePath("/about/team");

    return NextResponse.json(
      {
        success: true,
        message: "Team member added successfully.",
        member,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Error adding team member:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Failed to add team member.",
      },
      { status: 500 }
    );
  }
}
