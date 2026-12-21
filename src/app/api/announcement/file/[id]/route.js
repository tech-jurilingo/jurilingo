
import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { Readable } from "stream";
import dbConnect from "@/lib/db";
import {
  ATTACHMENT_BUCKET,
  ATTACHMENT_TYPES,
} from "@/lib/announcementFiles";

export const runtime = "nodejs";

const ALLOWED_CONTENT_TYPES = new Set(
  Object.values(ATTACHMENT_TYPES).map((info) => info.contentType)
);

// Types the browser can safely preview inline; everything else downloads.
const INLINE_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
]);

// GET /api/announcement/file/[id] - Public (open or ?download=1)
export async function GET(request, { params }) {
  try {
    const { id } = await params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json(
        { message: "Invalid file ID" },
        { status: 400 }
      );
    }

    await dbConnect();

    const db = mongoose.connection.db;

    const fileId = new mongoose.Types.ObjectId(id);

    const bucket = new mongoose.mongo.GridFSBucket(db, {
      bucketName: ATTACHMENT_BUCKET,
    });

    const files = await bucket.find({ _id: fileId }).toArray();

    if (!files.length) {
      return NextResponse.json(
        { message: "File not found" },
        { status: 404 }
      );
    }

    const file = files[0];
    const contentType = file.metadata?.contentType;

    if (!ALLOWED_CONTENT_TYPES.has(contentType)) {
      return NextResponse.json(
        { message: "Unsupported file type" },
        { status: 415 }
      );
    }

    const { searchParams } = new URL(request.url);
    const forceDownload = searchParams.get("download") === "1";
    const disposition =
      !forceDownload && INLINE_TYPES.has(contentType) ? "inline" : "attachment";

    const originalName = String(file.metadata?.originalName || file.filename || "attachment");
    const asciiName = originalName.replace(/[^a-zA-Z0-9._ -]/g, "_");

    const downloadStream = bucket.openDownloadStream(fileId);

    return new Response(Readable.toWeb(downloadStream), {
      headers: {
        "Content-Type": contentType,
        "Content-Length": String(file.length),
        "Content-Disposition": `${disposition}; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(originalName)}`,
        // Short cache so deleted attachments stop being served promptly.
        "Cache-Control": "public, max-age=300",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    console.error("Announcement file retrieval error:", error);

    return NextResponse.json(
      { message: "Unable to retrieve file" },
      { status: 500 }
    );
  }
}
