"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Heart,
  Eye,
  MessageCircle,
  Send,
  Pencil,
  Trash2,
  Check,
  X,
  Loader2,
  User,
} from "lucide-react";
import { useAuth } from "@/app/contexts/AuthContext";

const COMMENT_MAX_LENGTH = 1500;
const PAGE_SIZE = 12;

const formatCommentDate = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
};

const PodcastEngagement = ({
  podcastId,
  initialLikesCount = 0,
  initialViewsCount = 0,
  initialCommentsCount = 0,
  initialComments = [],
  initialHasMore = false,
}) => {
  const { user, loading: authLoading, isAdmin, clearAuth } = useAuth();

  // Views & Likes state
  const [viewsCount, setViewsCount] = useState(
    Math.max(0, Number(initialViewsCount) || 0)
  );
  const [likesCount, setLikesCount] = useState(
    Math.max(0, Number(initialLikesCount) || 0)
  );
  const [liked, setLiked] = useState(false);
  const [togglingLike, setTogglingLike] = useState(false);
  const [likeNotice, setLikeNotice] = useState("");

  // Comments state (paginated)
  const [comments, setComments] = useState(
    Array.isArray(initialComments) ? initialComments : []
  );
  const [commentsCount, setCommentsCount] = useState(
    Math.max(0, Number(initialCommentsCount) || 0)
  );
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(Boolean(initialHasMore));
  const [loadingMore, setLoadingMore] = useState(false);

  // New comment form state
  const [commentText, setCommentText] = useState("");
  const [submittingComment, setSubmittingComment] = useState(false);
  const [commentError, setCommentError] = useState("");

  // Inline edit / delete state
  const [editingId, setEditingId] = useState(null);
  const [editText, setEditText] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [deletingId, setDeletingId] = useState(null);

  // 1. Record a deduplicated page view once per browser tab session
  useEffect(() => {
    if (!podcastId || typeof window === "undefined") return;

    const storageKey = `jurilingo-podcast-viewed-${podcastId}`;
    if (sessionStorage.getItem(storageKey)) return;

    let cancelled = false;

    const recordView = async () => {
      try {
        const res = await fetch(
          `/api/podcast/by-id/${encodeURIComponent(podcastId)}/views`,
          {
            method: "POST",
            credentials: "include",
            cache: "no-store",
          }
        );
        const data = await res.json().catch(() => null);
        if (res.ok && data?.success) {
          sessionStorage.setItem(storageKey, "1");
          if (!cancelled && typeof data.viewsCount === "number") {
            setViewsCount(data.viewsCount);
          }
        }
      } catch {
        // Non-blocking telemetry failure
      }
    };

    recordView();

    return () => {
      cancelled = true;
    };
  }, [podcastId]);

  // 2. Sync current user's liked status when authenticated (0 extra calls for guests)
  useEffect(() => {
    if (!podcastId) return;
    if (!user?.userId) {
      const rafId = window.requestAnimationFrame(() => setLiked(false));
      return () => window.cancelAnimationFrame(rafId);
    }

    let cancelled = false;

    const syncLikeStatus = async () => {
      try {
        const res = await fetch(
          `/api/podcast/by-id/${encodeURIComponent(podcastId)}/likes`,
          {
            credentials: "include",
            cache: "no-store",
          }
        );
        const data = await res.json().catch(() => null);
        if (!cancelled && res.ok && data?.success) {
          setLiked(Boolean(data.liked));
          if (typeof data.likesCount === "number") {
            setLikesCount(data.likesCount);
          }
        }
      } catch {
        // Ignore transient sync error
      }
    };

    syncLikeStatus();

    return () => {
      cancelled = true;
    };
  }, [podcastId, user?.userId]);

  // 3. Optimistic Like Toggle with automatic rollback on failure
  const handleLikeToggle = async () => {
    setLikeNotice("");

    if (!user?.userId) {
      setLikeNotice("Please sign in to like this episode.");
      return;
    }

    if (togglingLike) return;

    const previousLiked = liked;
    const previousCount = likesCount;
    const optimisticLiked = !previousLiked;
    const optimisticCount = Math.max(
      0,
      previousCount + (optimisticLiked ? 1 : -1)
    );

    setLiked(optimisticLiked);
    setLikesCount(optimisticCount);
    setTogglingLike(true);

    try {
      const res = await fetch(
        `/api/podcast/by-id/${encodeURIComponent(podcastId)}/likes`,
        {
          method: "POST",
          credentials: "include",
          cache: "no-store",
        }
      );
      const data = await res.json().catch(() => null);

      if (res.status === 401) {
        clearAuth();
        setLiked(previousLiked);
        setLikesCount(previousCount);
        setLikeNotice("Session expired. Please sign in again to like.");
        return;
      }

      if (!res.ok || !data?.success) {
        throw new Error(data?.message || "Unable to update like.");
      }

      setLiked(Boolean(data.liked));
      setLikesCount(Math.max(0, Number(data.likesCount) || 0));
    } catch (err) {
      // Roll back optimistic state on error
      setLiked(previousLiked);
      setLikesCount(previousCount);
      setLikeNotice(err.message || "Unable to update like. Please try again.");
    } finally {
      setTogglingLike(false);
    }
  };

  // 4. Create Comment
  const handleCommentSubmit = async (e) => {
    e.preventDefault();
    setCommentError("");

    const trimmed = commentText.trim();
    if (!trimmed) {
      setCommentError("Please enter a comment before posting.");
      return;
    }

    if (trimmed.length > COMMENT_MAX_LENGTH) {
      setCommentError(
        `Comment cannot exceed ${COMMENT_MAX_LENGTH} characters.`
      );
      return;
    }

    setSubmittingComment(true);

    try {
      const res = await fetch(
        `/api/podcast/by-id/${encodeURIComponent(podcastId)}/comments`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ text: trimmed }),
        }
      );

      const data = await res.json().catch(() => null);

      if (res.status === 401) {
        clearAuth();
        setCommentError("Please sign in to post a comment.");
        return;
      }

      if (!res.ok || !data?.success) {
        setCommentError(data?.message || "Unable to post comment.");
        return;
      }

      setCommentText("");
      if (data.comment) {
        setComments((prev) => [
          data.comment,
          ...prev.filter((c) => c._id !== data.comment._id),
        ]);
      }
      if (typeof data.commentsCount === "number") {
        setCommentsCount(data.commentsCount);
      } else {
        setCommentsCount((prev) => prev + 1);
      }
    } catch {
      setCommentError("Unable to post comment. Please try again.");
    } finally {
      setSubmittingComment(false);
    }
  };

  // 5. Load More Comments (pagination)
  const handleLoadMore = async () => {
    if (loadingMore || !hasMore) return;

    setLoadingMore(true);
    setCommentError("");
    const nextPage = page + 1;

    try {
      const res = await fetch(
        `/api/podcast/by-id/${encodeURIComponent(podcastId)}/comments?page=${nextPage}&limit=${PAGE_SIZE}`,
        {
          credentials: "include",
          cache: "no-store",
        }
      );
      const data = await res.json().catch(() => null);

      if (!res.ok || !data?.success) {
        throw new Error(data?.message || "Unable to load more comments.");
      }

      const incoming = Array.isArray(data.comments) ? data.comments : [];
      setComments((prev) => {
        const seen = new Set(prev.map((item) => item._id));
        const uniqueIncoming = incoming.filter((item) => !seen.has(item._id));
        return [...prev, ...uniqueIncoming];
      });
      setPage(nextPage);
      setHasMore(Boolean(data.hasMore));
      if (typeof data.totalCount === "number") {
        setCommentsCount(data.totalCount);
      }
    } catch (err) {
      setCommentError(err.message || "Unable to load more comments.");
    } finally {
      setLoadingMore(false);
    }
  };

  // 6. Edit Own Comment
  const startEditing = (comment) => {
    setEditingId(comment._id);
    setEditText(comment.text || "");
    setCommentError("");
  };

  const cancelEditing = () => {
    setEditingId(null);
    setEditText("");
  };

  const handleSaveEdit = async (commentId) => {
    setCommentError("");
    const trimmed = editText.trim();

    if (!trimmed) {
      setCommentError("Comment cannot be empty.");
      return;
    }

    if (trimmed.length > COMMENT_MAX_LENGTH) {
      setCommentError(
        `Comment cannot exceed ${COMMENT_MAX_LENGTH} characters.`
      );
      return;
    }

    setSavingEdit(true);
    try {
      const res = await fetch(
        `/api/podcast/by-id/${encodeURIComponent(podcastId)}/comments/${encodeURIComponent(commentId)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ text: trimmed }),
        }
      );
      const data = await res.json().catch(() => null);

      if (res.status === 401) {
        clearAuth();
        setCommentError("Please sign in to edit your comment.");
        return;
      }

      if (!res.ok || !data?.success) {
        setCommentError(data?.message || "Unable to update comment.");
        return;
      }

      if (data.comment) {
        setComments((prev) =>
          prev.map((item) => (item._id === commentId ? data.comment : item))
        );
      }
      cancelEditing();
    } catch {
      setCommentError("Unable to update comment. Please try again.");
    } finally {
      setSavingEdit(false);
    }
  };

  // 7. Delete Comment (Author or Admin)
  const handleDeleteComment = async (commentId) => {
    if (deletingId) return;
    const confirmed = window.confirm(
      "Are you sure you want to delete this comment?"
    );
    if (!confirmed) return;

    setDeletingId(commentId);
    setCommentError("");

    try {
      const res = await fetch(
        `/api/podcast/by-id/${encodeURIComponent(podcastId)}/comments/${encodeURIComponent(commentId)}`,
        {
          method: "DELETE",
          credentials: "include",
        }
      );
      const data = await res.json().catch(() => null);

      if (res.status === 401) {
        clearAuth();
        setCommentError("Please sign in to delete this comment.");
        return;
      }

      if (!res.ok || !data?.success) {
        setCommentError(data?.message || "Unable to delete comment.");
        return;
      }

      setComments((prev) => prev.filter((item) => item._id !== commentId));
      if (typeof data.commentsCount === "number") {
        setCommentsCount(data.commentsCount);
      } else {
        setCommentsCount((prev) => Math.max(0, prev - 1));
      }
      if (editingId === commentId) cancelEditing();
    } catch {
      setCommentError("Unable to delete comment. Please try again.");
    } finally {
      setDeletingId(null);
    }
  };

  const currentUserId = user?.userId ? String(user.userId) : "";

  return (
    <div className="mt-6 pt-6 border-t border-gray-100 space-y-8">
      {/* Compact Engagement Summary Bar (Likes, Page Views, Comments) */}
      <div>
        <div className="flex flex-wrap items-center gap-4 sm:gap-6">
          <button
            type="button"
            onClick={handleLikeToggle}
            disabled={togglingLike}
            aria-pressed={liked}
            title={
              user?.userId
                ? liked
                  ? "Unlike this episode"
                  : "Like this episode"
                : "Sign in to like this episode"
            }
            className={`jl-btn inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold border cursor-pointer disabled:opacity-60 ${
              liked
                ? "bg-red-50 border-red-200 text-red-600"
                : "bg-[#F5F5F0] border-gray-200 text-gray-700 hover:border-[#005F63]/30 hover:text-[#005F63]"
            }`}
          >
            <Heart
              size={18}
              className={`transition-transform duration-150 ${
                liked ? "fill-red-500 text-red-500 scale-105" : ""
              }`}
            />
            <span>
              {likesCount} {likesCount === 1 ? "Like" : "Likes"}
            </span>
          </button>

          <div
            className="inline-flex items-center gap-2 text-sm font-medium text-gray-600"
            title="Unique page views (24-hour deduplicated)"
          >
            <Eye size={18} className="text-[#005F63]" />
            <span>
              {viewsCount} {viewsCount === 1 ? "View" : "Views"}
            </span>
          </div>

          <a
            href="#podcast-comments"
            className="inline-flex items-center gap-2 text-sm font-medium text-gray-600 hover:text-[#005F63] transition-colors"
          >
            <MessageCircle size={18} className="text-[#005F63]" />
            <span>
              {commentsCount} {commentsCount === 1 ? "Comment" : "Comments"}
            </span>
          </a>
        </div>

        {likeNotice && (
          <p
            role="status"
            aria-live="polite"
            className="mt-2.5 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-3 py-2 inline-flex flex-wrap items-center gap-2"
          >
            <span>{likeNotice}</span>
            {!user?.userId && (
              <Link
                href="/auth/login"
                className="font-bold text-[#005F63] underline"
              >
                Sign in
              </Link>
            )}
          </p>
        )}
      </div>

      {/* Comments Section */}
      <section id="podcast-comments" className="pt-6 border-t border-gray-100">
        <div className="flex items-center gap-2.5 mb-6">
          <MessageCircle size={22} className="text-[#005F63]" />
          <h2 className="text-xl sm:text-2xl font-bold font-serif text-[#002B36]">
            Comments ({commentsCount})
          </h2>
        </div>

        {/* New Comment Form */}
        {authLoading ? (
          <div className="h-24 jl-shimmer rounded-lg mb-6" />
        ) : user?.userId ? (
          <form onSubmit={handleCommentSubmit} className="mb-8">
            <label
              htmlFor="podcast-comment-input"
              className="block text-sm font-semibold text-gray-700 mb-2"
            >
              Join the discussion
            </label>
            <textarea
              id="podcast-comment-input"
              rows={3}
              maxLength={COMMENT_MAX_LENGTH}
              value={commentText}
              onChange={(e) => {
                setCommentText(e.target.value);
                if (commentError) setCommentError("");
              }}
              placeholder="Share your thoughts on this episode..."
              className="jl-input w-full border border-gray-300 rounded-lg p-3.5 text-sm text-gray-800 focus:outline-none focus:ring-2 focus:ring-[#005F63]/20 focus:border-[#005F63] resize-y"
            />
            <div className="flex flex-wrap items-center justify-between gap-3 mt-2">
              <span className="text-xs text-gray-400">
                {commentText.length}/{COMMENT_MAX_LENGTH} characters
              </span>
              <button
                type="submit"
                disabled={submittingComment || !commentText.trim()}
                className="jl-btn inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-[#005F63] text-white text-sm font-semibold hover:bg-[#00494c] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                {submittingComment ? (
                  <Loader2 size={15} className="animate-spin" />
                ) : (
                  <Send size={15} />
                )}
                {submittingComment ? "Posting..." : "Post Comment"}
              </button>
            </div>
          </form>
        ) : (
          <div className="mb-8 p-5 rounded-xl bg-[#F5F5F0] border border-gray-200/80 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <p className="text-sm text-gray-700">
              Sign in to like this episode and share your thoughts in the
              comments.
            </p>
            <Link
              href="/auth/login"
              className="jl-btn inline-flex items-center justify-center px-4 py-2 rounded-lg bg-[#005F63] text-white text-sm font-semibold hover:bg-[#00494c] shrink-0"
            >
              Sign In
            </Link>
          </div>
        )}

        {commentError && (
          <p
            role="alert"
            className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5 mb-5"
          >
            {commentError}
          </p>
        )}

        {/* Comment List */}
        {comments.length === 0 ? (
          <div className="text-center py-10 bg-[#F5F5F0]/70 rounded-xl border border-gray-100">
            <MessageCircle
              size={28}
              className="mx-auto mb-2.5 text-gray-400"
            />
            <p className="text-sm text-gray-500">
              No comments yet. Be the first to share your perspective on this
              episode.
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            {comments.map((comment) => {
              const authorName = comment.author?.name || "Registered User";
              const isOwner = Boolean(
                comment.isOwner ||
                  (currentUserId &&
                    comment.author?._id &&
                    String(comment.author._id) === currentUserId)
              );
              const canDelete = isOwner || isAdmin;
              const isEditingThis = editingId === comment._id;
              const dateLabel = formatCommentDate(comment.createdAt);

              return (
                <article
                  key={comment._id}
                  className="flex gap-3.5 pb-5 border-b border-gray-100 last:border-b-0 last:pb-0"
                >
                  <div className="w-9 h-9 shrink-0 rounded-full bg-[#E3B65B]/20 text-[#005F63] font-bold text-sm flex items-center justify-center">
                    {authorName.charAt(0).toUpperCase() || <User size={16} />}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-sm text-[#002B36]">
                          {authorName}
                        </span>
                        {comment.author?.role === "admin" && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-[#005F63]/10 text-[#005F63]">
                            Admin
                          </span>
                        )}
                        {dateLabel && (
                          <time className="text-xs text-gray-400">
                            {dateLabel}
                          </time>
                        )}
                        {comment.editedAt && (
                          <span className="text-[11px] text-gray-400 italic">
                            (edited)
                          </span>
                        )}
                      </div>

                      {!isEditingThis && (isOwner || canDelete) && (
                        <div className="flex items-center gap-2">
                          {isOwner && (
                            <button
                              type="button"
                              onClick={() => startEditing(comment)}
                              className="inline-flex items-center gap-1 text-xs font-medium text-gray-500 hover:text-[#005F63] transition-colors cursor-pointer"
                            >
                              <Pencil size={12} />
                              Edit
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              disabled={deletingId === comment._id}
                              onClick={() => handleDeleteComment(comment._id)}
                              className="inline-flex items-center gap-1 text-xs font-medium text-red-600 hover:text-red-700 disabled:opacity-50 transition-colors cursor-pointer"
                            >
                              <Trash2 size={12} />
                              {deletingId === comment._id
                                ? "Deleting..."
                                : "Delete"}
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {isEditingThis ? (
                      <div className="space-y-2 mt-2">
                        <textarea
                          rows={3}
                          maxLength={COMMENT_MAX_LENGTH}
                          value={editText}
                          onChange={(e) => setEditText(e.target.value)}
                          className="jl-input w-full border border-gray-300 rounded-lg p-3 text-sm text-gray-800 focus:outline-none focus:ring-2 focus:ring-[#005F63]/20 focus:border-[#005F63]"
                        />
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs text-gray-400">
                            {editText.length}/{COMMENT_MAX_LENGTH} characters
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={cancelEditing}
                              className="jl-btn inline-flex items-center gap-1 px-3 py-1.5 rounded-md text-xs font-semibold text-gray-600 bg-gray-100 hover:bg-gray-200 cursor-pointer"
                            >
                              <X size={13} />
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={savingEdit || !editText.trim()}
                              onClick={() => handleSaveEdit(comment._id)}
                              className="jl-btn inline-flex items-center gap-1 px-3.5 py-1.5 rounded-md text-xs font-semibold text-white bg-[#005F63] hover:bg-[#00494c] disabled:opacity-50 cursor-pointer"
                            >
                              {savingEdit ? (
                                <Loader2 size={13} className="animate-spin" />
                              ) : (
                                <Check size={13} />
                              )}
                              {savingEdit ? "Saving..." : "Save"}
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <p className="text-sm text-gray-700 leading-relaxed whitespace-pre-wrap break-words">
                        {comment.text}
                      </p>
                    )}
                  </div>
                </article>
              );
            })}

            {hasMore && (
              <div className="pt-3 text-center">
                <button
                  type="button"
                  onClick={handleLoadMore}
                  disabled={loadingMore}
                  className="jl-btn inline-flex items-center gap-2 px-5 py-2 rounded-lg text-sm font-semibold text-[#005F63] bg-[#F5F5F0] border border-gray-200 hover:bg-gray-200/70 disabled:opacity-50 cursor-pointer"
                >
                  {loadingMore && (
                    <Loader2 size={15} className="animate-spin" />
                  )}
                  {loadingMore
                    ? "Loading more..."
                    : `Load More Comments (${Math.max(
                        0,
                        commentsCount - comments.length
                      )} remaining)`}
                </button>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
};

export default PodcastEngagement;
