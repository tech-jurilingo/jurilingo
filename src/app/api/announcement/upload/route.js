
import { NextResponse } from "next/server";
import mongoose from "mongoose";
import dbConnect from "@/lib/db";
import { verifyToken } from "@/middlewares/auth";
import { verifyAdmin } from "@/middlewares/verifyAdmin";
import {
  ATTACHMENT_BUCKET,
  ATTACHMENT_TYPES,
  MAX_ATTACHMENT_SIZE,
  getExtension,
  matchesSignature,
} from "@/lib/announcementFiles";

export const runtime = "nodejs";

const MAX_FILE_SIZE = 2 * 1024 * 1024;

const ALLOWED_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
];

export async function POST(request) {
  try {
    // 1. Verify authentication
    const authResult = await verifyToken(request);

    if (authResult instanceof NextResponse) {
      return authResult;
    }

    // 2. Verify admin access
    const adminCheck = verifyAdmin(authResult);

    if (adminCheck) {
      return adminCheck;
    }

    // 3. Connect to MongoDB
    await dbConnect();

    const db = mongoose.connection.db;

    if (!db) {
      throw new Error("MongoDB database connection unavailable");
    }

    // 4. Read uploaded image
    const formData = await request.formData();

    // 4a. Supporting attachment upload (form field "file")
    const attachment = formData.get("file");

    if (attachment) {
      return uploadAttachment(db, attachment, authResult.userId);
    }

    const file = formData.get("image");

    if (!file || typeof file.arrayBuffer !== "function") {
      return NextResponse.json(
        { success: false, message: "Please select an image." },
        { status: 400 }
      );
    }

    // 5. Validate image format
    if (!ALLOWED_TYPES.includes(file.type)) {
      return NextResponse.json(
        {
          success: false,
          message: "Only JPEG, PNG and WebP images are allowed.",
        },
        { status: 400 }
      );
    }

    // 6. Validate image size
    if (file.size === 0 || file.size > MAX_FILE_SIZE) {
      return NextResponse.json(
        {
          success: false,
          message: "Image must be between 1 byte and 2 MB.",
        },
        { status: 400 }
      );
    }

    // 7. Prepare GridFS storage
    const bucket = new mongoose.mongo.GridFSBucket(db, {
      bucketName: "announcementImages",
    });

    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");

    const buffer = Buffer.from(await file.arrayBuffer());

    // 8. Upload image to MongoDB GridFS
    const uploadStream = bucket.openUploadStream(
      `${Date.now()}-${safeName}`,
      {
        contentType: file.type,
        metadata: {
          uploadedBy: authResult.userId,
          purpose: "announcement-banner",
          contentType: file.type,
        },
      }
    );

    await new Promise((resolve, reject) => {
      uploadStream.on("finish", resolve);
      uploadStream.on("error", reject);
      uploadStream.end(buffer);
    });

    // 9. Generate image URL
    const imageUrl = `/api/announcement/image/${uploadStream.id.toString()}`;

    return NextResponse.json(
      {
        success: true,
        message: "Image uploaded successfully.",
        imageUrl,
        fileId: uploadStream.id.toString(),
      },
      { status: 201 }
    );

  } catch (error) {
    console.error("Announcement image upload error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Unable to upload announcement image.",
      },
      { status: 500 }
    );
  }
}

// Stores a supporting attachment (PDF, Office documents, images) in GridFS.
async function uploadAttachment(db, file, userId) {
  if (typeof file.arrayBuffer !== "function") {
    return NextResponse.json(
      { success: false, message: "Please select a file." },
      { status: 400 }
    );
  }

  const extension = getExtension(file.name);
  const typeInfo = ATTACHMENT_TYPES[extension];

  if (!typeInfo) {
    return NextResponse.json(
      {
        success: false,
        message:
          "Unsupported file type. Allowed: PDF, DOC, DOCX, PPT, PPTX, XLS, XLSX, JPEG, PNG and WebP.",
      },
      { status: 400 }
    );
  }

  if (file.size === 0 || file.size > MAX_ATTACHMENT_SIZE) {
    return NextResponse.json(
      {
        success: false,
        message: "Attachment must be between 1 byte and 4 MB.",
      },
      { status: 400 }
    );
  }

  const buffer = Buffer.from(await file.arrayBuffer());

  if (!matchesSignature(buffer, typeInfo.magic)) {
    return NextResponse.json(
      {
        success: false,
        message: "The file content does not match its file type.",
      },
      { status: 400 }
    );
  }

  const bucket = new mongoose.mongo.GridFSBucket(db, {
    bucketName: ATTACHMENT_BUCKET,
  });

  const originalName = String(file.name).slice(0, 200);
  const safeName = originalName.replace(/[^a-zA-Z0-9._-]/g, "_");

  const uploadStream = bucket.openUploadStream(`${Date.now()}-${safeName}`, {
    contentType: typeInfo.contentType,
    metadata: {
      uploadedBy: userId,
      purpose: "announcement-attachment",
      contentType: typeInfo.contentType,
      originalName,
    },
  });

  await new Promise((resolve, reject) => {
    uploadStream.on("finish", resolve);
    uploadStream.on("error", reject);
    uploadStream.end(buffer);
  });

  const fileId = uploadStream.id.toString();

  return NextResponse.json(
    {
      success: true,
      message: "File uploaded successfully.",
      fileUrl: `/api/announcement/file/${fileId}`,
      fileId,
      name: originalName,
      fileType: typeInfo.label,
      size: file.size,
    },
    { status: 201 }
  );
}
