import mongoose from "mongoose";
import Announcement from "@/models/Announcement";

// Shared helpers for announcement validation and GridFS file housekeeping.

export const ANNOUNCEMENT_STATUSES = ["published", "draft", "unpublished"];

export const IMAGE_BUCKET = "announcementImages";
export const ATTACHMENT_BUCKET = "announcementAttachments";

// Vercel serverless functions reject request bodies above ~4.5 MB,
// so attachments are capped at 4 MB.
export const MAX_ATTACHMENT_SIZE = 4 * 1024 * 1024;
export const MAX_ATTACHMENTS = 10;

// extension -> { contentType, label, signature check }
export const ATTACHMENT_TYPES = {
  pdf: { contentType: "application/pdf", label: "PDF", magic: "pdf" },
  doc: { contentType: "application/msword", label: "DOC", magic: "ole" },
  docx: {
    contentType:
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    label: "DOCX",
    magic: "zip",
  },
  ppt: { contentType: "application/vnd.ms-powerpoint", label: "PPT", magic: "ole" },
  pptx: {
    contentType:
      "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    label: "PPTX",
    magic: "zip",
  },
  xls: { contentType: "application/vnd.ms-excel", label: "XLS", magic: "ole" },
  xlsx: {
    contentType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    label: "XLSX",
    magic: "zip",
  },
  jpg: { contentType: "image/jpeg", label: "Image", magic: "jpeg" },
  jpeg: { contentType: "image/jpeg", label: "Image", magic: "jpeg" },
  png: { contentType: "image/png", label: "Image", magic: "png" },
  webp: { contentType: "image/webp", label: "Image", magic: "webp" },
};

const startsWith = (buffer, bytes, offset = 0) =>
  buffer.length >= offset + bytes.length &&
  bytes.every((byte, index) => buffer[offset + index] === byte);

// Verifies the file's leading bytes match its declared extension so that
// e.g. an HTML file renamed to .pdf is rejected.
export function matchesSignature(buffer, magic) {
  switch (magic) {
    case "pdf":
      return startsWith(buffer, [0x25, 0x50, 0x44, 0x46]); // %PDF
    case "zip":
      return startsWith(buffer, [0x50, 0x4b, 0x03, 0x04]); // PK..
    case "ole":
      return startsWith(buffer, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    case "jpeg":
      return startsWith(buffer, [0xff, 0xd8, 0xff]);
    case "png":
      return startsWith(buffer, [0x89, 0x50, 0x4e, 0x47]);
    case "webp":
      return (
        startsWith(buffer, [0x52, 0x49, 0x46, 0x46]) &&
        startsWith(buffer, [0x57, 0x45, 0x42, 0x50], 8)
      );
    default:
      return false;
  }
}

export function getExtension(fileName = "") {
  const parts = String(fileName).toLowerCase().split(".");
  return parts.length > 1 ? parts.pop() : "";
}

export function isValidWebUrl(value) {
  if (!value) return true;
  if (typeof value !== "string") return false;

  if (value.startsWith("/")) {
    // Relative site paths only; reject protocol-relative URLs (//host)
    return !value.startsWith("//");
  }

  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol);
  } catch {
    return false;
  }
}

/**
 * Validates and normalises announcement input.
 * When `partial` is true only the supplied fields are validated/returned
 * (used for edits and publish/unpublish toggles).
 * Returns { data } or { error }.
 */
