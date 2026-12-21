import { NextResponse } from "next/server";
import dbConnect from "@/lib/db";
import Competition from "@/models/Competition";
import { verifyToken } from "@/middlewares/auth";
import { verifyAdmin } from "@/middlewares/verifyAdmin";
import { validateAndSanitizeEventInput } from "@/lib/eventUtils";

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

    return NextResponse.json(
      {
        success: true,
        message: "Event created successfully",
        competition,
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

    const competitions = await Competition.find({
      status: { $in: ["active", "inactive"] },
    }).sort({ endDate: 1 });

    return NextResponse.json({
      success: true,
      competitions,
    });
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