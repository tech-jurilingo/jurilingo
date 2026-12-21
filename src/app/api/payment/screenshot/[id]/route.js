import { NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { Readable } from 'stream';
import dbConnect from '@/lib/db';
import PaymentSubmission from '@/models/PaymentSubmission';
import { verifyToken } from '@/middlewares/auth';
import {
  ALLOWED_IMAGE_MIME_TYPES,
  SCREENSHOT_BUCKET,
} from '@/lib/paymentUtils';

export const runtime = 'nodejs';

/**
 * GET /api/payment/screenshot/:id
 * Strictly private payment screenshot endpoint.
 * Accessible ONLY to:
 * - Authenticated administrators, OR
 * - The authenticated competitor who owns the payment submission.
 * Never publicly accessible or cacheable.
 */
export async function GET(request, { params }) {
  try {
    const authResult = await verifyToken(request);
    if (authResult instanceof NextResponse) {
      return authResult;
    }

    const { id } = await params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json(
        { message: 'Invalid screenshot ID' },
        { status: 400 }
      );
    }

    await dbConnect();

    const fileId = new mongoose.Types.ObjectId(id);

    // Verify ownership via PaymentSubmission record
    const submission = await PaymentSubmission.findOne({
      screenshotFileId: fileId,
    }).select('user screenshotContentType');

    if (!submission) {
      return NextResponse.json(
        { message: 'Screenshot not found' },
        { status: 404 }
      );
    }

    const isOwner = String(submission.user) === String(authResult.userId);
    const isAdmin = authResult.role === 'admin';

    if (!isAdmin && !isOwner) {
      return NextResponse.json(
        { message: 'Forbidden: You do not have permission to view this screenshot' },
        { status: 403 }
      );
    }

    const db = mongoose.connection.db;
    const bucket = new mongoose.mongo.GridFSBucket(db, {
      bucketName: SCREENSHOT_BUCKET,
    });

    const files = await bucket.find({ _id: fileId }).limit(1).toArray();
    if (!files.length) {
      return NextResponse.json(
        { message: 'Screenshot file not found' },
        { status: 404 }
      );
    }

    const file = files[0];
    const contentType =
      file.metadata?.contentType || submission.screenshotContentType;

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
        'Cache-Control': 'private, no-store, max-age=0',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    console.error('Private screenshot retrieval error:', error);
    return NextResponse.json(
      { message: 'Unable to retrieve payment screenshot' },
      { status: 500 }
    );
  }
}
