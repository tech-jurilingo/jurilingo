'use client';

import React, { useCallback, useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  User,
  RefreshCw,
  Users,
  UserCheck,
  Phone,
  Mail,
  IndianRupee,
  Megaphone,
  UsersRound,
  MessageSquare,
} from 'lucide-react';
import Link from 'next/link';
import {
  PENDING_VERIFICATION_NOTICE,
  resolveEventIsPaid,
} from '@/lib/paymentUtils';

const AdminPanelSkeleton = () => (
  <div className="bg-white rounded-xl shadow-sm p-6 mb-6 border border-gray-100 space-y-4">
    <div className="h-6 jl-shimmer rounded w-1/3" />
    <div className="h-4 jl-shimmer rounded w-2/3" />
    <div className="space-y-3 pt-2">
      <div className="h-16 jl-shimmer rounded-lg" />
      <div className="h-16 jl-shimmer rounded-lg" />
    </div>
  </div>
);

// Code-split admin-only modules so competitors download 0 KB of admin management JS
const PaymentVerification = dynamic(
  () => import('@/components/PaymentVerification'),
  { ssr: false, loading: AdminPanelSkeleton }
);
const TeamManagement = dynamic(() => import('@/components/TeamManagement'), {
  ssr: false,
  loading: AdminPanelSkeleton,
});
const AnnouncementManagement = dynamic(
  () => import('@/components/AnnouncementManagement'),
  { ssr: false, loading: AdminPanelSkeleton }
);
const PodcastCommentModeration = dynamic(
  () => import('@/components/PodcastCommentModeration'),
  { ssr: false, loading: AdminPanelSkeleton }
);

const ADMIN_TABS = [
  { id: 'payments', label: 'Payment Verification', icon: IndianRupee },
  { id: 'registrations', label: 'Website Registrations', icon: UserCheck },
  { id: 'team', label: 'Team Management', icon: UsersRound },
  { id: 'announcements', label: 'Announcements', icon: Megaphone },
  { id: 'podcast-comments', label: 'Podcast Comments', icon: MessageSquare },
];

/**
 * UserDashboard
 * - Uses GET /api/auth/me to get user
 * - Uses GET /api/competition/user/:userId to get user's events & payment statuses
 * - Admins get tabbed, lazily loaded admin panels (Payment Verification,
 *   Website Registrations, Team Management, Announcements)
 */
