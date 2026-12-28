import dbConnect from "./db.js";
import Competition from "../models/Competition.js";
import { extractPlainText } from "./eventUtils.js";
import { resolveEventIsPaid, toPublicEventObject } from "./paymentUtils.js";

/**
 * Serializes public event list items strictly stripping restrictedAccessLinks,
 * restricted URLs inside descriptions, and participant/waitlist PII.
 */
export function serializePublicEventListItems(rawDocs = []) {
  return (rawDocs || []).map((doc) => {
    const safe = toPublicEventObject(doc, {
      includeRestrictedForAdmin: false,
      isAdminViewer: false,
    });

    const plain = extractPlainText(safe.description || "");
    const excerpt =
      plain.length > 260 ? `${plain.slice(0, 260).trimEnd()}...` : plain;

    return {
      _id: String(safe._id),
      title: String(safe.title || ""),
      excerpt,
      status: safe.status || "active",
      registrationOpen: Boolean(safe.registrationOpen),
      isPaid: resolveEventIsPaid(safe),
      registrationFee: Number(safe.registrationFee) || 0,
      startDate: safe.startDate ? new Date(safe.startDate).toISOString() : null,
      endDate: safe.endDate ? new Date(safe.endDate).toISOString() : null,
      registrationStartDate: safe.registrationStartDate
        ? new Date(safe.registrationStartDate).toISOString()
        : null,
      registrationEndDate: safe.registrationEndDate
        ? new Date(safe.registrationEndDate).toISOString()
        : null,
      participantsCount: Array.isArray(safe.participants)
        ? safe.participants.length
        : 0,
    };
  });
}

/**
 * Fetches public events list on the server for /events and /competitions.
 */
export async function getPublicEventsList() {
  if (!process.env.MONGODB_URI) return null;

  try {
    await dbConnect();
    const rawEvents = await Competition.find({
      status: { $in: ["active", "inactive"] },
    })
      .select(
        "title description status registrationOpen isPaid registrationFee startDate endDate registrationStartDate registrationEndDate participants +restrictedAccessLinks"
      )
      .sort({ endDate: 1 })
      .lean();

    return serializePublicEventListItems(rawEvents);
  } catch (error) {
    console.error("Server events list load error:", error?.message || "Unknown");
    return null;
  }
}
