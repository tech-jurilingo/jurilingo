'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Megaphone,
  Plus,
  Pencil,
  Trash2,
  Eye,
  EyeOff,
  Paperclip,
  ExternalLink,
} from 'lucide-react';

/**
 * AnnouncementManagement (admin only)
 * - GET    /api/announcement?scope=admin&limit=all  -> all statuses
 * - PATCH  /api/announcement/by-id/:id              -> publish / unpublish
 * - DELETE /api/announcement/by-id/:id              -> delete (+ file cleanup)
 * Create/edit use the existing announcement editor pages.
 */

const statusStyles = {
  published: { text: 'Published', cls: 'bg-emerald-100 text-emerald-800' },
  draft: { text: 'Draft', cls: 'bg-yellow-100 text-yellow-800' },
  unpublished: { text: 'Unpublished', cls: 'bg-gray-100 text-gray-800' },
};

const filters = ['all', 'published', 'draft', 'unpublished'];

export default function AnnouncementManagement() {
  const [announcements, setAnnouncements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [message, setMessage] = useState('');
  const [filter, setFilter] = useState('all');

  useEffect(() => {
    loadAnnouncements();
  }, []);

  async function loadAnnouncements() {
    try {
      setLoading(true);

      const response = await fetch(
        '/api/announcement?scope=admin&limit=all',
        { cache: 'no-store', credentials: 'include' }
      );
      const data = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(data?.message || 'Could not load announcements');
      }

      setAnnouncements(data?.announcements || []);
    } catch (error) {
      setMessage(error.message);
    } finally {
      setLoading(false);
    }
  }

  async function changeStatus(announcement, status) {
    try {
      setBusyId(announcement._id);
      setMessage('');

      const response = await fetch(
        `/api/announcement/by-id/${announcement._id}`,
        {
          method: 'PATCH',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status }),
        }
      );

      const data = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(data?.message || 'Could not update status');
      }

      setAnnouncements((previous) =>
        previous.map((item) =>
          item._id === announcement._id ? data.announcement : item
        )
      );

      setMessage(
        status === 'published'
          ? 'Announcement published successfully.'
          : 'Announcement unpublished successfully.'
      );
    } catch (error) {
      setMessage(error.message || 'Status update failed.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(announcement) {
    const confirmed = window.confirm(
      `Are you sure you want to delete "${announcement.title}"? This also removes its uploaded files and cannot be undone.`
    );

    if (!confirmed) return;

    try {
      setBusyId(announcement._id);
      setMessage('');

      const response = await fetch(
        `/api/announcement/by-id/${announcement._id}`,
        {
          method: 'DELETE',
          credentials: 'include',
        }
      );

      const data = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(data?.message || 'Could not delete announcement');
      }

      setAnnouncements((previous) =>
        previous.filter((item) => item._id !== announcement._id)
      );
      setMessage('Announcement deleted successfully.');
    } catch (error) {
      setMessage(error.message || 'Delete failed.');
    } finally {
      setBusyId(null);
    }
  }

  const formatDate = (iso) => {
    if (!iso) return '-';

    const d = new Date(iso);

    if (Number.isNaN(d.getTime())) return '-';

    return d.toLocaleDateString('en-IN', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  };

  const getStatus = (item) => item.status || 'published';

  const visible =
    filter === 'all'
      ? announcements
      : announcements.filter((item) => getStatus(item) === filter);

  const countFor = (key) =>
    key === 'all'
      ? announcements.length
      : announcements.filter((item) => getStatus(item) === key).length;

  return (
    <section className="jl-tab-panel bg-white rounded-xl shadow-sm p-6 mb-6 border border-gray-100">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 mb-6">
        <div>
          <div className="flex items-center gap-3">
            <Megaphone size={20} className="text-[#E3B65B]" />
            <h3 className="text-xl font-bold text-[#002B36]">
              Announcement Management
            </h3>
          </div>
          <p className="text-sm text-gray-500 mt-1">
            Create, edit, publish, unpublish and delete announcements shown on
            the Announcements page and homepage.
          </p>
        </div>

        <Link
          href="/announcements/new"
          className="jl-btn inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-[#005F63] text-white font-semibold hover:bg-[#00494c] shrink-0"
        >
          <Plus size={16} />
          New Announcement
        </Link>
      </div>

      {message && (
        <div className="mb-4 rounded-lg bg-blue-50 text-blue-800 p-3 text-sm">
          {message}
        </div>
      )}

      <div className="flex flex-wrap gap-2 mb-4">
        {filters.map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            className={`jl-btn px-3 py-1 rounded-full text-sm font-semibold capitalize ${
              filter === key
                ? 'bg-[#005F63] text-white'
                : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
            }`}
          >
            {key} ({countFor(key)})
          </button>
        ))}
      </div>

      {loading ? (
        <div className="space-y-3 py-2">
          <div className="h-20 jl-shimmer rounded-lg" />
          <div className="h-20 jl-shimmer rounded-lg" />
        </div>
      ) : visible.length === 0 ? (
        <p className="py-8 text-center text-gray-500">
          No announcements found.
        </p>
      ) : (
        <div className="space-y-4">
          {visible.map((item) => {
            const status = getStatus(item);
            const badge = statusStyles[status] || statusStyles.published;
            const isBusy = busyId === item._id;
            const attachmentCount = item.attachments?.length || 0;

            return (
              <div
                key={item._id}
                className="flex flex-col md:flex-row md:items-center gap-4 border rounded-lg p-4"
              >
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h5 className="font-semibold text-[#002B36] break-words">
                      {item.title}
                    </h5>
                    <span
                      className={`px-2 py-0.5 rounded-full text-xs font-semibold ${badge.cls}`}
                    >
                      {badge.text}
                    </span>
                    {item.isFeatured && (
                      <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-[#E3B65B]/20 text-[#005F63]">
                        Featured
                      </span>
                    )}
                  </div>

                  <p className="text-sm text-gray-600 mt-1">
                    {item.type || 'General'} • Created {formatDate(item.createdAt)}
                    {item.updatedAt && ` • Updated ${formatDate(item.updatedAt)}`}
                  </p>

                  {attachmentCount > 0 && (
                    <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2">
                      {item.attachments.map((file, index) => (
                        <a
                          key={`${file.url}-${index}`}
                          href={file.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs text-[#005F63] hover:underline break-all"
                        >
                          <Paperclip size={12} className="shrink-0" />
                          {file.name}
                          <ExternalLink size={11} className="shrink-0" />
                        </a>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  <Link
                    href={`/announcements/edit/${item._id}`}
                    className="jl-btn inline-flex items-center gap-1 px-4 py-2 rounded-lg bg-blue-50 text-blue-800 hover:bg-blue-100 text-sm font-medium"
                  >
                    <Pencil size={14} />
                    Edit
                  </Link>

                  {status === 'published' ? (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => changeStatus(item, 'unpublished')}
                      className="jl-btn inline-flex items-center gap-1 px-4 py-2 rounded-lg bg-gray-100 text-gray-700 hover:bg-gray-200 text-sm font-medium disabled:opacity-50"
                    >
                      <EyeOff size={14} />
                      Unpublish
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => changeStatus(item, 'published')}
                      className="jl-btn inline-flex items-center gap-1 px-4 py-2 rounded-lg bg-emerald-50 text-emerald-800 hover:bg-emerald-100 text-sm font-medium disabled:opacity-50"
                    >
                      <Eye size={14} />
                      Publish
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleDelete(item)}
                    className="jl-btn inline-flex items-center gap-1 px-4 py-2 rounded-lg bg-red-50 text-red-700 hover:bg-red-100 text-sm font-medium disabled:opacity-50"
                  >
                    <Trash2 size={14} />
                    Delete
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
