import { NextResponse } from "next/server";
import dbConnect from "@/lib/db";
import Competition from "@/models/Competition";
import { verifyToken } from "@/middlewares/auth";
import { verifyCompetitor } from "@/middlewares/verifyCompetitor";
import { resolveEventIsPaid, toPublicEventObject } from "@/lib/paymentUtils";

// POST /api/competition/by-id/:competitionId/register - Competitor only
export async function POST(request, { params }) {
  try {
    // Verify authentication
    const authResult = await verifyToken(request);

    if (authResult instanceof NextResponse) {
      return authResult; // Return auth error
    }

    // Verify competitor role
    const competitorCheck = verifyCompetitor(authResult);
    if (competitorCheck) {
      return competitorCheck; // Return forbidden error
    }

    const { id: competitionId } = await params;
    const body = await request.json().catch(() => ({}));
    const userId = authResult.userId;

    if (body?.userId && String(body.userId) !== String(authResult.userId)) {
      return NextResponse.json(
        {
          success: false,
          message: "Forbidden: cannot register another user",
        },
        { status: 403 }
      );
    }

    await dbConnect();

    // Find event
    const competition = await Competition.findById(competitionId).select(
      "+restrictedAccessLinks"
    );

    if (!competition) {
      return NextResponse.json(
        {
          success: false,
          message: "Event not found",
        },
        { status: 404 }
      );
    }

    // Check if registration is open
    if (!competition.registrationOpen) {
      return NextResponse.json(
        {
          success: false,
          message: "Registration is closed for this event",
        },
        { status: 400 }
      );
    }

    // Check if user already in participants
    const isAlreadyParticipant = competition.participants.some(
      (id) => id.toString() === String(userId)
    );

    if (isAlreadyParticipant) {
      return NextResponse.json(
        {
          success: false,
          message: "User already registered for this event",
        },
        { status: 400 }
      );
    }

    // Check if user already in waitlist
    const isInWaitlist = competition.waitlist.some(
      (item) => item.user.toString() === String(userId)
    );

    if (isInWaitlist) {
      return NextResponse.json(
        {
          success: false,
          message: "User already in waitlist for this event",
        },
        { status: 400 }
      );
    }

    // Add user to waitlist
    competition.waitlist.push({
      user: userId,
      appliedAt: new Date(),
      status: "pending",
    });

    await competition.save();

    const createdEntry = competition.waitlist[competition.waitlist.length - 1];
    const isPaid = resolveEventIsPaid(competition);

    return NextResponse.json({
      success: true,
      message: isPaid
        ? "Registration recorded. Please complete the UPI payment and submit your UTR and screenshot below."
        : "Application submitted successfully. Waiting for admin approval.",
      registrationId: createdEntry ? String(createdEntry._id) : null,
      competition: toPublicEventObject(competition, {
        includeRestrictedForAdmin: false,
        isAdminViewer: false,
        viewerUserId: userId,
      }),
    });
  } catch (error) {
    console.error("Error registering user:", error);
    return NextResponse.json(
      {
        success: false,
        message: "Server error during registration",
      },
      { status: 500 }
    );
  }
}
