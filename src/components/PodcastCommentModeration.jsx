"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  MessageSquare,
  Trash2,
  RefreshCw,
  Search,
  X,
  ExternalLink,
  Loader2,
  Clock,
} from "lucide-react";

const PAGE_LIMIT = 15;

export default function PodcastCommentModeration() {
  const [comments, setComments] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [searchInput, setSearchInput] = useState("");
  const [activeQuery, setActiveQuery] = useState("");
  const [feedback, setFeedback] = useState({ type: "", text: "" });
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const loadComments = useCallback(
    async ({ pageNum = 1, append = false, query = "" } = {}) => {
      try {
        if (append) setLoadingMore(true);
        else setLoading(true);
        setFeedback({ type: "", text: "" });

        const params = new URLSearchParams({
          page: String(pageNum),
          limit: String(PAGE_LIMIT),
        });
        if (query.trim()) params.set("q", query.trim());

        const res = await fetch(`/api/podcast/comments/admin?${params}`, {
          credentials: "include",
          cache: "no-store",
        });
        const data = await res.json().catch(() => null);

        if (!res.ok || !data?.success) {
          throw new Error(data?.message || "Unable to load podcast comments.");
        }

        const list = Array.isArray(data.comments) ? data.comments : [];
        if (append) {
          setComments((prev) => {
            const seen = new Set(prev.map((item) => item._id));
            return [...prev, ...list.filter((item) => !seen.has(item._id))];
          });
        } else {
          setComments(list);
        }

        setPage(pageNum);
        setTotalCount(Number(data.totalCount) || 0);
        setHasMore(Boolean(data.hasMore));
      } catch (err) {
        setFeedback({
          type: "error",
          text: err.message || "Unable to load podcast comments.",
        });
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    []
  );

  useEffect(() => {
    loadComments({ pageNum: 1, append: false, query: activeQuery });
  }, [loadComments, activeQuery]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setActiveQuery(searchInput.trim());
  };

  const handleClearSearch = () => {
    setSearchInput("");
    setActiveQuery("");
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;

    setBusyId(deleteTarget._id);
    setFeedback({ type: "", text: "" });

    try {
      const res = await fetch(
        `/api/podcast/comments/admin/${encodeURIComponent(deleteTarget._id)}`,
        {
          method: "DELETE",
          credentials: "include",
        }
      );
      const data = await res.json().catch(() => null);

      if (!res.ok || !data?.success) {
        throw new Error(data?.message || "Unable to delete comment.");
      }

      setComments((prev) => prev.filter((item) => item._id !== deleteTarget._id));
      setTotalCount((prev) => Math.max(0, prev - 1));
      setFeedback({
        type: "success",
        text: "Podcast comment deleted successfully.",
      });
      setDeleteTarget(null);
    } catch (err) {
      setFeedback({
        type: "error",
        text: err.message || "Failed to delete comment.",
      });
    } finally {
      setBusyId(null);
    }
  };

  const formatDateTime = (iso) => {
    if (!iso) return "-";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "-";
    return `${d.toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
    })} ${d.toLocaleTimeString("en-IN", {
      hour: "2-digit",
      minute: "2-digit",
    })}`;
  };

  return (
    <section className="bg-white rounded-xl shadow-sm p-6 mb-6 border border-gray-100">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 mb-5">
        <div>
          <div className="flex items-center gap-3">
            <MessageSquare size={20} className="text-[#E3B65B]" />
            <h3 className="text-xl font-bold text-[#002B36]">
              Podcast Comment Moderation
            </h3>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#005F63]/10 text-[#005F63]">
              {totalCount}
            </span>
          </div>
          <p className="text-sm text-gray-500 mt-1">
            Review listener comments across all podcast episodes and remove
            inappropriate content.
          </p>
        </div>

        <button
          type="button"
          onClick={() =>
            loadComments({ pageNum: 1, append: false, query: activeQuery })
          }
          disabled={loading}
          className="jl-btn inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-gray-100 text-[#005F63] text-sm font-semibold hover:bg-gray-200 disabled:opacity-50 shrink-0 cursor-pointer"
        >
          <RefreshCw size={15} className={loading ? "animate-spin" : ""} />
          {loading ? "Refreshing..." : "Refresh"}
        </button>
      </div>

      {/* Search filter */}
      <form
        onSubmit={handleSearchSubmit}
        className="flex flex-col sm:flex-row gap-2 mb-5"
      >
        <div className="relative flex-1">
          <Search
            size={16}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
          />
          <input
            type="text"
            value={searchInput}
            maxLength={100}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search comments by keyword..."
            aria-label="Search podcast comments"
            className="jl-input w-full pl-9 pr-9 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:border-[#005F63]"
          />
          {searchInput && (
            <button
              type="button"
              onClick={handleClearSearch}
              aria-label="Clear comment search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700"
            >
              <X size={15} />
            </button>
          )}
        </div>
        <button
          type="submit"
          className="jl-btn px-4 py-2 rounded-lg bg-[#005F63] text-white text-sm font-semibold hover:bg-[#00494c] cursor-pointer"
        >
          Search
        </button>
      </form>

      {feedback.text && (
        <div
          className={`mb-4 rounded-lg p-3 text-sm border ${
            feedback.type === "error"
              ? "bg-red-50 text-red-700 border-red-200"
              : "bg-emerald-50 text-emerald-800 border-emerald-200"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {loading ? (
        <div className="space-y-3 py-2">
          <div className="h-24 jl-shimmer rounded-xl" />
          <div className="h-24 jl-shimmer rounded-xl" />
        </div>
      ) : comments.length === 0 ? (
        <p className="py-10 text-center text-gray-500 text-sm">
          {activeQuery
            ? `No podcast comments found matching "${activeQuery}".`
            : "No podcast comments have been posted yet."}
        </p>
      ) : (
        <div className="jl-tab-panel space-y-4">
          {comments.map((item) => (
            <div
              key={item._id}
              className="border border-gray-200 rounded-xl p-4 bg-gray-50/40 space-y-2.5"
            >
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-sm text-[#002B36]">
                      {item.author?.name || "Unknown User"}
                    </span>
                    {item.author?.email && (
                      <span className="text-xs text-gray-500 break-all">
                        ({item.author.email})
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#005F63] font-semibold mt-0.5 flex items-center gap-1 flex-wrap">
                    <span>Podcast:</span>
                    {item.podcast?._id ? (
                      <Link
                        href={`/podcasts/${item.podcast._id}`}
                        className="inline-flex items-center gap-1 hover:underline"
                      >
                        {item.podcast.title}
                        <ExternalLink size={11} />
                      </Link>
                    ) : (
                      <span>{item.podcast?.title || "Deleted Podcast"}</span>
                    )}
                  </p>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <span className="inline-flex items-center gap-1 text-xs text-gray-500">
                    <Clock size={12} />
                    {formatDateTime(item.createdAt)}
                  </span>
                  <button
                    type="button"
                    disabled={busyId === item._id}
                    onClick={() => setDeleteTarget(item)}
                    className="jl-btn inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-red-50 text-red-700 hover:bg-red-100 text-xs font-semibold disabled:opacity-50 cursor-pointer"
                  >
                    <Trash2 size={13} />
                    Delete
                  </button>
                </div>
              </div>

              <p className="text-sm text-gray-700 bg-white rounded-lg p-3 border border-gray-100 whitespace-pre-wrap break-words">
                {item.text}
              </p>
            </div>
          ))}

          {hasMore && (
            <div className="pt-2 text-center">
              <button
                type="button"
                disabled={loadingMore}
                onClick={() =>
                  loadComments({
                    pageNum: page + 1,
                    append: true,
                    query: activeQuery,
                  })
                }
                className="jl-btn inline-flex items-center gap-2 px-5 py-2 rounded-lg text-sm font-semibold text-[#005F63] bg-gray-100 hover:bg-gray-200 disabled:opacity-50 cursor-pointer"
              >
                {loadingMore && <Loader2 size={15} className="animate-spin" />}
                {loadingMore ? "Loading..." : "Load More Comments"}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          className="jl-backdrop-enter fixed inset-0 z-50 bg-black/60 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => setDeleteTarget(null)}
        >
          <div
            className="jl-modal-enter bg-white rounded-xl max-w-md w-full p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h4 className="text-lg font-bold font-serif text-[#002B36]">
              Delete Podcast Comment
            </h4>
            <p className="text-sm text-gray-600">
              Are you sure you want to permanently remove this comment by{" "}
              <strong>{deleteTarget.author?.name || "this user"}</strong> on{" "}
              <strong>{deleteTarget.podcast?.title || "this podcast"}</strong>?
            </p>
            <p className="text-xs text-gray-700 bg-gray-50 border border-gray-200 rounded-lg p-3 line-clamp-4 whitespace-pre-wrap">
              {deleteTarget.text}
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="jl-btn px-4 py-2 rounded-lg text-sm font-semibold text-gray-600 bg-gray-100 hover:bg-gray-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyId === deleteTarget._id}
                onClick={handleConfirmDelete}
                className="jl-btn px-5 py-2 rounded-lg text-sm font-bold text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 cursor-pointer"
              >
                {busyId === deleteTarget._id ? "Deleting..." : "Confirm Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
