import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import dbConnect from "@/lib/db";
import Podcast from "@/models/Podcast";
import PodcastLike from "@/models/PodcastLike";
import PodcastComment from "@/models/PodcastComment";
import PodcastView from "@/models/PodcastView";
import { verifyAdmin } from "@/middlewares/verifyAdmin";
import { verifyToken } from "@/middlewares/auth";
import mongoose from "mongoose";
import {
  extractYouTubeId,
  parsePodcastPublishDate,
  parseSpotifyPodcastUrl,
  sanitizePodcastDescription,
  toPodcastDateInputValue,
  validatePodcastCategory,
} from "@/lib/podcastUtils";

// GET /api/podcast/by-id/:id
export async function GET(request, { params }) {
  try {
    const { id } = await params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid podcast ID",
        },
        { status: 400 }
      );
    }

    await dbConnect();

    const podcast = await Podcast.findById(id).lean();

    if (!podcast) {
      return NextResponse.json(
        {
          success: false,
          message: "Podcast not found",
        },
        { status: 404 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        podcast,
      },
      {
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  } catch (error) {
    console.error("Error fetching podcast by id:", error);
    return NextResponse.json(
      {
        success: false,
        message: "Server error while fetching podcast",
      },
      { status: 500 }
    );
  }
}

async function handleUpdate(request, { params }, { partial }) {
  try {
    const authResult = await verifyToken(request);
    if (authResult instanceof NextResponse) {
      return authResult;
    }

    const adminCheck = verifyAdmin(authResult);
    if (adminCheck) {
      return adminCheck;
    }

    const { id } = await params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid podcast ID",
        },
        { status: 400 }
      );
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid request payload",
        },
        { status: 400 }
      );
    }

    await dbConnect();

    const existing = await Podcast.findById(id);
    if (!existing) {
      return NextResponse.json(
        {
          success: false,
          message: "Podcast not found",
        },
        { status: 404 }
      );
    }

    const has = (key) => Object.prototype.hasOwnProperty.call(body, key);

    if (!partial || has("title")) {
      const title = typeof body.title === "string" ? body.title.trim() : "";
      if (!title) {
        return NextResponse.json(
          { success: false, message: "Podcast title is required" },
          { status: 400 }
        );
      }
      existing.title = title;
    }

    // Preserve existing category unless explicitly provided in the update payload
    if (has("category")) {
      const checkedCategory = validatePodcastCategory(body.category);
      if (checkedCategory.error) {
        return NextResponse.json(
          { success: false, message: checkedCategory.error },
          { status: 400 }
        );
      }
      existing.category = checkedCategory.category;
    }

    // Preserve existing description unless explicitly provided (empty string intentionally clears it)
    if (has("description")) {
      const checkedDescription = sanitizePodcastDescription(body.description);
      if (checkedDescription.error) {
        return NextResponse.json(
          { success: false, message: checkedDescription.error },
          { status: 400 }
        );
      }
      existing.description = checkedDescription.description;
    }

    // Resolve next YouTube URL (preserve existing if omitted)
    let nextYoutubeUrl = existing.youtubeUrl || "";
    let nextYoutubeId = existing.youtubeId || extractYouTubeId(nextYoutubeUrl);
    if (has("youtubeUrl")) {
      const rawYt =
        typeof body.youtubeUrl === "string" ? body.youtubeUrl.trim() : "";
      if (rawYt) {
        const extracted = extractYouTubeId(rawYt);
        if (!extracted) {
          return NextResponse.json(
            { success: false, message: "Please provide a valid YouTube URL" },
            { status: 400 }
          );
        }
        nextYoutubeUrl = rawYt;
        nextYoutubeId = extracted;
      } else {
        nextYoutubeUrl = "";
        nextYoutubeId = "";
      }
    }

    // Resolve next Spotify URL (preserve existing if omitted; empty string clears it)
    let nextSpotifyUrl = existing.spotifyUrl || "";
    let nextSpotifyId = existing.spotifyId || "";
    let nextSpotifyType = existing.spotifyType || "";
    if (has("spotifyUrl")) {
      const rawSp =
        typeof body.spotifyUrl === "string" ? body.spotifyUrl.trim() : "";
      const parsedSp = parseSpotifyPodcastUrl(rawSp);
      if (parsedSp.error) {
        return NextResponse.json(
          { success: false, message: parsedSp.error },
          { status: 400 }
        );
      }
      nextSpotifyUrl = parsedSp.spotifyUrl;
      nextSpotifyId = parsedSp.spotifyId;
      nextSpotifyType = parsedSp.spotifyType;
    }

    if (!nextYoutubeId && !nextSpotifyId) {
      return NextResponse.json(
        {
          success: false,
          message:
            "At least one valid YouTube URL or Spotify episode/show URL is required",
        },
        { status: 400 }
      );
    }

    existing.youtubeUrl = nextYoutubeUrl;
    existing.youtubeId = nextYoutubeId;
    existing.spotifyUrl = nextSpotifyUrl;
    existing.spotifyId = nextSpotifyId;
    existing.spotifyType = nextSpotifyType;

    // Never overwrite existing publication date unless an explicit new date is provided.
    if (
      has("publishDate") &&
      body.publishDate !== undefined &&
      body.publishDate !== null &&
      body.publishDate !== ""
    ) {
      const parsedDate = parsePodcastPublishDate(body.publishDate);
      if (parsedDate.error) {
        return NextResponse.json(
          { success: false, message: parsedDate.error },
          { status: 400 }
        );
      }

      const currentEffectiveInput = toPodcastDateInputValue(
        existing.publishDate || existing.createdAt
      );
      const nextInput = toPodcastDateInputValue(parsedDate.date);

      if (nextInput !== currentEffectiveInput) {
        existing.publishDate = parsedDate.date;
      }
    }

    await existing.save();
    revalidatePath("/");
    revalidatePath("/podcasts");
    revalidatePath(`/podcasts/${id}`);

    return NextResponse.json({
      success: true,
      message: "Podcast updated successfully",
      podcast: existing,
    });
  } catch (error) {
    console.error("Error updating podcast:", error);
    return NextResponse.json(
      {
        success: false,
        message: "Server error while updating podcast",
      },
      { status: 500 }
    );
  }
}

export async function PUT(request, context) {
  return handleUpdate(request, context, { partial: false });
}

export async function PATCH(request, context) {
  return handleUpdate(request, context, { partial: true });
}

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

    const { id } = await params;

    // Validate if id is a valid MongoDB ObjectId
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid podcast ID",
        },
        { status: 400 }
      );
    }

    const podcast = await Podcast.findByIdAndDelete(id);

    if (!podcast) {
      return NextResponse.json(
        {
          success: false,
          message: "Podcast not found",
        },
        { status: 404 }
      );
    }

    // Clean up associated engagement documents so no orphaned likes, comments, or views remain
    await Promise.all([
      PodcastLike.deleteMany({ podcast: id }),
      PodcastComment.deleteMany({ podcast: id }),
      PodcastView.deleteMany({ podcast: id }),
    ]);

    revalidatePath("/");
    revalidatePath("/podcasts");
    revalidatePath(`/podcasts/${id}`);

    return NextResponse.json({
      success: true,
      message: "Podcast deleted successfully",
    });
  } catch (error) {
    console.error("Error deleting podcast:", error);
    return NextResponse.json(
      {
        success: false,
        message: "Server error while deleting podcast",
      },
      { status: 500 }
    );
  }
}