import { NextResponse } from 'next/server';
import mongoose from 'mongoose';
import dbConnect from '@/lib/db';
import Competition from '@/models/Competition';
import PaymentSubmission from '@/models/PaymentSubmission';
import { verifyToken } from '@/middlewares/auth';
import {
  collectProtectedEventLinks,
  evaluateEventAccessAuthorization,
} from '@/lib/paymentUtils';

export const runtime = 'nodejs';

/**
 * GET /api/competition/by-id/:id/access
 *
 * Strictly protected server-side gate for restricted event access URLs
 * (Google Meet, Microsoft Forms, Google Forms, etc.).
 *
 * Returns links ONLY when:
 * - The user is authenticated via verifyToken, AND
 * - The user is an admin, OR
 * - The user's registration belongs to them AND:
 *   - For paid events: payment status is 'Paid' (verified by admin) and user is approved.
 *   - For free events: user satisfies existing free-event registration approval rules.
 *
 * Never exposes any restricted URL to unauthenticated, unregistered, pending, or rejected users.
 */
export async function GET(request, { params }) {
  try {
    // 1. Authenticate user
    const authResult = await verifyToken(request);
    if (authResult instanceof NextResponse) {
      return authResult;
    }

    const { id } = await params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json(
        { success: false, unlocked: false, message: 'Invalid event ID' },
        { status: 400 }
      );
    }

    await dbConnect();

    // 2. Load event explicitly selecting restrictedAccessLinks (hidden by default)
    const event = await Competition.findById(id).select('+restrictedAccessLinks');

    if (!event) {
      return NextResponse.json(
        { success: false, unlocked: false, message: 'Event not found' },
        { status: 404 }
      );
    }

    // 3. Look up the authenticated competitor's latest payment submission for this event
    let paymentSubmission = null;
    if (authResult.role !== 'admin') {
      paymentSubmission = await PaymentSubmission.findOne({
        event: event._id,
        user: authResult.userId,
      }).sort({ createdAt: -1 });
    }

    // 4. Evaluate strict server-side authorization
    const decision = evaluateEventAccessAuthorization({
      event,
      userId: authResult.userId,
      role: authResult.role,
      paymentSubmission,
    });

    if (!decision.allowed) {
      return NextResponse.json(
        {
          success: false,
          unlocked: false,
          paymentStatus: decision.paymentStatus || null,
          message: decision.reason,
        },
        {
          status: 403,
          headers: { 'Cache-Control': 'private, no-store' },
        }
      );
    }

    // 5. Authorized — collect and return protected links
    const links = collectProtectedEventLinks(event);

    return NextResponse.json(
      {
        success: true,
        unlocked: true,
        paymentStatus: decision.paymentStatus || null,
        links,
      },
      {
        status: 200,
        headers: { 'Cache-Control': 'private, no-store' },
      }
    );
  } catch (error) {
    console.error('Error checking event access links:', error);
    return NextResponse.json(
      {
        success: false,
        unlocked: false,
        message: 'Server error while verifying event access',
      },
      { status: 500 }
    );
  }
}
