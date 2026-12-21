/**
 * Shared validation, rich-text HTML sanitization, URL safety, and date-only
 * formatting utilities for the Events (Competition) module.
 *
 * Pure JS (zero external dependencies) so it works identically in both
 * Next.js API routes (server) and React components (client).
 */

import {
  isValidQrImageUrl,
  mergeRestrictedLinks,
  separateRestrictedLinksFromHtml,
  validateRestrictedAccessLinks,
  validateUpiId,
} from './paymentUtils.js';

const ALLOWED_TAGS = new Set([
  'p',
  'br',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'h1',
  'h2',
  'h3',
  'h4',
  'ul',
  'ol',
  'li',
  'blockquote',
  'a',
  'span',
  'div',
  'hr',
]);

const VOID_TAGS = new Set(['br', 'hr']);

const BLOCK_ALIGN_TAGS = new Set([
  'p',
  'h1',
  'h2',
  'h3',
  'h4',
  'div',
  'li',
  'blockquote',
]);

const DANGEROUS_CONTENT_TAGS = [
  'script',
  'style',
  'iframe',
  'object',
  'embed',
  'svg',
  'math',
  'noscript',
  'template',
  'form',
  'input',
  'button',
  'textarea',
  'select',
  'meta',
  'link',
  'base',
  'head',
  'title',
];

const SAFE_ALIGNMENTS = new Set(['left', 'center', 'right', 'justify']);

const NAMED_ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

export function decodeHtmlEntities(value = '') {
  return String(value).replace(
    /&(#x[0-9a-fA-F]+|#[0-9]+|[a-zA-Z]+);/g,
    (match, entity) => {
      if (entity.startsWith('#x') || entity.startsWith('#X')) {
        const codePoint = parseInt(entity.slice(2), 16);
        return Number.isFinite(codePoint) && codePoint > 0 && codePoint <= 0x10ffff
          ? String.fromCodePoint(codePoint)
          : '';
      }
      if (entity.startsWith('#')) {
        const codePoint = parseInt(entity.slice(1), 10);
        return Number.isFinite(codePoint) && codePoint > 0 && codePoint <= 0x10ffff
          ? String.fromCodePoint(codePoint)
          : '';
      }
      return NAMED_ENTITIES[entity.toLowerCase()] ?? match;
    }
  );
}

export function escapeHtml(value = '') {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Validates and normalizes an external web URL.
 * Strictly allows only http:// and https:// protocols.
 * Rejects javascript:, data:, vbscript:, file:, etc.
 * Allows bare domains such as "meet.google.com/abc-defg-hij" by prepending https://.
 */
export function normalizeSafeWebUrl(value) {
  if (typeof value !== 'string') return null;

  // Decode entities and strip control characters / whitespace before checking protocol
  const decoded = decodeHtmlEntities(value).trim();
  if (!decoded) return null;

  // Reject ASCII control characters, tabs, newlines, or embedded whitespace
  if (/[\u0000-\u001F\u007F\s]/.test(decoded)) {
    return null;
  }

  // Reject protocol-relative URLs like //evil.com
  if (decoded.startsWith('//')) {
    return null;
  }

  // If the user explicitly supplied a scheme (e.g. javascript:, data:, mailto:, http:, https:),
  // strictly allow only http: and https:.
  const schemeMatch = decoded.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):/);
  if (schemeMatch) {
    const scheme = schemeMatch[1].toLowerCase();
    if (scheme !== 'http' && scheme !== 'https') {
      return null;
    }
  }

  const candidate = schemeMatch ? decoded : `https://${decoded}`;

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    if (
      !parsed.hostname ||
      (!parsed.hostname.includes('.') && parsed.hostname !== 'localhost')
    ) {
      return null;
    }
    return parsed.href;
  } catch {
    return null;
  }
}

function sanitizeStyleAttribute(tagName, rawStyle) {
  if (!rawStyle) return '';
  const decoded = decodeHtmlEntities(rawStyle);
  const safeDeclarations = [];

  for (const part of decoded.split(';')) {
    const colonIdx = part.indexOf(':');
    if (colonIdx === -1) continue;
    const prop = part.slice(0, colonIdx).trim().toLowerCase();
    const val = part.slice(colonIdx + 1).trim().toLowerCase();

    if (
      prop === 'text-align' &&
      BLOCK_ALIGN_TAGS.has(tagName) &&
      SAFE_ALIGNMENTS.has(val)
    ) {
      safeDeclarations.push(`text-align: ${val}`);
    } else if (prop === 'font-size' && tagName === 'span') {
      const pxMatch = val.match(/^(\d{1,2})px$/);
      if (pxMatch) {
        const size = Number(pxMatch[1]);
        if (size >= 10 && size <= 36) {
          safeDeclarations.push(`font-size: ${size}px`);
        }
      }
    }
  }

  return safeDeclarations.join('; ');
}

