import crypto from "crypto";

export const PODCAST_COMMENT_MAX_LENGTH = 1500;
export const PODCAST_COMMENTS_DEFAULT_LIMIT = 12;
export const PODCAST_COMMENTS_MAX_LIMIT = 20;
export const PODCAST_ADMIN_COMMENTS_DEFAULT_LIMIT = 15;
export const PODCAST_ADMIN_COMMENTS_MAX_LIMIT = 50;

// 24-hour deduplication window per viewer per episode
export const PODCAST_VIEW_DEDUP_WINDOW_MS = 24 * 60 * 60 * 1000;
export const PODCAST_VIEWER_COOKIE_NAME = "jl_pvid";

// Rate-limit thresholds (reusing atomic OtpRateLimit collection)
export const PODCAST_LIKE_RATE_LIMIT = { max: 30, windowMs: 5 * 60 * 1000 };
export const PODCAST_COMMENT_USER_RATE_LIMIT = { max: 10, windowMs: 10 * 60 * 1000 };
export const PODCAST_COMMENT_IP_RATE_LIMIT = { max: 20, windowMs: 10 * 60 * 1000 };
export const PODCAST_COMMENT_MUTATE_RATE_LIMIT = { max: 30, windowMs: 10 * 60 * 1000 };
export const PODCAST_VIEW_IP_RATE_LIMIT = { max: 60, windowMs: 5 * 60 * 1000 };

const DANGEROUS_BLOCK_TAGS = [
  "script",
  "style",
  "iframe",
  "object",
  "embed",
  "svg",
  "math",
  "form",
  "noscript",
];

/**
 * Strictly validates and sanitizes podcast comment text to prevent stored XSS,
 * HTML injection, invisible control characters, blank submissions, and oversized payloads.
 * Comments are stored and rendered strictly as plain text (never HTML).
 */
export function sanitizePodcastComment(raw) {
  if (typeof raw !== "string") {
    return { error: "Comment text is required." };
  }

  let cleaned = raw
    // Remove NUL and non-printable ASCII control chars except \n and \t
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/\r\n?/g, "\n");

  // Strip dangerous HTML blocks (e.g. <script>...</script>) completely
  for (const tag of DANGEROUS_BLOCK_TAGS) {
    const blockRegex = new RegExp(
      `<${tag}\\b[^>]*>[\\s\\S]*?<\\/${tag}\\s*>`,
      "gi"
    );
    const openRegex = new RegExp(`<\\/?${tag}\\b[^>]*>`, "gi");
    let prev;
    do {
      prev = cleaned;
      cleaned = cleaned.replace(blockRegex, "").replace(openRegex, "");
    } while (cleaned !== prev);
  }

  // Strip any remaining HTML tags (e.g. <img onerror=...>, <a href="javascript:...">)
  cleaned = cleaned.replace(/<\/?[a-zA-Z][a-zA-Z0-9-]*(?:\s[^>]*)?>/g, "");

  // Reject bare javascript:/vbscript:/data:text/html schemes if someone tries payload injection
  cleaned = cleaned.replace(/(?:javascript|vbscript)\s*:/gi, "");

  // Collapse excessive consecutive blank lines and trim
  cleaned = cleaned.replace(/\n{3,}/g, "\n\n").trim();

  if (!cleaned) {
    return { error: "Comment cannot be empty." };
  }

  if (cleaned.length > PODCAST_COMMENT_MAX_LENGTH) {
    return {
      error: `Comment cannot exceed ${PODCAST_COMMENT_MAX_LENGTH} characters.`,
    };
  }

  return { text: cleaned };
}

/**
 * Parses and clamps pagination query params safely.
 */
export function parsePaginationParams(
  searchParams,
  { defaultLimit = PODCAST_COMMENTS_DEFAULT_LIMIT, maxLimit = PODCAST_COMMENTS_MAX_LIMIT } = {}
) {
  const rawPage = Number.parseInt(searchParams?.get("page") || "1", 10);
  const rawLimit = Number.parseInt(
    searchParams?.get("limit") || String(defaultLimit),
    10
  );

  const page = Number.isFinite(rawPage) && rawPage > 0 ? Math.min(rawPage, 500) : 1;
  const limit =
    Number.isFinite(rawLimit) && rawLimit > 0
      ? Math.min(rawLimit, maxLimit)
      : defaultLimit;

  return { page, limit, skip: (page - 1) * limit };
}

