import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import dbConnect from "@/lib/db";
import Competition from "@/models/Competition";
import PaymentSubmission from "@/models/PaymentSubmission";
import { verifyToken } from "@/middlewares/auth";
import { verifyAdmin } from "@/middlewares/verifyAdmin";
import { validateAndSanitizeEventInput } from "@/lib/eventUtils";
import {
  mergeRestrictedLinks,
  resolveEventIsPaid,
  toPublicEventObject,
  validateUpiId,
} from "@/lib/paymentUtils";
import mongoose from "mongoose";

async function getOptionalAuth(request) {
  try {
    const result = await verifyToken(request);
    if (result && !(result instanceof NextResponse) && result.userId) {
      return result;
    }
  } catch {
    // Treat as anonymous visitor
  }
  return null;
}

// GET /api/competition/by-id/:id
export async function GET(request, { params }) {
  try {
    const { id } = await params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid event ID",
        },
        { status: 400 }
      );
    }

    await dbConnect();

    const authUser = await getOptionalAuth(request);
    const isAdminViewer = authUser?.role === "admin";

    const competition = await Competition.findById(id)
      .select("+restrictedAccessLinks")
      .populate("participants", "name email")
      .populate("waitlist.user", "name email");

    if (!competition) {
      return NextResponse.json(
        {
          success: false,
          message: "Event not found",
        },
        { status: 404 }
      );
    }

    const publicEvent = toPublicEventObject(competition, {
      includeRestrictedForAdmin: isAdminViewer,
      isAdminViewer,
      viewerUserId: authUser?.userId || null,
    });

    // Attach ONLY the authenticated competitor's own latest payment submission summary
    let userPayment = null;
    if (authUser && !isAdminViewer) {
      const latestPayment = await PaymentSubmission.findOne({
        event: competition._id,
        user: authUser.userId,
      }).sort({ createdAt: -1 });

      if (latestPayment) {
        userPayment = {
          _id: latestPayment._id,
          registrationId: latestPayment.registrationId,
          amount: latestPayment.amount,
          utrNumber: latestPayment.utrNumber,
          transactionDate: latestPayment.transactionDate,
          status: latestPayment.status,
          submittedAt: latestPayment.submittedAt || latestPayment.createdAt,
          verifiedAt: latestPayment.verifiedAt,
          rejectionReason: latestPayment.rejectionReason || "",
          screenshotUrl: `/api/payment/screenshot/${latestPayment.screenshotFileId}`,
        };
      }
    }

    return NextResponse.json(
      {
        success: true,
        competition: publicEvent,
        userPayment,
      },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (error) {
    console.error("Error fetching event by id:", error);
    return NextResponse.json(
      {
        success: false,
        message: "Server error while fetching event",
      },
      { status: 500 }
    );
  }
}

