"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Youtube, Trash2, Calendar, Pencil, Headphones, ExternalLink } from "lucide-react";
import LiteYouTubeEmbed from "@/components/LiteYouTubeEmbed";
import SpotifyEmbed from "@/components/SpotifyEmbed";
import { useAuth } from "@/app/contexts/AuthContext";
import ScrollReveal from "@/components/ScrollReveal";
import {
  extractYouTubeId,
  formatPodcastDate,
  getEffectivePodcastDate,
  resolvePodcastSpotifyData,
} from "@/lib/podcastUtils";

const PodcastsList = ({ initialPodcasts = null }) => {
  const hasInitialData = Array.isArray(initialPodcasts);
  const [podcasts, setPodcasts] = useState(
    hasInitialData ? initialPodcasts : []
  );
  const { isAdmin } = useAuth();
  const [loading, setLoading] = useState(!hasInitialData);
  const [error, setError] = useState("");
  const [deletingId, setDeletingId] = useState(null);
  const colors = { teal: "#005F63", gold: "#E3B65B", bg: "#F5F5F0" };

  useEffect(() => {
    if (hasInitialData) {
      setPodcasts(initialPodcasts);
      setLoading(false);
      return;
    }

    let cancelled = false;

    const fetchData = async () => {
      try {
        setLoading(true);
        setError("");

        // Fetch podcasts
        const res = await fetch("/api/podcast", { method: "GET" });
        const data = await res.json().catch(() => null);

        if (!res.ok) {
          throw new Error(data?.message || "Failed to fetch podcasts");
        }

        if (!cancelled) {
          setPodcasts(data?.podcasts || []);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err.message || "Something went wrong while fetching podcasts"
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    fetchData();

    return () => {
      cancelled = true;
    };
  }, [hasInitialData, initialPodcasts]);

  const handleDelete = async (podcastId, title) => {
    const confirmed = window.confirm(
      `Are you sure you want to delete "${title}"? This action cannot be undone.`
    );

    if (!confirmed) return;

    setDeletingId(podcastId);

    try {
      const response = await fetch(`/api/podcast/by-id/${podcastId}`, {
        method: 'DELETE',
        credentials: 'include',
      });

      const data = await response.json();

      if (data.success) {
        alert('Podcast deleted successfully!');
        // Remove from local state
        setPodcasts(podcasts.filter(p => p._id !== podcastId));
      } else {
        alert(data.message || 'Failed to delete podcast');
      }
    } catch (err) {
      console.error('Error deleting podcast:', err);
      alert('Failed to delete podcast. Please try again.');
    } finally {
      setDeletingId(null);
    }
  };

  const formatDate = (podcast) =>
    formatPodcastDate(getEffectivePodcastDate(podcast), "N/A");

  return (
    <div
      className="grow w-full py-12 px-4 md:px-8"
      style={{ backgroundColor: colors.bg }}
    >
      <div className="max-w-7xl mx-auto">
        <div className="text-center mb-12">
          <h2 className="text-4xl font-bold font-serif text-[#002B36] mb-4">
            Podcasts
          </h2>
          <p className="text-gray-600 max-w-2xl mx-auto">
            Watch and listen to expert discussions, tutorials, and competition
            highlights.
          </p>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="bg-white rounded-xl shadow-md overflow-hidden border border-gray-100"
              >
                <div className="aspect-video w-full jl-shimmer" />
                <div className="p-5 space-y-2">
                  <div className="h-4 jl-shimmer rounded w-1/4" />
                  <div className="h-5 jl-shimmer rounded w-3/4" />
                  <div className="h-3 jl-shimmer rounded w-1/3" />
                </div>
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="text-center py-20 text-red-500">{error}</div>
        ) : podcasts.length === 0 ? (
          <div className="text-center py-20 text-gray-500">
            No podcasts available yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {podcasts.map((podcast, index) => {
              const videoId =
                podcast.youtubeId || extractYouTubeId(podcast.youtubeUrl || "");
              const spotify = resolvePodcastSpotifyData(podcast);
              const hasYoutube = Boolean(videoId);
              const hasSpotify = Boolean(spotify.spotifyId);

              return (
                <ScrollReveal key={podcast._id} delayMs={(index % 3) * 60} className="h-full">
                <div
                  className="jl-card h-full bg-white rounded-xl shadow-md overflow-hidden flex flex-col border border-gray-100"
                >
                  {/* Primary Media Area: YouTube when present, otherwise Spotify */}
                  {hasYoutube ? (
                    <div className="aspect-video w-full bg-black relative group">
                      <LiteYouTubeEmbed videoId={videoId} title={podcast.title} />
                    </div>
                  ) : hasSpotify ? (
                    <div className="w-full bg-[#002B36] p-3">
                      <SpotifyEmbed
                        spotifyId={spotify.spotifyId}
                        spotifyType={spotify.spotifyType}
                        title={podcast.title}
                        compact={false}
                      />
                    </div>
                  ) : (
                    <div className="aspect-video w-full bg-black relative flex flex-col items-center justify-center text-gray-400">
                      <Youtube size={40} className="mb-2 opacity-40" />
                      <span className="text-xs">Media unavailable</span>
                    </div>
                  )}

                  {/* Content Area */}
                  <div className="p-5 grow flex flex-col">
                    <div className="flex items-center gap-2 text-xs text-[#E3B65B] font-bold uppercase tracking-wider mb-2">
                      {hasYoutube ? (
                        <Youtube size={14} className="shrink-0" />
                      ) : (
                        <Headphones size={14} className="shrink-0" />
                      )}
                      <span>
                        {hasYoutube && hasSpotify
                          ? "Video & Audio Episode"
                          : hasSpotify
                          ? "Spotify Episode"
                          : "Episode"}
                      </span>
                    </div>
                    <h3 className="text-lg font-bold text-[#002B36] mb-3 line-clamp-2 leading-tight">
                      {podcast.title}
                    </h3>

                    {/* Compact Spotify Player for Dual-Platform Episodes */}
                    {hasYoutube && hasSpotify && (
                      <div className="mb-4">
                        <SpotifyEmbed
                          spotifyId={spotify.spotifyId}
                          spotifyType={spotify.spotifyType}
                          title={podcast.title}
                          compact
                        />
                      </div>
                    )}

                    {/* Footer of card */}
                    <div className="mt-auto pt-4 border-t border-gray-50">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-gray-500 mb-3">
                        <span className="inline-flex items-center">
                          <Calendar size={13} className="mr-1.5 text-[#E3B65B] shrink-0" />
                          <span>{formatDate(podcast)}</span>
                        </span>

                        {hasSpotify && spotify.spotifyUrl && (
                          <a
                            href={spotify.spotifyUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[#005F63] font-semibold hover:underline"
                          >
                            <Headphones size={13} />
                            Listen on Spotify
                            <ExternalLink size={11} />
                          </a>
                        )}
                      </div>

                      {/* Admin Edit & Delete Buttons */}
                      {isAdmin && (
                        <div className="space-y-2">
                          <Link
                            href={`/podcasts/edit/${podcast._id}`}
                            className="jl-btn w-full py-2 rounded-md font-bold text-white hover:brightness-110 flex items-center justify-center gap-2 text-sm"
                            style={{ backgroundColor: colors.teal }}
                          >
                            <Pencil size={14} />
                            Edit Podcast
                          </Link>

                          <button
                            onClick={() => handleDelete(podcast._id, podcast.title)}
                            disabled={deletingId === podcast._id}
                            className="jl-btn w-full py-2 rounded-md font-bold text-white hover:brightness-110 flex items-center justify-center gap-2 bg-red-600 hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed text-sm"
                          >
                            <Trash2 size={14} />
                            {deletingId === podcast._id ? 'Deleting...' : 'Delete Podcast'}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
                </ScrollReveal>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export default PodcastsList;