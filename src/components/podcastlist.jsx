"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Youtube,
  Trash2,
  Calendar,
  Pencil,
  Headphones,
  ExternalLink,
  Search,
  X,
  ArrowUpDown,
  RotateCcw,
  ChevronRight,
  Heart,
  Eye,
} from "lucide-react";
import LiteYouTubeEmbed from "@/components/LiteYouTubeEmbed";
import SpotifyEmbed from "@/components/SpotifyEmbed";
import { useAuth } from "@/app/contexts/AuthContext";
import ScrollReveal from "@/components/ScrollReveal";
import {
  MAX_PODCAST_SEARCH_LENGTH,
  PODCAST_CATEGORIES,
  PODCAST_SORT_OPTIONS,
  buildPodcastExcerpt,
  extractYouTubeId,
  filterAndSortPodcasts,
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

  // Instant client-side discovery state (operates on SSR-preloaded list with 0 extra DB calls)
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [sortBy, setSortBy] = useState("latest");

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
        method: "DELETE",
        credentials: "include",
      });

      const data = await response.json();

      if (data.success) {
        alert("Podcast deleted successfully!");
        setPodcasts((prev) => prev.filter((p) => p._id !== podcastId));
      } else {
        alert(data.message || "Failed to delete podcast");
      }
    } catch (err) {
      console.error("Error deleting podcast:", err);
      alert("Failed to delete podcast. Please try again.");
    } finally {
      setDeletingId(null);
    }
  };

  const categoryCounts = useMemo(() => {
    const counts = { all: podcasts.length };
    for (const cat of PODCAST_CATEGORIES) {
      counts[cat] = 0;
    }
    for (const pod of podcasts) {
      if (pod?.category && Object.prototype.hasOwnProperty.call(counts, pod.category)) {
        counts[pod.category] += 1;
      }
    }
    return counts;
  }, [podcasts]);

  const visiblePodcasts = useMemo(
    () =>
      filterAndSortPodcasts(podcasts, {
        category: selectedCategory,
        query: searchQuery,
        sort: sortBy,
      }),
    [podcasts, selectedCategory, searchQuery, sortBy]
  );

  const hasActiveFilters = Boolean(
    searchQuery.trim() || selectedCategory !== "all" || sortBy !== "latest"
  );

  const resetFilters = () => {
    setSearchQuery("");
    setSelectedCategory("all");
    setSortBy("latest");
  };

  const formatDate = (podcast) =>
    formatPodcastDate(getEffectivePodcastDate(podcast), "N/A");

  const renderCard = (podcast) => {
    const videoId =
      podcast.youtubeId || extractYouTubeId(podcast.youtubeUrl || "");
    const spotify = resolvePodcastSpotifyData(podcast);
    const hasYoutube = Boolean(videoId);
    const hasSpotify = Boolean(spotify.spotifyId);
    const excerpt =
      typeof podcast.excerpt === "string" && podcast.excerpt.trim()
        ? podcast.excerpt.trim()
        : buildPodcastExcerpt(podcast.description || "");

    return (
      <div className="jl-card h-full bg-white rounded-xl shadow-md overflow-hidden flex flex-col border border-gray-100">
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
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <div className="flex items-center gap-1.5 text-xs text-[#E3B65B] font-bold uppercase tracking-wider">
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

            {podcast.category && (
              <span className="inline-block px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#005F63]/10 text-[#005F63] shrink-0">
                {podcast.category}
              </span>
            )}
          </div>

          <h3 className="text-lg font-bold text-[#002B36] mb-2 line-clamp-2 leading-tight">
            <Link
              href={`/podcasts/${podcast._id}`}
              className="hover:text-[#005F63] transition-colors"
            >
              {podcast.title}
            </Link>
          </h3>

          {/* Compact 2-line plain-text excerpt (rendered only when description exists) */}
          {excerpt && (
            <p className="text-sm text-gray-600 line-clamp-2 leading-relaxed mb-3">
              {excerpt}
            </p>
          )}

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
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-gray-500 mb-2.5">
              <span className="inline-flex items-center">
                <Calendar
                  size={13}
                  className="mr-1.5 text-[#E3B65B] shrink-0"
                />
                <span>{formatDate(podcast)}</span>
              </span>

              <div className="flex items-center gap-3 text-gray-500">
                <span className="inline-flex items-center gap-1">
                  <Heart size={13} className="text-gray-400" />
                  {Math.max(0, Number(podcast.likesCount) || 0)}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Eye size={13} className="text-gray-400" />
                  {Math.max(0, Number(podcast.viewsCount) || 0)}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs mb-3">
              {hasSpotify && spotify.spotifyUrl ? (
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
              ) : (
                <span />
              )}

              <Link
                href={`/podcasts/${podcast._id}`}
                className="group inline-flex items-center gap-0.5 text-[#005F63] font-semibold hover:underline"
              >
                View Episode
                <ChevronRight
                  size={13}
                  className="transition-transform duration-200 group-hover:translate-x-0.5"
                />
              </Link>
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
                  {deletingId === podcast._id
                    ? "Deleting..."
                    : "Delete Podcast"}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div
      className="grow w-full py-12 px-4 md:px-8"
      style={{ backgroundColor: colors.bg }}
    >
      <div className="max-w-7xl mx-auto">
        <div className="text-center mb-10">
          <h2 className="text-4xl font-bold font-serif text-[#002B36] mb-4">
            Podcasts
          </h2>
          <p className="text-gray-600 max-w-2xl mx-auto">
            Watch and listen to expert discussions, tutorials, and competition
            highlights.
          </p>
        </div>

        {/* Discovery Bar: Search, Sort & Category Filters */}
        {!loading && !error && podcasts.length > 0 && (
          <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4 md:p-5 mb-8 space-y-4">
            <div className="flex flex-col sm:flex-row gap-3">
              {/* Search by title */}
              <div className="relative flex-1">
                <Search
                  size={18}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
                />
                <input
                  type="text"
                  value={searchQuery}
                  maxLength={MAX_PODCAST_SEARCH_LENGTH}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search podcasts by title..."
                  aria-label="Search podcasts by title"
                  className="jl-input w-full pl-10 pr-10 py-2.5 text-sm border border-gray-200 rounded-lg text-gray-800 placeholder-gray-400 focus:outline-none focus:border-[#005F63] focus:ring-2 focus:ring-[#005F63]/15"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    aria-label="Clear search"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors"
                  >
                    <X size={16} />
                  </button>
                )}
              </div>

              {/* Sort dropdown */}
              <div className="relative sm:w-56 shrink-0">
                <ArrowUpDown
                  size={16}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
                />
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                  aria-label="Sort podcasts"
                  className="jl-input w-full pl-10 pr-4 py-2.5 text-sm border border-gray-200 rounded-lg bg-white text-gray-700 font-medium focus:outline-none focus:border-[#005F63] focus:ring-2 focus:ring-[#005F63]/15"
                >
                  {PODCAST_SORT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Category filter pills */}
            <div
              role="group"
              aria-label="Filter podcasts by category"
              className="flex items-center gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0"
            >
              <button
                type="button"
                onClick={() => setSelectedCategory("all")}
                aria-pressed={selectedCategory === "all"}
                className={`jl-btn shrink-0 px-3.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer ${
                  selectedCategory === "all"
                    ? "bg-[#005F63] text-white shadow-sm"
                    : "bg-[#F5F5F0] text-gray-700 hover:bg-gray-200"
                }`}
              >
                All Podcasts ({categoryCounts.all})
              </button>

              {PODCAST_CATEGORIES.map((cat) => {
                const isSelected = selectedCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    aria-pressed={isSelected}
                    className={`jl-btn shrink-0 px-3.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer ${
                      isSelected
                        ? "bg-[#005F63] text-white shadow-sm"
                        : "bg-[#F5F5F0] text-gray-700 hover:bg-gray-200"
                    }`}
                  >
                    {cat} ({categoryCounts[cat] || 0})
                  </button>
                );
              })}
            </div>

            {/* Active results summary & reset */}
            {hasActiveFilters && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-gray-100 text-xs text-gray-500">
                <span>
                  Showing <strong className="text-[#002B36]">{visiblePodcasts.length}</strong> of{" "}
                  <strong className="text-[#002B36]">{podcasts.length}</strong>{" "}
                  podcast{podcasts.length === 1 ? "" : "s"}
                  {selectedCategory !== "all" ? ` in ${selectedCategory}` : ""}
                  {searchQuery.trim() ? ` matching "${searchQuery.trim()}"` : ""}
                </span>

                <button
                  type="button"
                  onClick={resetFilters}
                  className="inline-flex items-center gap-1 font-semibold text-[#005F63] hover:underline cursor-pointer"
                >
                  <RotateCcw size={13} />
                  Reset Filters
                </button>
              </div>
            )}
          </div>
        )}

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
        ) : visiblePodcasts.length === 0 ? (
          <div className="jl-tab-panel bg-white rounded-xl border border-gray-200 p-12 text-center shadow-sm">
            <Search size={34} className="mx-auto text-[#005F63]/70 mb-3" />
            <h3 className="text-lg font-bold text-[#002B36] mb-1">
              No matching podcasts found
            </h3>
            <p className="text-sm text-gray-500 max-w-md mx-auto mb-5">
              Try a different title keyword or clear your selected category filter to explore all JuriLingo episodes.
            </p>
            <button
              type="button"
              onClick={resetFilters}
              className="jl-btn inline-flex items-center gap-2 px-5 py-2.5 rounded-md font-bold text-white text-sm shadow-sm hover:brightness-110"
              style={{ backgroundColor: colors.teal }}
            >
              <RotateCcw size={15} />
              Reset Filters
            </button>
          </div>
        ) : hasActiveFilters ? (
          /* When filters/search/sort are active, render immediately visible without ScrollReveal dimming */
          <div
            key={`${selectedCategory}-${sortBy}`}
            className="jl-tab-panel grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8"
          >
            {visiblePodcasts.map((podcast) => (
              <div key={podcast._id} className="h-full">
                {renderCard(podcast)}
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {visiblePodcasts.map((podcast, index) => (
              <ScrollReveal
                key={podcast._id}
                delayMs={(index % 3) * 60}
                className="h-full"
              >
                {renderCard(podcast)}
              </ScrollReveal>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default PodcastsList;