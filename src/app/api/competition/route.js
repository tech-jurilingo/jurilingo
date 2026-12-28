import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import dbConnect from "@/lib/db";
import Competition from "@/models/Competition";
import { verifyToken } from "@/middlewares/auth";
import { verifyAdmin } from "@/middlewares/verifyAdmin";
import { validateAndSanitizeEventInput } from "@/lib/eventUtils";
import { toPublicEventObject } from "@/lib/paymentUtils";

// POST /api/competition - Admin only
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

    const body = await request.json().catch(() => null);
    const { data, error } = validateAndSanitizeEventInput(body);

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

    const competition = await Competition.create({
      ...data,
      status: data.status || "active",
      participants: [],
    });
    revalidatePath("/");
    revalidatePath("/events");
    revalidatePath("/competitions");

    return NextResponse.json(
      {
        success: true,
        message: "Event created successfully",
        competition: toPublicEventObject(competition, {
          includeRestrictedForAdmin: true,
          isAdminViewer: true,
          viewerUserId: authResult.userId,
        }),
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Error creating event:", error);
    return NextResponse.json(
      {
        success: false,
        message: "Server error while creating event",
      },
      { status: 500 }
    );
  }
}

export async function GET() {
  try {
    await dbConnect();

    // Select restrictedAccessLinks ONLY internally to compute hasRestrictedLinks boolean,
    // then strip every URL via toPublicEventObject before returning.
    const rawCompetitions = await Competition.find({
      status: { $in: ["active", "inactive"] },
    })
      .select("+restrictedAccessLinks")
      .sort({ endDate: 1 })
      .lean();

    const competitions = rawCompetitions.map((doc) =>
      toPublicEventObject(doc, {
        includeRestrictedForAdmin: false,
        isAdminViewer: false,
      })
    );

    return NextResponse.json(
      {
        success: true,
        competitions,
      },
      {
        headers: {
          "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300",
        },
      }
    );
  } catch (error) {
    console.error("Error fetching events by status:", error);
    return NextResponse.json(
      {
        success: false,
        message: "Server error while fetching events",
      },
      { status: 500 }
    );
  }
}
