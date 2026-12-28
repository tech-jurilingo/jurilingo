/**
 * Shared pure-JS utilities for Podcast Management:
 * - Timezone-safe YYYY-MM-DD parsing (UTC midnight) and formatting (timeZone: "UTC")
 * - Backward-compatible effective publication date helpers (publishDate || createdAt)
 * - YouTube video ID extraction
 */

import { normalizeSiteOrigin } from "./blogShare.js";
import {
  extractPlainText,
  formatLegacyOrHtmlDescription,
} from "./eventUtils.js";

const DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const PODCAST_DETAIL_PATH_PREFIX = "/podcasts/";
export const MAX_PODCAST_DESCRIPTION_LENGTH = 25000;
export const DEFAULT_PODCAST_EXCERPT_LENGTH = 130;
const SPOTIFY_ID_REGEX = /^[a-zA-Z0-9]{22}$/;
const SPOTIFY_PATH_REGEX =
  /^(?:\/intl-[a-z]{2}(?:-[a-z]{2})?)?\/(episode|show)\/([a-zA-Z0-9]{22})\/?$/i;

export const PODCAST_CATEGORIES = [
  "Legal Voices",
  "Expert Interviews",
  "Case Discussions",
  "Legal Awareness",
  "Student Conversations",
];

const PODCAST_CATEGORY_SET = new Set(PODCAST_CATEGORIES);

export const PODCAST_SORT_OPTIONS = [
  { value: "latest", label: "Latest First" },
  { value: "oldest", label: "Oldest First" },
  { value: "az", label: "Alphabetical (A–Z)" },
];

const PODCAST_SORT_SET = new Set(PODCAST_SORT_OPTIONS.map((o) => o.value));

export const MAX_PODCAST_SEARCH_LENGTH = 100;

/**
 * Validates an optional podcast category against the central allowlist.
 * Empty/omitted values are valid (optional field; never auto-assigns a category).
 */
export function validatePodcastCategory(raw) {
  if (raw === undefined || raw === null || raw === "") {
    return { empty: true, category: "" };
  }

  if (typeof raw !== "string") {
    return { error: "Invalid podcast category." };
  }

  const trimmed = raw.trim();
  if (!trimmed) {
    return { empty: true, category: "" };
  }

  if (!PODCAST_CATEGORY_SET.has(trimmed)) {
    return {
      error: `Invalid category. Choose one of: ${PODCAST_CATEGORIES.join(", ")}.`,
    };
  }

  return { empty: false, category: trimmed };
}

/**
 * Normalizes a sort parameter against the strict allowlist (latest | oldest | az).
 */
export function normalizePodcastSort(raw) {
  if (typeof raw !== "string") return "latest";
  const cleaned = raw.trim().toLowerCase();
  return PODCAST_SORT_SET.has(cleaned) ? cleaned : "latest";
}

/**
 * Sanitizes a user search string safely (trimmed, length-capped).
 */
export function sanitizePodcastSearchQuery(raw) {
  if (typeof raw !== "string") return "";
  return raw.trim().slice(0, MAX_PODCAST_SEARCH_LENGTH);
}

/**
 * Escapes regex metacharacters to prevent ReDoS on server-side search queries.
 */
