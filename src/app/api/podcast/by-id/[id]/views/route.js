import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import mongoose from "mongoose";
import dbConnect from "@/lib/db";
import Podcast from "@/models/Podcast";
import PodcastView from "@/models/PodcastView";
import OtpRateLimit from "@/models/OtpRateLimit";
import { verifyToken } from "@/middlewares/auth";
import { consumeRateLimit } from "@/lib/otpService";
import { getClientIp } from "@/lib/otpUtils";
import { ensurePodcastEngagementIndexes } from "@/lib/podcastEngagementIndexes";
import {
  PODCAST_VIEWER_COOKIE_NAME,
  PODCAST_VIEW_DEDUP_WINDOW_MS,
  PODCAST_VIEW_IP_RATE_LIMIT,
  buildPodcastViewerKey,
  deriveAnonymousViewerToken,
} from "@/lib/podcastEngagementUtils";

export const runtime = "nodejs";

const PRIVATE_NO_STORE = { "Cache-Control": "private, no-store" };

// POST /api/podcast/by-id/[id]/views
// Records a deduplicated 24-hour page view using userId (authenticated) or
// httpOnly anonymous visitor ID / IP+UA digest (anonymous).
export async function POST(request, { params }) {
  try {
    const { id } = await params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json(
        { success: false, message: "Invalid podcast ID" },
        { status: 400, headers: PRIVATE_NO_STORE }
      );
    }

    await dbConnect();
    await ensurePodcastEngagementIndexes();

    const clientIp = getClientIp(request);
    const ipLimit = await consumeRateLimit({
      RateLimitModel: OtpRateLimit,
      key: `pod-view:ip:${clientIp}`,
      maxRequests: PODCAST_VIEW_IP_RATE_LIMIT.max,
      windowMs: PODCAST_VIEW_IP_RATE_LIMIT.windowMs,
    });

    if (!ipLimit.allowed) {
      return NextResponse.json(
        { success: false, message: "Too many view requests" },
        {
          status: 429,
          headers: {
            ...PRIVATE_NO_STORE,
            "Retry-After": String(ipLimit.retryAfterSeconds),
          },
        }
      );
    }

    const podcast = await Podcast.findById(id).select("viewsCount").lean();
    if (!podcast) {
      return NextResponse.json(
        { success: false, message: "Podcast not found" },
        { status: 404, headers: PRIVATE_NO_STORE }
      );
    }

    // Identify viewer: prefer authenticated userId; fall back to httpOnly visitor cookie / IP+UA
    let userId = null;
    const authResult = await verifyToken(request);
    if (!(authResult instanceof NextResponse)) {
      userId = authResult.userId;
    }

    const userAgent = request.headers.get("user-agent") || "";
    const existingCookie =
      request.cookies.get(PODCAST_VIEWER_COOKIE_NAME)?.value || "";
    const hasValidCookie = /^[a-zA-Z0-9_-]{16,64}$/.test(existingCookie);

    let mintedVisitorId = "";
    let effectiveVisitorId = hasValidCookie ? existingCookie : "";
    if (!userId && !effectiveVisitorId) {
      mintedVisitorId = deriveAnonymousViewerToken({
        ip: clientIp,
        userAgent,
      });
      effectiveVisitorId = mintedVisitorId;
    }

    const viewerKey = buildPodcastViewerKey({
      userId,
      visitorId: effectiveVisitorId,
      ip: clientIp,
      userAgent,
    });

    const expiresAt = new Date(Date.now() + PODCAST_VIEW_DEDUP_WINDOW_MS);
    let viewsCount = Math.max(0, Number(podcast.viewsCount) || 0);
    let deduplicated = false;

    try {
      await PodcastView.create({
        podcast: id,
        viewerKey,
        expiresAt,
      });

      const updated = await Podcast.findByIdAndUpdate(
        id,
        { $inc: { viewsCount: 1 } },
        { new: true }
      )
        .select("viewsCount")
        .lean();

      if (updated) {
        viewsCount = Math.max(0, Number(updated.viewsCount) || 0);
      }

      revalidatePath("/podcasts");
      revalidatePath(`/podcasts/${id}`);
    } catch (err) {
      if (err?.code === 11000) {
        // Already recorded within the 24-hour window (or concurrent duplicate hit unique index)
        deduplicated = true;
      } else {
        throw err;
      }
    }

    const response = NextResponse.json(
      {
        success: true,
        viewsCount,
        deduplicated,
      },
      { headers: PRIVATE_NO_STORE }
    );

    if (mintedVisitorId) {
      response.cookies.set(PODCAST_VIEWER_COOKIE_NAME, mintedVisitorId, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        maxAge: 60 * 60 * 24 * 30,
        path: "/",
      });
    }

    return response;
  } catch (error) {
    console.error("Record podcast view error:", error);
    return NextResponse.json(
      { success: false, message: "Unable to record podcast view" },
      { status: 500, headers: PRIVATE_NO_STORE }
    );
  }
}