function extractTagAttributes(attrString) {
  const attrs = {};
  if (!attrString) return attrs;

  const attrRegex =
    /([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;

  let match;
  while ((match = attrRegex.exec(attrString)) !== null) {
    const name = match[1].toLowerCase();
    const value = match[2] ?? match[3] ?? match[4] ?? '';
    attrs[name] = value;
  }

  return attrs;
}

/**
 * Sanitizes rich-text HTML against stored XSS using a strict tag and attribute allowlist.
 * Ensures every link uses an http(s) URL and opens safely in a new tab with noopener noreferrer.
 */
export function sanitizeEventHtml(rawHtml = '') {
  if (typeof rawHtml !== 'string') return '';

  let html = rawHtml;

  // Remove HTML comments
  html = html.replace(/<!--[\s\S]*?-->/g, '');

  // Strip dangerous tags along with their inner content (repeat to defeat nested attempts)
  for (const tag of DANGEROUS_CONTENT_TAGS) {
    const pairedRegex = new RegExp(
      `<${tag}\\b[^>]*>[\\s\\S]*?<\\/${tag}\\s*>`,
      'gi'
    );
    const openRegex = new RegExp(`<\\/?${tag}\\b[^>]*>`, 'gi');
    let previous;
    do {
      previous = html;
      html = html.replace(pairedRegex, '').replace(openRegex, '');
    } while (html !== previous);
  }

  // Process remaining tags strictly against ALLOWED_TAGS
  const tagRegex = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)([^>]*)>/g;
  const anchorStack = [];

  const sanitized = html.replace(tagRegex, (fullMatch, slash, rawTagName, rawAttrs) => {
    const tagName = rawTagName.toLowerCase();

    if (!ALLOWED_TAGS.has(tagName)) {
      return '';
    }

    if (slash) {
      if (VOID_TAGS.has(tagName)) return '';
      if (tagName === 'a') {
        const wasValid = anchorStack.pop();
        return wasValid ? '</a>' : '';
      }
      return `</${tagName}>`;
    }

    if (VOID_TAGS.has(tagName)) {
      return `<${tagName}>`;
    }

    const attrs = extractTagAttributes(rawAttrs);
    const outAttrs = [];

    if (tagName === 'a') {
      const safeHref = normalizeSafeWebUrl(attrs.href || '');
      if (!safeHref) {
        anchorStack.push(false);
        return '';
      }
      anchorStack.push(true);
      outAttrs.push(`href="${escapeHtml(safeHref)}"`);
      outAttrs.push('target="_blank"');
      outAttrs.push('rel="noopener noreferrer"');
    } else if (attrs.style) {
      const safeStyle = sanitizeStyleAttribute(tagName, attrs.style);
      if (safeStyle) {
        outAttrs.push(`style="${escapeHtml(safeStyle)}"`);
      }
    }

    return outAttrs.length > 0
      ? `<${tagName} ${outAttrs.join(' ')}>`
      : `<${tagName}>`;
  });

  return sanitized;
}

/**
 * Checks whether a description appears to contain HTML markup.
 */
function looksLikeHtml(value = '') {
  return /<\/?(?:p|div|br|strong|b|em|i|u|h[1-6]|ul|ol|li|blockquote|a|span)\b[^>]*>/i.test(
    String(value)
  );
}

/**
 * Formats either legacy plain-text descriptions (preserving line breaks) or
 * rich-text HTML descriptions into safe, sanitized HTML ready for rendering
 * or loading into the TipTap editor.
 */
export function formatLegacyOrHtmlDescription(raw = '') {
  if (typeof raw !== 'string' || !raw.trim()) return '';

  if (looksLikeHtml(raw)) {
    return sanitizeEventHtml(raw);
  }

  // Legacy plain-text description: escape HTML and preserve paragraphs / line breaks
  const paragraphs = raw
    .trim()
    .split(/\r?\n\s*\r?\n/)
    .map((para) => {
      const lines = para
        .split(/\r?\n/)
        .map((line) => escapeHtml(line.trim()))
        .join('<br>');
      return `<p>${lines}</p>`;
    });

  return paragraphs.join('');
}

/**
 * Extracts clean plain text from an HTML or plain-text description for card excerpts
 * and non-empty validation.
 */
export function extractPlainText(raw = '') {
  if (typeof raw !== 'string') return '';

  const withoutBlockBreaks = raw
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/(p|div|h[1-6]|li|blockquote)>/gi, ' ')
    .replace(/<[^>]*>/g, '');

  return decodeHtmlEntities(withoutBlockBreaks)
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Formats a stored date into a clean, date-only display string (never displays time).
 * Returns empty string if the value is missing or invalid.
 */
export function formatEventDate(value, options = {}) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';

  return date.toLocaleDateString('en-IN', {
    year: 'numeric',
    month: options.month || 'long',
    day: 'numeric',
  });
}

