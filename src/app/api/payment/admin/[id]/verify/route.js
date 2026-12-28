import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import mongoose from 'mongoose';
import dbConnect from '@/lib/db';
import Competition from '@/models/Competition';
import PaymentSubmission from '@/models/PaymentSubmission';
import { verifyToken } from '@/middlewares/auth';
import { verifyAdmin } from '@/middlewares/verifyAdmin';

export const runtime = 'nodejs';

/**
 * POST /api/payment/admin/:id/verify - Admin only
 * Body: { action: 'approve' | 'reject', rejectionReason?: string }
 *
 * Uses atomic findOneAndUpdate conditioned on status: 'Pending Verification'
 * to prevent duplicate approvals and concurrent race conditions.
 */
export async function POST(request, { params }) {
  try {
    // 1. Verify admin authentication & authorization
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
        { success: false, message: 'Invalid payment submission ID.' },
        { status: 400 }
      );
    }

    const body = await request.json().catch(() => null);
    const action = body?.action;
    const rejectionReason =
      typeof body?.rejectionReason === 'string'
        ? body.rejectionReason.trim().slice(0, 500)
        : '';

    if (action !== 'approve' && action !== 'reject') {
      return NextResponse.json(
        { success: false, message: 'Action must be either "approve" or "reject".' },
        { status: 400 }
      );
    }

    await dbConnect();

    const now = new Date();
    const nextStatus = action === 'approve' ? 'Paid' : 'Rejected';

    // 2. Atomically transition ONLY from 'Pending Verification' to prevent race conditions
    const updated = await PaymentSubmission.findOneAndUpdate(
      { _id: id, status: 'Pending Verification' },
      {
        $set: {
          status: nextStatus,
          verifiedBy: authResult.userId,
          verifiedAt: now,
          rejectionReason: action === 'reject' ? rejectionReason : '',
        },
      },
      { new: true }
    )
      .populate('user', 'name email')
      .populate('event', 'title registrationFee')
      .populate('verifiedBy', 'name email');

    if (!updated) {
      const existing = await PaymentSubmission.findById(id).select('status');
      if (!existing) {
        return NextResponse.json(
          { success: false, message: 'Payment submission not found.' },
          { status: 404 }
        );
      }
      return NextResponse.json(
        {
          success: false,
          message: `This payment submission has already been processed (current status: ${existing.status}).`,
        },
        { status: 409 }
      );
    }

    // 3. Synchronize Competition registration state consistently with existing workflow
    const eventId = updated.event?._id || updated.event;
    const competitorId = updated.user?._id || updated.user;

    if (action === 'approve') {
      await Competition.updateOne(
        { _id: eventId },
        {
          $addToSet: { participants: competitorId },
          $pull: { waitlist: { user: competitorId } },
        }
      );
      revalidatePath('/');
      revalidatePath('/events');
      revalidatePath('/competitions');
    } else {
      // On rejection, keep competitor out of participants and mark waitlist entry rejected
      const eventDoc = await Competition.findById(eventId);
      if (eventDoc) {
        const wlEntry = (eventDoc.waitlist || []).find(
          (w) => String(w.user) === String(competitorId)
        );
        if (wlEntry) {
          wlEntry.status = 'rejected';
          await eventDoc.save();
        }
      }
    }

    return NextResponse.json({
      success: true,
      message:
        action === 'approve'
          ? 'Payment verified and approved. Event access link is now unlocked for this competitor.'
          : 'Payment submission rejected. Event access link remains locked.',
      payment: {
        _id: updated._id,
        registrationId: updated.registrationId,
        amount: updated.amount,
        utrNumber: updated.utrNumber,
        transactionDate: updated.transactionDate,
        status: updated.status,
        submittedAt: updated.submittedAt || updated.createdAt,
        verifiedAt: updated.verifiedAt,
        rejectionReason: updated.rejectionReason || '',
        screenshotUrl: `/api/payment/screenshot/${updated.screenshotFileId}`,
        competitor: updated.user
          ? {
              _id: updated.user._id,
              name: updated.user.name || 'Unknown User',
              email: updated.user.email || '',
            }
          : { _id: null, name: 'Unknown User', email: '' },
        event: updated.event
          ? {
              _id: updated.event._id,
              title: updated.event.title || 'Event',
              registrationFee: updated.event.registrationFee ?? updated.amount,
            }
          : { _id: null, title: 'Event', registrationFee: updated.amount },
        verifiedBy: updated.verifiedBy
          ? {
              _id: updated.verifiedBy._id,
              name: updated.verifiedBy.name || 'Admin',
              email: updated.verifiedBy.email || '',
            }
          : null,
      },
    });
  } catch (error) {
    console.error('Error verifying payment submission:', error);
    return NextResponse.json(
      { success: false, message: 'Server error while verifying payment.' },
      { status: 500 }
    );
  }
}