async function handleUpdate(request, { params }, { partial }) {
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

    if (!mongoose.Types.ObjectId.isValid(competitionId)) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid event ID",
        },
        { status: 400 }
      );
    }

    const body = await request.json().catch(() => null);
    const { data, error } = validateAndSanitizeEventInput(body, { partial });

    if (error) {
      return NextResponse.json(
        {
          success: false,
          message: error,
        },
        { status: 400 }
      );
    }

    if (Object.keys(data).length === 0) {
      return NextResponse.json(
        {
          success: false,
          message: "No valid event fields supplied for update",
        },
        { status: 400 }
      );
    }

    await dbConnect();

    const existing = await Competition.findById(competitionId).select(
      "+restrictedAccessLinks"
    );
    if (!existing) {
      return NextResponse.json(
        {
          success: false,
          message: "Event not found",
        },
        { status: 404 }
      );
    }

    // Cross-validate date ranges against existing values when partially updating
    const effectiveStart = data.startDate ?? existing.startDate;
    const effectiveEnd = data.endDate ?? existing.endDate;
    if (effectiveStart && effectiveEnd && effectiveEnd < effectiveStart) {
      return NextResponse.json(
        {
          success: false,
          message: "Event end date cannot be earlier than start date",
        },
        { status: 400 }
      );
    }

    const effectiveRegStart = Object.prototype.hasOwnProperty.call(
      data,
      "registrationStartDate"
    )
      ? data.registrationStartDate
      : existing.registrationStartDate;
    const effectiveRegEnd = Object.prototype.hasOwnProperty.call(
      data,
      "registrationEndDate"
    )
      ? data.registrationEndDate
      : existing.registrationEndDate;
    if (
      effectiveRegStart &&
      effectiveRegEnd &&
      effectiveRegEnd < effectiveRegStart
    ) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Registration end date cannot be earlier than registration start date",
        },
        { status: 400 }
      );
    }

    // Cross-validate paid configuration on partial updates
    const effectiveIsPaid =
      typeof data.isPaid === "boolean" ? data.isPaid : resolveEventIsPaid(existing);
    if (effectiveIsPaid) {
      const effectiveFee =
        data.registrationFee !== undefined
          ? data.registrationFee
          : existing.registrationFee;
      const effectiveUpi =
        data.upiId !== undefined ? data.upiId : existing.upiId;
      const effectiveQr =
        data.paymentQrImageUrl !== undefined
          ? data.paymentQrImageUrl
          : existing.paymentQrImageUrl;

      if (!effectiveFee || Number(effectiveFee) <= 0) {
        return NextResponse.json(
          {
            success: false,
            message: "Paid events must have a registration fee greater than ₹0",
          },
          { status: 400 }
        );
      }

      if (!validateUpiId(effectiveUpi || "").valid) {
        return NextResponse.json(
          {
            success: false,
            message: "Please provide a valid UPI ID for paid events",
          },
          { status: 400 }
        );
      }

      if (!effectiveQr) {
        return NextResponse.json(
          {
            success: false,
            message: "Please upload a UPI QR code image for paid events",
          },
          { status: 400 }
        );
      }
    }

    // Merge newly extracted restricted links on partial updates
    if (data._extractedRestrictedLinks) {
      data.restrictedAccessLinks = mergeRestrictedLinks(
        existing.restrictedAccessLinks || [],
        data._extractedRestrictedLinks
      );
      delete data._extractedRestrictedLinks;
    }

    // Apply only validated event fields; preserve participants, waitlist, createdAt, etc.
    Object.assign(existing, data);
    await existing.save();
    revalidatePath("/");
    revalidatePath("/events");
    revalidatePath("/competitions");

    await existing.populate([
      { path: "participants", select: "name email" },
      { path: "waitlist.user", select: "name email" },
    ]);

    return NextResponse.json({
      success: true,
      message: "Event updated successfully",
      competition: toPublicEventObject(existing, {
        includeRestrictedForAdmin: true,
        isAdminViewer: true,
        viewerUserId: authResult.userId,
      }),
    });
  } catch (error) {
    console.error("Error updating event:", error);
    return NextResponse.json(
      {
        success: false,
        message: "Server error while updating event",
      },
      { status: 500 }
    );
  }
}

// PUT /api/competition/by-id/:id - Admin only
export async function PUT(request, context) {
  return handleUpdate(request, context, { partial: false });
}

// PATCH /api/competition/by-id/:id - Admin only
export async function PATCH(request, context) {
  return handleUpdate(request, context, { partial: true });
}

// DELETE /api/competition/by-id/:id - Admin only
export async function DELETE(request, { params }) {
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

    await dbConnect();

    const { id: competitionId } = await params;

    // Validate if id is a valid MongoDB ObjectId
    if (!mongoose.Types.ObjectId.isValid(competitionId)) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid event ID",
        },
        { status: 400 }
      );
    }

    const competition = await Competition.findByIdAndDelete(competitionId);

    if (!competition) {
      return NextResponse.json(
        {
          success: false,
          message: "Event not found",
        },
        { status: 404 }
      );
    }

    revalidatePath("/");
    revalidatePath("/events");
    revalidatePath("/competitions");

    return NextResponse.json({
      success: true,
      message: "Event deleted successfully",
    });
  } catch (error) {
    console.error("Error deleting event:", error);
    return NextResponse.json(
      {
        success: false,
        message: "Server error while deleting event",
      },
      { status: 500 }
    );
  }
}
