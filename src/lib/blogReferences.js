import { decodeHtmlEntities } from "./eventUtils.js";

function parseAttributes(rawAttrs = "") {
  const attrs = {};
  const attrRegex =
    /([a-zA-Z0-9_-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
  let match;
  while ((match = attrRegex.exec(rawAttrs)) !== null) {
    const key = match[1].toLowerCase();
    const rawVal = match[2] ?? match[3] ?? match[4] ?? "";
    attrs[key] = decodeHtmlEntities(rawVal);
  }
  return attrs;
}

/**
 * Pure-JS, SSR-safe extractor for blog footnotes and legal citations.
 * Produces identical output on server and client (no DOMParser / window dependency),
 * eliminating React hydration mismatches while keeping SSR HTML complete.
 */
export function extractBlogReferences(html = "") {
  if (typeof html !== "string" || !html) {
    return { footnotes: [], citations: [] };
  }

  const footnotes = [];
  const citations = [];
  const seenFootnotes = new Set();
  const seenCitations = new Set();

  const supTagRegex = /<sup\b([^>]*)>/gi;
  let match;

  while ((match = supTagRegex.exec(html)) !== null) {
    const attrs = parseAttributes(match[1]);

    if (attrs["data-footnote-id"] !== undefined) {
      const id = attrs["data-footnote-id"] || `footnote-${footnotes.length + 1}`;
      const text = String(attrs["data-footnote-text"] || "");
      if (!seenFootnotes.has(id) && text.trim()) {
        seenFootnotes.add(id);
        footnotes.push({
          id,
          number: String(attrs["data-footnote-number"] || footnotes.length + 1),
          text,
          url: String(attrs["data-footnote-url"] || ""),
        });
      }
    }

    if (attrs["data-citation-id"] !== undefined) {
      const id = attrs["data-citation-id"] || `citation-${citations.length + 1}`;
      const text = String(attrs["data-citation-text"] || "");
      if (!seenCitations.has(id) && text.trim()) {
        seenCitations.add(id);
        citations.push({
          id,
          number: String(attrs["data-citation-number"] || citations.length + 1),
          text,
          url: String(attrs["data-citation-url"] || ""),
        });
      }
    }
  }

  return { footnotes, citations };
}
