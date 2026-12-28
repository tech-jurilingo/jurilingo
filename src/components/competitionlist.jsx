'use client';

import React, { useEffect, useState } from "react";
import { Calendar, Users, Trash2, Pencil } from "lucide-react";
import Link from "next/link";
import { useAuth } from "@/app/contexts/AuthContext";
import { extractPlainText, formatEventDate } from "@/lib/eventUtils";
import { resolveEventIsPaid } from "@/lib/paymentUtils";
import ScrollReveal from "@/components/ScrollReveal";

const CompetitionsList = ({ initialEvents = null }) => {
  const hasInitialData = Array.isArray(initialEvents);
  const [competitions, setCompetitions] = useState(
    hasInitialData ? initialEvents : []
  );
  const { isAdmin } = useAuth();
  const [loading, setLoading] = useState(!hasInitialData);
  const [error, setError] = useState("");
  const [processingId, setProcessingId] = useState(null);
  const colors = { teal: "#005F63", gold: "#E3B65B", bg: "#F5F5F0" };

  useEffect(() => {
    if (hasInitialData) {
      setCompetitions(initialEvents);
      setLoading(false);
      return;
    }

    let cancelled = false;

    const fetchData = async () => {
      try {
        setLoading(true);
        setError("");

        const res = await fetch("/api/competition", { method: "GET" });
        const data = await res.json().catch(() => null);

        if (!res.ok) {
          throw new Error(data?.message || "Failed to fetch events");
        }

        if (!cancelled) {
          setCompetitions(data?.competitions || []);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err.message || "Something went wrong while fetching events");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    fetchData();

    return () => {
      cancelled = true;
    };
  }, [hasInitialData, initialEvents]);

  const handleDelete = async (competitionId, title) => {
    const confirmed = window.confirm(
      `Are you sure you want to delete "${title}"? This action cannot be undone.`
    );

    if (!confirmed) return;

    setProcessingId(competitionId);

    try {
      const response = await fetch(`/api/competition/by-id/${competitionId}`, {
        method: 'DELETE',
        credentials: 'include',
      });

      const data = await response.json();

      if (data.success) {
        alert("Event deleted successfully!");
        setCompetitions(competitions.filter(c => c._id !== competitionId));
      } else {
        alert(data.message || "Failed to delete event");
      }
    } catch (err) {
      console.error("Error deleting event:", err);
      alert("Failed to delete event. Please try again.");
    } finally {
      setProcessingId(null);
    }
  };

  return (
    <div
      className="grow w-full py-12 px-4 md:px-8"
      style={{ backgroundColor: colors.bg }}
    >
      <div className="max-w-5xl mx-auto">

        <div className="text-center mb-12">
          <h2 className="text-4xl font-bold font-serif text-[#002B36] mb-4">
            Upcoming Events
          </h2>
          <p className="text-gray-600 max-w-2xl mx-auto">
            Browse and register for upcoming legal events, workshops, conferences and competitions.
          </p>
        </div>

        {loading ? (
          <div className="space-y-6">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="bg-white rounded-xl shadow-md border border-gray-100 p-6 md:p-8 space-y-4"
              >
                <div className="flex gap-2">
                  <div className="h-5 w-16 jl-shimmer rounded-full" />
                  <div className="h-5 w-28 jl-shimmer rounded-full" />
                </div>
                <div className="h-7 w-2/3 jl-shimmer rounded" />
                <div className="h-4 w-1/2 jl-shimmer rounded" />
                <div className="h-4 w-full jl-shimmer rounded" />
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="text-center py-20 text-red-500">{error}</div>
        ) : competitions.length === 0 ? (
          <div className="text-center py-20 text-gray-500">
            No events found.
          </div>
        ) : (
          <div className="space-y-6">
            {competitions.map((comp, index) => {
              const isActive = comp.status === "active";
              const isRegistrationOpen = comp.registrationOpen;
              const participantsCount =
                comp.participantsCount ?? comp.participants?.length ?? 0;
              const isProcessing = processingId === comp._id;
              const startDateText = formatEventDate(comp.startDate, { month: "short" });
              const endDateText = formatEventDate(comp.endDate, { month: "short" });
              const regStartText = formatEventDate(comp.registrationStartDate, { month: "short" });
              const regEndText = formatEventDate(comp.registrationEndDate, { month: "short" });
              const plainExcerpt =
                typeof comp.excerpt === "string"
                  ? comp.excerpt
                  : extractPlainText(comp.description);

              return (
                <ScrollReveal key={comp._id} delayMs={Math.min(index, 3) * 50}>
                <div
                  className="jl-card bg-white rounded-xl shadow-md border border-gray-100 p-6 md:p-8 flex flex-col gap-6"
                >
                  <div className="flex flex-col md:flex-row gap-6">

                    <div className="grow">
                      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                        <div className="flex items-center gap-2">
                          <span
                            className={`inline-block px-3 py-1 text-xs font-bold uppercase tracking-wider rounded-full ${
                              isActive
                                ? "bg-[#E3B65B]/20 text-[#005F63]"
                                : "bg-gray-200 text-gray-500"
                            }`}
                          >
                            {comp.status}
                          </span>

                          <span
                            className={`inline-block px-3 py-1 text-xs font-semibold rounded-full ${
                              isRegistrationOpen
                                ? "bg-emerald-100 text-emerald-700"
                                : "bg-gray-200 text-gray-600"
                            }`}
                          >
                            {isRegistrationOpen ? "Registration Open" : "Registration Closed"}
                          </span>
                        </div>

                        <span className="text-sm font-semibold text-gray-600">
                          {resolveEventIsPaid(comp)
                            ? `Fee: ₹${comp.registrationFee}`
                            : "Free"}
                        </span>
                      </div>

                      <Link
                        href={`/events/by-id/${comp._id}`}
                        className="text-2xl font-bold text-[#002B36] mb-3 hover:text-[#005F63] transition-colors block"
                      >
                        {comp.title}
                      </Link>

                      <div className="space-y-2 text-sm text-gray-600 mb-4">
                        {(regStartText || regEndText) && (
                          <div className="flex items-start gap-2">
                            <Calendar size={16} className="text-[#E3B65B] mt-0.5 shrink-0" />
                            <span>
                              Registration:{" "}
                              <strong>
                                {regStartText && regEndText
                                  ? `${regStartText} – ${regEndText}`
                                  : regStartText || regEndText}
                              </strong>
                            </span>
                          </div>
                        )}

                        {(startDateText || endDateText) && (
                          <div className="flex items-start gap-2">
                            <Calendar size={16} className="text-[#E3B65B] mt-0.5 shrink-0" />
                            <span>
                              Event Dates:{" "}
                              <strong>
                                {startDateText && endDateText
                                  ? `${startDateText} – ${endDateText}`
                                  : startDateText || endDateText}
                              </strong>
                            </span>
                          </div>
                        )}

                        <div className="flex items-center gap-2 text-xs text-gray-500 mt-1">
                          <Users size={14} />
                          <span>{participantsCount} registered participants</span>
                        </div>
                      </div>

                      {plainExcerpt && (
                        <p className="text-gray-600 leading-relaxed line-clamp-3">
                          {plainExcerpt}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-col justify-center gap-3 min-w-[220px] border-t md:border-t-0 md:border-l border-gray-100 pt-6 md:pt-0 md:pl-6">
                      <Link
                        href={`/events/by-id/${comp._id}`}
                        className="jl-btn w-full px-8 py-3 rounded-md font-bold text-lg shadow-sm bg-gray-100 text-[#005F63] hover:bg-gray-200 text-center"
                      >
                        View Details
                      </Link>

                      {isAdmin && (
                        <>
                          <Link
                            href={`/events/edit/${comp._id}`}
                            className="jl-btn w-full px-8 py-3 rounded-md font-bold text-lg shadow-sm bg-[#005F63] text-white hover:bg-[#004a4d] hover:shadow-md flex items-center justify-center gap-2"
                          >
                            <Pencil size={18} />
                            Edit Event
                          </Link>

                          <button
                            onClick={() => handleDelete(comp._id, comp.title)}
                            disabled={isProcessing}
                            className="jl-btn w-full px-8 py-3 rounded-md font-bold text-lg shadow-sm bg-red-600 text-white hover:bg-red-700 hover:shadow-md disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                          >
                            <Trash2 size={18} />
                            {isProcessing ? "Deleting..." : "Delete"}
                          </button>
                        </>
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

export default CompetitionsList;
