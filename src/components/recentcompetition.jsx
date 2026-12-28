'use client';

import React, { useState, useEffect } from 'react';
import { Calendar, IndianRupee, ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { formatEventDate } from '@/lib/eventUtils';
import { resolveEventIsPaid } from '@/lib/paymentUtils';
import ScrollReveal from '@/components/ScrollReveal';

const RecentCompetitions = ({ initialEvents = null }) => {
  const colors = {
    teal: '#005F63',
  };

  const hasInitialData = Array.isArray(initialEvents);
  const [competitions, setCompetitions] = useState(
    hasInitialData ? initialEvents : []
  );
  const [loading, setLoading] = useState(!hasInitialData);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (hasInitialData) {
      setCompetitions(initialEvents);
      setLoading(false);
      return;
    }

    let cancelled = false;

    const fetchCompetitions = async () => {
      try {
        const response = await fetch('/api/competition/active?limit=3');
        const data = await response.json();

        if (!cancelled) {
          if (data.success) {
            setCompetitions((data.competitions || []).slice(0, 3));
          } else {
            setError(data.message || 'Failed to load events');
          }
        }
      } catch (err) {
        console.error('Error fetching events:', err);
        if (!cancelled) setError('Failed to load events');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    fetchCompetitions();

    return () => {
      cancelled = true;
    };
  }, [hasInitialData, initialEvents]);

  return (
    <section className="w-full py-14 bg-[#F5F5F0]">
      <div className="max-w-7xl mx-auto px-4 md:px-8">
        <div className="flex items-end justify-between gap-4 mb-10">
          <div>
            <div className="flex items-center gap-2 text-[#005F63] mb-2">
              <Calendar size={20} />
              <span className="text-sm font-bold uppercase tracking-[0.18em]">
                Participate &amp; Grow
              </span>
            </div>
            <h2
              className="text-2xl md:text-3xl font-bold font-serif"
              style={{ color: colors.teal }}
            >
              Upcoming Events
            </h2>
            <p className="text-gray-500 text-sm mt-1">
              Register for active workshops, moot courts, webinars, and legal events.
            </p>
          </div>

          <Link
            href="/events"
            className="group hidden sm:inline-flex items-center gap-1 text-[#005F63] font-semibold text-sm hover:underline shrink-0"
          >
            View All Events <ChevronRight size={17} className="transition-transform duration-200 group-hover:translate-x-0.5" />
          </Link>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="bg-white rounded-xl p-6 shadow-sm border border-gray-100 h-64"
              >
                <div className="h-5 jl-shimmer rounded w-1/3 mb-4" />
                <div className="h-6 jl-shimmer rounded w-3/4 mb-4" />
                <div className="h-4 jl-shimmer rounded w-full mb-2" />
                <div className="h-4 jl-shimmer rounded w-2/3" />
              </div>
            ))}
          </div>
        ) : error ? (
          <p className="text-center text-red-600 py-8">{error}</p>
        ) : competitions.length === 0 ? (
          <div className="rounded-xl bg-white border border-gray-200 p-10 text-center">
            <p className="text-gray-600 text-sm mb-3">
              No upcoming events scheduled right now. Check back soon or explore past events.
            </p>
            <Link
              href="/events"
              className="inline-flex items-center gap-1 text-[#005F63] font-semibold text-sm hover:underline"
            >
              Browse Events <ChevronRight size={16} />
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {competitions.map((comp, index) => {
              const isPaid = resolveEventIsPaid(comp);
              const startText = formatEventDate(comp.startDate, { month: 'short' });
              const endText = formatEventDate(comp.endDate, { month: 'short' });
              const regStartText = formatEventDate(comp.registrationStartDate, {
                month: 'short',
              });
              const regEndText = formatEventDate(comp.registrationEndDate, {
                month: 'short',
              });

              return (
                <ScrollReveal key={comp._id} delayMs={index * 60} className="h-full">
                <article
                  className="jl-card h-full bg-white rounded-xl p-6 shadow-sm border border-gray-100 flex flex-col"
                >
                  <div className="mb-4">
                    <div className="flex flex-wrap items-center gap-2 mb-3">
                      <span
                        className={`inline-block px-3 py-1 text-xs font-bold uppercase tracking-wider rounded-full ${
                          comp.registrationOpen !== false
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-gray-200 text-gray-600'
                        }`}
                      >
                        {comp.registrationOpen !== false
                          ? 'Registration Open'
                          : 'Registration Closed'}
                      </span>

                      <span className="inline-block px-3 py-1 text-xs font-bold uppercase tracking-wider rounded-full bg-[#E3B65B]/20 text-[#005F63]">
                        {isPaid ? `₹${comp.registrationFee}` : 'Free'}
                      </span>
                    </div>

                    <h3 className="text-xl font-bold font-serif leading-snug mb-2 text-[#002B36] line-clamp-2">
                      <Link
                        href={`/events/by-id/${comp._id}`}
                        className="hover:text-[#005F63] transition-colors"
                      >
                        {comp.title}
                      </Link>
                    </h3>
                  </div>

                  {comp.excerpt && (
                    <p className="text-gray-600 text-sm leading-relaxed line-clamp-2 mb-4">
                      {comp.excerpt}
                    </p>
                  )}

                  <div className="space-y-2.5 mb-6 grow text-sm text-gray-600">
                    {(startText || endText) && (
                      <div className="flex items-start">
                        <Calendar
                          size={15}
                          className="mr-2 mt-0.5 text-[#E3B65B] shrink-0"
                        />
                        <div>
                          <span className="font-medium text-gray-800">
                            Event Dates:{' '}
                          </span>
                          {startText && endText
                            ? `${startText} – ${endText}`
                            : startText || endText}
                        </div>
                      </div>
                    )}

                    {(regStartText || regEndText) && (
                      <div className="flex items-start">
                        <Calendar
                          size={15}
                          className="mr-2 mt-0.5 text-[#E3B65B] shrink-0"
                        />
                        <div>
                          <span className="font-medium text-gray-800">
                            Registration:{' '}
                          </span>
                          {regStartText && regEndText
                            ? `${regStartText} – ${regEndText}`
                            : regStartText || regEndText}
                        </div>
                      </div>
                    )}

                    <div className="flex items-center">
                      <IndianRupee
                        size={15}
                        className="mr-1.5 text-[#E3B65B] shrink-0"
                      />
                      <span className="font-medium">
                        {isPaid ? `Fee: ₹${comp.registrationFee}` : 'Free Registration'}
                      </span>
                    </div>
                  </div>

                  <Link
                    href={`/events/by-id/${comp._id}`}
                    className="jl-btn w-full py-2.5 rounded-md font-bold text-white text-sm hover:brightness-110 text-center block mt-auto"
                    style={{ backgroundColor: colors.teal }}
                  >
                    {comp.registrationOpen !== false
                      ? 'View & Register'
                      : 'View Details'}
                  </Link>
                </article>
                </ScrollReveal>
              );
            })}
          </div>
        )}

        <div className="mt-6 sm:hidden">
          <Link
            href="/events"
            className="inline-flex items-center gap-1 text-[#005F63] font-semibold text-sm"
          >
            View All Events <ChevronRight size={17} />
          </Link>
        </div>
      </div>
    </section>
  );
};

export default RecentCompetitions;