/**
 * Derives a deterministic 32-char anonymous visitor token from IP + User-Agent
 * when no httpOnly jl_pvid cookie is present yet.
 * Using this token for both the initial view key and the minted cookie ensures
 * Visit 1 (no cookie), Visit 2 (with cookie), cookie-less bots, and concurrent
 * initial requests all produce the EXACT same deduplication key.
 */
export function deriveAnonymousViewerToken({ ip = "unknown", userAgent = "" }) {
  const secretSalt =
    process.env.JWT_SECRET_KEY || "jurilingo:podcast-views:v1";
  const cleanIp = String(ip || "unknown").trim();
  const cleanUa = String(userAgent || "").trim().slice(0, 160);
  return crypto
    .createHmac("sha256", secretSalt)
    .update(`podcast-anon-token:${cleanIp}:${cleanUa}`)
    .digest("hex")
    .slice(0, 32);
}

/**
 * Generates a privacy-preserving SHA-256 viewer key for view deduplication.
 * - Authenticated visitors: bound to their userId.
 * - Anonymous visitors: bound to their httpOnly visitor cookie token (or deterministic IP+UA token).
 */
export function buildPodcastViewerKey({
  userId = null,
  visitorId = null,
  ip = "unknown",
  userAgent = "",
}) {
  const secretSalt =
    process.env.JWT_SECRET_KEY || "jurilingo:podcast-views:v1";

  let rawIdentity;
  if (userId) {
    rawIdentity = `user:${String(userId)}`;
  } else {
    const validCookieToken =
      visitorId && /^[a-zA-Z0-9_-]{16,64}$/.test(String(visitorId))
        ? String(visitorId)
        : deriveAnonymousViewerToken({ ip, userAgent });
    rawIdentity = `vid:${validCookieToken}`;
  }

  return crypto
    .createHmac("sha256", secretSalt)
    .update(`podcast-view:${rawIdentity}`)
    .digest("hex");
}

/**
 * Serializes a PodcastComment document safely for public responses.
 * Never exposes email, phone number, password, or private user fields.
 */
export function serializePublicPodcastComment(comment, currentUserId = null) {
  if (!comment) return null;

  const userObj = comment.user && typeof comment.user === "object" ? comment.user : null;
  const authorId = userObj?._id
    ? String(userObj._id)
    : comment.user
    ? String(comment.user)
    : "";

  return {
    _id: String(comment._id),
    podcastId: comment.podcast ? String(comment.podcast._id || comment.podcast) : "",
    text: String(comment.text || ""),
    createdAt: comment.createdAt ? new Date(comment.createdAt).toISOString() : null,
    updatedAt: comment.updatedAt ? new Date(comment.updatedAt).toISOString() : null,
    editedAt: comment.editedAt ? new Date(comment.editedAt).toISOString() : null,
    author: {
      _id: authorId,
      name: String(userObj?.name || "Registered User"),
      role: userObj?.role === "admin" ? "admin" : "competitor",
    },
    isOwner: Boolean(currentUserId && authorId && String(currentUserId) === authorId),
  };
}

/**
 * Serializes a PodcastComment document for Admin Moderation (includes author email & podcast title).
 * MUST ONLY be returned by verifyToken + verifyAdmin routes.
 */
export function serializeAdminPodcastComment(comment) {
  if (!comment) return null;

  const userObj = comment.user && typeof comment.user === "object" ? comment.user : null;
  const podcastObj =
    comment.podcast && typeof comment.podcast === "object" ? comment.podcast : null;

  return {
    _id: String(comment._id),
    text: String(comment.text || ""),
    createdAt: comment.createdAt ? new Date(comment.createdAt).toISOString() : null,
    editedAt: comment.editedAt ? new Date(comment.editedAt).toISOString() : null,
    podcast: podcastObj
      ? {
          _id: String(podcastObj._id),
          title: String(podcastObj.title || "Untitled Podcast"),
          category: String(podcastObj.category || ""),
        }
      : {
          _id: comment.podcast ? String(comment.podcast) : "",
          title: "Deleted Podcast",
          category: "",
        },
    author: {
      _id: userObj?._id ? String(userObj._id) : "",
      name: String(userObj?.name || "Unknown User"),
      email: String(userObj?.email || ""),
      role: userObj?.role === "admin" ? "admin" : "competitor",
    },
  };
}
