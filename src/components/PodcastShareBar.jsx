"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Link2,
  Linkedin,
  MessageCircle,
  Share2,
} from "lucide-react";
import { getClientConfiguredOrigin } from "@/lib/blogShare";
import {
  buildCanonicalPodcastUrl,
  buildPodcastLinkedInShareUrl,
  buildPodcastNativeShareData,
  buildPodcastWhatsAppShareUrl,
  getPodcastCanonicalPath,
} from "@/lib/podcastUtils";

const fallbackCopyText = (text) => {
  if (typeof document === "undefined" || !document.body) return false;
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.top = "0";
  textarea.style.left = "-9999px";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);

  try {
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    document.body.removeChild(textarea);
  }
};

const PodcastShareBar = ({
  podcastId,
  title,
  description = "",
  canonicalUrl = "",
}) => {
  const [resolvedUrl, setResolvedUrl] = useState(canonicalUrl || "");
  const [canNativeShare, setCanNativeShare] = useState(false);
  const [copyState, setCopyState] = useState("idle"); // "idle" | "copied" | "error"
  const resetTimerRef = useRef(null);

  useEffect(() => {
    const rafId = window.requestAnimationFrame(() => {
      setCanNativeShare(
        typeof navigator !== "undefined" && typeof navigator.share === "function"
      );

      if (!canonicalUrl && podcastId) {
        const configuredOrigin = getClientConfiguredOrigin();
        const origin = configuredOrigin || window.location?.origin || "";
        const built = buildCanonicalPodcastUrl({ podcastId, origin });
        if (built) setResolvedUrl(built);
      }
    });

    return () => {
      window.cancelAnimationFrame(rafId);
      if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
    };
  }, [canonicalUrl, podcastId]);

  const activeUrl =
    resolvedUrl || canonicalUrl || getPodcastCanonicalPath(podcastId);

  const whatsappHref = useMemo(
    () => buildPodcastWhatsAppShareUrl({ title, url: activeUrl }),
    [title, activeUrl]
  );

  const linkedInHref = useMemo(
    () => buildPodcastLinkedInShareUrl({ url: activeUrl }),
    [activeUrl]
  );

  const scheduleReset = () => {
    if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
    resetTimerRef.current = setTimeout(() => setCopyState("idle"), 2500);
  };

  const handleCopy = async () => {
    const urlToCopy =
      resolvedUrl ||
      canonicalUrl ||
      (typeof window !== "undefined"
        ? buildCanonicalPodcastUrl({
            podcastId,
            origin: window.location.origin,
          })
        : "");

    if (!urlToCopy) {
      setCopyState("error");
      scheduleReset();
      return;
    }

    let copied = false;
    if (
      typeof navigator !== "undefined" &&
      navigator.clipboard &&
      typeof navigator.clipboard.writeText === "function"
    ) {
      try {
        await navigator.clipboard.writeText(urlToCopy);
        copied = true;
      } catch {
        copied = fallbackCopyText(urlToCopy);
      }
    } else {
      copied = fallbackCopyText(urlToCopy);
    }

    setCopyState(copied ? "copied" : "error");
    scheduleReset();
  };

  const handleNativeShare = async () => {
    if (
      typeof navigator === "undefined" ||
      typeof navigator.share !== "function"
    ) {
      return;
    }

    const urlToShare =
      resolvedUrl ||
      canonicalUrl ||
      buildCanonicalPodcastUrl({
        podcastId,
        origin: window.location.origin,
      });

    try {
      await navigator.share(
        buildPodcastNativeShareData({
          title,
          description,
          url: urlToShare,
        })
      );
    } catch (err) {
      if (err?.name !== "AbortError") {
        // Fallback quietly; explicit buttons remain available
      }
    }
  };

  return (
    <div className="pt-6 mt-6 border-t border-gray-100">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-2 text-sm font-bold text-[#002B36]">
          <Share2 size={16} className="text-[#005F63]" />
          <span>Share this Episode</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopy}
            className="jl-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#F5F5F0] text-[#005F63] hover:bg-[#005F63] hover:text-white border border-gray-200 cursor-pointer"
          >
            {copyState === "copied" ? (
              <>
                <Check size={14} />
                Link Copied!
              </>
            ) : (
              <>
                <Link2 size={14} />
                Copy Link
              </>
            )}
          </button>

          {whatsappHref && (
            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="jl-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#F5F5F0] text-[#005F63] hover:bg-[#005F63] hover:text-white border border-gray-200"
            >
              <MessageCircle size={14} />
              WhatsApp
            </a>
          )}

          {linkedInHref && (
            <a
              href={linkedInHref}
              target="_blank"
              rel="noopener noreferrer"
              className="jl-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#F5F5F0] text-[#005F63] hover:bg-[#005F63] hover:text-white border border-gray-200"
            >
              <Linkedin size={14} />
              LinkedIn
            </a>
          )}

          {canNativeShare && (
            <button
              type="button"
              onClick={handleNativeShare}
              className="jl-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#E3B65B] text-[#002B36] hover:brightness-105 cursor-pointer"
            >
              <Share2 size={14} />
              Share
            </button>
          )}
        </div>
      </div>

      {copyState === "error" && (
        <p role="status" aria-live="polite" className="text-xs text-amber-700 mt-2">
          Unable to access clipboard automatically. Please copy the page URL from your browser address bar.
        </p>
      )}
    </div>
  );
};

export default PodcastShareBar;