export function escapePodcastRegex(value = "") {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Validates and sanitizes an optional rich-text podcast description.
 * - Reuses JuriLingo's strict HTML sanitizer (blocks scripts, iframes, event handlers, javascript: URLs).
 * - Normalizes empty TipTap markup (e.g. "<p></p>") to "" so blank editors never store junk HTML.
 * - Enforces MAX_PODCAST_DESCRIPTION_LENGTH cleanly.
 */
export function sanitizePodcastDescription(raw) {
  if (raw === undefined || raw === null || raw === "") {
    return { empty: true, description: "" };
  }

  if (typeof raw !== "string") {
    return { error: "Invalid podcast description format." };
  }

  const trimmed = raw.trim();
  if (!trimmed) {
    return { empty: true, description: "" };
  }

  if (trimmed.length > MAX_PODCAST_DESCRIPTION_LENGTH * 2) {
    return {
      error: `Podcast description must not exceed ${MAX_PODCAST_DESCRIPTION_LENGTH} characters.`,
    };
  }

  const sanitized = formatLegacyOrHtmlDescription(trimmed);
  const plainText = extractPlainText(sanitized);

  if (!plainText) {
    return { empty: true, description: "" };
  }

  if (sanitized.length > MAX_PODCAST_DESCRIPTION_LENGTH) {
    return {
      error: `Podcast description must not exceed ${MAX_PODCAST_DESCRIPTION_LENGTH} characters.`,
    };
  }

  return { empty: false, description: sanitized };
}

/**
 * Builds a clean, compact plain-text excerpt from a rich-text or plain-text description
 * for /podcasts listing cards (never leaks raw HTML into listing payloads).
 */
export function buildPodcastExcerpt(
  description = "",
  maxLength = DEFAULT_PODCAST_EXCERPT_LENGTH
) {
  if (typeof description !== "string" || !description.trim()) return "";
  const plain = extractPlainText(description);
  if (!plain) return "";
  if (plain.length <= maxLength) return plain;

  const sliced = plain.slice(0, maxLength).trim();
  const lastSpace = sliced.lastIndexOf(" ");
  const truncated =
    lastSpace > Math.floor(maxLength * 0.6) ? sliced.slice(0, lastSpace) : sliced;
  return `${truncated.replace(/[.,;:!?-]+$/, "")}...`;
}

/**
 * Builds an official Spotify embed URL strictly from a validated type and 22-char ID.
 * Never accepts or trusts a client-supplied iframe URL.
 */
export function buildSpotifyEmbedUrl(spotifyType, spotifyId) {
  const type = typeof spotifyType === "string" ? spotifyType.toLowerCase() : "";
  const id = typeof spotifyId === "string" ? spotifyId.trim() : "";
  if ((type !== "episode" && type !== "show") || !SPOTIFY_ID_REGEX.test(id)) {
    return "";
  }
  return `https://open.spotify.com/embed/${type}/${id}?utm_source=generator`;
}

/**
 * Builds a clean canonical public Spotify URL from validated type and ID.
 */
export function buildSpotifyPublicUrl(spotifyType, spotifyId) {
  const type = typeof spotifyType === "string" ? spotifyType.toLowerCase() : "";
  const id = typeof spotifyId === "string" ? spotifyId.trim() : "";
  if ((type !== "episode" && type !== "show") || !SPOTIFY_ID_REGEX.test(id)) {
    return "";
  }
  return `https://open.spotify.com/${type}/${id}`;
}

/**
 * Strictly validates and parses official Spotify episode/show URLs:
 * - https://open.spotify.com/episode/{id}
 * - https://open.spotify.com/show/{id}
 * - Localised variants such as https://open.spotify.com/intl-in/episode/{id}
 * Rejects non-HTTPS protocols, unrelated hosts, and non-episode/show paths.
 */
export function parseSpotifyPodcastUrl(rawUrl) {
  if (rawUrl === undefined || rawUrl === null || rawUrl === "") {
    return {
      empty: true,
      spotifyUrl: "",
      spotifyId: "",
      spotifyType: "",
      embedUrl: "",
    };
  }

  if (typeof rawUrl !== "string") {
    return { error: "Please provide a valid Spotify episode or show URL." };
  }

  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return {
      empty: true,
      spotifyUrl: "",
      spotifyId: "",
      spotifyType: "",
      embedUrl: "",
    };
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { error: "Please provide a valid Spotify episode or show URL." };
  }

  if (parsed.protocol !== "https:") {
    return { error: "Spotify URL must use https:// protocol." };
  }

  if (parsed.hostname.toLowerCase() !== "open.spotify.com") {
    return {
      error: "Spotify URL must be an official open.spotify.com episode or show link.",
    };
  }

  const pathMatch = parsed.pathname.match(SPOTIFY_PATH_REGEX);
  if (!pathMatch) {
    return {
      error:
        "Spotify URL must point to a valid episode (open.spotify.com/episode/...) or show (open.spotify.com/show/...).",
    };
  }

  const spotifyType = pathMatch[1].toLowerCase();
  const spotifyId = pathMatch[2];
  const spotifyUrl = buildSpotifyPublicUrl(spotifyType, spotifyId);
  const embedUrl = buildSpotifyEmbedUrl(spotifyType, spotifyId);

  return {
    empty: false,
    spotifyUrl,
    spotifyId,
    spotifyType,
    embedUrl,
  };
}

