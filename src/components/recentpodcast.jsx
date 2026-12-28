'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { PlayCircle, Mic2, ChevronRight, Calendar } from 'lucide-react';
import LiteYouTubeEmbed from '@/components/LiteYouTubeEmbed';
import ScrollReveal from '@/components/ScrollReveal';
import {
  formatPodcastDate,
  getEffectivePodcastDate,
} from '@/lib/podcastUtils';

const RecentPodcasts = ({ initialPodcasts = null }) => {
  const colors = {
    teal: '#005F63',
    bgSection: '#F5F5F0',
  };

  const hasInitialData = Array.isArray(initialPodcasts);
  const [podcasts, setPodcasts] = useState(
    hasInitialData ? initialPodcasts : []
  );
  const [loading, setLoading] = useState(!hasInitialData);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (hasInitialData) {
      setPodcasts(initialPodcasts);
      setLoading(false);
      return;
    }

    let cancelled = false;

    const fetchPodcasts = async () => {
      try {
        const response = await fetch('/api/podcast?limit=3');
        const data = await response.json();

        if (!cancelled) {
          if (data.success) {
            setPodcasts((data.podcasts || []).slice(0, 3));
          } else {
            setError(data.message || 'Failed to load podcasts');
          }
        }
      } catch {
        if (!cancelled) setError('Failed to load podcasts');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    fetchPodcasts();

    return () => {
      cancelled = true;
    };
  }, [hasInitialData, initialPodcasts]);

  const gridClass =
    podcasts.length === 2
      ? 'grid grid-cols-1 md:grid-cols-2 gap-8 max-w-5xl mx-auto'
      : 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8';

  return (
    <section
      className="w-full py-16"
      style={{ backgroundColor: colors.bgSection }}
    >
      <div className="max-w-7xl mx-auto px-4 md:px-8">
        <div className="flex items-end justify-between gap-4 mb-10">
          <div>
            <div className="flex items-center gap-2 text-[#005F63] mb-2">
              <Mic2 size={20} />
              <span className="text-sm font-bold uppercase tracking-[0.18em]">
                Podcasts &amp; Videos
              </span>
            </div>
            <h2
              className="text-2xl md:text-3xl font-bold font-serif"
              style={{ color: colors.teal }}
            >
              Spotlight: Legal Voices
            </h2>
            <p className="text-gray-500 text-sm mt-1">
              Conversations, interviews, and practical insights from legal experts.
            </p>
          </div>

          <Link
            href="/podcasts"
            className="group hidden sm:inline-flex items-center gap-1 text-[#005F63] font-semibold text-sm hover:underline shrink-0"
          >
            View All Podcasts <ChevronRight size={17} className="transition-transform duration-200 group-hover:translate-x-0.5" />
          </Link>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="bg-white rounded-xl overflow-hidden shadow-sm border border-gray-100"
              >
                <div className="aspect-video w-full jl-shimmer" />
                <div className="p-5">
                  <div className="h-6 jl-shimmer rounded w-3/4 mb-2" />
                  <div className="h-4 jl-shimmer rounded w-1/2" />
                </div>
              </div>
            ))}
          </div>
        ) : error ? (
          <p className="text-center text-red-600">{error}</p>
        ) : podcasts.length === 0 ? (
          <div className="rounded-xl bg-white border border-gray-200 p-10 text-center">
            <p className="text-gray-600 text-sm">
              No podcasts available at the moment.
            </p>
          </div>
        ) : (
          <div className={gridClass}>
            {podcasts.map((pod, index) => (
              <ScrollReveal key={pod._id} delayMs={index * 60} className="h-full">
              <div
                className="jl-card h-full bg-white rounded-xl overflow-hidden shadow-md border border-transparent flex flex-col"
              >
                {/* Lightweight click-to-play YouTube facade */}
                <LiteYouTubeEmbed videoId={pod.youtubeId} title={pod.title} />

                {/* Content */}
                <div className="p-5 grow flex flex-col">
                  {getEffectivePodcastDate(pod) && (
                    <div className="flex items-center text-xs text-[#C59D5F] font-bold uppercase tracking-wider mb-2">
                      <Calendar size={13} className="mr-1.5 text-[#E3B65B] shrink-0" />
                      <span>{formatPodcastDate(getEffectivePodcastDate(pod))}</span>
                    </div>
                  )}
                  <h3 className="text-lg font-bold text-gray-800 mb-3 line-clamp-2">
                    {pod.title}
                  </h3>
                  {pod.youtubeUrl && (
                    <a
                      href={pod.youtubeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center text-sm text-[#005F63] font-medium hover:underline mt-auto"
                    >
                      <PlayCircle size={16} className="mr-1.5" />
                      Watch on YouTube
                    </a>
                  )}
                </div>
              </div>
              </ScrollReveal>
            ))}
          </div>
        )}

        <div className="mt-6 sm:hidden">
          <Link
            href="/podcasts"
            className="inline-flex items-center gap-1 text-[#005F63] font-semibold text-sm"
          >
            View All Podcasts <ChevronRight size={17} />
          </Link>
        </div>
      </div>
    </section>
  );
};

export default RecentPodcasts;
