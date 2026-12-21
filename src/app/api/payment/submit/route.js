import { NextResponse } from 'next/server';
import mongoose from 'mongoose';
import dbConnect from '@/lib/db';
import Competition from '@/models/Competition';
import PaymentSubmission from '@/models/PaymentSubmission';
import { verifyToken } from '@/middlewares/auth';
import { verifyCompetitor } from '@/middlewares/verifyCompetitor';
import {
  ALLOWED_IMAGE_MIME_TYPES,
  MAX_SCREENSHOT_SIZE,
  PENDING_VERIFICATION_NOTICE,
  SCREENSHOT_BUCKET,
  matchesImageSignature,
  resolveEventIsPaid,
  validateUtrNumber,
} from '@/lib/paymentUtils';

export const runtime = 'nodejs';

/**
 * POST /api/payment/submit - Competitor only
 * Accepts multipart/form-data:
 * - eventId (required)
 * - utrNumber (required)
 * - transactionDate (optional YYYY-MM-DD)
 * - screenshot (required JPEG/PNG/WebP image up to 4 MB)
 *
 * Security guarantees:
 * - Competitor identity always derived from authResult.userId.
 * - Amount always derived from the event's registrationFee (never trusted from client).
 * - Status always initialized to 'Pending Verification' (never trusted from client).
 * - Prevents duplicate UTR across registrations and multiple active submissions per registration.
 * - Stores payment screenshot in private MongoDB GridFS bucket.
 */