/**
 * Resolves validated Spotify info from a podcast object (using stored ID/type or URL fallback).
 * Always derives embedUrl strictly from validated type + 22-char ID.
 */
export function resolvePodcastSpotifyData(podcast) {
  if (!podcast) {
    return { spotifyUrl: "", spotifyId: "", spotifyType: "", embedUrl: "" };
  }

  const directEmbed = buildSpotifyEmbedUrl(podcast.spotifyType, podcast.spotifyId);
  if (directEmbed) {
    const spotifyType = String(podcast.spotifyType).toLowerCase();
    const spotifyId = String(podcast.spotifyId).trim();
    return {
      spotifyUrl: buildSpotifyPublicUrl(spotifyType, spotifyId),
      spotifyId,
      spotifyType,
      embedUrl: directEmbed,
    };
  }

  if (podcast.spotifyUrl) {
    const parsed = parseSpotifyPodcastUrl(podcast.spotifyUrl);
    if (!parsed.error && !parsed.empty) {
      return {
        spotifyUrl: parsed.spotifyUrl,
        spotifyId: parsed.spotifyId,
        spotifyType: parsed.spotifyType,
        embedUrl: parsed.embedUrl,
      };
    }
  }

  return { spotifyUrl: "", spotifyId: "", spotifyType: "", embedUrl: "" };
}

/**
 * Extracts an 11-character YouTube video ID from common YouTube URL formats
 * (watch?v=, youtu.be/, embed/, shorts/, live/).
 */
