const DEFAULT_SUMMARY_MAX_LENGTH = 160;
const BLOG_VIEW_PATH_PREFIX = '/blogs/view/';

const HTML_ENTITY_MAP = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&apos;': "'",
  '&nbsp;': ' ',
};

export function normalizeSiteOrigin(rawOrigin) {
  const value = String(rawOrigin || '').trim();
  if (!value || value.startsWith('/')) return '';

  const candidate = /^https?:\/\//i.test(value) ? value : `https://${value}`;

  try {
    const parsed = new URL(candidate);
    if (!['https:', 'http:'].includes(parsed.protocol)) return '';
    if (!parsed.hostname) return '';
    return parsed.origin;
  } catch {
    return '';
  }
}

export function getBlogCanonicalPath(blogId) {
  const id = String(blogId || '').trim();
  if (!id) return '';
  return `${BLOG_VIEW_PATH_PREFIX}${encodeURIComponent(id)}`;
}

export function buildCanonicalBlogUrl({ blogId, origin }) {
  const path = getBlogCanonicalPath(blogId);
  if (!path) return '';

  const normalizedOrigin = normalizeSiteOrigin(origin);
  if (!normalizedOrigin) return '';

  return `${normalizedOrigin}${path}`;
}

export function getClientConfiguredOrigin() {
  const candidates = [
    process.env.NEXT_PUBLIC_SITE_URL,
    process.env.NEXT_PUBLIC_APP_URL,
    process.env.NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL,
    process.env.NEXT_PUBLIC_VERCEL_URL,
  ];

  for (const candidate of candidates) {
    const normalized = normalizeSiteOrigin(candidate);
    if (normalized) return normalized;
  }

  return '';
}

export function resolveServerSiteOrigin(headerStore) {
  const envCandidates = [
    process.env.NEXT_PUBLIC_SITE_URL,
    process.env.SITE_URL,
    process.env.NEXT_PUBLIC_APP_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL,
  ];

  for (const candidate of envCandidates) {
    const normalized = normalizeSiteOrigin(candidate);
    if (normalized) return normalized;
  }

  if (headerStore && typeof headerStore.get === 'function') {
    const forwardedHost = headerStore.get('x-forwarded-host');
    const rawHost = (forwardedHost || headerStore.get('host') || '')
      .split(',')[0]
      .trim();

    if (rawHost) {
      const rawProto = (headerStore.get('x-forwarded-proto') || '')
        .split(',')[0]
        .trim()
        .toLowerCase();

      const isLocalHost =
        rawHost.startsWith('localhost') ||
        rawHost.startsWith('127.0.0.1') ||
        rawHost.startsWith('[::1]');

      const protocol =
        rawProto === 'http' || rawProto === 'https'
          ? rawProto
          : isLocalHost
            ? 'http'
            : 'https';

      const normalized = normalizeSiteOrigin(`${protocol}://${rawHost}`);
      if (normalized) return normalized;
    }
  }

  return normalizeSiteOrigin(process.env.VERCEL_URL);
}

export function resolveClientCanonicalBlogUrl(blogId) {
  const expectedPath = getBlogCanonicalPath(blogId);
  if (!expectedPath) return '';

  const configuredOrigin = getClientConfiguredOrigin();
  if (configuredOrigin) {
    return `${configuredOrigin}${expectedPath}`;
  }

  if (typeof document !== 'undefined') {
    const canonicalLink = document.querySelector('link[rel="canonical"]');
    const canonicalHref = canonicalLink?.getAttribute('href');

    if (canonicalHref) {
      try {
        const parsed = new URL(canonicalHref);
        if (
          ['https:', 'http:'].includes(parsed.protocol) &&
          parsed.pathname === expectedPath
        ) {
          return `${parsed.origin}${parsed.pathname}`;
        }
      } catch {
        // Ignore malformed canonical links and fall back to runtime origin.
      }
    }
  }

  if (typeof window !== 'undefined' && window.location?.origin) {
    return buildCanonicalBlogUrl({
      blogId,
      origin: window.location.origin,
    });
  }

  return '';
}

