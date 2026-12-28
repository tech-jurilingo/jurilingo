/**
 * Shared pure-JS utilities for Podcast Management:
 * - Timezone-safe YYYY-MM-DD parsing (UTC midnight) and formatting (timeZone: "UTC")
 * - Backward-compatible effective publication date helpers (publishDate || createdAt)
 * - YouTube video ID extraction
 */

const DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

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
 * Builds the MongoDB aggregation pipeline that sorts podcasts by their
 * effective publication date (publishDate || createdAt) descending,
 * ensuring legacy records without publishDate sort accurately alongside
 * backdated or future-dated records.
 */
export function buildPodcastSortPipeline({ limit = null } = {}) {
  const pipeline = [
    {
      $addFields: {
        effectivePublishDate: { $ifNull: ["$publishDate", "$createdAt"] },
      },
    },
    {
      $sort: {
        effectivePublishDate: -1,
        createdAt: -1,
        _id: -1,
      },
    },
    {
      $project: {
        title: 1,
        youtubeUrl: 1,
        youtubeId: 1,
        publishDate: 1,
        createdAt: 1,
      },
    },
  ];

  if (limit && Number.isFinite(limit) && limit > 0) {
    pipeline.push({ $limit: limit });
  }

  return pipeline;
}

/**
 * Pure-JS sorter mirroring the MongoDB pipeline for unit testing and fallback sorting.
 */
export function sortPodcastsByEffectiveDate(podcasts = []) {
  return [...podcasts].sort((a, b) => {
    const aTime = new Date(getEffectivePodcastDate(a) || 0).getTime() || 0;
    const bTime = new Date(getEffectivePodcastDate(b) || 0).getTime() || 0;
    if (bTime !== aTime) return bTime - aTime;

    const aCreated = new Date(a?.createdAt || 0).getTime() || 0;
    const bCreated = new Date(b?.createdAt || 0).getTime() || 0;
    return bCreated - aCreated;
  });
}
