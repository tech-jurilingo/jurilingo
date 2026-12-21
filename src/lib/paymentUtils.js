/**
 * Payment validation, image binary signature checks, and restricted event link
 * separation/authorization utilities.
 *
 * Pure JS (zero external dependencies) — works safely on both server and client.
 */

import {
  decodeHtmlEntities,
  escapeHtml,
  normalizeSafeWebUrl,
} from './eventUtils.js';

export const PENDING_VERIFICATION_NOTICE =
  'Your payment has been submitted successfully. Payment verification and registration approval may take 6–12 hours. Your event access link will become available once the payment has been verified by the JuriLingo administration team. Please avoid duplicate payments while verification is pending.';

export const QR_BUCKET = 'eventQrImages';
export const SCREENSHOT_BUCKET = 'paymentScreenshots';

export const MAX_QR_SIZE = 2 * 1024 * 1024; // 2 MB
export const MAX_SCREENSHOT_SIZE = 4 * 1024 * 1024; // 4 MB
export const MAX_RESTRICTED_LINKS = 10;

export const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

export const PAYMENT_STATUSES = [
  'Pending Verification',
  'Paid',
  'Rejected',
];

const startsWithBytes = (buffer, bytes, offset = 0) =>
  buffer.length >= offset + bytes.length &&
  bytes.every((byte, idx) => buffer[offset + idx] === byte);

/**
 * Verifies binary image magic bytes match the declared MIME type so disguised
 * HTML/SVG/script files cannot be uploaded as QR codes or payment screenshots.
 */
export function matchesImageSignature(buffer, mimeType) {
  if (!buffer || buffer.length < 12) return false;
  switch (mimeType) {
    case 'image/jpeg':
      return startsWithBytes(buffer, [0xff, 0xd8, 0xff]);
    case 'image/png':
      return startsWithBytes(buffer, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    case 'image/webp':
      return (
        startsWithBytes(buffer, [0x52, 0x49, 0x46, 0x46]) &&
        startsWithBytes(buffer, [0x57, 0x45, 0x42, 0x50], 8)
      );
    default:
      return false;
  }
}

/**
 * Validates standard Indian UPI ID / VPA format (e.g., name@ybl, user.123@okaxis).
 */
export function validateUpiId(value) {
  if (typeof value !== 'string') return { valid: false, value: '' };
  const cleaned = value.trim();
  if (!cleaned || cleaned.length > 100) return { valid: false, value: '' };
  const upiRegex = /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9.-]{2,32}$/;
  if (!upiRegex.test(cleaned) || cleaned.includes('..')) {
    return { valid: false, value: '' };
  }
  return { valid: true, value: cleaned };
}

/**
 * Validates and normalizes UPI UTR / transaction reference numbers.
 * PhonePe/UPI UTRs are typically 12 digits; bank/IMPS/UPI refs are 10–25 alphanumeric chars.
 */
export function validateUtrNumber(value) {
  if (typeof value !== 'string') {
    return { valid: false, error: 'UTR / transaction reference number is required.' };
  }
  const normalized = value.trim().toUpperCase();
  if (!normalized) {
    return { valid: false, error: 'UTR / transaction reference number is required.' };
  }
  if (!/^[A-Z0-9]{10,25}$/.test(normalized)) {
    return {
      valid: false,
      error:
        'UTR / UPI reference number must be 10 to 25 letters or digits with no spaces or symbols.',
    };
  }
  // Reject trivial placeholder strings like 000000000000 or 111111111111
  if (/^([A-Z0-9])\1+$/.test(normalized)) {
    return {
      valid: false,
      error: 'Please enter a valid UPI UTR / transaction reference number.',
    };
  }
  return { valid: true, value: normalized };
}

/**
 * Validates UPI QR image URLs (GridFS route, existing local /qr.png, or safe https URL).
 */
export function isValidQrImageUrl(value) {
  if (!value) return true;
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (/^\/api\/competition\/qr\/[a-f0-9]{24}$/i.test(trimmed)) return true;
  if (trimmed === '/qr.png') return true;
  const normalized = normalizeSafeWebUrl(trimmed);
  return Boolean(normalized && normalized.startsWith('https://'));
}

/**
 * Backward-compatible determination of whether an event is paid.
 * - Explicit `isPaid` boolean takes precedence.
 * - Legacy records without `isPaid` are treated as paid only when `registrationFee > 0`.
 */
export function resolveEventIsPaid(event) {
  if (!event) return false;
  if (typeof event.isPaid === 'boolean') return event.isPaid;
  return Number(event.registrationFee) > 0;
}

