import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import mongoose from "mongoose";
import dbConnect from "@/lib/db";
import Podcast from "@/models/Podcast";
import PodcastLike from "@/models/PodcastLike";
import OtpRateLimit from "@/models/OtpRateLimit";
import { verifyToken } from "@/middlewares/auth";
import { consumeRateLimit } from "@/lib/otpService";
import { ensurePodcastEngagementIndexes } from "@/lib/podcastEngagementIndexes";
import { PODCAST_LIKE_RATE_LIMIT } from "@/lib/podcastEngagementUtils";

export const runtime = "nodejs";

const PRIVATE_NO_STORE = { "Cache-Control": "private, no-store" };

// GET /api/podcast/by-id/[id]/likes
// Returns total like count and whether the current authenticated user has liked the episode.
export async function GET(request, { params }) {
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

    const podcast = await Podcast.findById(id).select("likesCount").lean();
    if (!podcast) {
      return NextResponse.json(
        { success: false, message: "Podcast not found" },
        { status: 404, headers: PRIVATE_NO_STORE }
      );
    }

    let liked = false;
    const authResult = await verifyToken(request);
    if (
      !(authResult instanceof NextResponse) &&
      mongoose.Types.ObjectId.isValid(authResult.userId)
    ) {
      const existing = await PodcastLike.exists({
        podcast: id,
        user: authResult.userId,
      });
      liked = Boolean(existing);
    }

    return NextResponse.json(
      {
        success: true,
        liked,
        likesCount: Math.max(0, Number(podcast.likesCount) || 0),
      },
      { headers: PRIVATE_NO_STORE }
    );
  } catch (error) {
    console.error("Get podcast likes error:", error);
    return NextResponse.json(
      { success: false, message: "Unable to load podcast likes" },
      { status: 500, headers: PRIVATE_NO_STORE }
    );
  }
}

// POST /api/podcast/by-id/[id]/likes
// Authenticated users only: atomically toggle like/unlike with unique-constraint protection.
export async function POST(request, { params }) {
  try {
    const authResult = await verifyToken(request);
    if (authResult instanceof NextResponse) {
      return authResult;
    }

    const { id } = await params;
    const userId = authResult.userId;

    if (
      !mongoose.Types.ObjectId.isValid(id) ||
      !mongoose.Types.ObjectId.isValid(userId)
    ) {
      return NextResponse.json(
        { success: false, message: "Invalid podcast or user ID" },
        { status: 400, headers: PRIVATE_NO_STORE }
      );
    }

    await dbConnect();
    await ensurePodcastEngagementIndexes();

    const rateCheck = await consumeRateLimit({
      RateLimitModel: OtpRateLimit,
      key: `pod-like:user:${userId}`,
      maxRequests: PODCAST_LIKE_RATE_LIMIT.max,
      windowMs: PODCAST_LIKE_RATE_LIMIT.windowMs,
    });

    if (!rateCheck.allowed) {
      return NextResponse.json(
        {
          success: false,
          message: "Too many like actions. Please wait a moment and try again.",
        },
        {
          status: 429,
          headers: {
            ...PRIVATE_NO_STORE,
            "Retry-After": String(rateCheck.retryAfterSeconds),
          },
        }
      );
    }

    const podcastExists = await Podcast.exists({ _id: id });
    if (!podcastExists) {
      return NextResponse.json(
        { success: false, message: "Podcast not found" },
        { status: 404, headers: PRIVATE_NO_STORE }
      );
    }

    // Atomic toggle: delete if present, otherwise insert with unique index guarding concurrency
    const deleted = await PodcastLike.findOneAndDelete({
      podcast: id,
      user: userId,
    });

    let liked;
    if (deleted) {
      liked = false;
    } else {
      try {
        await PodcastLike.create({ podcast: id, user: userId });
        liked = true;
      } catch (err) {
        if (err?.code === 11000) {
          // Concurrent duplicate like request hit unique (podcast, user) index
          liked = true;
        } else {
          throw err;
        }
      }
    }

    // Sync exact count from PodcastLike to prevent any counter drift under concurrency
    const likesCount = await PodcastLike.countDocuments({ podcast: id });
    await Podcast.updateOne({ _id: id }, { $set: { likesCount } });

    revalidatePath("/podcasts");
    revalidatePath(`/podcasts/${id}`);

    return NextResponse.json(
      {
        success: true,
        liked,
        likesCount,
      },
      { headers: PRIVATE_NO_STORE }
    );
  } catch (error) {
    console.error("Toggle podcast like error:", error);
    return NextResponse.json(
      { success: false, message: "Unable to update like" },
      { status: 500, headers: PRIVATE_NO_STORE }
    );
  }
}
