import { cache } from "react";
import mongoose from "mongoose";
import dbConnect from "./db.js";
import Blog from "../models/Blog.js";
import User from "../models/User.js";
import { extractPlainText } from "./eventUtils.js";
import { normalizeBlogLikes } from "./blogLikes.js";

function safeIsoDate(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/**
 * Adds loading="lazy" and decoding="async" to inline <img> tags in blog HTML
 * without altering src, alt, class, styles, footnotes, or citations.
 */
export function addLazyLoadingToBlogHtml(html = "") {
  if (typeof html !== "string" || !html) return "";
  return html.replace(/<img\b([^>]*)>/gi, (match, attrs) => {
    let updated = attrs;
    if (!/\bloading\s*=/i.test(updated)) {
      updated += ' loading="lazy"';
    }
    if (!/\bdecoding\s*=/i.test(updated)) {
      updated += ' decoding="async"';
    }
    return `<img${updated}>`;
  });
}

/**
 * Serializes blog listing items with precomputed plain-text excerpts,
 * omitting full HTML content and comments arrays to minimize payload size.
 * Preserves legacy integer-based likes counts safely.
 */
export function serializeBlogListItems(rawDocs = []) {
  return (rawDocs || []).filter(Boolean).map((blog) => {
    const contentStr = typeof blog.content === "string" ? blog.content : "";
    const plain = extractPlainText(contentStr);
    const excerpt =
      plain.length > 150 ? `${plain.slice(0, 150).trimEnd()}...` : plain;
    const normalizedLikes = normalizeBlogLikes(blog);

    return {
      _id: String(blog._id),
      title: typeof blog.title === "string" ? blog.title : "",
      author:
        typeof blog.author === "string" && blog.author.trim()
          ? blog.author
          : "JuriLingo",
      publishDate: safeIsoDate(blog.publishDate || blog.createdAt),
      excerpt,
      likes: normalizedLikes.likes,
      legacyLikesCount: normalizedLikes.legacyLikesCount,
      likesCount: normalizedLikes.likesCount,
      viewCount: Number(blog.viewCount) || 0,
    };
  });
}

/**
 * Fetches the public blog listing on the server.
 * Gracefully returns null if MONGODB_URI is absent during build so client falls back cleanly.
 */
export async function getPublicBlogsList() {
  if (!process.env.MONGODB_URI) return null;

  try {
    await dbConnect();
    const rawBlogs = await Blog.find()
      .select("title author content publishDate createdAt likes legacyLikesCount viewCount")
      .sort({ publishDate: -1, createdAt: -1 })
      .lean();

    return serializeBlogListItems(rawBlogs);
  } catch (error) {
    console.error("Server blog list load error:", error?.message || "Unknown");
    return null;
  }
}

/**
 * Serializes a raw MongoDB blog document + optional userNameMap into a safe
 * detail object immune to legacy integer `likes`, missing fields, malformed dates,
 * or orphaned comment user references.
 */
export function serializeBlogDetail(blog, userNameMap = new Map()) {
  if (!blog || typeof blog !== "object") return null;

  const rawComments = Array.isArray(blog.comments) ? blog.comments : [];
  const comments = rawComments
    .filter((c) => c && typeof c === "object")
    .map((c, index) => {
      const rawUser = c.user;
      let userId = null;
      let userName = "Registered User";

      if (rawUser && typeof rawUser === "object" && rawUser._id !== undefined) {
        userId = String(rawUser._id);
        userName =
          typeof rawUser.name === "string" && rawUser.name.trim()
            ? rawUser.name
            : userNameMap.get(userId) || "Registered User";
      } else if (rawUser !== null && rawUser !== undefined) {
        userId = String(rawUser);
        userName = userNameMap.get(userId) || "Registered User";
      }

      return {
        _id: c._id ? String(c._id) : `comment-${index}`,
        text: typeof c.text === "string" ? c.text : String(c.text ?? ""),
        createdAt: safeIsoDate(c.createdAt),
        user: userId
          ? {
              _id: userId,
              name: userName,
            }
          : null,
      };
    });

  const normalizedLikes = normalizeBlogLikes(blog);

  return {
    blog: {
      _id: String(blog._id),
      title: typeof blog.title === "string" ? blog.title : "",
      author:
        typeof blog.author === "string" && blog.author.trim()
          ? blog.author
          : "JuriLingo",
      content: typeof blog.content === "string" ? blog.content : "",
      publishDate: safeIsoDate(blog.publishDate || blog.createdAt),
      likes: normalizedLikes.likes,
      legacyLikesCount: normalizedLikes.legacyLikesCount,
      likesCount: normalizedLikes.likesCount,
      viewCount: Number(blog.viewCount) || 0,
    },
    comments,
  };
}

/**
 * React.cache()-deduplicated blog detail loader shared between
 * blogs/view/[id]/layout.jsx (generateMetadata) and blogs/view/[id]/page.jsx
 * so a single MongoDB read serves both metadata and page content + comments.
 *
 * Reads the blog document with `.lean()` and batch-resolves comment author names
 * directly from User so cold-start MissingSchemaError or corrupt comment refs
 * can never crash SSR.
 */
export const getBlogDetailById = cache(async (id) => {
  if (
    !id ||
    !mongoose.Types.ObjectId.isValid(id) ||
    !process.env.MONGODB_URI
  ) {
    return null;
  }

  try {
    await dbConnect();

    const blog = await Blog.findById(id).lean();
    if (!blog) return null;

    const userNameMap = new Map();
    const rawComments = Array.isArray(blog.comments) ? blog.comments : [];
    const userIds = Array.from(
      new Set(
        rawComments
          .map((c) => {
            const rawUser = c?.user;
            if (!rawUser) return null;
            const candidate =
              typeof rawUser === "object" && rawUser._id !== undefined
                ? String(rawUser._id)
                : String(rawUser);
            return mongoose.Types.ObjectId.isValid(candidate) ? candidate : null;
          })
          .filter(Boolean)
      )
    );

    if (userIds.length > 0) {
      const users = await User.find({ _id: { $in: userIds } })
        .select("name")
        .lean();
      for (const u of users) {
        if (u?._id && typeof u.name === "string" && u.name.trim()) {
          userNameMap.set(String(u._id), u.name);
        }
      }
    }

    return serializeBlogDetail(blog, userNameMap);
  } catch (error) {
    console.error("Server blog detail load error:", error?.message || "Unknown");
    return null;
  }
});