/**
 * Detects restricted event access URLs (Google Meet, Microsoft Forms, Google Forms,
 * Zoom, Teams, Webex, Jitsi, etc.) so they are never leaked in public descriptions.
 */
export function isRestrictedAccessUrl(rawUrl) {
  const safe = normalizeSafeWebUrl(rawUrl);
  if (!safe) return false;

  try {
    const parsed = new URL(safe);
    const host = parsed.hostname.toLowerCase();
    const pathname = parsed.pathname.toLowerCase();

    // Video conferencing / live event rooms
    if (host === 'meet.google.com') return true;
    if (host === 'zoom.us' || host.endsWith('.zoom.us')) return true;
    if (host === 'teams.microsoft.com' || host === 'teams.live.com') return true;
    if (host === 'webex.com' || host.endsWith('.webex.com')) return true;
    if (host === 'meet.jit.si') return true;

    // Restricted registration / submission forms
    if (host === 'forms.office.com' || host === 'forms.microsoft.com') return true;
    if (host === 'forms.gle') return true;
    if (host === 'docs.google.com' && pathname.startsWith('/forms')) return true;

    return false;
  } catch {
    return false;
  }
}

/**
 * Validates and deduplicates an array of restricted access links [{ label, url }].
 * Returns { links } or { error }.
 */
export function validateRestrictedAccessLinks(rawLinks) {
  if (rawLinks === undefined || rawLinks === null) {
    return { links: [] };
  }
  if (!Array.isArray(rawLinks)) {
    return { error: 'Protected event access links must be a list.' };
  }
  if (rawLinks.length > MAX_RESTRICTED_LINKS) {
    return {
      error: `At most ${MAX_RESTRICTED_LINKS} protected event access links are allowed.`,
    };
  }

  const seenUrls = new Set();
  const cleaned = [];

  for (const item of rawLinks) {
    if (!item || typeof item !== 'object') {
      return { error: 'Invalid protected event access link entry.' };
    }
    const rawUrl = typeof item.url === 'string' ? item.url.trim() : '';
    const rawLabel = typeof item.label === 'string' ? item.label.trim() : '';

    // Allow empty draft rows to be skipped if both are blank
    if (!rawUrl && !rawLabel) continue;

    const safeUrl = normalizeSafeWebUrl(rawUrl);
    if (!safeUrl) {
      return {
        error:
          'Each protected event access link must have a valid http:// or https:// URL.',
      };
    }

    if (seenUrls.has(safeUrl)) continue;
    seenUrls.add(safeUrl);

    cleaned.push({
      label: (rawLabel || deriveDefaultLinkLabel(safeUrl)).slice(0, 120),
      url: safeUrl,
    });
  }

  return { links: cleaned };
}

export function deriveDefaultLinkLabel(safeUrl) {
  try {
    const host = new URL(safeUrl).hostname.toLowerCase();
    if (host === 'meet.google.com') return 'Join Google Meet';
    if (host === 'forms.office.com' || host === 'forms.microsoft.com') {
      return 'Open Microsoft Form';
    }
    if (host === 'forms.gle' || host === 'docs.google.com') {
      return 'Open Google Form';
    }
    if (host === 'zoom.us' || host.endsWith('.zoom.us')) return 'Join Zoom Meeting';
    if (host === 'teams.microsoft.com' || host === 'teams.live.com') {
      return 'Join Microsoft Teams';
    }
  } catch {
    // ignore
  }
  return 'Open Event Access Link';
}

/**
 * Separates any restricted access links (e.g., Google Meet, Microsoft Forms,
 * Google Forms, Zoom, Teams) out of sanitized event description HTML while
 * preserving all ordinary formatting and safe public hyperlinks.
 *
 * Also neutralizes bare restricted URLs pasted as plain text inside descriptions.
 */
