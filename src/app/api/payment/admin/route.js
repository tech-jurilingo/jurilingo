import { NextResponse } from 'next/server';
import dbConnect from '@/lib/db';
import PaymentSubmission from '@/models/PaymentSubmission';
import { verifyToken } from '@/middlewares/auth';
import { verifyAdmin } from '@/middlewares/verifyAdmin';
import { PAYMENT_STATUSES } from '@/lib/paymentUtils';

export const runtime = 'nodejs';

// GET /api/payment/admin - Admin only list of manual UPI payment submissions
export async function GET(request) {
  try {
    const authResult = await verifyToken(request);
    if (authResult instanceof NextResponse) {
      return authResult;
    }

    const adminCheck = verifyAdmin(authResult);
    if (adminCheck) {
      return adminCheck;
    }

    await dbConnect();

    const { searchParams } = new URL(request.url);
    const statusParam = searchParams.get('status');

    const query = {};
    if (statusParam && PAYMENT_STATUSES.includes(statusParam)) {
      query.status = statusParam;
    }

    const submissions = await PaymentSubmission.find(query)
      .sort({ submittedAt: -1, createdAt: -1 })
      .populate('user', 'name email phonenumber')
      .populate('event', 'title registrationFee startDate endDate')
      .populate('verifiedBy', 'name email');

    const payments = submissions.map((item) => ({
      _id: item._id,
      registrationId: item.registrationId,
      amount: item.amount,
      utrNumber: item.utrNumber,
      transactionDate: item.transactionDate,
      status: item.status,
      submittedAt: item.submittedAt || item.createdAt,
      verifiedAt: item.verifiedAt,
      rejectionReason: item.rejectionReason || '',
      screenshotUrl: `/api/payment/screenshot/${item.screenshotFileId}`,
      competitor: item.user
        ? {
            _id: item.user._id,
            name: item.user.name || 'Unknown User',
            email: item.user.email || '',
          }
        : { _id: null, name: 'Unknown User', email: '' },
      event: item.event
        ? {
            _id: item.event._id,
            title: item.event.title || 'Untitled Event',
            registrationFee: item.event.registrationFee ?? item.amount,
          }
        : { _id: null, title: 'Deleted Event', registrationFee: item.amount },
      verifiedBy: item.verifiedBy
        ? {
            _id: item.verifiedBy._id,
            name: item.verifiedBy.name || 'Admin',
            email: item.verifiedBy.email || '',
          }
        : null,
    }));

    return NextResponse.json(
      { success: true, payments },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  } catch (error) {
    console.error('Error fetching admin payment submissions:', error);
    return NextResponse.json(
      { success: false, message: 'Server error while loading payment submissions.' },
      { status: 500 }
    );
  }
}