/**
 * Converts a stored Date/ISO string into a YYYY-MM-DD value for <input type="date">.
 * Preserves date-only UTC midnight values without shifting across timezones.
 */
export function toDateInputValue(value) {
  if (!value) return '';
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
    return value.trim();
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';

  const iso = date.toISOString();
  if (iso.endsWith('T00:00:00.000Z')) {
    return iso.slice(0, 10);
  }

  // Existing timestamps saved in local time (e.g. legacy datetime-local records)
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function parseOptionalDate(value, fieldLabel) {
  if (value === undefined) return { omitted: true };
  if (value === null || value === '') return { value: null };

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return { error: `Invalid ${fieldLabel}` };
  }
  return { value: parsed };
}

/**
 * Validates and sanitizes incoming event payload for POST / PUT / PATCH API routes.
 * Returns { data } or { error }.
 */
export function validateAndSanitizeEventInput(body, { partial = false } = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Invalid request body' };
  }

  const data = {};
  const has = (key) => Object.prototype.hasOwnProperty.call(body, key);

  // Title
  if (!partial || has('title')) {
    if (typeof body.title !== 'string' || !body.title.trim()) {
      return { error: 'Event title is required' };
    }
    const title = body.title.trim();
    if (title.length > 200) {
      return { error: 'Event title must not exceed 200 characters' };
    }
    data.title = title;
  }

  // Description (rich-text HTML sanitized against XSS)
  if (!partial || has('description')) {
    if (typeof body.description !== 'string') {
      return { error: 'Event description is required' };
    }
    if (body.description.length > 50000) {
      return { error: 'Event description is too long' };
    }
    const sanitized = formatLegacyOrHtmlDescription(body.description);
    if (!extractPlainText(sanitized)) {
      return { error: 'Event description cannot be empty' };
    }
    data.description = sanitized;
  }

  // Paid / Free configuration & manual UPI details
  const hasIsPaid = has('isPaid');
  const hasFee = has('registrationFee');

  if (!partial || hasIsPaid || hasFee) {
    const rawFee = body.registrationFee;
    let parsedFee = 0;

    if (rawFee !== undefined && rawFee !== null && rawFee !== '') {
      parsedFee = Number(rawFee);
      if (!Number.isFinite(parsedFee) || parsedFee < 0) {
        return { error: 'Registration fee must be a non-negative number' };
      }
    }

    const isPaid = hasIsPaid ? Boolean(body.isPaid) : parsedFee > 0;
    data.isPaid = isPaid;
    data.registrationFee = isPaid ? parsedFee : 0;

    if (isPaid && data.registrationFee <= 0) {
      return {
        error: 'Paid events must have a registration fee greater than ₹0',
      };
    }
  }

  // UPI ID, QR image URL, and payment instructions
  if (!partial || has('upiId') || has('isPaid')) {
    const rawUpi = typeof body.upiId === 'string' ? body.upiId.trim() : '';
    if (data.isPaid === true) {
      const upiCheck = validateUpiId(rawUpi);
      if (!upiCheck.valid) {
        return {
          error:
            'Please provide a valid UPI ID (e.g., yourname@ybl) for paid events',
        };
      }
      data.upiId = upiCheck.value;
    } else if (data.isPaid === false) {
      data.upiId = '';
    } else if (has('upiId') && rawUpi) {
      const upiCheck = validateUpiId(rawUpi);
      if (!upiCheck.valid) {
        return { error: 'Please provide a valid UPI ID (e.g., yourname@ybl)' };
      }
      data.upiId = upiCheck.value;
    }
  }

  if (!partial || has('paymentQrImageUrl') || has('isPaid')) {
    const rawQr =
      typeof body.paymentQrImageUrl === 'string'
        ? body.paymentQrImageUrl.trim()
        : '';

    if (rawQr && !isValidQrImageUrl(rawQr)) {
      return { error: 'Invalid UPI QR code image URL' };
    }

    if (data.isPaid === true) {
      if (!rawQr) {
        return {
          error: 'Please upload a UPI QR code image before publishing a paid event',
        };
      }
      data.paymentQrImageUrl = rawQr;
    } else if (data.isPaid === false) {
      data.paymentQrImageUrl = '';
    } else if (has('paymentQrImageUrl')) {
      data.paymentQrImageUrl = rawQr;
    }
  }

  if (!partial || has('paymentInstructions') || has('isPaid')) {
    const rawInstructions =
      typeof body.paymentInstructions === 'string'
        ? body.paymentInstructions.trim()
        : '';

    if (rawInstructions.length > 2000) {
      return { error: 'Payment instructions must not exceed 2000 characters' };
    }

    if (data.isPaid === false) {
      data.paymentInstructions = '';
    } else if (!partial || has('paymentInstructions')) {
      data.paymentInstructions = rawInstructions;
    }
  }

  // Protected event access links: validate explicit links and automatically separate
  // any restricted URLs (Google Meet, MS Forms, Google Forms, etc.) from description
  let extractedFromDescription = [];
  if (data.description) {
    const separated = separateRestrictedLinksFromHtml(data.description);
    data.description = separated.cleanedHtml;
    extractedFromDescription = separated.extractedLinks;
  }

  if (!partial || has('restrictedAccessLinks') || extractedFromDescription.length > 0) {
    const explicitValidation = validateRestrictedAccessLinks(
      has('restrictedAccessLinks') ? body.restrictedAccessLinks : []
    );
    if (explicitValidation.error) {
      return { error: explicitValidation.error };
    }
    if (!partial || has('restrictedAccessLinks')) {
      data.restrictedAccessLinks = mergeRestrictedLinks(
        explicitValidation.links,
        extractedFromDescription
      );
    } else if (extractedFromDescription.length > 0) {
      data._extractedRestrictedLinks = extractedFromDescription;
    }
  }

  // Event Start Date & End Date (required on create)
  if (!partial || has('startDate')) {
    if (!body.startDate) {
      return { error: 'Event start date is required' };
    }
    const parsedStart = new Date(body.startDate);
    if (Number.isNaN(parsedStart.getTime())) {
      return { error: 'Invalid event start date' };
    }
    data.startDate = parsedStart;
  }

  if (!partial || has('endDate')) {
    if (!body.endDate) {
      return { error: 'Event end date is required' };
    }
    const parsedEnd = new Date(body.endDate);
    if (Number.isNaN(parsedEnd.getTime())) {
      return { error: 'Invalid event end date' };
    }
    data.endDate = parsedEnd;
  }

  if (data.startDate && data.endDate && data.endDate < data.startDate) {
    return { error: 'Event end date cannot be earlier than start date' };
  }

  // Optional Registration Start / End Dates (date-only, no time required)
  if (!partial || has('registrationStartDate')) {
    const res = parseOptionalDate(
      body.registrationStartDate,
      'registration start date'
    );
    if (res.error) return { error: res.error };
    if (!res.omitted) data.registrationStartDate = res.value;
  }

  if (!partial || has('registrationEndDate')) {
    const res = parseOptionalDate(
      body.registrationEndDate,
      'registration end date'
    );
    if (res.error) return { error: res.error };
    if (!res.omitted) data.registrationEndDate = res.value;
  }

  if (
    data.registrationStartDate &&
    data.registrationEndDate &&
    data.registrationEndDate < data.registrationStartDate
  ) {
    return {
      error: 'Registration end date cannot be earlier than registration start date',
    };
  }

  // Optional status & registrationOpen (used when editing)
  if (has('status')) {
    if (body.status !== 'active' && body.status !== 'inactive') {
      return { error: 'Invalid event status' };
    }
    data.status = body.status;
  }

  if (has('registrationOpen')) {
    data.registrationOpen = Boolean(body.registrationOpen);
  }

  return { data };
}