function decodeHtmlEntities(text) {
  return String(text || '')
    .replace(
      /&(?:amp|lt|gt|quot|#39|apos|nbsp);/gi,
      (entity) => HTML_ENTITY_MAP[entity.toLowerCase()] || entity
    )
    .replace(/&#(\d+);/g, (_, code) => {
      const parsed = Number.parseInt(code, 10);
      return Number.isFinite(parsed) && parsed > 0 && parsed <= 0x10ffff
        ? String.fromCodePoint(parsed)
        : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const parsed = Number.parseInt(hex, 16);
      return Number.isFinite(parsed) && parsed > 0 && parsed <= 0x10ffff
        ? String.fromCodePoint(parsed)
        : '';
    });
}

export function extractPlainTextSummary(
  htmlContent,
  maxLength = DEFAULT_SUMMARY_MAX_LENGTH
) {
  if (!htmlContent) return '';

  const stripped = String(htmlContent)
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<sup\b[^>]*data-(?:footnote|citation)-id[^>]*>[\s\S]*?<\/sup>/gi, '')
    .replace(/<\/(?:p|div|li|h[1-6]|blockquote|br)>/gi, ' ')
    .replace(/<[^>]+>/g, ' ');

  const cleaned = decodeHtmlEntities(stripped).replace(/\s+/g, ' ').trim();

  if (!cleaned || cleaned.length <= maxLength) {
    return cleaned;
  }

  const sliced = cleaned.slice(0, maxLength).trim();
  const lastSpace = sliced.lastIndexOf(' ');
  const truncated = lastSpace > Math.floor(maxLength * 0.6)
    ? sliced.slice(0, lastSpace)
    : sliced;

  return `${truncated.replace(/[.,;:!?-]+$/, '')}...`;
}

export function extractFirstImageUrl(htmlContent, siteOrigin = '') {
  const html = String(htmlContent || '');
  const match = html.match(/<img\b[^>]*?\bsrc=["']([^"']+)["']/i);

  if (match && match[1]) {
    const src = decodeHtmlEntities(match[1]).trim();
    if (/^https?:\/\//i.test(src)) {
      try {
        const parsed = new URL(src);
        if (['https:', 'http:'].includes(parsed.protocol)) {
          return parsed.href;
        }
      } catch {
        // Ignore invalid image URLs.
      }
    } else if (src.startsWith('/') && !src.startsWith('//')) {
      const normalizedOrigin = normalizeSiteOrigin(siteOrigin);
      return normalizedOrigin ? `${normalizedOrigin}${src}` : src;
    }
  }

  const normalizedOrigin = normalizeSiteOrigin(siteOrigin);
  return normalizedOrigin ? `${normalizedOrigin}/logonav.png` : '/logonav.png';
}

export function buildNativeShareData({ title, description, url }) {
  const cleanTitle = String(title || 'JuriLingo Blog').trim();
  const cleanDescription = String(description || '').trim();
  const cleanUrl = String(url || '').trim();

  const payload = {
    title: cleanTitle,
    url: cleanUrl,
  };

  payload.text = cleanDescription || `Read "${cleanTitle}" on JuriLingo`;
  return payload;
}

export function buildWhatsAppShareUrl({ title, url }) {
  const cleanTitle = String(title || 'JuriLingo Article').trim();
  const cleanUrl = String(url || '').trim();
  if (!cleanUrl) return '';

  const message = `Check out this article on JuriLingo:\n\n${cleanTitle}\n${cleanUrl}`;
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}

export function buildTelegramShareUrl({ title, description, url }) {
  const cleanTitle = String(title || 'JuriLingo Article').trim();
  const cleanDescription = String(description || '').trim();
  const cleanUrl = String(url || '').trim();
  if (!cleanUrl) return '';

  const text = cleanDescription
    ? `${cleanTitle}\n\n${cleanDescription}`
    : cleanTitle;

  return `https://t.me/share/url?url=${encodeURIComponent(cleanUrl)}&text=${encodeURIComponent(text)}`;
}

export function buildFacebookShareUrl({ url }) {
  const cleanUrl = String(url || '').trim();
  if (!cleanUrl) return '';

  return `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(cleanUrl)}`;
}
