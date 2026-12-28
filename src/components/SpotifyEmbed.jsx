"use client";

import React from "react";
import {
  buildSpotifyEmbedUrl,
  parseSpotifyPodcastUrl,
} from "@/lib/podcastUtils";

/**
 * Official Spotify Embed player (zero external packages, zero API keys).
 * Always constructs the iframe src strictly from validated Spotify type & 22-char ID.
 */
const SpotifyEmbed = ({
  spotifyId = "",
  spotifyType = "",
  spotifyUrl = "",
  title = "JuriLingo Podcast on Spotify",
  compact = false,
  className = "",
}) => {
  let embedUrl = buildSpotifyEmbedUrl(spotifyType, spotifyId);

  if (!embedUrl && spotifyUrl) {
    const parsed = parseSpotifyPodcastUrl(spotifyUrl);
    if (!parsed.error && !parsed.empty) {
      embedUrl = parsed.embedUrl;
    }
  }

  if (!embedUrl) {
    return null;
  }

  const safeTitle = title
    ? `Spotify player: ${String(title).trim()}`
    : "JuriLingo Podcast on Spotify";
  const height = compact ? 152 : 232;

  return (
    <div className={`w-full overflow-hidden rounded-xl ${className}`.trim()}>
      <iframe
        src={embedUrl}
        title={safeTitle}
        width="100%"
        height={height}
        frameBorder="0"
        loading="lazy"
        allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
        className="w-full border-0 block rounded-xl"
      />
    </div>
  );
};

export default SpotifyEmbed;
