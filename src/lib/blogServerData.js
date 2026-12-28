import { cache } from "react";
import mongoose from "mongoose";
import dbConnect from "./db.js";
import Blog from "../models/Blog.js";
import { extractPlainText } from "./eventUtils.js";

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
 */
export function serializeBlogListItems(rawDocs = []) {
  return (rawDocs || []).map((blog) => {
    const plain = extractPlainText(blog.content || "");
    const excerpt =
      plain.length > 150 ? `${plain.slice(0, 150).trimEnd()}...` : plain;

    return {
      _id: String(blog._id),
      title: String(blog.title || ""),
      author: String(blog.author || "JuriLingo"),
      publishDate: (blog.publishDate || blog.createdAt)
        ? new Date(blog.publishDate || blog.createdAt).toISOString()
        : null,
      excerpt,
      likes: Array.isArray(blog.likes) ? blog.likes.map((id) => String(id)) : [],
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
      .select("title author content publishDate createdAt likes viewCount")
      .sort({ publishDate: -1, createdAt: -1 })
      .lean();

    return serializeBlogListItems(rawBlogs);
  } catch (error) {
    console.error("Server blog list load error:", error?.message || "Unknown");
    return null;
  }
}

/**
 * React.cache()-deduplicated blog detail loader shared between
 * blogs/view/[id]/layout.jsx (generateMetadata) and blogs/view/[id]/page.jsx
 * so a single MongoDB read serves both metadata and page content + comments.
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

    const blog = await Blog.findById(id)
      .populate("comments.user", "name")
      .lean();

    if (!blog) return null;

    const comments = Array.isArray(blog.comments)
      ? blog.comments.map((c) => ({
          _id: String(c._id),
          text: String(c.text || ""),
          createdAt: c.createdAt ? new Date(c.createdAt).toISOString() : null,
          user: c.user
            ? {
                _id: c.user._id ? String(c.user._id) : null,
                name: String(c.user.name || "Registered User"),
              }
            : null,
        }))
      : [];

    return {
      blog: {
        _id: String(blog._id),
        title: String(blog.title || ""),
        author: String(blog.author || "JuriLingo"),
        content: String(blog.content || ""),
        publishDate: (blog.publishDate || blog.createdAt)
          ? new Date(blog.publishDate || blog.createdAt).toISOString()
          : null,
        likes: Array.isArray(blog.likes) ? blog.likes.map((l) => String(l)) : [],
        viewCount: Number(blog.viewCount) || 0,
      },
      comments,
    };
  } catch (error) {
    console.error("Server blog detail load error:", error?.message || "Unknown");
    return null;
  }
});
