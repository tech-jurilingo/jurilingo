/**
 * Pure-JS blog likes normalization helpers safe for both Server and Client components.
 *
 * Handles:
 * - Legacy integer-based records (e.g. `{ likes: 12 }`)
 * - Modern array-based records (e.g. `{ likes: [ObjectId, ...], legacyLikesCount: 12 }`)
 * - Missing/malformed fields (`null`, `undefined`, etc.)
 */
export function normalizeBlogLikes(blog) {
  if (!blog || typeof blog !== "object") {
    return {
      likes: [],
      legacyLikesCount: 0,
      likesCount: 0,
    };
  }

  const storedLegacy =
    typeof blog.legacyLikesCount === "number" &&
    Number.isFinite(blog.legacyLikesCount) &&
    blog.legacyLikesCount > 0
      ? Math.floor(blog.legacyLikesCount)
      : 0;

  if (Array.isArray(blog.likes)) {
    const seen = new Set();
    const likes = [];
    for (const entry of blog.likes) {
      if (entry === null || entry === undefined) continue;
      const raw =
        typeof entry === "object" && entry._id !== undefined
          ? String(entry._id)
          : String(entry);
      const trimmed = raw.trim();
      if (trimmed && !seen.has(trimmed)) {
        seen.add(trimmed);
        likes.push(trimmed);
      }
    }

    return {
      likes,
      legacyLikesCount: storedLegacy,
      likesCount: storedLegacy + likes.length,
    };
  }

  if (typeof blog.likes === "number" && Number.isFinite(blog.likes)) {
    const legacyFromField = Math.max(0, Math.floor(blog.likes));
    const effectiveLegacy = Math.max(storedLegacy, legacyFromField);
    return {
      likes: [],
      legacyLikesCount: effectiveLegacy,
      likesCount: effectiveLegacy,
    };
  }

  return {
    likes: [],
    legacyLikesCount: storedLegacy,
    likesCount: storedLegacy,
  };
}

/**
 * Safely returns whether a given userId has liked a blog (never throws on legacy integer `likes`).
 */
export function hasUserLikedBlog(blog, userId) {
  if (!blog || !userId || !Array.isArray(blog.likes)) {
    return false;
  }
  const target = String(userId);
  return blog.likes.some(
    (like) =>
      like !== null &&
      like !== undefined &&
      String(typeof like === "object" && like._id !== undefined ? like._id : like) ===
        target
  );
}

/**
 * Safely computes the displayed total like count for any blog payload shape
 * (normalized SSR/API payload, legacy integer `likes`, or updated toggle response).
 */
export function getBlogLikesCount(blog) {
  if (!blog || typeof blog !== "object") return 0;

  if (typeof blog.likesCount === "number" && Number.isFinite(blog.likesCount)) {
    return Math.max(0, Math.floor(blog.likesCount));
  }

  if (typeof blog.likeCount === "number" && Number.isFinite(blog.likeCount)) {
    return Math.max(0, Math.floor(blog.likeCount));
  }

  return normalizeBlogLikes(blog).likesCount;
}
