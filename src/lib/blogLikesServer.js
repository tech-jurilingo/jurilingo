import mongoose from "mongoose";
import { hasUserLikedBlog, normalizeBlogLikes } from "./blogLikes.js";

/**
 * Atomically and non-destructively toggles a user's like on a blog document.
 *
 * If the stored MongoDB document has a legacy non-array `likes` field (e.g., an integer
 * count like `likes: 12` or `likes: 0`), it first performs an atomic conditional conversion
 * guarded by `{ likes: { $not: { $type: "array" } } }`:
 *   - Moves the existing positive integer count into `legacyLikesCount` (preserving history)
 *   - Initializes `likes` as `[]`
 *
 * Because the conversion is conditional on `$not: { $type: "array" }`, concurrent requests
 * cannot clobber each other's `$addToSet` writes or double-count legacy likes.
 *
 * Returns `{ found: false }` if the blog does not exist, or:
 * `{ found: true, liked, likes, legacyLikesCount, likesCount }`.
 */
export async function toggleBlogLikeAtomic(BlogModel, blogId, userId) {
  const blogObjectId = new mongoose.Types.ObjectId(String(blogId));
  const userObjectId = new mongoose.Types.ObjectId(String(userId));
  const userIdStr = String(userId);

  let rawDoc = await BlogModel.collection.findOne(
    { _id: blogObjectId },
    { projection: { likes: 1, legacyLikesCount: 1 } }
  );

  if (!rawDoc) {
    return { found: false };
  }

  // Safely upgrade legacy non-array `likes` (e.g. int) without discarding the historical count
  if (!Array.isArray(rawDoc.likes)) {
    const legacyFromField =
      typeof rawDoc.likes === "number" &&
      Number.isFinite(rawDoc.likes) &&
      rawDoc.likes > 0
        ? Math.floor(rawDoc.likes)
        : 0;
    const existingLegacy =
      typeof rawDoc.legacyLikesCount === "number" &&
      Number.isFinite(rawDoc.legacyLikesCount) &&
      rawDoc.legacyLikesCount > 0
        ? Math.floor(rawDoc.legacyLikesCount)
        : 0;

    await BlogModel.collection.updateOne(
      { _id: blogObjectId, likes: { $not: { $type: "array" } } },
      {
        $set: {
          likes: [],
          legacyLikesCount: Math.max(legacyFromField, existingLegacy),
        },
      }
    );

    rawDoc = await BlogModel.collection.findOne(
      { _id: blogObjectId },
      { projection: { likes: 1, legacyLikesCount: 1 } }
    );

    if (!rawDoc) {
      return { found: false };
    }
  }

  const alreadyLiked = hasUserLikedBlog(rawDoc, userIdStr);

  if (alreadyLiked) {
    // Pull both ObjectId and string forms in case historical array entries stored string IDs
    await BlogModel.collection.updateOne(
      { _id: blogObjectId },
      { $pull: { likes: { $in: [userObjectId, userIdStr] } } }
    );
  } else {
    // Atomic $addToSet prevents duplicates even under concurrent requests
    await BlogModel.collection.updateOne(
      { _id: blogObjectId },
      { $addToSet: { likes: userObjectId } }
    );
  }

  const updatedDoc = await BlogModel.collection.findOne(
    { _id: blogObjectId },
    { projection: { likes: 1, legacyLikesCount: 1 } }
  );

  if (!updatedDoc) {
    return { found: false };
  }

  const normalized = normalizeBlogLikes(updatedDoc);

  return {
    found: true,
    liked: hasUserLikedBlog(normalized, userIdStr),
    likes: normalized.likes,
    legacyLikesCount: normalized.legacyLikesCount,
    likesCount: normalized.likesCount,
  };
}
