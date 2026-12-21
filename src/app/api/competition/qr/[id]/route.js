import { NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { Readable } from 'stream';
import dbConnect from '@/lib/db';
import { ALLOWED_IMAGE_MIME_TYPES, QR_BUCKET } from '@/lib/paymentUtils';

export const runtime = 'nodejs';

// GET /api/competition/qr/:id - Serves uploaded event UPI QR code image
export async function GET(request, { params }) {
  try {
    const { id } = await params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ message: 'Invalid QR image ID' }, { status: 400 });
    }

    await dbConnect();
    const db = mongoose.connection.db;
    const fileId = new mongoose.Types.ObjectId(id);

    const bucket = new mongoose.mongo.GridFSBucket(db, {
      bucketName: QR_BUCKET,
    });

    const files = await bucket.find({ _id: fileId }).limit(1).toArray();
    if (!files.length) {
      return NextResponse.json({ message: 'QR image not found' }, { status: 404 });
    }

    const file = files[0];
    const contentType = file.metadata?.contentType;

    if (!ALLOWED_IMAGE_MIME_TYPES.has(contentType)) {
      return NextResponse.json(
        { message: 'Unsupported image type' },
        { status: 415 }
      );
    }

    const downloadStream = bucket.openDownloadStream(fileId);

    return new Response(Readable.toWeb(downloadStream), {
      headers: {
        'Content-Type': contentType,
        'Content-Length': String(file.length),
        'Cache-Control': 'public, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    console.error('Event UPI QR retrieval error:', error);
    return NextResponse.json(
      { message: 'Unable to retrieve QR image' },
      { status: 500 }
    );
  }
}
