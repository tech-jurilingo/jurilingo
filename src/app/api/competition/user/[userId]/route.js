// app/api/competition/user/[userId]/route.js
import { NextResponse } from "next/server";
import dbConnect from "@/lib/db";
import Competition from "@/models/Competition";
import PaymentSubmission from "@/models/PaymentSubmission";
import { verifyToken } from "@/middlewares/auth";
import { toPublicEventObject } from "@/lib/paymentUtils";
import mongoose from "mongoose";

export async function GET(request, { params }) {
  try {
    // Authenticate requester and enforce ownership (self or admin only)
    const authResult = await verifyToken(request);
    if (authResult instanceof NextResponse) {
      return authResult;
    }

    const { userId } = await params;

    if (!userId) {
      return NextResponse.json(
        {
          success: false,
          message: "userId missing in params",
        },
        { status: 400 }
      );
    }

    if (
      authResult.role !== "admin" &&
      String(authResult.userId) !== String(userId)
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Forbidden: cannot view another user's events",
        },
        { status: 403 }
      );
    }

    // Validate if userId is a valid ObjectId
    let objId = null;
    if (mongoose.Types.ObjectId.isValid(userId)) {
      objId = new mongoose.Types.ObjectId(userId);
    } else {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid userId format",
        },
        { status: 400 }
      );
    }

    await dbConnect();

    // Query for events where user is in participants OR waitlist
    const competitions = await Competition.find({
      $or: [{ participants: objId }, { "waitlist.user": objId }],
    })
      .select("+restrictedAccessLinks")
      .sort({ endDate: 1 })
      .populate("participants", "name email")
      .populate("waitlist.user", "name email");

    // Fetch user's payment submissions for these events (latest first)
    const eventIds = competitions.map((c) => c._id);
    const submissions = eventIds.length
      ? await PaymentSubmission.find({
          user: objId,
          event: { $in: eventIds },
        }).sort({ createdAt: -1 })
      : [];

    const latestPaymentByEvent = new Map();
    for (const sub of submissions) {
      const key = String(sub.event);
      if (!latestPaymentByEvent.has(key)) {
        latestPaymentByEvent.set(key, {
          _id: sub._id,
          registrationId: sub.registrationId,
          amount: sub.amount,
          utrNumber: sub.utrNumber,
          transactionDate: sub.transactionDate,
          status: sub.status,
          submittedAt: sub.submittedAt || sub.createdAt,
          verifiedAt: sub.verifiedAt,
          rejectionReason: sub.rejectionReason || "",
          screenshotUrl: `/api/payment/screenshot/${sub.screenshotFileId}`,
        });
      }
    }

    const results = competitions.map((comp) => {
      const obj = toPublicEventObject(comp, {
        includeRestrictedForAdmin: false,
        isAdminViewer: false,
        viewerUserId: userId,
      });
      const participantsArr = obj.participants || [];
      const waitlistArr = obj.waitlist || [];
      const paymentSubmission = latestPaymentByEvent.get(String(comp._id)) || null;

      // Check if user is in participants array
      const inParticipants = participantsArr.some((p) => {
        if (!p || !p._id) return false;
        return p._id.toString() === userId;
      });

      if (inParticipants) {
        return {
          ...obj,
          userStatus: "accepted",
          paymentSubmission,
        };
      }

      // Check waitlist
      const wlEntry = waitlistArr.find((w) => {
        if (!w || !w.user) return false;
        const wUserId = w.user._id ? w.user._id.toString() : w.user.toString();
        return wUserId === userId;
      });

      if (wlEntry) {
        const status = wlEntry.status || "pending";
        let userStatus = "pending";

        if (status === "approved") {
          userStatus = "approved";
        } else if (status === "rejected") {
          userStatus = "rejected";
        }

        return {
          ...obj,
          userStatus,
          waitlistEntry: wlEntry,
          paymentSubmission,
        };
      }

      return {
        ...obj,
        userStatus: "unknown",
        paymentSubmission,
      };
    });

    return NextResponse.json(
      {
        success: true,
        competitions: results,
        count: results.length,
      },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (err) {
    console.error("Error fetching events by user:", err);
    return NextResponse.json(
      {
        success: false,
        message: "Server error while fetching events for user",
      },
      { status: 500 }
    );
  }
}
