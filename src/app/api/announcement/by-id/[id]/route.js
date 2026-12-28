import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import mongoose from "mongoose";
import dbConnect from "@/lib/db";
import Announcement from "@/models/Announcement";
import { verifyToken } from "@/middlewares/auth";
import { verifyAdmin } from "@/middlewares/verifyAdmin";
import {
  collectStoredUrls,
  getOptionalAuth,
  removeUnreferencedFiles,
  sanitizeAnnouncementInput,
} from "@/lib/announcementFiles";

const invalidId = () =>
  NextResponse.json(
    { success: false, message: "Invalid announcement ID" },
    { status: 400 }
  );

const notFound = () =>
  NextResponse.json(
    { success: false, message: "Announcement not found" },
    { status: 404 }
  );

// GET /api/announcement/by-id/[id]
// Public for published announcements; admins can read any status.
export async function GET(request, { params }) {
  try {
    const { id } = await params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return invalidId();
    }

    await dbConnect();

    const announcement = await Announcement.findById(id);

    if (!announcement) {
      return notFound();
    }

    if (announcement.status !== "published") {
      const auth = await getOptionalAuth(verifyToken, request);

      if (!auth || auth.role !== "admin") {
        return notFound();
      }
    }

    return NextResponse.json(
      { success: true, announcement },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (error) {
    console.error("Error fetching announcement:", error);
    return NextResponse.json(
      { success: false, message: "Server error while fetching announcement" },
      { status: 500 }
    );
  }
}

// PUT / PATCH /api/announcement/by-id/[id] - Admin only
// Updates only the supplied fields (full edits and publish/unpublish toggles).
async function updateAnnouncement(request, { params }) {
  try {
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
      return invalidId();
    }

    const body = await request.json().catch(() => null);
    const { data, error } = sanitizeAnnouncementInput(body, { partial: true });

    if (error) {
      return NextResponse.json(
        { success: false, message: error },
        { status: 400 }
      );
    }

    if (!Object.keys(data).length) {
      return NextResponse.json(
        { success: false, message: "No changes supplied" },
        { status: 400 }
      );
    }

    await dbConnect();

    const existing = await Announcement.findById(id);

    if (!existing) {
      return notFound();
    }

    const previousUrls = collectStoredUrls(existing);

    existing.set({ ...data, updatedAt: new Date() });
    await existing.save();

    // Remove files that were detached by this edit and are no longer
    // referenced by any announcement.
    const currentUrls = new Set(collectStoredUrls(existing));
    const detached = previousUrls.filter((url) => !currentUrls.has(url));
    await removeUnreferencedFiles(detached);
    revalidatePath("/");
    revalidatePath("/announcements");

    return NextResponse.json({
      success: true,
      message: "Announcement updated successfully",
      announcement: existing,
    });
  } catch (error) {
    console.error("Error updating announcement:", error);
    return NextResponse.json(
      { success: false, message: "Server error while updating announcement" },
      { status: 500 }
    );
  }
}

export const PUT = updateAnnouncement;
export const PATCH = updateAnnouncement;

// DELETE /api/announcement/by-id/[id] - Admin only
export async function DELETE(request, { params }) {
  try {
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
      return invalidId();
    }

    await dbConnect();

    const deletedAnnouncement = await Announcement.findByIdAndDelete(id);

    if (!deletedAnnouncement) {
      return notFound();
    }

    // Remove stored banner/attachments unless another record still uses them.
    await removeUnreferencedFiles(collectStoredUrls(deletedAnnouncement));
    revalidatePath("/");
    revalidatePath("/announcements");

    return NextResponse.json({
      success: true,
      message: "Announcement deleted successfully",
    });
  } catch (error) {
    console.error("Error deleting announcement:", error);
    return NextResponse.json(
      { success: false, message: "Server error while deleting announcement" },
      { status: 500 }
    );
  }
}
