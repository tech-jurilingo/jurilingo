import { NextResponse } from "next/server";
import dbConnect from "@/lib/db";
import Competition from "@/models/Competition";
import { verifyToken } from "@/middlewares/auth";
import { verifyAdmin } from "@/middlewares/verifyAdmin";
import { validateAndSanitizeEventInput } from "@/lib/eventUtils";
import mongoose from "mongoose";

// GET /api/competition/by-id/:id
export async function GET(request, { params }) {
  try {
    const { id } = await params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid event ID",
        },
        { status: 400 }
      );
    }

    await dbConnect();

    const competition = await Competition.findById(id)
      .populate("participants", "name email")
      .populate("waitlist.user", "name email");

    if (!competition) {
      return NextResponse.json(
        {
          success: false,
          message: "Event not found",
        },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      competition,
    });
  } catch (error) {
    console.error("Error fetching event by id:", error);
    return NextResponse.json(
      {
        success: false,
        message: "Server error while fetching event",
      },
      { status: 500 }
    );
  }
}

async function handleUpdate(request, { params }, { partial }) {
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

    const { id: competitionId } = await params;

    if (!mongoose.Types.ObjectId.isValid(competitionId)) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid event ID",
        },
        { status: 400 }
      );
    }

    const body = await request.json().catch(() => null);
    const { data, error } = validateAndSanitizeEventInput(body, { partial });

    if (error) {
      return NextResponse.json(
        {
          success: false,
          message: error,
        },
        { status: 400 }
      );
    }

    if (Object.keys(data).length === 0) {
      return NextResponse.json(
        {
          success: false,
          message: "No valid event fields supplied for update",
        },
        { status: 400 }
      );
    }

    await dbConnect();

    const existing = await Competition.findById(competitionId);
    if (!existing) {
      return NextResponse.json(
        {
          success: false,
          message: "Event not found",
        },
        { status: 404 }
      );
    }

    // Cross-validate date ranges against existing values when partially updating
    const effectiveStart = data.startDate ?? existing.startDate;
    const effectiveEnd = data.endDate ?? existing.endDate;
    if (effectiveStart && effectiveEnd && effectiveEnd < effectiveStart) {
      return NextResponse.json(
        {
          success: false,
          message: "Event end date cannot be earlier than start date",
        },
        { status: 400 }
      );
    }

    const effectiveRegStart = Object.prototype.hasOwnProperty.call(
      data,
      "registrationStartDate"
    )
      ? data.registrationStartDate
      : existing.registrationStartDate;
    const effectiveRegEnd = Object.prototype.hasOwnProperty.call(
      data,
      "registrationEndDate"
    )
      ? data.registrationEndDate
      : existing.registrationEndDate;
    if (
      effectiveRegStart &&
      effectiveRegEnd &&
      effectiveRegEnd < effectiveRegStart
    ) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Registration end date cannot be earlier than registration start date",
        },
        { status: 400 }
      );
    }

    // Apply only validated event fields; preserve participants, waitlist, QR, etc.
    Object.assign(existing, data);
    await existing.save();

    await existing.populate([
      { path: "participants", select: "name email" },
      { path: "waitlist.user", select: "name email" },
    ]);

    return NextResponse.json({
      success: true,
      message: "Event updated successfully",
      competition: existing,
    });
  } catch (error) {
    console.error("Error updating event:", error);
    return NextResponse.json(
      {
        success: false,
        message: "Server error while updating event",
      },
      { status: 500 }
    );
  }
}

// PUT /api/competition/by-id/:id - Admin only
export async function PUT(request, context) {
  return handleUpdate(request, context, { partial: false });
}

// PATCH /api/competition/by-id/:id - Admin only
export async function PATCH(request, context) {
  return handleUpdate(request, context, { partial: true });
}

// DELETE /api/competition/by-id/:id - Admin only
export async function DELETE(request, { params }) {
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

    await dbConnect();

    const { id: competitionId } = await params;

    // Validate if id is a valid MongoDB ObjectId
    if (!mongoose.Types.ObjectId.isValid(competitionId)) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid event ID",
        },
        { status: 400 }
      );
    }

    const competition = await Competition.findByIdAndDelete(competitionId);

    if (!competition) {
      return NextResponse.json(
        {
          success: false,
          message: "Event not found",
        },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      message: "Event deleted successfully",
    });
  } catch (error) {
    console.error("Error deleting event:", error);
    return NextResponse.json(
      {
        success: false,
        message: "Server error while deleting event",
      },
      { status: 500 }
    );
  }
}