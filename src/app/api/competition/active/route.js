import { NextResponse } from "next/server";
import dbConnect from "@/lib/db";
import Competition from "@/models/Competition";
import { toPublicEventObject } from "@/lib/paymentUtils";

// GET /api/competition/active/
export async function GET() {
  try {
    await dbConnect();

    const rawCompetitions = await Competition.find({
      status: "active",
    })
      .select("+restrictedAccessLinks")
      .sort({ endDate: 1 });

    const competitions = rawCompetitions.map((doc) =>
      toPublicEventObject(doc, {
        includeRestrictedForAdmin: false,
        isAdminViewer: false,
      })
    );

    return NextResponse.json({
      success: true,
      competitions,
    });
  } catch (error) {
    console.error("Error fetching active events:", error);
    return NextResponse.json(
      {
        success: false,
        message: "Server error while fetching active events",
      },
      { status: 500 }
    );
  }
}
