import { NextResponse } from 'next/server';
import dbConnect from '@/lib/db';
import PaymentSubmission from '@/models/PaymentSubmission';
import { verifyToken } from '@/middlewares/auth';

export const runtime = 'nodejs';

// GET /api/payment/my - Returns only the authenticated user's own payment submissions
export async function GET(request) {
  try {
    const authResult = await verifyToken(request);
    if (authResult instanceof NextResponse) {
      return authResult;
    }

    await dbConnect();

    const submissions = await PaymentSubmission.find({
      user: authResult.userId,
    })
      .sort({ createdAt: -1 })
      .populate('event', 'title startDate endDate registrationFee isPaid');

    const payments = submissions.map((s) => ({
      _id: s._id,
      event: s.event,
      registrationId: s.registrationId,
      amount: s.amount,
      utrNumber: s.utrNumber,
      transactionDate: s.transactionDate,
      status: s.status,
      submittedAt: s.submittedAt,
      verifiedAt: s.verifiedAt,
      rejectionReason: s.rejectionReason || '',
      screenshotUrl: `/api/payment/screenshot/${s.screenshotFileId}`,
    }));

    return NextResponse.json(
      { success: true, payments },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  } catch (error) {
    console.error('Error fetching user payment submissions:', error);
    return NextResponse.json(
      { success: false, message: 'Unable to fetch payment submissions.' },
      { status: 500 }
    );
  }
}
