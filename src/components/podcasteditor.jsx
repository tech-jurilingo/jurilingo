"use client";

import React, { useEffect, useState } from "react";
import {
  Calendar,
  Link as LinkIcon,
  PlayCircle,
  Save,
  ArrowLeft,
  Headphones,
  Tag,
} from "lucide-react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useAuth } from "@/app/contexts/AuthContext";
import SpotifyEmbed from "@/components/SpotifyEmbed";
import {
  PODCAST_CATEGORIES,
  extractYouTubeId,
  formatPodcastDate,
  getEffectivePodcastDate,
  parseSpotifyPodcastUrl,
  resolvePodcastSpotifyData,
  toPodcastDateInputValue,
} from "@/lib/podcastUtils";

const PodcastEditor = ({ podcastId = null }) => {
  const isEditing = Boolean(podcastId);
  const router = useRouter();
  const { loading: authLoading, isAdmin } = useAuth();

  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("");
  const [initialCategory, setInitialCategory] = useState("");
  const [youtubeLink, setYoutubeLink] = useState("");
  const [spotifyLink, setSpotifyLink] = useState("");
  const [publishDate, setPublishDate] = useState("");
  const [initialPublishDate, setInitialPublishDate] = useState("");
  const [previewId, setPreviewId] = useState(null);
  const [spotifyPreview, setSpotifyPreview] = useState(null);
  const [spotifyInputError, setSpotifyInputError] = useState("");
  const [isLoadingExisting, setIsLoadingExisting] = useState(isEditing);
  const [loadError, setLoadError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  const colors = {
    teal: "#005F63",
    gold: "#E3B65B",
    bg: "#F5F5F0",
  };

  // Load existing podcast data when in Edit mode
  useEffect(() => {
    if (!isEditing) return;

    let cancelled = false;

    const loadPodcast = async () => {
      try {
        setIsLoadingExisting(true);
        setLoadError("");

        const res = await fetch(`/api/podcast/by-id/${encodeURIComponent(podcastId)}`, {
          cache: "no-store",
          credentials: "include",
        });
        const data = await res.json().catch(() => null);

        if (!res.ok || !data?.success || !data.podcast) {
          throw new Error(data?.message || "Failed to load podcast.");
        }

        if (!cancelled) {
          const pod = data.podcast;
          const loadedUrl = pod.youtubeUrl || "";
          const spotify = resolvePodcastSpotifyData(pod);
          const effectiveDate = getEffectivePodcastDate(pod);
          const dateInput = toPodcastDateInputValue(effectiveDate);

          setTitle(pod.title || "");
          setCategory(pod.category || "");
          setInitialCategory(pod.category || "");
          setYoutubeLink(loadedUrl);
          setPreviewId(pod.youtubeId || extractYouTubeId(loadedUrl) || null);
          setSpotifyLink(spotify.spotifyUrl || pod.spotifyUrl || "");
          setSpotifyPreview(
            spotify.spotifyId
              ? {
                  spotifyId: spotify.spotifyId,
                  spotifyType: spotify.spotifyType,
                }
              : null
          );
          setSpotifyInputError("");
          setPublishDate(dateInput);
          setInitialPublishDate(dateInput);
        }
      } catch (err) {
        if (!cancelled) {
          setLoadError(err.message || "Unable to load podcast for editing.");
        }
      } finally {
        if (!cancelled) {
          setIsLoadingExisting(false);
        }
      }
    };

    loadPodcast();

    return () => {
      cancelled = true;
    };
  }, [isEditing, podcastId]);

  // Extract YouTube ID for preview only (backend also validates & extracts)
  const handleLinkChange = (e) => {
    const url = e.target.value;
    setYoutubeLink(url);
    setError("");
    setSuccessMessage("");

    const extracted = extractYouTubeId(url);
    setPreviewId(extracted || null);
  };

  // Validate Spotify URL for live preview (backend also validates & extracts)
  const handleSpotifyChange = (e) => {
    const url = e.target.value;
    setSpotifyLink(url);
    setError("");
    setSuccessMessage("");

    if (!url.trim()) {
      setSpotifyPreview(null);
      setSpotifyInputError("");
      return;
    }

    const parsed = parseSpotifyPodcastUrl(url);
    if (parsed.error) {
      setSpotifyPreview(null);
      setSpotifyInputError(parsed.error);
    } else if (!parsed.empty) {
      setSpotifyPreview({
        spotifyId: parsed.spotifyId,
        spotifyType: parsed.spotifyType,
      });
      setSpotifyInputError("");
    }
  };

  const handleSubmit = async () => {
    setError("");
    setSuccessMessage("");

    const trimmedTitle = title.trim();
    const trimmedYoutube = youtubeLink.trim();
    const trimmedSpotify = spotifyLink.trim();

    if (!trimmedTitle) {
      setError("Please enter a podcast title.");
      return;
    }

    if (!trimmedYoutube && !trimmedSpotify) {
      setError(
        "Please provide at least one valid YouTube link or Spotify episode/show link."
      );
      return;
    }

    if (trimmedYoutube && !extractYouTubeId(trimmedYoutube)) {
      setError("Please provide a valid YouTube URL.");
      return;
    }

    if (trimmedSpotify) {
      const parsedSpotify = parseSpotifyPodcastUrl(trimmedSpotify);
      if (parsedSpotify.error) {
        setError(parsedSpotify.error);
        return;
      }
    }

    const payload = {
      title: trimmedTitle,
      youtubeUrl: trimmedYoutube,
      spotifyUrl: trimmedSpotify,
    };

    if (isEditing) {
      // Never overwrite existing category or publication date unless explicitly changed
      if (category !== initialCategory) {
        payload.category = category;
      }
      if (publishDate && publishDate !== initialPublishDate) {
        payload.publishDate = publishDate;
      }
    } else {
      if (category) {
        payload.category = category;
      }
      if (publishDate) {
        payload.publishDate = publishDate;
      }
    }

    setIsSubmitting(true);

    try {
      const endpoint = isEditing
        ? `/api/podcast/by-id/${encodeURIComponent(podcastId)}`
        : "/api/podcast";

      const res = await fetch(endpoint, {
        method: isEditing ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => null);

      if (!res.ok) {
        setError(
          data?.message ||
            (isEditing ? "Failed to update podcast." : "Failed to create podcast.")
        );
        return;
      }

      if (isEditing) {
        const updatedPod = data?.podcast;
        if (updatedPod) {
          const updatedDateInput = toPodcastDateInputValue(
            getEffectivePodcastDate(updatedPod)
          );
          const updatedSpotify = resolvePodcastSpotifyData(updatedPod);
          setPublishDate(updatedDateInput);
          setInitialPublishDate(updatedDateInput);
          setCategory(updatedPod.category || "");
          setInitialCategory(updatedPod.category || "");
          setYoutubeLink(updatedPod.youtubeUrl || "");
          setPreviewId(
            updatedPod.youtubeId ||
              extractYouTubeId(updatedPod.youtubeUrl || "") ||
              null
          );
          setSpotifyLink(updatedSpotify.spotifyUrl || "");
          setSpotifyPreview(
            updatedSpotify.spotifyId
              ? {
                  spotifyId: updatedSpotify.spotifyId,
                  spotifyType: updatedSpotify.spotifyType,
                }
              : null
          );
          setSpotifyInputError("");
        }
        setSuccessMessage(data?.message || "Podcast updated successfully.");
        router.refresh();
      } else {
        setSuccessMessage(data?.message || "Podcast created successfully.");
        setTitle("");
        setCategory("");
        setYoutubeLink("");
        setSpotifyLink("");
        setPublishDate("");
        setPreviewId(null);
        setSpotifyPreview(null);
        setSpotifyInputError("");
      }
    } catch (err) {
      console.error(
        isEditing ? "Error updating podcast:" : "Error creating podcast:",
        err
      );
      setError(
        isEditing
          ? "Server error while updating podcast."
          : "Server error while creating podcast."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  if (authLoading || isLoadingExisting) {
    return (
      <div
        className="grow w-full py-12 px-4 md:px-8"
        style={{ backgroundColor: colors.bg }}
      >
        <div className="max-w-4xl mx-auto bg-white rounded-xl shadow-lg p-8 space-y-6">
          <div className="h-8 jl-shimmer rounded w-1/3" />
          <div className="h-12 jl-shimmer rounded w-full" />
          <div className="h-12 jl-shimmer rounded w-full" />
          <div className="h-12 jl-shimmer rounded w-1/2" />
        </div>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div
        className="grow w-full py-16 px-4 md:px-8"
        style={{ backgroundColor: colors.bg }}
      >
        <div className="max-w-xl mx-auto bg-white rounded-xl shadow-md p-8 text-center">
          <h2 className="text-2xl font-bold font-serif text-[#002B36] mb-3">
            Admin Access Required
          </h2>
          <p className="text-gray-600 text-sm mb-6">
            Only administrators can {isEditing ? "edit" : "post"} podcasts.
          </p>
          <Link
            href="/podcasts"
            className="jl-btn inline-flex items-center gap-2 px-6 py-2.5 rounded-md font-bold text-white"
            style={{ backgroundColor: colors.teal }}
          >
            <ArrowLeft size={16} />
            Back to Podcasts
          </Link>
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div
        className="grow w-full py-16 px-4 md:px-8"
        style={{ backgroundColor: colors.bg }}
      >
        <div className="max-w-xl mx-auto bg-white rounded-xl shadow-md p-8 text-center">
          <p className="text-red-600 mb-6">{loadError}</p>
          <Link
            href="/podcasts"
            className="jl-btn inline-flex items-center gap-2 px-6 py-2.5 rounded-md font-bold text-white"
            style={{ backgroundColor: colors.teal }}
          >
            <ArrowLeft size={16} />
            Back to Podcasts
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div
      className="grow w-full py-12 px-4 md:px-8"
      style={{ backgroundColor: colors.bg }}
    >
      <div className="max-w-4xl mx-auto bg-white rounded-xl shadow-lg overflow-hidden">
        {/* Header */}
        <div className="px-8 py-6 border-b border-gray-100 flex justify-between items-center">
          <div>
            <h2 className="text-2xl font-bold font-serif text-[#002B36]">
              {isEditing ? "Edit Podcast" : "Post New Podcast"}
            </h2>
            <p className="text-sm text-gray-500">
              {isEditing
                ? "Update podcast details or adjust its publication date"
                : "Share a moot court recording or legal discussion"}
            </p>
          </div>
          <div className="hidden sm:block">
            <Image
              src="/logo.png"
              alt="JuriLingo Logo"
              width={80}
              height={80}
              priority
            />
          </div>
        </div>

        {/* Form Container */}
        <div className="p-8 space-y-8">
          {/* Title Input */}
          <div>
            <label
              htmlFor="podcast-title"
              className="block text-sm font-bold text-gray-700 mb-2"
            >
              Podcast Title
            </label>
            <input
              id="podcast-title"
              type="text"
              placeholder="E.g., The Future of International Law"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setError("");
                setSuccessMessage("");
              }}
              className="jl-input w-full text-xl font-medium text-gray-800 placeholder-gray-300 border border-gray-300 rounded-md px-4 py-3 focus:border-[#E3B65B] focus:ring-1 focus:ring-[#E3B65B] focus:outline-none"
            />
          </div>

          {/* Category Input (Optional — starts unselected) */}
          <div>
            <label
              htmlFor="podcast-category"
              className="block text-sm font-bold text-gray-700 mb-2"
            >
              Category{" "}
              <span className="font-normal text-gray-400">(Optional)</span>
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                <Tag size={18} className="text-gray-400" />
              </div>
              <select
                id="podcast-category"
                value={category}
                onChange={(e) => {
                  setCategory(e.target.value);
                  setError("");
                  setSuccessMessage("");
                }}
                className="jl-input w-full pl-10 pr-4 py-3 border border-gray-300 rounded-md text-gray-800 bg-white focus:border-[#E3B65B] focus:ring-1 focus:ring-[#E3B65B] focus:outline-none"
              >
                <option value="">Select a category (Optional)</option>
                {PODCAST_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
            <p className="text-xs text-gray-500 mt-2">
              Optional — helps visitors filter episodes by topic on the Podcasts page.
            </p>
          </div>

          {/* Publication Date Input (Past or Future Allowed) */}
          <div>
            <label
              htmlFor="podcast-publish-date"
              className="block text-sm font-bold text-gray-700 mb-2"
            >
              Publication Date
            </label>
            <div className="relative flex items-center gap-3">
              <div className="relative flex-1">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                  <Calendar size={18} className="text-gray-400" />
                </div>
                <input
                  id="podcast-publish-date"
                  type="date"
                  value={publishDate}
                  onChange={(e) => {
                    setPublishDate(e.target.value);
                    setError("");
                    setSuccessMessage("");
                  }}
                  className="jl-input w-full pl-10 pr-4 py-3 border border-gray-300 rounded-md text-gray-800 focus:border-[#E3B65B] focus:ring-1 focus:ring-[#E3B65B] focus:outline-none"
                />
              </div>

              {isEditing && initialPublishDate && publishDate !== initialPublishDate && (
                <button
                  type="button"
                  onClick={() => {
                    setPublishDate(initialPublishDate);
                    setError("");
                  }}
                  className="text-xs font-semibold text-[#005F63] hover:underline shrink-0"
                >
                  Reset to original
                </button>
              )}

              {!isEditing && publishDate && (
                <button
                  type="button"
                  onClick={() => setPublishDate("")}
                  className="text-xs font-medium text-gray-500 hover:text-gray-700 shrink-0"
                >
                  Clear
                </button>
              )}
            </div>
            <p className="text-xs text-gray-500 mt-2">
              {isEditing
                ? `Current publication date: ${
                    formatPodcastDate(initialPublishDate, "Not set")
                  }. Leave unchanged to preserve the existing publication date.`
                : "Choose any past or future publication date, or leave blank to use today's date."}
            </p>
          </div>

          {/* YouTube Link Input */}
          <div>
            <label
              htmlFor="podcast-youtube-url"
              className="block text-sm font-bold text-gray-700 mb-2"
            >
              YouTube Video Link{" "}
              <span className="font-normal text-gray-400">(Optional if Spotify provided)</span>
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                <LinkIcon size={20} className="text-gray-400" />
              </div>
              <input
                id="podcast-youtube-url"
                type="url"
                placeholder="https://www.youtube.com/watch?v=..."
                value={youtubeLink}
                onChange={handleLinkChange}
                className="jl-input w-full pl-10 pr-4 py-3 border border-gray-300 rounded-md text-gray-800 placeholder-gray-300 focus:border-[#E3B65B] focus:ring-1 focus:ring-[#E3B65B] focus:outline-none"
              />
            </div>
            <p className="text-xs text-gray-500 mt-2">
              You can provide a YouTube link, a Spotify link below, or both (at least one is required).
            </p>
          </div>

          {/* Spotify Episode / Show Link Input */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-2">
              <label
                htmlFor="podcast-spotify-url"
                className="block text-sm font-bold text-gray-700"
              >
                Spotify Episode / Show Link{" "}
                <span className="font-normal text-gray-400">(Optional)</span>
              </label>
              {spotifyLink && (
                <button
                  type="button"
                  onClick={() => {
                    setSpotifyLink("");
                    setSpotifyPreview(null);
                    setSpotifyInputError("");
                    setError("");
                    setSuccessMessage("");
                  }}
                  className="text-xs font-medium text-gray-500 hover:text-gray-700"
                >
                  Clear Spotify link
                </button>
              )}
            </div>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                <Headphones size={20} className="text-gray-400" />
              </div>
              <input
                id="podcast-spotify-url"
                type="url"
                placeholder="https://open.spotify.com/episode/..."
                value={spotifyLink}
                onChange={handleSpotifyChange}
                className="jl-input w-full pl-10 pr-4 py-3 border border-gray-300 rounded-md text-gray-800 placeholder-gray-300 focus:border-[#E3B65B] focus:ring-1 focus:ring-[#E3B65B] focus:outline-none"
              />
            </div>
            {spotifyInputError ? (
              <p className="text-xs text-red-600 mt-2">{spotifyInputError}</p>
            ) : (
              <p className="text-xs text-gray-500 mt-2">
                Paste an official Spotify episode or show URL (e.g., https://open.spotify.com/episode/... or /show/...).
              </p>
            )}
          </div>

          {/* Error / Success */}
          {error && (
            <p className="text-sm text-red-600 bg-red-50 border border-red-100 rounded px-3 py-2">
              {error}
            </p>
          )}
          {successMessage && (
            <p className="text-sm text-emerald-700 bg-emerald-50 border border-emerald-100 rounded px-3 py-2">
              {successMessage}
            </p>
          )}

          {/* Media Preview Area */}
          {previewId || spotifyPreview ? (
            <div className="space-y-4">
              {previewId && (
                <div className="bg-gray-50 rounded-lg p-4 border border-gray-200">
                  <h3 className="text-sm font-bold text-gray-700 mb-3 flex items-center gap-2">
                    <PlayCircle size={16} className="text-[#005F63]" />
                    YouTube Video Preview
                  </h3>
                  <div className="aspect-video w-full rounded-md overflow-hidden bg-black shadow-sm">
                    <iframe
                      width="100%"
                      height="100%"
                      src={`https://www.youtube.com/embed/${previewId}`}
                      title="YouTube video preview"
                      frameBorder="0"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                    ></iframe>
                  </div>
                </div>
              )}

              {spotifyPreview && (
                <div className="bg-gray-50 rounded-lg p-4 border border-gray-200">
                  <h3 className="text-sm font-bold text-gray-700 mb-3 flex items-center gap-2">
                    <Headphones size={16} className="text-[#005F63]" />
                    Spotify Player Preview
                  </h3>
                  <SpotifyEmbed
                    spotifyId={spotifyPreview.spotifyId}
                    spotifyType={spotifyPreview.spotifyType}
                    title={title || "Spotify Preview"}
                    compact={Boolean(previewId)}
                  />
                </div>
              )}
            </div>
          ) : (
            <div className="mt-4 h-48 bg-gray-50 rounded-lg border-2 border-dashed border-gray-300 flex flex-col items-center justify-center text-gray-400">
              <span className="text-sm">
                YouTube or Spotify preview will appear here
              </span>
            </div>
          )}

          {/* Actions */}
          <div className="flex justify-end gap-4 pt-4 border-t border-gray-100">
            <Link
              href={isEditing ? "/podcasts" : "/"}
              className="jl-btn px-6 py-2 rounded-md font-medium text-gray-600 hover:bg-gray-100"
            >
              Cancel
            </Link>
            <button
              type="button"
              onClick={handleSubmit}
              disabled={isSubmitting}
              className="jl-btn px-8 py-2 rounded-md font-bold text-[#005F63] shadow-sm hover:shadow-md flex items-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed"
              style={{ backgroundColor: colors.gold }}
            >
              <Save size={18} />
              {isSubmitting
                ? isEditing
                  ? "Saving..."
                  : "Posting..."
                : isEditing
                ? "Save Changes"
                : "Post Podcast"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default PodcastEditor;