export async function POST(request) {
  let uploadedFileId = null;
  let bucket = null;

  try {
    // 1. Authenticate competitor
    const authResult = await verifyToken(request);
    if (authResult instanceof NextResponse) {
      return authResult;
    }

    const competitorCheck = verifyCompetitor(authResult);
    if (competitorCheck) {
      return competitorCheck;
    }

    const formData = await request.formData().catch(() => null);
    if (!formData) {
      return NextResponse.json(
        { success: false, message: 'Invalid payment submission form data.' },
        { status: 400 }
      );
    }

    const eventId = String(formData.get('eventId') || '').trim();
    const rawUtr = String(formData.get('utrNumber') || '');
    const rawTxnDate = String(formData.get('transactionDate') || '').trim();
    const screenshot = formData.get('screenshot');

    if (!mongoose.Types.ObjectId.isValid(eventId)) {
      return NextResponse.json(
        { success: false, message: 'Invalid event ID.' },
        { status: 400 }
      );
    }

    // 2. Validate UTR format
    const utrResult = validateUtrNumber(rawUtr);
    if (!utrResult.valid) {
      return NextResponse.json(
        { success: false, message: utrResult.error },
        { status: 400 }
      );
    }
    const utrNumber = utrResult.value;

    // 3. Validate optional transaction date
    let transactionDate = null;
    if (rawTxnDate) {
      const parsed = new Date(rawTxnDate);
      if (Number.isNaN(parsed.getTime())) {
        return NextResponse.json(
          { success: false, message: 'Invalid transaction date.' },
          { status: 400 }
        );
      }
      // Reject absurd future dates (> 2 days ahead)
      const maxFuture = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
      if (parsed > maxFuture) {
        return NextResponse.json(
          { success: false, message: 'Transaction date cannot be in the future.' },
          { status: 400 }
        );
      }
      transactionDate = parsed;
    }

    // 4. Validate payment screenshot file
    if (!screenshot || typeof screenshot.arrayBuffer !== 'function') {
      return NextResponse.json(
        { success: false, message: 'Payment screenshot image is required.' },
        { status: 400 }
      );
    }

    if (!ALLOWED_IMAGE_MIME_TYPES.has(screenshot.type)) {
      return NextResponse.json(
        {
          success: false,
          message: 'Payment screenshot must be a JPEG, PNG, or WebP image.',
        },
        { status: 400 }
      );
    }

    if (screenshot.size === 0 || screenshot.size > MAX_SCREENSHOT_SIZE) {
      return NextResponse.json(
        {
          success: false,
          message: 'Payment screenshot must be between 1 byte and 4 MB.',
        },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await screenshot.arrayBuffer());
    if (!matchesImageSignature(buffer, screenshot.type)) {
      return NextResponse.json(
        {
          success: false,
          message:
            'The uploaded screenshot content does not match its declared image type.',
        },
        { status: 400 }
      );
    }

    await dbConnect();
    const db = mongoose.connection.db;
    if (!db) {
      throw new Error('Database connection unavailable');
    }

    // 5. Verify event exists and is paid
    const event = await Competition.findById(eventId);
    if (!event) {
      return NextResponse.json(
        { success: false, message: 'Event not found.' },
        { status: 404 }
      );
    }

    if (!resolveEventIsPaid(event)) {
      return NextResponse.json(
        {
          success: false,
          message: 'This is a free event and does not require payment submission.',
        },
        { status: 400 }
      );
    }

    const userId = String(authResult.userId);

    // 6. Confirm competitor has registered for this event
    const isAlreadyParticipant = (event.participants || []).some(
      (p) => String(p) === userId
    );
    const waitlistEntry = (event.waitlist || []).find(
      (w) => String(w.user) === userId
    );

    if (!isAlreadyParticipant && !waitlistEntry) {
      return NextResponse.json(
        {
          success: false,
          message:
            'Please complete event registration before submitting payment proof.',
        },
        { status: 400 }
      );
    }

    const registrationId = waitlistEntry
      ? String(waitlistEntry._id)
      : `REG-${String(event._id).slice(-6)}-${userId.slice(-6)}`.toUpperCase();

    // 7. Prevent multiple active payment submissions for this registration
    const existingActive = await PaymentSubmission.findOne({
      event: event._id,
      user: authResult.userId,
      status: { $in: ['Pending Verification', 'Paid'] },
    });

    if (existingActive) {
      return NextResponse.json(
        {
          success: false,
          message:
            existingActive.status === 'Paid'
              ? 'Your payment for this event has already been verified.'
              : 'A payment submission for this event is already pending verification. Please avoid duplicate submissions.',
        },
        { status: 409 }
      );
    }

    // 8. Prevent duplicate UTR across registrations
    const duplicateUtr = await PaymentSubmission.findOne({
      utrNumber,
      $or: [
        { status: { $in: ['Pending Verification', 'Paid'] } },
        { user: { $ne: authResult.userId } },
        { event: { $ne: event._id } },
      ],
    });

    if (duplicateUtr) {
      return NextResponse.json(
        {
          success: false,
          message:
            'This UTR / transaction reference number has already been submitted. Duplicate UTRs are not allowed.',
        },
        { status: 409 }
      );
    }

    // 9. Store payment screenshot privately in MongoDB GridFS
    bucket = new mongoose.mongo.GridFSBucket(db, {
      bucketName: SCREENSHOT_BUCKET,
    });

    const safeName = String(screenshot.name || 'payment-proof.png')
      .slice(0, 120)
      .replace(/[^a-zA-Z0-9._-]/g, '_');

    const uploadStream = bucket.openUploadStream(
      `${Date.now()}-${userId}-${safeName}`,
      {
        contentType: screenshot.type,
        metadata: {
          uploadedBy: authResult.userId,
          eventId: String(event._id),
          purpose: 'payment-screenshot',
          contentType: screenshot.type,
        },
      }
    );

    await new Promise((resolve, reject) => {
      uploadStream.on('finish', resolve);
      uploadStream.on('error', reject);
      uploadStream.end(buffer);
    });

    uploadedFileId = uploadStream.id;

    // 10. Create PaymentSubmission record (server-controlled amount & status)
    const submission = await PaymentSubmission.create({
      event: event._id,
      user: authResult.userId,
      registrationId,
      amount: Number(event.registrationFee) || 0,
      utrNumber,
      transactionDate,
      screenshotFileId: uploadedFileId,
      screenshotContentType: screenshot.type,
      status: 'Pending Verification',
      submittedAt: new Date(),
    });

    // If the competitor was previously rejected and is resubmitting, restore waitlist to pending
    if (waitlistEntry && waitlistEntry.status === 'rejected') {
      waitlistEntry.status = 'pending';
      await event.save();
    }

    return NextResponse.json(
      {
        success: true,
        message: PENDING_VERIFICATION_NOTICE,
        payment: {
          _id: submission._id,
          event: submission.event,
          registrationId: submission.registrationId,
          amount: submission.amount,
          utrNumber: submission.utrNumber,
          transactionDate: submission.transactionDate,
          status: submission.status,
          submittedAt: submission.submittedAt,
          screenshotUrl: `/api/payment/screenshot/${submission.screenshotFileId}`,
          rejectionReason: '',
        },
      },
      { status: 201 }
    );
  } catch (error) {
    // Clean up orphaned screenshot if DB creation failed (e.g. concurrent duplicate key)
    if (uploadedFileId && bucket) {
      try {
        await bucket.delete(uploadedFileId);
      } catch (cleanupErr) {
        console.error('Failed to clean up orphaned screenshot:', cleanupErr);
      }
    }

    if (error?.code === 11000) {
      const keyPattern = error?.keyPattern || {};
      const message = keyPattern.utrNumber
        ? 'This UTR / transaction reference number has already been submitted.'
        : 'A payment submission for this event is already active.';
      return NextResponse.json({ success: false, message }, { status: 409 });
    }

    console.error('Error submitting payment proof:', error);
    return NextResponse.json(
      {
        success: false,
        message: 'Server error while submitting payment proof.',
      },
      { status: 500 }
    );
  }
}
