'use client';

import React, { useEffect, useState, useCallback } from 'react';
import {
  Calendar,
  ArrowLeft,
  IndianRupee,
  Users,
  Clock,
  CheckCircle,
  XCircle,
  Pencil,
  Lock,
  Unlock,
  ExternalLink,
  Copy,
  Check,
  Upload,
  AlertTriangle,
  ShieldCheck,
  QrCode,
  Eye,
} from 'lucide-react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useAuth } from '@/app/contexts/AuthContext';
import {
  formatEventDate,
  formatLegacyOrHtmlDescription,
} from '@/lib/eventUtils';
import {
  MAX_SCREENSHOT_SIZE,
  PENDING_VERIFICATION_NOTICE,
  resolveEventIsPaid,
  validateUtrNumber,
} from '@/lib/paymentUtils';

const CompetitionDetail = () => {
  const [competition, setCompetition] = useState(null);
  const { user, isAdmin } = useAuth();
  const [userPayment, setUserPayment] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [processingUserId, setProcessingUserId] = useState(null);
  const [isRegistering, setIsRegistering] = useState(false);

  // Protected access links state (fetched strictly from verified backend endpoint)
  const [accessState, setAccessState] = useState({
    loading: false,
    unlocked: false,
    links: [],
    message: '',
  });

  // Competitor payment submission form state
  const [utrNumber, setUtrNumber] = useState('');
  const [transactionDate, setTransactionDate] = useState('');
  const [screenshotFile, setScreenshotFile] = useState(null);
  const [screenshotPreview, setScreenshotPreview] = useState('');
  const [paymentSubmitting, setPaymentSubmitting] = useState(false);
  const [paymentFormError, setPaymentFormError] = useState('');
  const [upiCopied, setUpiCopied] = useState(false);
  const [viewingOwnScreenshot, setViewingOwnScreenshot] = useState(false);

  const params = useParams();
  const competitionId = params.id;
  const router = useRouter();

  const fetchProtectedAccessLinks = useCallback(async (eventId) => {
    if (!eventId) return;
    setAccessState((prev) => ({ ...prev, loading: true }));
    try {
      const res = await fetch(`/api/competition/by-id/${eventId}/access`, {
        cache: 'no-store',
        credentials: 'include',
      });
      const data = await res.json().catch(() => null);

      if (res.ok && data?.unlocked) {
        setAccessState({
          loading: false,
          unlocked: true,
          links: Array.isArray(data.links) ? data.links : [],
          message: '',
        });
      } else {
        setAccessState({
          loading: false,
          unlocked: false,
          links: [],
          message: data?.message || '',
        });
      }
    } catch {
      setAccessState({
        loading: false,
        unlocked: false,
        links: [],
        message: '',
      });
    }
  }, []);

  const loadEventData = useCallback(async () => {
    if (!competitionId) return;

    try {
      const response = await fetch(`/api/competition/by-id/${competitionId}`, {
        cache: 'no-store',
        credentials: 'include',
      });

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const data = await response.json();

      if (data.success) {
        setCompetition(data.competition);
        setUserPayment(data.userPayment || null);
      } else {
        setError(data.message || 'Failed to load event');
      }
    } catch (err) {
      console.error('Error fetching event:', err);
      setError(err.message || 'Failed to load event');
    } finally {
      setLoading(false);
    }
  }, [competitionId]);

  useEffect(() => {
    loadEventData();
  }, [loadEventData]);

  // Fetch protected links once authenticated and re-sync whenever payment or participant state changes
  const participantsCount = competition?.participants?.length ?? 0;
  const currentPaymentStatus = userPayment?.status ?? null;
  useEffect(() => {
    if (user && competition?.hasRestrictedLinks && competitionId) {
      fetchProtectedAccessLinks(competitionId);
    } else if (!user || !competition?.hasRestrictedLinks) {
      setAccessState({
        loading: false,
        unlocked: false,
        links: [],
        message: '',
      });
    }
  }, [
    user,
    competition?.hasRestrictedLinks,
    competitionId,
    currentPaymentStatus,
    participantsCount,
    fetchProtectedAccessLinks,
  ]);

  // Clean up object URL for local screenshot preview
  useEffect(() => {
    return () => {
      if (screenshotPreview) {
        URL.revokeObjectURL(screenshotPreview);
      }
    };
  }, [screenshotPreview]);

  const handleApprove = async (waitlistItemId, userId) => {
    setProcessingUserId(userId);
    try {
      const response = await fetch(
        `/api/competition/by-id/${competitionId}/approve`,
        {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ waitlistItemId }),
        }
      );

      const data = await response.json();

      if (data.success) {
        if (data.competition) {
          setCompetition(data.competition);
        } else {
          await loadEventData();
        }
      } else {
        alert(data.message || 'Failed to approve participant');
      }
    } catch (err) {
      console.error('Error approving participant:', err);
      alert('Failed to approve participant');
    } finally {
      setProcessingUserId(null);
    }
  };

  const handleReject = async (waitlistItemId, userId) => {
    setProcessingUserId(userId);
    try {
      const response = await fetch(
        `/api/competition/by-id/${competitionId}/reject`,
        {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ waitlistItemId }),
        }
      );

      const data = await response.json();

      if (data.success) {
        if (data.competition) {
          setCompetition(data.competition);
        } else {
          await loadEventData();
        }
      } else {
        alert(data.message || 'Failed to reject participant');
      }
    } catch (err) {
      console.error('Error rejecting participant:', err);
      alert('Failed to reject participant');
    } finally {
      setProcessingUserId(null);
    }
  };

  const handleRegister = async () => {
    if (!user) {
      alert('Please login to register for events');
      router.push('/auth/login');
      return;
    }

    if (!competition?.registrationOpen) {
      alert('Registration is currently closed.');
      return;
    }

    const uid = String(user.userId || user._id || '');
    const isInWaitlist = (competition.waitlist || []).some(
      (item) => String(item.user?._id || item.user) === uid
    );
    const isParticipant = (competition.participants || []).some(
      (p) => String(p?._id || p) === uid
    );

    if (isInWaitlist) {
      alert('You have already registered for this event.');
      return;
    }

    if (isParticipant) {
      alert('You are already registered for this event.');
      return;
    }

    setIsRegistering(true);

    try {
      const response = await fetch(
        `/api/competition/by-id/${competitionId}/register`,
        {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userId: user.userId }),
        }
      );

      const data = await response.json();

      if (data.success) {
        alert(
          data.message ||
            'Registration submitted — your application is pending admin approval.'
        );
        if (data.competition) {
          setCompetition(data.competition);
        } else {
          await loadEventData();
        }
      } else {
        alert(data.message || 'Registration failed');
      }
    } catch (err) {
      console.error('Error registering:', err);
      alert('Failed to register. Please try again.');
    } finally {
      setIsRegistering(false);
    }
  };

  const handleScreenshotChange = (e) => {
    const file = e.target.files?.[0];
    setPaymentFormError('');

    if (!file) {
      setScreenshotFile(null);
      if (screenshotPreview) URL.revokeObjectURL(screenshotPreview);
      setScreenshotPreview('');
      return;
    }

    const allowed = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowed.includes(file.type)) {
      setPaymentFormError('Payment screenshot must be a JPEG, PNG, or WebP image.');
      e.target.value = '';
      return;
    }

    if (file.size === 0 || file.size > MAX_SCREENSHOT_SIZE) {
      setPaymentFormError('Payment screenshot must be under 4 MB.');
      e.target.value = '';
      return;
    }

    setScreenshotFile(file);
    if (screenshotPreview) URL.revokeObjectURL(screenshotPreview);
    setScreenshotPreview(URL.createObjectURL(file));
  };

  const handlePaymentSubmit = async (e) => {
    e.preventDefault();
    setPaymentFormError('');

    const utrCheck = validateUtrNumber(utrNumber);
    if (!utrCheck.valid) {
      setPaymentFormError(utrCheck.error);
      return;
    }

    if (!screenshotFile) {
      setPaymentFormError('Please upload your UPI payment screenshot.');
      return;
    }

    const body = new FormData();
    body.append('eventId', competitionId);
    body.append('utrNumber', utrCheck.value);
    if (transactionDate) {
      body.append('transactionDate', transactionDate);
    }
    body.append('screenshot', screenshotFile);

    setPaymentSubmitting(true);
    try {
      const response = await fetch('/api/payment/submit', {
        method: 'POST',
        credentials: 'include',
        body,
      });

      const data = await response.json().catch(() => null);

      if (!response.ok || !data?.success) {
        setPaymentFormError(
          data?.message || 'Unable to submit payment details. Please try again.'
        );
        return;
      }

      setUserPayment(data.payment);
      setUtrNumber('');
      setTransactionDate('');
      setScreenshotFile(null);
      if (screenshotPreview) URL.revokeObjectURL(screenshotPreview);
      setScreenshotPreview('');
      await loadEventData();
    } catch (err) {
      console.error('Payment submission error:', err);
      setPaymentFormError('Server error while submitting payment proof.');
    } finally {
      setPaymentSubmitting(false);
    }
  };

  const handleCopyUpi = async (upiValue) => {
    try {
      await navigator.clipboard.writeText(upiValue);
      setUpiCopied(true);
      setTimeout(() => setUpiCopied(false), 2000);
    } catch {
      // Fallback ignored if clipboard unavailable
    }
  };

  if (loading) {
    return (
      <div className="grow w-full py-12 px-4 md:px-8 bg-white">
        <div className="max-w-5xl mx-auto space-y-6">
          <div className="h-5 jl-shimmer rounded w-36" />
          <div className="bg-gray-50 rounded-xl p-8 border border-gray-200 space-y-4">
            <div className="flex gap-2">
              <div className="h-6 jl-shimmer rounded-full w-20" />
              <div className="h-6 jl-shimmer rounded-full w-28" />
            </div>
            <div className="h-10 jl-shimmer rounded w-3/4" />
            <div className="h-4 jl-shimmer rounded w-full" />
            <div className="h-4 jl-shimmer rounded w-5/6" />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4">
              <div className="h-12 jl-shimmer rounded" />
              <div className="h-12 jl-shimmer rounded" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="grow flex items-center justify-center min-h-[50vh]">
        <div className="text-center">
          <p className="text-red-600 mb-4">{error}</p>
          <Link
            href="/events"
            className="inline-flex items-center text-[#005F63] hover:underline"
          >
            <ArrowLeft size={20} className="mr-2" />
            Back to Events
          </Link>
        </div>
      </div>
    );
  }

  if (!competition) {
    return (
      <div className="grow flex items-center justify-center min-h-[50vh]">
        <div className="text-center">
          <p className="text-gray-600 mb-4">Event not found.</p>
          <Link
            href="/events"
            className="inline-flex items-center text-[#005F63] hover:underline"
          >
            <ArrowLeft size={20} className="mr-2" />
            Back to Events
          </Link>
        </div>
      </div>
    );
  }

  const isPaid = resolveEventIsPaid(competition);
  const startDateText = formatEventDate(competition.startDate);
  const endDateText = formatEventDate(competition.endDate);
  const regStartText = formatEventDate(competition.registrationStartDate);
  const regEndText = formatEventDate(competition.registrationEndDate);
  const safeDescriptionHtml = formatLegacyOrHtmlDescription(
    competition.description || ''
  );

  const uid = String(user?.userId || user?._id || '');
  const isParticipant = Boolean(
    uid &&
      (competition.participants || []).some(
        (p) => String(p?._id || p) === uid
      )
  );
  const userWaitlistEntry = uid
    ? (competition.waitlist || []).find(
        (w) => String(w.user?._id || w.user) === uid
      )
    : null;
  const isRegistered = isParticipant || Boolean(userWaitlistEntry);

  const paymentStatus = userPayment?.status || null;
  const canSubmitPayment =
    !isAdmin &&
    isPaid &&
    isRegistered &&
    !isParticipant &&
    (!paymentStatus || paymentStatus === 'Rejected');

  const qrImageSrc = competition.paymentQrImageUrl || (isPaid ? '/qr.png' : '');

  const formatDateTime = (iso) => {
    if (!iso) return '-';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '-';
    return `${d.toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    })} ${d.toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
    })}`;
  };

  return (
    <div className="grow w-full py-12 px-4 md:px-8 bg-white">
      <div className="max-w-5xl mx-auto">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
          <Link
            href="/events"
            className="group inline-flex items-center text-gray-500 hover:text-[#005F63] transition-colors"
          >
            <ArrowLeft size={20} className="mr-2 transition-transform duration-200 group-hover:-translate-x-0.5" />
            Back to Events
          </Link>

          {isAdmin && (
            <Link
              href={`/events/edit/${competition._id}`}
              className="jl-btn inline-flex items-center gap-2 px-4 py-2 rounded-md font-semibold text-sm bg-[#005F63] text-white hover:bg-[#004a4d] shadow-sm"
            >
              <Pencil size={16} />
              Edit Event
            </Link>
          )}
        </div>

        {/* Event Details */}
        <div className="bg-gray-50 rounded-xl p-8 mb-8 border border-gray-200">
          <div className="mb-4">
            <div className="flex flex-wrap items-center gap-2 mb-4">
              <span
                className={`inline-block px-3 py-1 text-xs font-bold uppercase tracking-wider rounded-full ${
                  competition.status === 'active'
                    ? 'bg-green-100 text-green-800'
                    : 'bg-gray-100 text-gray-800'
                }`}
              >
                {competition.status}
              </span>

              <span
                className={`inline-block px-3 py-1 text-xs font-bold uppercase tracking-wider rounded-full ${
                  isPaid
                    ? 'bg-[#E3B65B]/25 text-[#005F63]'
                    : 'bg-emerald-100 text-emerald-800'
                }`}
              >
                {isPaid ? `Paid Event • ₹${competition.registrationFee}` : 'Free Event'}
              </span>
            </div>

            <h1 className="text-3xl md:text-4xl font-bold font-serif text-[#002B36] mb-4 leading-tight">
              {competition.title}
            </h1>
          </div>

          {/* Rich-Text Description (Sanitized & stripped of any restricted URLs) */}
          <div
            className="event-rich-content text-gray-700 text-lg mb-8 leading-relaxed"
            dangerouslySetInnerHTML={{ __html: safeDescriptionHtml }}
          />

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {(startDateText || endDateText) && (
              <div className="flex items-start gap-3">
                <Calendar size={20} className="text-[#E3B65B] mt-1 shrink-0" />
                <div>
                  <p className="font-semibold text-gray-900 mb-1">Event Dates</p>
                  <p className="text-gray-600 text-sm">
                    {startDateText && endDateText
                      ? `${startDateText} - ${endDateText}`
                      : startDateText || endDateText}
                  </p>
                </div>
              </div>
            )}

            {(regStartText || regEndText) && (
              <div className="flex items-start gap-3">
                <Calendar size={20} className="text-[#E3B65B] mt-1 shrink-0" />
                <div>
                  <p className="font-semibold text-gray-900 mb-1">
                    Registration Period
                  </p>
                  <p className="text-gray-600 text-sm">
                    {regStartText && regEndText
                      ? `${regStartText} - ${regEndText}`
                      : regStartText || regEndText}
                  </p>
                </div>
              </div>
            )}

            <div className="flex items-start gap-3">
              <IndianRupee size={20} className="text-[#E3B65B] mt-1 shrink-0" />
              <div>
                <p className="font-semibold text-gray-900 mb-1">
                  Registration Fee
                </p>
                <p className="text-gray-600 text-sm">
                  {isPaid ? `₹${competition.registrationFee}` : 'Free'}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <Users size={20} className="text-[#E3B65B] mt-1 shrink-0" />
              <div>
                <p className="font-semibold text-gray-900 mb-1">Participants</p>
                <p className="text-gray-600 text-sm">
                  {competition.participants?.length || 0} registered
                </p>
              </div>
            </div>
          </div>

          {/* Register button (for non-admins who have not registered yet) */}
          {!isAdmin && !isRegistered && (
            <div className="mt-6">
              {isPaid && (
                <p className="text-sm text-[#005F63] font-medium mb-3">
                  Step 1: Register below. Step 2: Pay ₹{competition.registrationFee}{' '}
                  via UPI and submit your UTR and payment screenshot for manual
                  verification.
                </p>
              )}

              <button
                onClick={handleRegister}
                disabled={!competition.registrationOpen || isRegistering}
                className={`jl-btn px-6 py-3 rounded-md font-bold text-lg shadow-sm ${
                  competition.registrationOpen && !isRegistering
                    ? 'bg-[#005F63] text-white hover:bg-[#004a4d] hover:shadow-md'
                    : 'bg-gray-300 text-gray-500 cursor-not-allowed'
                }`}
              >
                {isRegistering
                  ? 'Processing...'
                  : competition.registrationOpen
                  ? 'Register Now'
                  : 'Registration Closed'}
              </button>
            </div>
          )}

          {/* Free Event Registration Status Banner */}
          {!isAdmin && !isPaid && isRegistered && (
            <div className="mt-6 p-4 rounded-lg border bg-white border-gray-200 flex items-center gap-3">
              {isParticipant ? (
                <>
                  <CheckCircle size={20} className="text-emerald-600 shrink-0" />
                  <p className="text-sm font-semibold text-emerald-800">
                    Your registration for this free event is confirmed.
                  </p>
                </>
              ) : userWaitlistEntry?.status === 'rejected' ? (
                <>
                  <XCircle size={20} className="text-red-600 shrink-0" />
                  <p className="text-sm font-semibold text-red-700">
                    Your registration for this event was not approved.
                  </p>
                </>
              ) : (
                <>
                  <Clock size={20} className="text-[#E3B65B] shrink-0" />
                  <p className="text-sm font-semibold text-gray-700">
                    Your registration has been submitted and is pending admin
                    approval.
                  </p>
                </>
              )}
            </div>
          )}
        </div>

        {/* PROTECTED EVENT ACCESS LINKS SECTION (Server-Side Verified Only) */}
        {competition.hasRestrictedLinks && (
          <div className="bg-white rounded-xl p-8 mb-8 border border-gray-200 shadow-sm">
            <div className="flex items-center gap-3 mb-4">
              {accessState.unlocked ? (
                <Unlock size={22} className="text-emerald-600" />
              ) : (
                <Lock size={22} className="text-[#005F63]" />
              )}
              <h2 className="text-2xl font-bold font-serif text-[#002B36]">
                Event Access Links
              </h2>
            </div>

            {accessState.loading ? (
              <p className="text-sm text-gray-500 animate-pulse">
                Checking access permissions...
              </p>
            ) : accessState.unlocked && accessState.links.length > 0 ? (
              <div className="space-y-3">
                <p className="text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg p-3 flex items-center gap-2">
                  <ShieldCheck size={16} className="shrink-0" />
                  {isAdmin
                    ? 'Admin preview: These restricted event links are protected and only released to verified participants.'
                    : 'Access unlocked! Use the verified event link(s) below.'}
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {accessState.links.map((lnk, idx) => (
                    <a
                      key={`${lnk.url}-${idx}`}
                      href={lnk.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="jl-btn flex items-center justify-between gap-3 px-5 py-4 rounded-lg bg-[#005F63] text-white font-semibold hover:bg-[#004a4d] shadow-sm hover:shadow-md"
                    >
                      <span className="truncate">{lnk.label}</span>
                      <ExternalLink size={18} className="shrink-0" />
                    </a>
                  ))}
                </div>
              </div>
            ) : (
              <div className="p-4 rounded-lg bg-[#F5F5F0] border border-gray-200 text-sm text-gray-700 space-y-2">
                <p className="font-semibold text-[#002B36]">
                  Event access links are currently locked.
                </p>
                <p className="text-gray-600">
                  {!user
                    ? 'Please log in and complete event registration to unlock access links.'
                    : isPaid
                    ? paymentStatus === 'Pending Verification'
                      ? 'Your payment is pending manual verification (6–12 hours). Event access links will unlock automatically once approved by the JuriLingo administration team.'
                      : paymentStatus === 'Rejected'
                      ? 'Your payment verification was rejected. Please resubmit valid UPI payment proof below to unlock access.'
                      : 'Complete registration and submit your UPI payment proof below. Access links unlock once verified by an administrator.'
                    : 'Access links will unlock once your free event registration is approved.'}
                </p>
              </div>
            )}
          </div>
        )}

        {/* MANUAL UPI PAYMENT SECTION (PAID EVENTS ONLY) */}
        {isPaid && (
          <div className="bg-white rounded-xl p-8 mb-8 border border-gray-200 shadow-sm space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 pb-4">
              <div className="flex items-center gap-3">
                <QrCode size={24} className="text-[#005F63]" />
                <div>
                  <h2 className="text-2xl font-bold font-serif text-[#002B36]">
                    Manual UPI Payment (PhonePe / UPI)
                  </h2>
                  <p className="text-sm text-gray-600">
                    Pay the exact registration fee via UPI and submit your UTR
                    number &amp; screenshot for manual admin verification.
                  </p>
                </div>
              </div>

              <span className="px-4 py-1.5 rounded-full text-sm font-bold bg-[#E3B65B]/25 text-[#005F63]">
                Amount: ₹{competition.registrationFee}
              </span>
            </div>

            {/* UPI QR Code, UPI ID & Instructions */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-center">
              <div className="flex flex-col items-center text-center">
                {qrImageSrc ? (
                  <div className="w-64 h-64 border-2 border-gray-200 rounded-xl overflow-hidden bg-white p-2 flex items-center justify-center shadow-sm">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={qrImageSrc}
                      alt="UPI Payment QR Code"
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-contain"
                    />
                  </div>
                ) : (
                  <div className="w-64 h-64 border-2 border-dashed border-gray-300 rounded-xl flex items-center justify-center text-gray-400 text-sm p-4">
                    QR code not configured yet
                  </div>
                )}
                <p className="text-xs text-gray-500 mt-3">
                  Scan using PhonePe, Google Pay, Paytm, or any UPI app
                </p>
              </div>

              <div className="space-y-4">
                <div className="p-4 rounded-lg bg-[#F5F5F0] border border-gray-200 space-y-2">
                  <p className="text-xs font-bold uppercase tracking-wider text-gray-500">
                    Exact Registration Fee
                  </p>
                  <p className="text-2xl font-bold text-[#002B36]">
                    ₹{competition.registrationFee}
                  </p>
                </div>

                {competition.upiId && (
                  <div className="p-4 rounded-lg bg-[#F5F5F0] border border-gray-200 space-y-2">
                    <p className="text-xs font-bold uppercase tracking-wider text-gray-500">
                      UPI ID
                    </p>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-sm font-semibold text-[#005F63] break-all">
                        {competition.upiId}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopyUpi(competition.upiId)}
                        className="jl-btn inline-flex items-center gap-1 px-3 py-1.5 rounded-md text-xs font-semibold bg-white border border-gray-300 text-gray-700 hover:bg-gray-100 shrink-0"
                      >
                        {upiCopied ? (
                          <>
                            <Check size={14} className="text-emerald-600" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy size={14} />
                            Copy
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                )}

                {competition.paymentInstructions && (
                  <div className="p-4 rounded-lg bg-blue-50/60 border border-blue-100 text-sm text-gray-700 whitespace-pre-line">
                    <p className="font-semibold text-[#002B36] mb-1">
                      Payment Instructions
                    </p>
                    {competition.paymentInstructions}
                  </div>
                )}
              </div>
            </div>

            {/* Competitor Payment Status & Submission Area */}
            {!isAdmin && (
              <div className="pt-6 border-t border-gray-100 space-y-5">
                {!user ? (
                  <p className="text-sm text-gray-600">
                    Please{' '}
                    <Link
                      href="/auth/login"
                      className="text-[#005F63] font-semibold underline"
                    >
                      log in
                    </Link>{' '}
                    and register above to submit your UPI payment details.
                  </p>
                ) : !isRegistered ? (
                  <p className="text-sm text-gray-600">
                    Click <strong>Register Now</strong> above first, then submit
                    your UTR / UPI transaction reference number and payment
                    screenshot here.
                  </p>
                ) : paymentStatus === 'Paid' || isParticipant ? (
                  <div className="p-5 rounded-xl bg-emerald-50 border border-emerald-200 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-2 text-emerald-800 font-bold">
                        <CheckCircle size={20} />
                        Payment Status: Paid / Verified
                      </span>
                      {userPayment?.verifiedAt && (
                        <span className="text-xs text-emerald-700">
                          Verified: {formatDateTime(userPayment.verifiedAt)}
                        </span>
                      )}
                    </div>
                    {userPayment?.utrNumber && (
                      <p className="text-sm text-emerald-800">
                        UTR Reference:{' '}
                        <span className="font-mono font-semibold">
                          {userPayment.utrNumber}
                        </span>
                      </p>
                    )}
                    <p className="text-sm text-emerald-700">
                      Your payment has been verified and your registration is
                      confirmed.
                    </p>
                  </div>
                ) : paymentStatus === 'Pending Verification' ? (
                  <div className="p-5 rounded-xl bg-amber-50 border border-amber-200 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-900">
                        <Clock size={14} />
                        Pending Verification
                      </span>
                      {userPayment?.submittedAt && (
                        <span className="text-xs text-amber-800">
                          Submitted: {formatDateTime(userPayment.submittedAt)}
                        </span>
                      )}
                    </div>

                    <p className="text-sm text-amber-950 leading-relaxed font-medium">
                      {PENDING_VERIFICATION_NOTICE}
                    </p>

                    <div className="flex flex-wrap items-center gap-4 pt-2 text-xs text-amber-900">
                      <span>
                        UTR:{' '}
                        <strong className="font-mono">
                          {userPayment?.utrNumber}
                        </strong>
                      </span>
                      <span>
                        Registration ID:{' '}
                        <strong className="font-mono">
                          {userPayment?.registrationId}
                        </strong>
                      </span>
                      {userPayment?.screenshotUrl && (
                        <button
                          type="button"
                          onClick={() => setViewingOwnScreenshot(true)}
                          className="inline-flex items-center gap-1 text-[#005F63] font-semibold underline"
                        >
                          <Eye size={14} />
                          View Submitted Screenshot
                        </button>
                      )}
                    </div>
                  </div>
                ) : null}

                {/* Rejected Notice (allows resubmission below) */}
                {paymentStatus === 'Rejected' && !isParticipant && (
                  <div className="p-5 rounded-xl bg-red-50 border border-red-200 space-y-2">
                    <div className="flex items-center gap-2 text-red-800 font-bold">
                      <AlertTriangle size={20} />
                      <span>Payment Status: Rejected — Action Required</span>
                    </div>
                    {userPayment?.rejectionReason && (
                      <p className="text-sm text-red-700">
                        <strong>Reason:</strong> {userPayment.rejectionReason}
                      </p>
                    )}
                    <p className="text-sm text-red-700">
                      Your event access link remains locked. Please verify your
                      transaction details and resubmit a valid UTR reference
                      number and clear payment screenshot below.
                    </p>
                  </div>
                )}

                {/* Submit / Resubmit Payment Proof Form */}
                {canSubmitPayment && (
                  <form
                    onSubmit={handlePaymentSubmit}
                    className="p-6 rounded-xl bg-[#F5F5F0] border border-gray-200 space-y-5"
                  >
                    <div>
                      <h3 className="text-lg font-bold font-serif text-[#002B36]">
                        {paymentStatus === 'Rejected'
                          ? 'Resubmit UPI Payment Proof'
                          : 'Submit UPI Payment Proof'}
                      </h3>
                      <p className="text-xs text-gray-600 mt-1">
                        After paying ₹{competition.registrationFee} via PhonePe
                        or UPI, submit your 12-digit UTR / reference number and
                        a clear screenshot of the completed transaction.
                      </p>
                    </div>

                    {paymentFormError && (
                      <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">
                        {paymentFormError}
                      </div>
                    )}

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label
                          htmlFor="payment-utr"
                          className="block text-sm font-bold text-gray-700 mb-1.5"
                        >
                          UTR / UPI Transaction Reference Number{' '}
                          <span className="text-red-500">*</span>
                        </label>
                        <input
                          id="payment-utr"
                          type="text"
                          value={utrNumber}
                          onChange={(e) => setUtrNumber(e.target.value)}
                          placeholder="E.g., 435612345678"
                          required
                          maxLength={25}
                          className="jl-input w-full px-4 py-2.5 bg-white border border-gray-300 rounded-md text-gray-800 font-mono text-sm focus:border-[#005F63] focus:ring-2 focus:ring-[#005F63]/15 focus:outline-none"
                        />
                        <p className="text-xs text-gray-500 mt-1">
                          10–25 letters/digits, no spaces (found in PhonePe
                          transaction details).
                        </p>
                      </div>

                      <div>
                        <label
                          htmlFor="payment-txn-date"
                          className="block text-sm font-bold text-gray-700 mb-1.5"
                        >
                          Transaction Date (Optional)
                        </label>
                        <input
                          id="payment-txn-date"
                          type="date"
                          value={transactionDate}
                          onChange={(e) => setTransactionDate(e.target.value)}
                          className="jl-input w-full px-4 py-2.5 bg-white border border-gray-300 rounded-md text-gray-800 text-sm focus:border-[#005F63] focus:ring-2 focus:ring-[#005F63]/15 focus:outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="payment-screenshot"
                        className="block text-sm font-bold text-gray-700 mb-1.5"
                      >
                        Payment Screenshot (JPEG, PNG, or WebP, max 4 MB){' '}
                        <span className="text-red-500">*</span>
                      </label>
                      <input
                        id="payment-screenshot"
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={handleScreenshotChange}
                        required
                        className="block w-full text-sm text-gray-700 file:mr-4 file:py-2 file:px-4 file:rounded-md file:border-0 file:text-sm file:font-semibold file:bg-[#005F63] file:text-white hover:file:bg-[#004a4d]"
                      />

                      {screenshotPreview && (
                        <div className="mt-3">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={screenshotPreview}
                            alt="Selected payment screenshot preview"
                            className="max-h-48 rounded-lg border border-gray-300 bg-white p-1"
                          />
                        </div>
                      )}
                    </div>

                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={paymentSubmitting}
                        className="jl-btn inline-flex items-center gap-2 px-6 py-3 rounded-md font-bold text-white bg-[#005F63] hover:bg-[#004a4d] disabled:opacity-50 shadow-sm hover:shadow-md"
                      >
                        <Upload size={18} />
                        {paymentSubmitting
                          ? 'Submitting Payment...'
                          : paymentStatus === 'Rejected'
                          ? 'Resubmit Payment Proof'
                          : 'Submit Payment for Verification'}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}
          </div>
        )}

        {/* Own Screenshot Modal */}
        {viewingOwnScreenshot && userPayment?.screenshotUrl && (
          <div
            className="jl-backdrop-enter fixed inset-0 z-50 bg-black/70 backdrop-blur-[1px] flex items-center justify-center p-4"
            onClick={() => setViewingOwnScreenshot(false)}
          >
            <div
              className="jl-modal-enter bg-white rounded-xl max-w-2xl w-full p-6 space-y-4 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-bold text-[#002B36]">
                  Submitted Payment Screenshot
                </h3>
                <button
                  type="button"
                  onClick={() => setViewingOwnScreenshot(false)}
                  className="text-gray-500 hover:text-gray-800 text-sm font-semibold"
                >
                  Close
                </button>
              </div>
              <div className="max-h-[70vh] overflow-auto flex justify-center bg-gray-50 rounded-lg p-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={userPayment.screenshotUrl}
                  alt="Your submitted UPI payment screenshot"
                  className="max-h-[65vh] object-contain rounded"
                />
              </div>
            </div>
          </div>
        )}

        {/* Waitlist - Admin Only */}
        {isAdmin && (
          <div className="bg-yellow-50 rounded-xl p-8 mb-8 border border-yellow-200">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <h2 className="text-2xl font-bold text-[#002B36] flex items-center gap-2">
                <Clock size={24} className="text-[#E3B65B]" />
                Pending Approvals (
                {(competition.waitlist || []).filter(
                  (w) => w.status === 'pending'
                ).length}
                )
              </h2>

              {isPaid && (
                <Link
                  href="/dashboard"
                  className="jl-btn px-4 py-2 rounded-md text-sm font-semibold bg-[#005F63] text-white hover:bg-[#004a4d]"
                >
                  Open Payment Verification Dashboard
                </Link>
              )}
            </div>

            {isPaid && (
              <p className="text-xs text-amber-900 bg-amber-100/70 border border-amber-200 rounded-lg p-3 mb-4">
                For paid events, please verify UTR numbers and PhonePe
                transactions inside the <strong>Payment Verification</strong>{' '}
                section on the Admin Dashboard before approving competitors.
              </p>
            )}

            <div className="space-y-4">
              {(competition.waitlist || [])
                .filter((item) => item.status === 'pending')
                .map((item) => (
                  <div
                    key={item._id}
                    className="bg-white rounded-lg p-4 flex flex-wrap items-center justify-between gap-4 border border-gray-200"
                  >
                    <div className="flex items-center gap-4">
                      <div className="w-10 h-10 rounded-full bg-[#E3B65B]/20 flex items-center justify-center text-[#005F63] font-bold">
                        {item.user?.name?.charAt(0) || 'U'}
                      </div>
                      <div>
                        <p className="font-semibold text-gray-900">
                          {item.user?.name || 'Unknown User'}
                        </p>
                        <p className="text-sm text-gray-500">
                          {item.user?.email}
                        </p>
                        {item.appliedAt && (
                          <p className="text-xs text-gray-400 mt-1">
                            Applied: {formatEventDate(item.appliedAt)}
                          </p>
                        )}
                      </div>
                    </div>

                    {!isPaid && (
                      <div className="flex gap-2">
                        <button
                          onClick={() =>
                            handleApprove(item._id, item.user?._id)
                          }
                          disabled={processingUserId === item.user?._id}
                          className="jl-btn px-4 py-2 bg-green-600 text-white rounded-md hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
                        >
                          <CheckCircle size={16} />
                          {processingUserId === item.user?._id
                            ? 'Processing...'
                            : 'Approve'}
                        </button>
                        <button
                          onClick={() => handleReject(item._id, item.user?._id)}
                          disabled={processingUserId === item.user?._id}
                          className="jl-btn px-4 py-2 bg-red-600 text-white rounded-md hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
                        >
                          <XCircle size={16} />
                          Reject
                        </button>
                      </div>
                    )}
                  </div>
                ))}
            </div>
          </div>
        )}

        {/* Participants List */}
        {isAdmin && (
          <div className="bg-white rounded-xl p-8 border border-gray-200">
            <h2 className="text-2xl font-bold text-[#002B36] mb-6 flex items-center gap-2">
              <Users size={24} className="text-[#E3B65B]" />
              Registered Participants ({competition.participants?.length || 0})
            </h2>
            {competition.participants && competition.participants.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {competition.participants.map((participant, index) => (
                  <div
                    key={participant._id || index}
                    className="bg-gray-50 rounded-lg p-4 flex items-center gap-4 border border-gray-200"
                  >
                    <div className="w-10 h-10 rounded-full bg-[#005F63] flex items-center justify-center text-white font-bold">
                      {participant.name?.charAt(0) || 'U'}
                    </div>
                    <div>
                      <p className="font-semibold text-gray-900">
                        {participant.name || 'Unknown User'}
                      </p>
                      <p className="text-sm text-gray-500">
                        {participant.email}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-gray-500 text-center py-8">
                No participants registered yet.
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default CompetitionDetail;