const UserDashboard = () => {
  const [user, setUser] = useState(null);
  const [comps, setComps] = useState([]);
  const [loadingUser, setLoadingUser] = useState(true);
  const [loadingComps, setLoadingComps] = useState(false);
  const [error, setError] = useState(null);
  const [refreshing, setRefreshing] = useState(false);

  // Admin-only state (loaded lazily only when the Registrations tab is active)
  const [activeAdminTab, setActiveAdminTab] = useState('payments');
  const [adminRefreshTick, setAdminRefreshTick] = useState(0);
  const [registrations, setRegistrations] = useState(null);
  const [loadingRegs, setLoadingRegs] = useState(false);

  const colors = {
    teal: '#005F63',
    gold: '#E3B65B',
    bg: '#F8FAF8',
  };

  const loadRegistrations = useCallback(async () => {
    setLoadingRegs(true);
    try {
      const res = await fetch('/api/auth/registrations', {
        credentials: 'include',
        cache: 'no-store',
      });

      if (res.ok) {
        const data = await res.json();
        setRegistrations(data);
      }
    } catch (err) {
      console.error('Failed to load registrations:', err);
    } finally {
      setLoadingRegs(false);
    }
  }, []);

  const loadAll = useCallback(async () => {
    setError(null);
    setLoadingUser(true);
    setLoadingComps(false);

    try {
      // 1) Fetch authenticated user
      const uRes = await fetch('/api/auth/me', {
        credentials: 'include',
        cache: 'no-store',
      });

      if (!uRes.ok) {
        setUser(null);
        setComps([]);
        setLoadingUser(false);
        return;
      }

      const uData = await uRes.json();
      setUser(uData);
      setLoadingUser(false);

      // 2) Fetch events for this user
      setLoadingComps(true);

      const url = `/api/competition/user/${uData._id}`;
      const cRes = await fetch(url, {
        credentials: 'include',
        cache: 'no-store',
      });

      if (!cRes.ok) {
        const errBody = await cRes.json().catch(() => null);
        throw new Error(
          errBody?.message || `Failed to fetch events (${cRes.status})`
        );
      }

      const cData = await cRes.json();

      setComps(Array.isArray(cData.competitions) ? cData.competitions : []);
      setLoadingComps(false);
    } catch (err) {
      console.error('Dashboard load error', err);
      setError(err.message || 'Failed to load dashboard');
      setLoadingUser(false);
      setLoadingComps(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const isAdmin = user?.role === 'admin';

  // Fetch Website Registrations lazily only when an admin opens that tab
  useEffect(() => {
    if (isAdmin && activeAdminTab === 'registrations' && registrations === null && !loadingRegs) {
      loadRegistrations();
    }
  }, [isAdmin, activeAdminTab, registrations, loadingRegs, loadRegistrations]);

  const handleRefresh = async () => {
    setRefreshing(true);
    await loadAll();
    if (isAdmin) {
      if (activeAdminTab === 'registrations') {
        await loadRegistrations();
      } else {
        setAdminRefreshTick((prev) => prev + 1);
      }
    }
    setRefreshing(false);
  };

  const formatDateShort = (iso) => {
    if (!iso) return '-';
    const d = new Date(iso);
    return d.toLocaleDateString('en-IN', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  };

  const formatDateTime = (iso) => {
    if (!iso) return '-';
    const d = new Date(iso);
    return `${d.toLocaleDateString('en-IN')} ${d.toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
    })}`;
  };

  const renderStatusBadge = (status) => {
    if (!status) {
      return (
        <span className="px-2 py-0.5 rounded-full text-xs bg-gray-100 text-gray-800">
          —
        </span>
      );
    }

    const map = {
      accepted: {
        text: 'Registered',
        cls: 'bg-emerald-100 text-emerald-800',
      },
      pending: {
        text: 'Applied',
        cls: 'bg-yellow-100 text-yellow-800',
      },
      rejected: {
        text: 'Rejected',
        cls: 'bg-red-100 text-red-800',
      },
    };

    const info = map[status] || {
      text: status,
      cls: 'bg-gray-100 text-gray-800',
    };

    return (
      <span
        className={`px-2 py-0.5 rounded-full text-xs font-semibold ${info.cls}`}
      >
        {info.text}
      </span>
    );
  };

  return (
    <div
      style={{ backgroundColor: colors.bg }}
      className="grow w-full py-12 px-4 md:px-8"
    >
      <div className="max-w-4xl mx-auto">
        {/* Dashboard Header */}
        <div className="flex items-start justify-between gap-4 mb-6">
          <div>
            <h2 className="text-3xl font-bold font-serif text-[#002B36]">
              Your Dashboard
            </h2>

            <p className="text-sm text-gray-600 mt-1">
              Overview of your profile and event participation.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={handleRefresh}
              disabled={refreshing}
              className="jl-btn inline-flex items-center gap-2 px-3 py-2 rounded-md bg-white shadow-sm hover:shadow-md border border-gray-100"
              title="Refresh"
            >
              <RefreshCw size={16} className={refreshing ? 'animate-spin' : ''} />
              {refreshing ? 'Refreshing...' : 'Refresh'}
            </button>
          </div>
        </div>

        {/* Error Message */}
        {error && (
          <div className="mb-4 p-3 rounded-md bg-red-50 text-red-700 border border-red-100">
            {error}
          </div>
        )}

        {/* User Card */}
        <div className="bg-white rounded-xl shadow-sm p-6 mb-6 border border-gray-100 flex items-center gap-4">
          <div className="w-16 h-16 rounded-full bg-[#005F63] flex items-center justify-center text-white text-2xl font-bold shrink-0">
            <User size={28} />
          </div>

          <div className="flex-1 min-w-0">
            {loadingUser ? (
              <div className="space-y-2">
                <div className="h-5 jl-shimmer rounded w-44" />
                <div className="h-4 jl-shimmer rounded w-56" />
              </div>
            ) : user ? (
              <>
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-lg font-semibold text-[#002B36]">
                    {user.name || user.email}
                  </h3>

                  <span className="text-sm text-gray-500">
                    ({user.role || 'user'})
                  </span>
                </div>

                <div className="text-sm text-gray-600 mt-1 break-all">
                  {user.email}
                </div>

                <div className="mt-3 text-xs text-gray-500">
                  User ID:{' '}
                  <span className="font-mono text-xs text-gray-700">
                    {user._id}
                  </span>
                </div>
              </>
            ) : (
              <div className="text-gray-600">
                Not logged in.{' '}
                <Link href="/auth/login" className="text-[#005F63] underline">
                  Sign in
                </Link>{' '}
                to see your events.
              </div>
            )}
          </div>
        </div>

        {/* ADMIN ONLY: Tabbed Admin Management Workspace (lazily loaded per tab) */}
        {isAdmin && (
          <div className="mb-6">
            <div
              role="tablist"
              aria-label="Admin management sections"
              className="bg-white rounded-xl shadow-sm p-2 mb-4 border border-gray-100 flex flex-wrap gap-2"
            >
              {ADMIN_TABS.map((tab) => {
                const Icon = tab.icon;
                const isActive = activeAdminTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setActiveAdminTab(tab.id)}
                    className={`jl-btn inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold cursor-pointer ${
                      isActive
                        ? 'bg-[#005F63] text-white shadow-sm'
                        : 'text-gray-600 hover:bg-gray-100 hover:text-[#002B36]'
                    }`}
                  >
                    <Icon
                      size={16}
                      className={isActive ? 'text-[#E3B65B]' : 'text-gray-500'}
                    />
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {activeAdminTab === 'payments' && (
              <PaymentVerification key={`payments-${adminRefreshTick}`} />
            )}

            {activeAdminTab === 'registrations' && (
              <div className="jl-tab-panel bg-white rounded-xl shadow-sm p-6 mb-6 border border-gray-100">
                <div className="flex items-center justify-between mb-5">
                  <div className="flex items-center gap-3">
                    <UserCheck size={20} className="text-[#E3B65B]" />

                    <h4 className="text-lg font-semibold text-[#002B36]">
                      Website Registrations
                    </h4>
                  </div>

                  {registrations && (
                    <span
                      className="px-3 py-1 rounded-full text-sm font-bold text-white"
                      style={{ backgroundColor: colors.teal }}
                    >
                      {registrations.totalRegistrations} Total
                    </span>
                  )}
                </div>

                {loadingRegs ? (
                  <div className="space-y-3 py-4">
                    <div className="h-10 jl-shimmer rounded-lg" />
                    <div className="h-10 jl-shimmer rounded-lg" />
                    <div className="h-10 jl-shimmer rounded-lg" />
                  </div>
                ) : !registrations ? (
                  <div className="py-8 text-center text-gray-500">
                    No registration data available.
                  </div>
                ) : registrations.users.length === 0 ? (
                  <div className="py-8 text-center text-gray-500">
                    No users have registered yet.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-gray-100">
                          <th className="text-left pb-3 font-semibold text-gray-500 pr-4">
                            #
                          </th>

                          <th className="text-left pb-3 font-semibold text-gray-500 pr-4">
                            Name
                          </th>

                          <th className="text-left pb-3 font-semibold text-gray-500 pr-4">
                            Email
                          </th>

                          <th className="text-left pb-3 font-semibold text-gray-500">
                            Phone
                          </th>
                        </tr>
                      </thead>

                      <tbody className="divide-y divide-gray-50">
                        {registrations.users.map((u, idx) => (
                          <tr
                            key={u._id}
                            className="hover:bg-gray-50 transition-colors"
                          >
                            <td className="py-3 pr-4 text-gray-400 font-mono text-xs">
                              {registrations.users.length - idx}
                            </td>

                            <td className="py-3 pr-4 font-medium text-[#002B36]">
                              <div className="flex items-center gap-2">
                                <div className="w-7 h-7 rounded-full bg-[#005F63]/10 flex items-center justify-center text-[#005F63] text-xs font-bold shrink-0">
                                  {(u.name || u.email || '?')[0].toUpperCase()}
                                </div>

                                {u.name || '—'}
                              </div>
                            </td>

                            <td className="py-3 pr-4 text-gray-600">
                              <div className="flex items-center gap-1.5">
                                <Mail
                                  size={13}
                                  className="text-gray-400 shrink-0"
                                />
                                {u.email}
                              </div>
                            </td>

                            <td className="py-3 text-gray-600">
                              <div className="flex items-center gap-1.5">
                                <Phone
                                  size={13}
                                  className="text-gray-400 shrink-0"
                                />
                                {u.phonenumber || '—'}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {activeAdminTab === 'team' && (
              <TeamManagement key={`team-${adminRefreshTick}`} />
            )}

            {activeAdminTab === 'announcements' && (
              <AnnouncementManagement key={`announcements-${adminRefreshTick}`} />
            )}

            {activeAdminTab === 'podcast-comments' && (
              <PodcastCommentModeration key={`podcast-comments-${adminRefreshTick}`} />
            )}
          </div>
        )}

        {/* Events Taken Part In */}
        <div className="bg-white rounded-xl shadow-sm p-6 border border-gray-100">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-3">
              <Users size={20} className="text-[#E3B65B]" />

              <h4 className="text-lg font-semibold text-[#002B36]">
                Your Events
              </h4>
            </div>

            <div className="text-sm text-gray-500">
              {loadingComps
                ? 'Loading…'
                : `${comps.length} item${comps.length === 1 ? '' : 's'}`}
            </div>
          </div>

          {loadingComps ? (
            <div className="space-y-3 py-4">
              <div className="h-14 jl-shimmer rounded-lg" />
              <div className="h-14 jl-shimmer rounded-lg" />
            </div>
          ) : comps.length === 0 ? (
            <div className="py-8 text-center text-gray-500">
              You haven&apos;t applied to any events yet.
            </div>
          ) : (
            <div className="divide-y">
              {comps.map((c) => {
                const isPaidEvent = resolveEventIsPaid(c);
                const payment = c.paymentSubmission || null;
                const paymentBadgeMap = {
                  'Pending Verification': {
                    text: 'Payment: Pending Verification',
                    cls: 'bg-amber-100 text-amber-900',
                  },
                  Paid: {
                    text: 'Payment: Paid / Verified',
                    cls: 'bg-emerald-100 text-emerald-800',
                  },
                  Rejected: {
                    text: 'Payment: Rejected',
                    cls: 'bg-red-100 text-red-800',
                  },
                };
                const payBadge = payment?.status
                  ? paymentBadgeMap[payment.status]
                  : null;

                return (
                  <div key={c._id} className="py-4 flex flex-col gap-3">
                    <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                      <div className="flex-1">
                        <Link
                          href={`/events/by-id/${c._id}`}
                          className="text-md font-semibold text-[#002B36] hover:text-[#005F63]"
                        >
                          {c.title}
                        </Link>

                        <div className="text-sm text-gray-600 mt-1">
                          {formatDateShort(c.startDate)} —{' '}
                          {formatDateShort(c.endDate)} •{' '}
                          {isPaidEvent
                            ? `Fee: ₹${c.registrationFee}`
                            : 'Free Event'}
                        </div>

                        {c.waitlistEntry?.appliedAt && (
                          <div className="text-xs text-gray-500 mt-1">
                            Applied: {formatDateTime(c.waitlistEntry.appliedAt)}{' '}
                            • Status: {c.waitlistEntry.status}
                          </div>
                        )}

                        {payment?.utrNumber && (
                          <div className="text-xs text-gray-500 mt-1">
                            UTR:{' '}
                            <span className="font-mono font-semibold text-gray-700">
                              {payment.utrNumber}
                            </span>
                            {payment.submittedAt &&
                              ` • Submitted ${formatDateTime(
                                payment.submittedAt
                              )}`}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 mt-2 md:mt-0">
                        {renderStatusBadge(c.userStatus)}

                        {isPaidEvent && payBadge && (
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${payBadge.cls}`}
                          >
                            {payBadge.text}
                          </span>
                        )}

                        {isPaidEvent &&
                          !payment &&
                          c.userStatus !== 'accepted' && (
                            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-gray-100 text-gray-700">
                              Payment Required
                            </span>
                          )}

                        <Link
                          href={`/events/by-id/${c._id}`}
                          className="jl-btn px-3 py-1 text-sm bg-gray-100 rounded-md hover:bg-gray-200 font-medium text-[#005F63]"
                        >
                          {isPaidEvent && payment?.status === 'Rejected'
                            ? 'Resubmit Payment'
                            : isPaidEvent &&
                              !payment &&
                              c.userStatus !== 'accepted'
                            ? 'Submit Payment'
                            : 'View'}
                        </Link>
                      </div>
                    </div>

                    {isPaidEvent &&
                      payment?.status === 'Pending Verification' && (
                        <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 leading-relaxed">
                          {PENDING_VERIFICATION_NOTICE}
                        </div>
                      )}

                    {isPaidEvent && payment?.status === 'Rejected' && (
                      <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
                        <strong>Action required:</strong> Your payment
                        verification was rejected
                        {payment.rejectionReason
                          ? ` (${payment.rejectionReason})`
                          : ''}
                        . Please open the event page to submit corrected UPI
                        payment details.
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default UserDashboard;