export function sanitizeAnnouncementInput(body, { partial = false } = {}) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { error: "Invalid request body" };
  }

  const data = {};
  const has = (key) => Object.prototype.hasOwnProperty.call(body, key);

  if (!partial || has("title")) {
    if (typeof body.title !== "string" || !body.title.trim()) {
      return { error: "Announcement title is required" };
    }
    if (body.title.trim().length > 200) {
      return { error: "Announcement title must not exceed 200 characters" };
    }
    data.title = body.title.trim();
  }

  if (!partial || has("description")) {
    const description = body.description ?? "";
    if (typeof description !== "string") {
      return { error: "Description must be text" };
    }
    if (description.length > 20000) {
      return { error: "Description is too long" };
    }
    data.description = description;
  }

  if (!partial || has("type")) {
    const type = body.type ?? "General";
    if (typeof type !== "string" || type.trim().length > 50) {
      return { error: "Invalid announcement category" };
    }
    data.type = type.trim() || "General";
  }

  if (!partial || has("linkUrl")) {
    const linkUrl = body.linkUrl ?? "";
    if (typeof linkUrl !== "string" || !isValidWebUrl(linkUrl.trim())) {
      return { error: "Please provide valid announcement URLs" };
    }
    data.linkUrl = linkUrl.trim();
  }

  if (!partial || has("imageUrl")) {
    const imageUrl = body.imageUrl ?? "";
    if (typeof imageUrl !== "string" || !isValidWebUrl(imageUrl.trim())) {
      return { error: "Please provide valid announcement URLs" };
    }
    data.imageUrl = imageUrl.trim();
  }

  if (!partial || has("buttonText")) {
    const buttonText = body.buttonText ?? "";
    if (typeof buttonText !== "string" || buttonText.length > 60) {
      return { error: "Invalid button text" };
    }
    data.buttonText = buttonText.trim() || "Read More";
  }

  if (!partial || has("isFeatured")) {
    data.isFeatured = Boolean(body.isFeatured);
  }

  if (!partial || has("status")) {
    const status = body.status ?? "published";
    if (!ANNOUNCEMENT_STATUSES.includes(status)) {
      return { error: "Invalid publication status" };
    }
    data.status = status;
  }

  if (!partial || has("attachments")) {
    const attachments = body.attachments ?? [];

    if (!Array.isArray(attachments)) {
      return { error: "Attachments must be an array" };
    }
    if (attachments.length > MAX_ATTACHMENTS) {
      return { error: `A maximum of ${MAX_ATTACHMENTS} attachments is allowed` };
    }

    const cleaned = [];

    for (const file of attachments) {
      if (
        !file ||
        typeof file.name !== "string" ||
        typeof file.url !== "string" ||
        !file.name.trim() ||
        !file.url.trim() ||
        file.name.length > 200 ||
        !isValidWebUrl(file.url.trim())
      ) {
        return { error: "Invalid attachment details" };
      }

      const entry = {
        name: file.name.trim(),
        url: file.url.trim(),
        fileType:
          typeof file.fileType === "string" && file.fileType.trim()
            ? file.fileType.trim().slice(0, 30)
            : "link",
      };

      const storedId = getStoredFileId(entry.url, ATTACHMENT_BUCKET);
      if (storedId) {
        entry.fileId = storedId;
        if (Number.isFinite(Number(file.size)) && Number(file.size) > 0) {
          entry.size = Number(file.size);
        }
      }

      cleaned.push(entry);
    }

    data.attachments = cleaned;
  }

  return { data };
}

const STORED_URL_PATTERNS = {
  [IMAGE_BUCKET]: /^\/api\/announcement\/image\/([a-f0-9]{24})$/i,
  [ATTACHMENT_BUCKET]: /^\/api\/announcement\/file\/([a-f0-9]{24})$/i,
};

// Returns the GridFS id when `url` points at a file stored by this app.
export function getStoredFileId(url, bucketName) {
  if (typeof url !== "string") return null;
  const match = url.match(STORED_URL_PATTERNS[bucketName]);
  return match ? match[1] : null;
}

// Lists every GridFS-backed URL referenced by an announcement document.
export function collectStoredUrls(announcement) {
  if (!announcement) return [];

  const urls = [];

  if (getStoredFileId(announcement.imageUrl, IMAGE_BUCKET)) {
    urls.push(announcement.imageUrl);
  }

  for (const file of announcement.attachments || []) {
    if (getStoredFileId(file?.url, ATTACHMENT_BUCKET)) {
      urls.push(file.url);
    }
  }

  return [...new Set(urls)];
}

/**
 * Deletes GridFS files for the given URLs, but only when no announcement
 * still references them. Failures are logged and never thrown, so cleanup
 * can never break the main create/edit/delete operation.
 */
export async function removeUnreferencedFiles(urls) {
  const unique = [...new Set(urls || [])];
  if (!unique.length) return;

  const db = mongoose.connection.db;
  if (!db) return;

  for (const url of unique) {
    try {
      const stillUsed = await Announcement.exists({
        $or: [{ imageUrl: url }, { "attachments.url": url }],
      });

      if (stillUsed) continue;

      for (const bucketName of [IMAGE_BUCKET, ATTACHMENT_BUCKET]) {
        const id = getStoredFileId(url, bucketName);
        if (!id) continue;

        const bucket = new mongoose.mongo.GridFSBucket(db, { bucketName });
        const fileId = new mongoose.Types.ObjectId(id);
        const existing = await bucket.find({ _id: fileId }).limit(1).toArray();

        if (existing.length) {
          await bucket.delete(fileId);
        }
      }
    } catch (error) {
      console.error("Announcement file cleanup error:", error);
    }
  }
}

/**
 * Resolves the current user's role without failing for visitors.
 * Returns the verifyToken result object, or null for anonymous users.
 */
export async function getOptionalAuth(verifyToken, request) {
  try {
    const result = await verifyToken(request);
    if (result && typeof result === "object" && "role" in result) {
      return result;
    }
  } catch {
    // ignore – treated as anonymous
  }
  return null;
}
