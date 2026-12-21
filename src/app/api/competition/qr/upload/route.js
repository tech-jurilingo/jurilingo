import { NextResponse } from 'next/server';
import mongoose from 'mongoose';
import dbConnect from '@/lib/db';
import { verifyToken } from '@/middlewares/auth';
import { verifyAdmin } from '@/middlewares/verifyAdmin';
import {
  ALLOWED_IMAGE_MIME_TYPES,
  MAX_QR_SIZE,
  QR_BUCKET,
  matchesImageSignature,
} from '@/lib/paymentUtils';

export const runtime = 'nodejs';

// POST /api/competition/qr/upload - Admin only
export async function POST(request) {
  try {
    const authResult = await verifyToken(request);
    if (authResult instanceof NextResponse) {
      return authResult;
    }

    const adminCheck = verifyAdmin(authResult);
    if (adminCheck) {
      return adminCheck;
    }

    const formData = await request.formData().catch(() => null);
    const file = formData?.get('image');

    if (!file || typeof file.arrayBuffer !== 'function') {
      return NextResponse.json(
        { success: false, message: 'Please select a UPI QR code image.' },
        { status: 400 }
      );
    }

    if (!ALLOWED_IMAGE_MIME_TYPES.has(file.type)) {
      return NextResponse.json(
        {
          success: false,
          message: 'Only JPEG, PNG, and WebP images are allowed for QR codes.',
        },
        { status: 400 }
      );
    }

    if (file.size === 0 || file.size > MAX_QR_SIZE) {
      return NextResponse.json(
        {
          success: false,
          message: 'QR code image must be between 1 byte and 2 MB.',
        },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    if (!matchesImageSignature(buffer, file.type)) {
      return NextResponse.json(
        {
          success: false,
          message: 'The uploaded file content does not match its image type.',
        },
        { status: 400 }
      );
    }

    await dbConnect();
    const db = mongoose.connection.db;
    if (!db) {
      throw new Error('Database connection unavailable');
    }

    const bucket = new mongoose.mongo.GridFSBucket(db, {
      bucketName: QR_BUCKET,
    });

    const safeName = String(file.name || 'upi-qr.png')
      .slice(0, 120)
      .replace(/[^a-zA-Z0-9._-]/g, '_');

    const uploadStream = bucket.openUploadStream(`${Date.now()}-${safeName}`, {
      contentType: file.type,
      metadata: {
        uploadedBy: authResult.userId,
        purpose: 'event-upi-qr',
        contentType: file.type,
      },
    });

    await new Promise((resolve, reject) => {
      uploadStream.on('finish', resolve);
      uploadStream.on('error', reject);
      uploadStream.end(buffer);
    });

    const fileId = uploadStream.id.toString();

    return NextResponse.json(
      {
        success: true,
        message: 'UPI QR code uploaded successfully.',
        imageUrl: `/api/competition/qr/${fileId}`,
        fileId,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('Event UPI QR upload error:', error);
    return NextResponse.json(
      {
        success: false,
        message: 'Unable to upload UPI QR code image.',
      },
      { status: 500 }
    );
  }
}
