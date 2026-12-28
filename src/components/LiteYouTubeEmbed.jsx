'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import { Play } from 'lucide-react';

/**
 * Lightweight YouTube click-to-play facade.
 * Renders a lazy-loaded thumbnail until the user interacts (desktop or mobile),
 * avoiding ~500 KB–1 MB+ of eager YouTube iframe JavaScript per video on load.
 */
const LiteYouTubeEmbed = ({ videoId, title }) => {
  const [activated, setActivated] = useState(false);

  if (!videoId) {
    return (
      <div className="aspect-video w-full bg-gray-900 flex items-center justify-center text-gray-400 text-xs">
        Video unavailable
      </div>
    );
  }

  const safeTitle = title || 'JuriLingo Video';
  const thumbnailUrl = `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/hqdefault.jpg`;

  if (activated) {
    return (
      <div className="aspect-video w-full bg-black relative">
        <iframe
          className="absolute inset-0 w-full h-full"
          src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?autoplay=1&rel=0`}
          title={safeTitle}
          frameBorder="0"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
        />
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => setActivated(true)}
      aria-label={`Play video: ${safeTitle}`}
      className="aspect-video w-full bg-black relative block overflow-hidden group cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E3B65B]"
    >
      <Image
        src={thumbnailUrl}
        alt={safeTitle}
        fill
        sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
        loading="lazy"
        className="jl-img-fade object-cover transition-transform duration-300 group-hover:scale-105"
      />
      <div className="absolute inset-0 bg-black/30 group-hover:bg-black/40 transition-colors flex items-center justify-center">
        <span className="w-16 h-16 rounded-full bg-[#005F63]/95 group-hover:bg-[#E3B65B] text-white group-hover:text-[#002B36] flex items-center justify-center shadow-lg transition-all duration-200 transform group-hover:scale-105 group-active:scale-95">
          <Play size={28} className="ml-1 fill-current" />
        </span>
      </div>
    </button>
  );
};

export default LiteYouTubeEmbed;
