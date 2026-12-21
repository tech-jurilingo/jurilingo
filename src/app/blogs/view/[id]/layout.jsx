import { headers } from "next/headers";
import mongoose from "mongoose";
import dbConnect from "@/lib/db";
import Blog from "@/models/Blog";
import {
  buildCanonicalBlogUrl,
  extractFirstImageUrl,
  extractPlainTextSummary,
  resolveServerSiteOrigin,
} from "@/lib/blogShare";

const DEFAULT_TITLE = "JuriLingo";
const DEFAULT_DESCRIPTION =
  "JuriLingo is a legal learning platform for law students.";

export async function generateMetadata({ params }) {
  const { id } = await params;
  const headerStore = await headers();
  const siteOrigin = resolveServerSiteOrigin(headerStore);
  const canonicalUrl = buildCanonicalBlogUrl({
    blogId: id,
    origin: siteOrigin,
  });

  if (
    !id ||
    !mongoose.Types.ObjectId.isValid(id) ||
    !process.env.MONGODB_URI
  ) {
    return {
      title: DEFAULT_TITLE,
      description: DEFAULT_DESCRIPTION,
      ...(canonicalUrl ? { alternates: { canonical: canonicalUrl } } : {}),
    };
  }

  try {
    await dbConnect();

    const blog = await Blog.findById(id)
      .select("title author content publishDate")
      .lean();

    if (!blog) {
      return {
        title: DEFAULT_TITLE,
        description: DEFAULT_DESCRIPTION,
      };
    }

    const blogTitle = String(blog.title || DEFAULT_TITLE).trim();
    const author = String(blog.author || "JuriLingo").trim();
    const description =
      extractPlainTextSummary(blog.content, 160) ||
      `Read "${blogTitle}" by ${author} on JuriLingo.`;

    const imageUrl = extractFirstImageUrl(blog.content, siteOrigin);
    const publishedDate = blog.publishDate ? new Date(blog.publishDate) : null;
    const publishedTime =
      publishedDate && !Number.isNaN(publishedDate.getTime())
        ? publishedDate.toISOString()
        : undefined;

    return {
      title: `${blogTitle} | JuriLingo`,
      description,
      ...(canonicalUrl ? { alternates: { canonical: canonicalUrl } } : {}),
      openGraph: {
        type: "article",
        siteName: "JuriLingo",
        title: blogTitle,
        description,
        ...(canonicalUrl ? { url: canonicalUrl } : {}),
        ...(publishedTime ? { publishedTime } : {}),
        ...(author ? { authors: [author] } : {}),
        ...(imageUrl
          ? {
              images: [
                {
                  url: imageUrl,
                  alt: blogTitle,
                },
              ],
            }
          : {}),
      },
      twitter: {
        card: "summary_large_image",
        title: blogTitle,
        description,
        ...(imageUrl ? { images: [imageUrl] } : {}),
      },
    };
  } catch (error) {
    console.error("Error generating blog metadata:", error);
    return {
      title: DEFAULT_TITLE,
      description: DEFAULT_DESCRIPTION,
      ...(canonicalUrl ? { alternates: { canonical: canonicalUrl } } : {}),
    };
  }
}

export default function BlogViewLayout({ children }) {
  return children;
}
