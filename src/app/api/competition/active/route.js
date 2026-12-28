import { NextResponse } from "next/server";
import dbConnect from "@/lib/db";
import Competition from "@/models/Competition";
import { toPublicEventObject } from "@/lib/paymentUtils";

// GET /api/competition/active/
// Returns active, non-expired public events (strictly strips restricted access links).
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const includeExpired = searchParams.get("includeExpired") === "true";
    const limitParam = searchParams.get("limit");
    const parsedLimit = limitParam ? parseInt(limitParam, 10) : null;
    const limit =
      parsedLimit && Number.isFinite(parsedLimit)
        ? Math.min(Math.max(parsedLimit, 1), 50)
        : null;

    await dbConnect();

    const startOfToday = new Date();
    startOfToday.setUTCHours(0, 0, 0, 0);

    const filter = { status: "active" };
    if (!includeExpired) {
      filter.endDate = { $gte: startOfToday };
    }

    let query = Competition.find(filter)
      .select("+restrictedAccessLinks")
      .sort({ startDate: 1, endDate: 1 });

    if (limit) {
      query = query.limit(limit);
    }

    const rawCompetitions = await query.lean();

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
