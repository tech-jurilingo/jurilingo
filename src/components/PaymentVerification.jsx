'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  IndianRupee,
  CheckCircle,
  XCircle,
  Eye,
  Clock,
  RefreshCw,
  ShieldAlert,
  X,
} from 'lucide-react';

const STATUS_BADGES = {
  'Pending Verification': {
    label: 'Pending Verification',
    cls: 'bg-amber-100 text-amber-900',
  },
  Paid: {
    label: 'Paid / Verified',
    cls: 'bg-emerald-100 text-emerald-800',
  },
  Rejected: {
    label: 'Rejected',
    cls: 'bg-red-100 text-red-800',
  },
};

const FILTERS = ['all', 'Pending Verification', 'Paid', 'Rejected'];

export default function PaymentVerification() {
  const [payments, setPayments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('Pending Verification');
  const [feedback, setFeedback] = useState({ type: '', text: '' });
  const [busyId, setBusyId] = useState(null);

  // Screenshot preview modal
  const [previewItem, setPreviewItem] = useState(null);

  // Approval confirmation modal
  const [approveTarget, setApproveTarget] = useState(null);
  const [verifiedInPhonePe, setVerifiedInPhonePe] = useState(false);

  // Rejection modal
  const [rejectTarget, setRejectTarget] = useState(null);
  const [rejectionReason, setRejectionReason] = useState('');

  useEffect(() => {
    loadPayments();
  }, []);

  async function loadPayments() {
    try {
      setLoading(true);
      const response = await fetch('/api/payment/admin', {
        cache: 'no-store',
        credentials: 'include',
      });
      const data = await response.json().catch(() => null);

      if (!response.ok || !data?.success) {
        throw new Error(data?.message || 'Unable to load payment submissions.');
      }

      setPayments(data.payments || []);
    } catch (error) {
      setFeedback({
        type: 'error',
        text: error.message || 'Unable to load payment submissions.',
      });
    } finally {
      setLoading(false);
    }
  }

  async function handleConfirmApprove() {
    if (!approveTarget || !verifiedInPhonePe) return;

    setBusyId(approveTarget._id);
    setFeedback({ type: '', text: '' });

    try {
      const response = await fetch(
        `/api/payment/admin/${approveTarget._id}/verify`,
        {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'approve' }),
        }
      );

      const data = await response.json().catch(() => null);

      if (!response.ok || !data?.success) {
        throw new Error(data?.message || 'Unable to approve payment.');
      }

      setPayments((prev) =>
        prev.map((item) =>
          item._id === approveTarget._id ? data.payment : item
        )
      );
      setFeedback({
        type: 'success',
        text:
          data.message ||
          'Payment verified and approved. Event access link unlocked.',
      });
      setApproveTarget(null);
      setVerifiedInPhonePe(false);
    } catch (error) {
      setFeedback({
        type: 'error',
        text: error.message || 'Approval failed.',
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleConfirmReject() {
    if (!rejectTarget) return;

    setBusyId(rejectTarget._id);
    setFeedback({ type: '', text: '' });

    try {
      const response = await fetch(
        `/api/payment/admin/${rejectTarget._id}/verify`,
        {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'reject',
            rejectionReason: rejectionReason.trim(),
          }),
        }
      );

      const data = await response.json().catch(() => null);

      if (!response.ok || !data?.success) {
        throw new Error(data?.message || 'Unable to reject payment.');
      }

      setPayments((prev) =>
        prev.map((item) =>
          item._id === rejectTarget._id ? data.payment : item
        )
      );
      setFeedback({
        type: 'success',
        text: data.message || 'Payment rejected. Access link remains locked.',
      });
      setRejectTarget(null);
      setRejectionReason('');
    } catch (error) {
      setFeedback({
        type: 'error',
        text: error.message || 'Rejection failed.',
      });
    } finally {
      setBusyId(null);
    }
  }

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

  const countFor = (key) =>
    key === 'all'
      ? payments.length
      : payments.filter((p) => p.status === key).length;

  const visible =
    filter === 'all' ? payments : payments.filter((p) => p.status === filter);

  return (
    <section className="bg-white rounded-xl shadow-sm p-6 mb-6 border border-gray-100">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 mb-5">
        <div>
          <div className="flex items-center gap-3">
            <IndianRupee size={20} className="text-[#E3B65B]" />
            <h3 className="text-xl font-bold text-[#002B36]">
              Payment Verification
            </h3>
          </div>
          <p className="text-sm text-gray-500 mt-1">
            Manually verify competitor UPI transactions in PhonePe before
            approving registrations and unlocking restricted event links.
          </p>
        </div>

        <button
          type="button"
          onClick={loadPayments}
          disabled={loading}
          className="jl-btn inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-gray-100 text-[#005F63] text-sm font-semibold hover:bg-gray-200 disabled:opacity-50 shrink-0"
        >
          <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
          {loading ? 'Refreshing...' : 'Refresh'}
        </button>
      </div>

      {/* Independent verification reminder */}
      <div className="mb-4 p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
        <ShieldAlert size={16} className="shrink-0 mt-0.5 text-amber-700" />
        <span>
          <strong>Security reminder:</strong> Never treat a screenshot or UTR
          entry alone as proof of payment. Always verify the exact UTR and
          amount directly in your PhonePe transaction history before clicking{' '}
          <strong>Approve Payment</strong>.
        </span>
      </div>

      {feedback.text && (
        <div
          className={`mb-4 rounded-lg p-3 text-sm border ${
            feedback.type === 'error'
              ? 'bg-red-50 text-red-700 border-red-200'
              : 'bg-emerald-50 text-emerald-800 border-emerald-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Status filters */}
      <div className="flex flex-wrap gap-2 mb-5">
        {FILTERS.map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            className={`jl-btn px-3 py-1.5 rounded-full text-xs font-semibold ${
              filter === key
                ? 'bg-[#005F63] text-white'
                : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
            }`}
          >
            {key === 'all' ? 'All' : STATUS_BADGES[key]?.label || key} (
            {countFor(key)})
          </button>
        ))}
      </div>

      {loading ? (
        <div className="space-y-3 py-2">
          <div className="h-28 jl-shimmer rounded-xl" />
          <div className="h-28 jl-shimmer rounded-xl" />
        </div>
      ) : visible.length === 0 ? (
        <p className="py-8 text-center text-gray-500 text-sm">
          No payment submissions found in this category.
        </p>
      ) : (
        <div className="jl-tab-panel space-y-4">
          {visible.map((item) => {
            const badge =
              STATUS_BADGES[item.status] || STATUS_BADGES['Pending Verification'];
            const isPending = item.status === 'Pending Verification';
            const isBusy = busyId === item._id;

            return (
              <div
                key={item._id}
                className="border border-gray-200 rounded-xl p-4 md:p-5 bg-gray-50/40 space-y-3"
              >
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="font-bold text-[#002B36]">
                        {item.competitor?.name}
                      </h4>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${badge.cls}`}
                      >
                        {badge.label}
                      </span>
                    </div>
                    <p className="text-xs text-gray-600">
                      {item.competitor?.email}
                    </p>
                    <p className="text-sm font-semibold text-[#005F63]">
                      Event:{' '}
                      {item.event?._id ? (
                        <Link
                          href={`/events/by-id/${item.event._id}`}
                          className="hover:underline"
                        >
                          {item.event.title}
                        </Link>
                      ) : (
                        item.event?.title
                      )}
                    </p>
                  </div>

                  <div className="text-left md:text-right shrink-0">
                    <p className="text-lg font-bold text-[#002B36]">
                      ₹{item.amount}
                    </p>
                    <p className="text-xs text-gray-500 flex items-center md:justify-end gap-1">
                      <Clock size={12} />
                      {formatDateTime(item.submittedAt)}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs bg-white p-3 rounded-lg border border-gray-100">
                  <div>
                    <span className="text-gray-500 block">UTR / Reference</span>
                    <span className="font-mono font-bold text-gray-900 break-all">
                      {item.utrNumber}
                    </span>
                  </div>
                  <div>
                    <span className="text-gray-500 block">Registration ID</span>
                    <span className="font-mono text-gray-800 break-all">
                      {item.registrationId}
                    </span>
                  </div>
                  <div>
                    <span className="text-gray-500 block">
                      Transaction Date
                    </span>
                    <span className="text-gray-800">
                      {item.transactionDate
                        ? new Date(item.transactionDate).toLocaleDateString(
                            'en-IN',
                            { day: 'numeric', month: 'short', year: 'numeric' }
                          )
                        : 'Not provided'}
                    </span>
                  </div>
                </div>

                {item.status === 'Paid' && item.verifiedAt && (
                  <p className="text-xs text-emerald-700">
                    Verified by{' '}
                    <strong>{item.verifiedBy?.name || 'Admin'}</strong> on{' '}
                    {formatDateTime(item.verifiedAt)}
                  </p>
                )}

                {item.status === 'Rejected' && (
                  <p className="text-xs text-red-700">
                    Rejected
                    {item.verifiedBy?.name
                      ? ` by ${item.verifiedBy.name}`
                      : ''}
                    {item.verifiedAt
                      ? ` on ${formatDateTime(item.verifiedAt)}`
                      : ''}
                    {item.rejectionReason
                      ? ` — Reason: ${item.rejectionReason}`
                      : ''}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setPreviewItem(item)}
                    className="jl-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-gray-300 text-gray-700 text-xs font-semibold hover:bg-gray-100"
                  >
                    <Eye size={14} />
                    View Screenshot
                  </button>

                  {isPending && (
                    <>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          setVerifiedInPhonePe(false);
                          setApproveTarget(item);
                        }}
                        className="jl-btn inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50"
                      >
                        <CheckCircle size={14} />
                        Approve Payment
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          setRejectionReason('');
                          setRejectTarget(item);
                        }}
                        className="jl-btn inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700 disabled:opacity-50"
                      >
                        <XCircle size={14} />
                        Reject Payment
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* SCREENSHOT VIEW MODAL */}
      {previewItem && (
        <div
          className="jl-backdrop-enter fixed inset-0 z-50 bg-black/70 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => setPreviewItem(null)}
        >
          <div
            className="jl-modal-enter bg-white rounded-xl max-w-2xl w-full p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-lg font-bold text-[#002B36]">
                  Payment Screenshot — {previewItem.competitor?.name}
                </h4>
                <p className="text-xs text-gray-500">
                  UTR:{' '}
                  <span className="font-mono font-semibold text-gray-800">
                    {previewItem.utrNumber}
                  </span>{' '}
                  • Fee: ₹{previewItem.amount}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewItem(null)}
                aria-label="Close screenshot modal"
                className="text-gray-500 hover:text-gray-800"
              >
                <X size={20} />
              </button>
            </div>

            <div className="max-h-[70vh] overflow-auto flex justify-center bg-gray-50 rounded-lg p-3 border border-gray-200">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={previewItem.screenshotUrl}
                alt={`Payment screenshot for UTR ${previewItem.utrNumber}`}
                className="max-h-[65vh] object-contain rounded"
              />
            </div>
          </div>
        </div>
      )}

      {/* APPROVAL CONFIRMATION MODAL */}
      {approveTarget && (
        <div
          className="jl-backdrop-enter fixed inset-0 z-50 bg-black/60 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => setApproveTarget(null)}
        >
          <div
            className="jl-modal-enter bg-white rounded-xl max-w-md w-full p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h4 className="text-lg font-bold font-serif text-[#002B36]">
              Confirm Manual Payment Approval
            </h4>

            <div className="text-sm text-gray-700 bg-gray-50 rounded-lg p-4 border border-gray-200 space-y-1.5">
              <p>
                <strong>Competitor:</strong> {approveTarget.competitor?.name} (
                {approveTarget.competitor?.email})
              </p>
              <p>
                <strong>Event:</strong> {approveTarget.event?.title}
              </p>
              <p>
                <strong>Amount:</strong> ₹{approveTarget.amount}
              </p>
              <p>
                <strong>UTR:</strong>{' '}
                <span className="font-mono font-bold">
                  {approveTarget.utrNumber}
                </span>
              </p>
            </div>

            <label className="flex items-start gap-2.5 text-xs text-gray-700 cursor-pointer">
              <input
                type="checkbox"
                checked={verifiedInPhonePe}
                onChange={(e) => setVerifiedInPhonePe(e.target.checked)}
                className="mt-0.5 w-4 h-4 rounded border-gray-300 text-[#005F63]"
              />
              <span>
                I have independently verified this exact UTR number and ₹
                {approveTarget.amount} credit in PhonePe. Approving will mark
                the payment as <strong>Paid</strong> and immediately unlock the
                restricted event access link for this competitor.
              </span>
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setApproveTarget(null)}
                className="jl-btn px-4 py-2 rounded-lg text-sm font-semibold text-gray-600 bg-gray-100 hover:bg-gray-200"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!verifiedInPhonePe || busyId === approveTarget._id}
                onClick={handleConfirmApprove}
                className="jl-btn px-5 py-2 rounded-lg text-sm font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50"
              >
                {busyId === approveTarget._id
                  ? 'Approving...'
                  : 'Confirm & Approve'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* REJECTION MODAL */}
      {rejectTarget && (
        <div
          className="jl-backdrop-enter fixed inset-0 z-50 bg-black/60 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => setRejectTarget(null)}
        >
          <div
            className="jl-modal-enter bg-white rounded-xl max-w-md w-full p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h4 className="text-lg font-bold font-serif text-[#002B36]">
              Reject Payment Submission
            </h4>

            <p className="text-sm text-gray-600">
              Rejecting payment for{' '}
              <strong>{rejectTarget.competitor?.name}</strong> (UTR:{' '}
              <span className="font-mono font-semibold">
                {rejectTarget.utrNumber}
              </span>
              ) will keep the event access link locked and allow the competitor
              to submit corrected payment proof.
            </p>

            <div>
              <label
                htmlFor="payment-reject-reason"
                className="block text-xs font-bold text-gray-700 mb-1"
              >
                Rejection Reason (Optional — visible to competitor)
              </label>
              <textarea
                id="payment-reject-reason"
                rows={3}
                maxLength={500}
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                placeholder="E.g., UTR not found in PhonePe history / Incorrect amount / Screenshot unclear"
                className="jl-input w-full px-3 py-2 text-sm border border-gray-300 rounded-md focus:border-[#005F63] focus:ring-2 focus:ring-[#005F63]/15 focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="jl-btn px-4 py-2 rounded-lg text-sm font-semibold text-gray-600 bg-gray-100 hover:bg-gray-200"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyId === rejectTarget._id}
                onClick={handleConfirmReject}
                className="jl-btn px-5 py-2 rounded-lg text-sm font-bold text-white bg-red-600 hover:bg-red-700 disabled:opacity-50"
              >
                {busyId === rejectTarget._id
                  ? 'Rejecting...'
                  : 'Confirm Rejection'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