export function separateRestrictedLinksFromHtml(html = '') {
  if (typeof html !== 'string' || !html) {
    return { cleanedHtml: '', extractedLinks: [] };
  }

  const extractedLinks = [];
  const seenUrls = new Set();

  const recordLink = (url, rawLabel) => {
    const safeUrl = normalizeSafeWebUrl(url);
    if (!safeUrl || seenUrls.has(safeUrl)) return safeUrl;
    seenUrls.add(safeUrl);
    const labelText = decodeHtmlEntities(
      String(rawLabel || '').replace(/<[^>]*>/g, '')
    )
      .replace(/\s+/g, ' ')
      .trim();

    const label =
      labelText && !/^https?:\/\//i.test(labelText)
        ? labelText.slice(0, 120)
        : deriveDefaultLinkLabel(safeUrl);

    extractedLinks.push({ label, url: safeUrl });
    return safeUrl;
  };

  // 1. Replace restricted <a ...>...</a> elements with non-linked notice text
  const anchorRegex = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let cleanedHtml = html.replace(anchorRegex, (fullMatch, rawAttrs, innerHtml) => {
    const hrefMatch = rawAttrs.match(
      /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/i
    );
    const rawHref = hrefMatch ? hrefMatch[1] ?? hrefMatch[2] ?? hrefMatch[3] ?? '' : '';
    const decodedHref = decodeHtmlEntities(rawHref).trim();

    if (!isRestrictedAccessUrl(decodedHref)) {
      return fullMatch;
    }

    const safeUrl = recordLink(decodedHref, innerHtml);
    const displayLabel = decodeHtmlEntities(innerHtml.replace(/<[^>]*>/g, ''))
      .replace(/\s+/g, ' ')
      .trim();

    const safeDisplay =
      displayLabel && !/^https?:\/\//i.test(displayLabel)
        ? displayLabel
        : deriveDefaultLinkLabel(safeUrl);

    return `<strong>${escapeHtml(safeDisplay)}</strong> <em>(Protected access link — unlocked after verification)</em>`;
  });

  // 2. Neutralize any bare restricted URLs pasted directly in text outside tags
  const bareUrlRegex =
    /(https?:\/\/[^\s<>"')]+|(?:meet\.google\.com|forms\.office\.com|forms\.microsoft\.com|forms\.gle|docs\.google\.com\/forms|teams\.microsoft\.com|teams\.live\.com|[a-z0-9-]+\.zoom\.us|zoom\.us)\/[^\s<>"')]+)/gi;

  // Split by HTML tags so we never mutate attributes inside remaining safe tags
  const segments = cleanedHtml.split(/(<[^>]+>)/g);
  cleanedHtml = segments
    .map((segment) => {
      if (segment.startsWith('<')) return segment;
      return segment.replace(bareUrlRegex, (match) => {
        if (!isRestrictedAccessUrl(match)) return match;
        const safeUrl = recordLink(match, '');
        return `<em>[${escapeHtml(deriveDefaultLinkLabel(safeUrl))} — unlocked after verification]</em>`;
      });
    })
    .join('');

  return { cleanedHtml, extractedLinks };
}

/**
 * Merges explicitly configured restrictedAccessLinks with any extracted links,
 * preserving order and removing duplicate URLs.
 */
export function mergeRestrictedLinks(primaryLinks = [], extractedLinks = []) {
  const seen = new Set();
  const merged = [];

  for (const item of [...(primaryLinks || []), ...(extractedLinks || [])]) {
    if (!item?.url) continue;
    const safeUrl = normalizeSafeWebUrl(item.url);
    if (!safeUrl || seen.has(safeUrl)) continue;
    seen.add(safeUrl);
    merged.push({
      label: (item.label || deriveDefaultLinkLabel(safeUrl)).slice(0, 120),
      url: safeUrl,
    });
  }

  return merged.slice(0, MAX_RESTRICTED_LINKS);
}

/**
 * Collects all protected access links for an event on the server (explicit links
 * plus any legacy restricted links still sitting in an older record's description).
 * NEVER call this for unauthenticated or unverified public responses.
 */
export function collectProtectedEventLinks(event) {
  if (!event) return [];
  const explicit = Array.isArray(event.restrictedAccessLinks)
    ? event.restrictedAccessLinks
    : [];
  const { extractedLinks } = separateRestrictedLinksFromHtml(
    event.description || ''
  );
  return mergeRestrictedLinks(explicit, extractedLinks);
}

/**
 * Strips restricted access links and sensitive data before returning an event
 * to public visitors or competitors.
 *
 * Admins (when includeRestrictedForAdmin = true) receive restrictedAccessLinks
 * and full participant/waitlist info for event management.
 */
export function toPublicEventObject(
  eventDoc,
  {
    includeRestrictedForAdmin = false,
    viewerUserId = null,
    isAdminViewer = false,
  } = {}
) {
  if (!eventDoc) return null;

  const raw =
    typeof eventDoc.toObject === 'function'
      ? eventDoc.toObject()
      : { ...eventDoc };

  const { cleanedHtml, extractedLinks } = separateRestrictedLinksFromHtml(
    raw.description || ''
  );
  const allProtectedLinks = mergeRestrictedLinks(
    raw.restrictedAccessLinks || [],
    extractedLinks
  );

  const isPaid = resolveEventIsPaid(raw);

  // Preserve participants & waitlist compatibility while avoiding exposing other users'
  // personal emails/details to unauthenticated visitors or other competitors.
  const participants = (raw.participants || []).map((p) => {
    const pid = p?._id ? String(p._id) : String(p);
    if (isAdminViewer || (viewerUserId && pid === String(viewerUserId))) {
      return p;
    }
    return { _id: pid };
  });

  const waitlist = (raw.waitlist || []).map((w) => {
    const uid = w?.user?._id ? String(w.user._id) : String(w?.user || '');
    if (isAdminViewer || (viewerUserId && uid === String(viewerUserId))) {
      return w;
    }
    return {
      _id: w._id,
      user: uid,
      status: w.status,
    };
  });

  const result = {
    ...raw,
    description: cleanedHtml,
    isPaid,
    upiId: isPaid ? raw.upiId || '' : '',
    paymentInstructions: isPaid ? raw.paymentInstructions || '' : '',
    paymentQrImageUrl: isPaid ? raw.paymentQrImageUrl || '' : '',
    hasRestrictedLinks: allProtectedLinks.length > 0,
    restrictedLinksCount: allProtectedLinks.length,
    participants,
    waitlist,
  };

  if (includeRestrictedForAdmin && isAdminViewer) {
    result.restrictedAccessLinks = allProtectedLinks;
  } else {
    delete result.restrictedAccessLinks;
  }

  return result;
}

/**
 * Pure authorization check for unlocking restricted event access links.
 * Enforces every security invariant on the backend:
 * 1. Admins may inspect links.
 * 2. Paid events (isPaid === true) STRICTLY require paymentSubmission.status === 'Paid'
 *    AND user registration ownership.
 * 3. Pending or Rejected payments ALWAYS stay locked.
 * 4. Legacy paid events (isPaid === undefined && registrationFee > 0) unlock if
 *    paymentSubmission.status === 'Paid' OR user was already an approved participant
 *    with no pending/rejected payment submission.
 * 5. Free events follow existing registration rules (approved participant).
 */
export function evaluateEventAccessAuthorization({
  event,
  userId,
  role,
  paymentSubmission = null,
}) {
  if (!event || !userId) {
    return {
      allowed: false,
      reason: 'Authentication required to access event links.',
    };
  }

  if (role === 'admin') {
    return { allowed: true, reason: 'Admin access granted.' };
  }

  const uid = String(userId);
  const isParticipant = (event.participants || []).some(
    (p) => String(p?._id || p) === uid
  );
  const waitlistEntry = (event.waitlist || []).find(
    (w) => String(w?.user?._id || w?.user) === uid
  );
  const isRegistered = isParticipant || Boolean(waitlistEntry);

  if (!isRegistered) {
    return {
      allowed: false,
      paymentStatus: null,
      reason: 'You must register for this event before accessing event links.',
    };
  }

  const isPaid = resolveEventIsPaid(event);

  if (!isPaid) {
    // Free event: follow existing registration rules
    if (isParticipant) {
      return {
        allowed: true,
        paymentStatus: 'Free',
        reason: 'Free event registration verified.',
      };
    }

    if (waitlistEntry?.status === 'rejected') {
      return {
        allowed: false,
        paymentStatus: 'Free',
        reason: 'Your registration for this event was not approved.',
      };
    }

    return {
      allowed: false,
      paymentStatus: 'Free',
      reason:
        'Your free event registration is pending approval. Access links will unlock once approved.',
    };
  }

  // Paid event: strictly verify ownership & payment status
  if (paymentSubmission && String(paymentSubmission.user?._id || paymentSubmission.user) !== uid) {
    return {
      allowed: false,
      paymentStatus: null,
      reason: 'Payment record does not belong to the authenticated user.',
    };
  }

  const payStatus = paymentSubmission?.status || null;

  if (payStatus === 'Paid' && isParticipant) {
    return {
      allowed: true,
      paymentStatus: 'Paid',
      reason: 'Payment verified by JuriLingo administration.',
    };
  }

  if (payStatus === 'Pending Verification') {
    return {
      allowed: false,
      paymentStatus: 'Pending Verification',
      reason: PENDING_VERIFICATION_NOTICE,
    };
  }

  if (payStatus === 'Rejected') {
    return {
      allowed: false,
      paymentStatus: 'Rejected',
      reason:
        'Your previous payment verification was rejected. Please resubmit valid UPI payment proof to unlock the event access link.',
    };
  }

  // Backward compatibility for historical paid events created before manual UPI tracking
  // where an admin had already approved the participant directly.
  if (event.isPaid === undefined && isParticipant && !paymentSubmission) {
    return {
      allowed: true,
      paymentStatus: 'Paid',
      reason: 'Existing verified registration.',
    };
  }

  return {
    allowed: false,
    paymentStatus: payStatus || 'Not Submitted',
    reason:
      'Please submit your UPI payment details (UTR and screenshot) and wait for admin verification to unlock the event access link.',
  };
}