export function extractYouTubeId(url = "") {
  if (typeof url !== "string" || !url.trim()) return "";
  const trimmed = url.trim();
  const match = trimmed.match(
    /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/|v\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})(?:[?&#/]|$)/
  );
  if (match && match[1]) return match[1];

  // Fallback matching original regex for any legacy non-standard ID length
  const legacyMatch = trimmed.match(/(?:youtube\.com\/.*v=|youtu\.be\/)([^&#]+)/);
  return legacyMatch && legacyMatch[1] ? legacyMatch[1] : "";
}

/**
 * Parses a publication date input into a timezone-safe UTC midnight Date.
 * - Accepts "YYYY-MM-DD" (strictly validates real calendar dates, e.g. rejects 2025-02-30).
 * - Accepts valid Date instances or ISO date strings (normalizing to UTC midnight).
 * - Allows past and future dates cleanly (years 1900–2100).
 * Returns { date: Date } or { error: string }.
 */
export function parsePodcastPublishDate(raw) {
  if (raw === undefined || raw === null || raw === "") {
    return { omitted: true, date: null };
  }

  if (raw instanceof Date) {
    if (Number.isNaN(raw.getTime())) {
      return { error: "Invalid publication date." };
    }
    const y = raw.getUTCFullYear();
    const m = raw.getUTCMonth();
    const d = raw.getUTCDate();
    if (y < 1900 || y > 2100) {
      return { error: "Publication date year must be between 1900 and 2100." };
    }
    return { date: new Date(Date.UTC(y, m, d)) };
  }

  if (typeof raw !== "string") {
    return { error: "Invalid publication date format." };
  }

  const trimmed = raw.trim();
  const dateOnlyMatch = trimmed.match(DATE_ONLY_REGEX);

  if (dateOnlyMatch) {
    const year = Number(dateOnlyMatch[1]);
    const month = Number(dateOnlyMatch[2]);
    const day = Number(dateOnlyMatch[3]);

    if (year < 1900 || year > 2100) {
      return { error: "Publication date year must be between 1900 and 2100." };
    }

    const candidate = new Date(Date.UTC(year, month - 1, day));
    if (
      Number.isNaN(candidate.getTime()) ||
      candidate.getUTCFullYear() !== year ||
      candidate.getUTCMonth() !== month - 1 ||
      candidate.getUTCDate() !== day
    ) {
      return { error: "Invalid calendar date for publication date." };
    }

    return { date: candidate };
  }

  // Accept full ISO timestamps if passed programmatically
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    return { error: "Invalid publication date." };
  }

  const y = parsed.getUTCFullYear();
  if (y < 1900 || y > 2100) {
    return { error: "Publication date year must be between 1900 and 2100." };
  }

  return {
    date: new Date(Date.UTC(y, parsed.getUTCMonth(), parsed.getUTCDate())),
  };
}

/**
 * Returns today's calendar date as UTC midnight (used as default when creating
 * a new podcast without an explicit publication date).
 */
export function getTodayUtcDate(now = new Date()) {
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  );
}

/**
 * Resolves the effective publication date for a podcast record,
 * preserving full backward compatibility with legacy records lacking publishDate.
 */
export function getEffectivePodcastDate(podcast) {
  if (!podcast) return null;
  return podcast.publishDate || podcast.createdAt || null;
}

/**
 * Formats a podcast publication date consistently across all time zones
 * (using UTC calendar date so SSR and all client time zones match identically).
 */
export function formatPodcastDate(value, fallback = "") {
  if (!value) return fallback;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return fallback;

  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

/**
 * Formats a stored Date/ISO string into a YYYY-MM-DD value for <input type="date">
 * using UTC calendar components so editing never shifts the date across time zones.
 */
export function toPodcastDateInputValue(value) {
  if (!value) return "";
  if (typeof value === "string" && DATE_ONLY_REGEX.test(value.trim())) {
    return value.trim();
  }
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toISOString().slice(0, 10);
}

/**
 * Builds the MongoDB aggregation pipeline that filters and sorts podcasts safely:
 * - Supports optional exact category filter, escaped case-insensitive title search,
 *   and sort modes: "latest" (default), "oldest", or "az" (case-insensitive A-Z).
 * - Always uses effective publication date (publishDate || createdAt) for date sorting,
 *   preserving full backward compatibility with legacy records.
 */
export function buildPodcastSortPipeline({
  category = "",
  q = "",
  sort = "latest",
  limit = null,
  includeDescription = false,
} = {}) {
  const pipeline = [];
  const match = {};

  const checkedCategory = validatePodcastCategory(category);
  if (!checkedCategory.error && !checkedCategory.empty) {
    match.category = checkedCategory.category;
  }

  const cleanQuery = sanitizePodcastSearchQuery(q);
  if (cleanQuery) {
    match.title = {
      $regex: escapePodcastRegex(cleanQuery),
      $options: "i",
    };
  }

  if (Object.keys(match).length > 0) {
    pipeline.push({ $match: match });
  }

  const normalizedSort = normalizePodcastSort(sort);
  const addFields = {
    effectivePublishDate: { $ifNull: ["$publishDate", "$createdAt"] },
  };
  if (normalizedSort === "az") {
    addFields.titleSortKey = { $toLower: { $ifNull: ["$title", ""] } };
  }
  pipeline.push({ $addFields: addFields });

  if (normalizedSort === "oldest") {
    pipeline.push({
      $sort: {
        effectivePublishDate: 1,
        createdAt: 1,
        _id: 1,
      },
    });
  } else if (normalizedSort === "az") {
    pipeline.push({
      $sort: {
        titleSortKey: 1,
        effectivePublishDate: -1,
        _id: -1,
      },
    });
  } else {
    pipeline.push({
      $sort: {
        effectivePublishDate: -1,
        createdAt: -1,
        _id: -1,
      },
    });
  }

  pipeline.push({
    $project: {
      title: 1,
      category: 1,
      ...(includeDescription ? { description: 1 } : {}),
      youtubeUrl: 1,
      youtubeId: 1,
      spotifyUrl: 1,
      spotifyId: 1,
      spotifyType: 1,
      publishDate: 1,
      likesCount: 1,
      commentsCount: 1,
      viewsCount: 1,
      createdAt: 1,
    },
  });

  if (limit && Number.isFinite(limit) && limit > 0) {
    pipeline.push({ $limit: limit });
  }

  return pipeline;
}

/**
 * Pure-JS sorter mirroring the MongoDB pipeline for unit testing and client-side sorting.
 */
export function sortPodcastsByEffectiveDate(podcasts = [], sort = "latest") {
  const normalizedSort = normalizePodcastSort(sort);

  return [...podcasts].sort((a, b) => {
    const aTime = new Date(getEffectivePodcastDate(a) || 0).getTime() || 0;
    const bTime = new Date(getEffectivePodcastDate(b) || 0).getTime() || 0;
    const aCreated = new Date(a?.createdAt || 0).getTime() || 0;
    const bCreated = new Date(b?.createdAt || 0).getTime() || 0;

    if (normalizedSort === "az") {
      const titleCmp = String(a?.title || "").localeCompare(
        String(b?.title || ""),
        undefined,
        { sensitivity: "base" }
      );
      if (titleCmp !== 0) return titleCmp;
      if (bTime !== aTime) return bTime - aTime;
      return bCreated - aCreated;
    }

    if (normalizedSort === "oldest") {
      if (aTime !== bTime) return aTime - bTime;
      return aCreated - bCreated;
    }

    if (bTime !== aTime) return bTime - aTime;
    return bCreated - aCreated;
  });
}

/**
 * Instant client-side discovery filter & sort helper over the SSR-preloaded podcast list.
 * - Filters by exact category when selected (all legacy/uncategorized records appear under "all").
 * - Searches by podcast title (case-insensitive substring match).
 * - Sorts by latest, oldest, or alphabetical (A-Z) using publishDate || createdAt.
 */
export function filterAndSortPodcasts(
  podcasts = [],
  { category = "all", query = "", sort = "latest" } = {}
) {
  const cleanQuery = sanitizePodcastSearchQuery(query).toLowerCase();
  const activeCategory =
    category && category !== "all" && PODCAST_CATEGORY_SET.has(category)
      ? category
      : "all";

  const filtered = (podcasts || []).filter((pod) => {
    if (!pod) return false;

    if (activeCategory !== "all") {
      if (String(pod.category || "") !== activeCategory) {
        return false;
      }
    }

    if (cleanQuery) {
      const title = String(pod.title || "").toLowerCase();
      if (!title.includes(cleanQuery)) {
        return false;
      }
    }

    return true;
  });

  return sortPodcastsByEffectiveDate(filtered, sort);
}

/**
 * Pure-JS helper selecting up to `limit` related podcasts:
 * - Always excludes the current podcast.
 * - When the current podcast has a category, prefers episodes in the same category.
 * - Falls back gracefully to latest other episodes when uncategorized or no category match exists.
 */
export function selectRelatedPodcasts(
  podcasts = [],
  currentPodcast = null,
  limit = 3
) {
  const currentId = currentPodcast?._id ? String(currentPodcast._id) : "";
  const currentCategory =
    typeof currentPodcast?.category === "string"
      ? currentPodcast.category.trim()
      : "";

  const others = (podcasts || []).filter(
    (item) => item && String(item._id) !== currentId
  );

  if (currentCategory) {
    const sameCategory = sortPodcastsByEffectiveDate(
      others.filter((item) => String(item.category || "") === currentCategory),
      "latest"
    ).slice(0, limit);

    if (sameCategory.length > 0) {
      return { items: sameCategory, matchType: "category" };
    }
  }

  return {
    items: sortPodcastsByEffectiveDate(others, "latest").slice(0, limit),
    matchType: "latest",
  };
}

/**
 * Canonical path and URL helpers for individual podcast detail pages (/podcasts/[id]).
 */
export function getPodcastCanonicalPath(podcastId) {
  const id = String(podcastId || "").trim();
  if (!id) return "";
  return `${PODCAST_DETAIL_PATH_PREFIX}${encodeURIComponent(id)}`;
}

export function buildCanonicalPodcastUrl({ podcastId, origin }) {
  const path = getPodcastCanonicalPath(podcastId);
  if (!path) return "";
  const normalizedOrigin = normalizeSiteOrigin(origin);
  if (!normalizedOrigin) return "";
  return `${normalizedOrigin}${path}`;
}

/**
 * Builds a factual plain-text meta description using ONLY real stored podcast fields.
 * Strips rich-text HTML cleanly and never invents fake summaries or metadata.
 */
export function buildPodcastMetaDescription(podcast) {
  if (!podcast) {
    return "Listen to legal podcasts and discussions on JuriLingo.";
  }

  const plainDescription =
    typeof podcast.description === "string"
      ? extractPlainText(podcast.description)
      : "";
  if (plainDescription) {
    return buildPodcastExcerpt(plainDescription, 160);
  }

  const title = String(podcast.title || "JuriLingo Podcast").trim();
  const category =
    typeof podcast.category === "string" ? podcast.category.trim() : "";
  const dateText = formatPodcastDate(getEffectivePodcastDate(podcast));

  const parts = [`Listen to "${title}"`];
  if (category) parts.push(`in ${category}`);
  if (dateText) parts.push(`(${dateText})`);
  return `${parts.join(" ")} on JuriLingo.`;
}

export function buildPodcastWhatsAppShareUrl({ title, url }) {
  const cleanTitle = String(title || "JuriLingo Podcast").trim();
  const cleanUrl = String(url || "").trim();
  if (!cleanUrl) return "";
  const message = `Listen to "${cleanTitle}" on JuriLingo:\n${cleanUrl}`;
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}

export function buildPodcastLinkedInShareUrl({ url }) {
  const cleanUrl = String(url || "").trim();
  if (!cleanUrl) return "";
  return `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(cleanUrl)}`;
}

export function buildPodcastNativeShareData({ title, description, url }) {
  const cleanTitle = String(title || "JuriLingo Podcast").trim();
  const cleanDescription = String(description || "").trim();
  const cleanUrl = String(url || "").trim();
  return {
    title: cleanTitle,
    text: cleanDescription || `Listen to "${cleanTitle}" on JuriLingo`,
    url: cleanUrl,
  };
}

/**
 * Builds Schema.org PodcastEpisode JSON-LD strictly from verified existing fields.
 * Never fabricates descriptions, thumbnails, audio file URLs, or durations.
 */
export function buildPodcastJsonLd({ podcast, canonicalUrl, siteOrigin = "" }) {
  if (!podcast) return null;

  const normalizedOrigin = normalizeSiteOrigin(siteOrigin);
  const title = String(podcast.title || "").trim();
  if (!title) return null;

  const effectiveDate = getEffectivePodcastDate(podcast);
  const parsedDate = effectiveDate ? new Date(effectiveDate) : null;
  const datePublished =
    parsedDate && !Number.isNaN(parsedDate.getTime())
      ? parsedDate.toISOString()
      : undefined;

  const youtubeId =
    podcast.youtubeId || extractYouTubeId(podcast.youtubeUrl || "");
  const spotify = resolvePodcastSpotifyData(podcast);

  const sameAs = [];
  if (youtubeId && typeof podcast.youtubeUrl === "string" && /^https?:\/\//i.test(podcast.youtubeUrl)) {
    sameAs.push(podcast.youtubeUrl.trim());
  }
  if (spotify.spotifyUrl) {
    sameAs.push(spotify.spotifyUrl);
  }

  const plainDescription =
    typeof podcast.description === "string"
      ? extractPlainText(podcast.description)
      : "";

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "PodcastEpisode",
    name: title,
    ...(canonicalUrl ? { url: canonicalUrl } : {}),
    ...(datePublished ? { datePublished } : {}),
    ...(plainDescription ? { description: plainDescription } : {}),
    ...(typeof podcast.category === "string" && podcast.category.trim()
      ? { genre: podcast.category.trim() }
      : {}),
    ...(youtubeId
      ? {
          image: `https://i.ytimg.com/vi/${encodeURIComponent(youtubeId)}/hqdefault.jpg`,
        }
      : {}),
    partOfSeries: {
      "@type": "PodcastSeries",
      name: "JuriLingo Podcasts",
      ...(normalizedOrigin ? { url: `${normalizedOrigin}/podcasts` } : {}),
    },
    ...(sameAs.length > 0 ? { sameAs } : {}),
  };

  return jsonLd;
}

/**
 * Safely serializes JSON-LD so embedded script tags or HTML chars cannot break out of <script>.
 */
export function serializeSafeJsonLd(data) {
  if (!data) return "";
  return JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}
