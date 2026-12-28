
'use client';

import React, { useEffect, useState } from 'react';
import ScrollReveal from '@/components/ScrollReveal';

const colors = {
  teal: '#005F63',
  gold: '#E3B65B',
};

const TheTeam = ({ initialMembers = null }) => {
  const hasInitialData = Array.isArray(initialMembers);
  const [teamMembers, setTeamMembers] = useState(
    hasInitialData ? initialMembers : []
  );
  const [loading, setLoading] = useState(!hasInitialData);
  const [error, setError] = useState('');

  useEffect(() => {
    if (hasInitialData) {
      setTeamMembers(initialMembers);
      setLoading(false);
      return;
    }

    let cancelled = false;

    async function fetchTeamMembers() {
      try {
        setLoading(true);
        setError('');

        const response = await fetch('/api/team');

        const data = await response.json();

        if (!response.ok) {
          throw new Error(
            data.message || 'Unable to load team members.'
          );
        }

        if (!cancelled) {
          setTeamMembers(
            Array.isArray(data.members) ? data.members : []
          );
        }
      } catch (err) {
        console.error('Team members fetch error:', err);
        if (!cancelled) setError(err.message || 'Unable to load the team.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    fetchTeamMembers();

    return () => {
      cancelled = true;
    };
  }, [hasInitialData, initialMembers]);

  return (
    <section
      className="w-full py-20 px-4"
      style={{ backgroundColor: '#F8FAF8' }}
    >
      <div className="max-w-6xl mx-auto">

        {/* Header */}
        <div className="text-center mb-16">
          <h1
            className="text-4xl md:text-5xl font-extrabold tracking-tight mb-4"
            style={{ color: colors.teal }}
          >
            Meet the Team
          </h1>

          <p className="text-lg text-gray-600 max-w-2xl mx-auto">
            The passionate people behind JuriLingo — dedicated to making legal
            education accessible, engaging, and empowering for everyone.
          </p>

          <div
            className="mt-6 mx-auto h-1 w-20 rounded-full"
            style={{ backgroundColor: colors.gold }}
          />
        </div>

        {/* Loading */}
        {loading && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-10">
            {[1, 2].map((i) => (
              <div
                key={i}
                className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden"
              >
                <div className="w-full h-[450px] jl-shimmer" />
                <div className="p-8 space-y-3">
                  <div className="h-7 jl-shimmer rounded w-1/2" />
                  <div className="h-4 jl-shimmer rounded w-1/3" />
                  <div className="h-4 jl-shimmer rounded w-full" />
                  <div className="h-4 jl-shimmer rounded w-5/6" />
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Error */}
        {!loading && error && (
          <div className="text-center py-12">
            <p className="text-red-600">{error}</p>
            <button
              onClick={() => window.location.reload()}
              className="jl-btn mt-4 px-5 py-2 rounded-lg bg-[#005F63] text-white"
            >
              Try Again
            </button>
          </div>
        )}

        {/* Empty State */}
        {!loading && !error && teamMembers.length === 0 && (
          <div className="text-center py-16 text-gray-500">
            No team members are currently available.
          </div>
        )}

        {/* Team Members */}
        {!loading && !error && teamMembers.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-10">
            {teamMembers.map((member, index) => (
              <ScrollReveal key={member._id} delayMs={(index % 2) * 60} className="h-full">
              <div
                className="group jl-card h-full bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden"
              >

                {/* Image Section */}
                <div className="w-full h-[450px] bg-gray-200 relative overflow-hidden">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={member.imagePath}
                    alt={member.name}
                    loading="lazy"
                    decoding="async"
                    className="jl-img-fade w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                    onError={(e) => {
                      e.currentTarget.onerror = null;
                      e.currentTarget.src =
                        'https://placehold.co/400x400/e2e8f0/64748b?text=' +
                        encodeURIComponent(
                          member.name?.split(' ')[0] || 'Team'
                        );
                    }}
                  />
                </div>

                {/* Text Content */}
                <div className="p-8">
                  <h3 className="text-2xl font-bold mb-1 text-gray-900">
                    {member.name}
                  </h3>

                  <p className="text-[#E3B65B] font-bold tracking-wide uppercase text-sm mb-4">
                    {member.role}
                  </p>

                  <p className="text-gray-600 leading-relaxed text-sm whitespace-pre-line">
                    {member.bio}
                  </p>
                </div>

              </div>
              </ScrollReveal>
            ))}
          </div>
        )}

      </div>
    </section>
  );
};

export default TheTeam;
