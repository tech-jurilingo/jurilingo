import { NextResponse } from 'next/server';
import dbConnect from '@/lib/db';
import Competition from '@/models/Competition';
import { verifyToken } from '@/middlewares/auth';
import { verifyAdmin } from '@/middlewares/verifyAdmin';
import { toPublicEventObject } from '@/lib/paymentUtils';

export async function POST(request, { params }) {
  try {
    // Verify authentication
    const authResult = await verifyToken(request);
    if (authResult instanceof NextResponse) {
      return authResult;
    }

    // Verify admin role
    const adminCheck = verifyAdmin(authResult);
    if (adminCheck) {
      return adminCheck;
    }

    const { id: competitionId } = await params;
    const body = await request.json();
    const { waitlistItemId } = body;

    if (!waitlistItemId) {
      return NextResponse.json(
        { success: false, message: 'Waitlist item ID is required' },
        { status: 400 }
      );
    }

    await dbConnect();

    const competition = await Competition.findById(competitionId)
      .select('+restrictedAccessLinks')
      .populate('waitlist.user', 'name email')
      .populate('participants', 'name email');

    if (!competition) {
      return NextResponse.json(
        { success: false, message: 'Event not found' },
        { status: 404 }
      );
    }

    // Find the waitlist item
    const waitlistItem = competition.waitlist.id(waitlistItemId);

    if (!waitlistItem) {
      return NextResponse.json(
        { success: false, message: 'Waitlist item not found' },
        { status: 404 }
      );
    }

    // Update status to rejected (or remove from waitlist)
    waitlistItem.status = 'rejected';
    
    // Or to completely remove: competition.waitlist.pull(waitlistItemId);

    await competition.save();

    // Populate and return updated event
    await competition.populate([
      { path: 'waitlist.user', select: 'name email' },
      { path: 'participants', select: 'name email' },
    ]);

    return NextResponse.json({
      success: true,
      message: 'Participant rejected successfully',
      competition: toPublicEventObject(competition, {
        includeRestrictedForAdmin: true,
        isAdminViewer: true,
        viewerUserId: authResult.userId,
      }),
    });
  } catch (error) {
    console.error('Error rejecting participant:', error);
    return NextResponse.json(
      { success: false, message: 'Server error while rejecting participant' },
      { status: 500 }
    );
  }
}