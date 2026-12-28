import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import dbConnect from "@/lib/db";
import Podcast from "@/models/Podcast";
import { verifyToken } from "@/middlewares/auth";
import { verifyAdmin } from "@/middlewares/verifyAdmin";
import {
  buildPodcastExcerpt,
  buildPodcastSortPipeline,
  extractYouTubeId,
  getTodayUtcDate,
  normalizePodcastSort,
  parsePodcastPublishDate,
  parseSpotifyPodcastUrl,
  sanitizePodcastDescription,
  sanitizePodcastSearchQuery,
  validatePodcastCategory,
} from "@/lib/podcastUtils";

// POST /api/podcast - Admin only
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
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json(
        { success: false, message: "Invalid request payload" },
        { status: 400 }
      );
    }

    const title = typeof body.title === "string" ? body.title.trim() : "";
    const youtubeUrl =
      typeof body.youtubeUrl === "string" ? body.youtubeUrl.trim() : "";
    const rawSpotifyUrl =
      typeof body.spotifyUrl === "string" ? body.spotifyUrl.trim() : "";

    if (!title) {
      return NextResponse.json(
        {
          success: false,
          message: "Podcast title is required",
        },
        { status: 400 }
      );
    }

    let youtubeId = "";
    if (youtubeUrl) {
      youtubeId = extractYouTubeId(youtubeUrl);
      if (!youtubeId) {
        return NextResponse.json(
          {
            success: false,
            message: "Please provide a valid YouTube URL",
          },
          { status: 400 }
        );
      }
    }

    const parsedSpotify = parseSpotifyPodcastUrl(rawSpotifyUrl);
    if (parsedSpotify.error) {
      return NextResponse.json(
        {
          success: false,
          message: parsedSpotify.error,
        },
        { status: 400 }
      );
    }

    if (!youtubeId && !parsedSpotify.spotifyId) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Please provide at least one valid YouTube URL or Spotify episode/show URL",
        },
        { status: 400 }
      );
    }

    const checkedCategory = validatePodcastCategory(body.category);
    if (checkedCategory.error) {
      return NextResponse.json(
        {
          success: false,
          message: checkedCategory.error,
        },
        { status: 400 }
      );
    }

    const checkedDescription = sanitizePodcastDescription(body.description);
    if (checkedDescription.error) {
      return NextResponse.json(
        {
          success: false,
          message: checkedDescription.error,
        },
        { status: 400 }
      );
    }

    const parsedDate = parsePodcastPublishDate(body.publishDate);
    if (parsedDate.error) {
      return NextResponse.json(
        {
          success: false,
          message: parsedDate.error,
        },
        { status: 400 }
      );
    }

    const publishDate = parsedDate.date || getTodayUtcDate();

    await dbConnect();

    const podcast = await Podcast.create({
      title,
      category: checkedCategory.category,
      description: checkedDescription.description,
      youtubeUrl,
      youtubeId,
      spotifyUrl: parsedSpotify.spotifyUrl,
      spotifyId: parsedSpotify.spotifyId,
      spotifyType: parsedSpotify.spotifyType,
      publishDate,
    });
    revalidatePath("/");
    revalidatePath("/podcasts");

    return NextResponse.json(
      {
        success: true,
        message: "Podcast created successfully",
        podcast,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Error creating podcast:", error);

    if (error.name === "ValidationError") {
      return NextResponse.json(
        {
          success: false,
          message: error.message || "Invalid podcast data",
        },
        { status: 400 }
      );
    }

    return NextResponse.json(
      {
        success: false,
        message: "Server error while creating podcast",
      },
      { status: 500 }
    );
  }
}

// GET /api/podcast
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const limitParam = searchParams.get("limit");
    const parsedLimit = limitParam ? parseInt(limitParam, 10) : null;
    const limit =
      parsedLimit && Number.isFinite(parsedLimit)
        ? Math.min(Math.max(parsedLimit, 1), 100)
        : null;

    const rawCategory = searchParams.get("category") || "";
    const categoryParam =
      rawCategory.trim().toLowerCase() === "all" ? "" : rawCategory;
    const checkedCategory = validatePodcastCategory(categoryParam);
    if (checkedCategory.error) {
      return NextResponse.json(
        {
          success: false,
          message: checkedCategory.error,
        },
        { status: 400 }
      );
    }

    const q = sanitizePodcastSearchQuery(searchParams.get("q") || "");
    const sort = normalizePodcastSort(searchParams.get("sort") || "latest");

    await dbConnect();

    const rawPodcasts = await Podcast.aggregate(
      buildPodcastSortPipeline({
        category: checkedCategory.category,
        q,
        sort,
        limit,
        includeDescription: true,
      })
    );

    // Return compact plain-text excerpt on listing responses (never send full rich-text HTML)
    const podcasts = rawPodcasts.map((pod) => {
      const excerpt = buildPodcastExcerpt(pod.description || "");
      const { description: _omitted, ...rest } = pod;
      void _omitted;
      return {
        ...rest,
        excerpt,
      };
    });

    return NextResponse.json(
      {
        success: true,
        podcasts,
      },
      {
        headers: {
          "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300",
        },
      }
    );
  } catch (error) {
    console.error("Error fetching podcasts:", error);
    return NextResponse.json(
      {
        success: false,
        message: "Server error while fetching podcasts",
      },
      { status: 500 }
    );
  }
}