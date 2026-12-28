import React from "react";
import Link from "next/link";
import Image from "next/image";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  Calendar,
  ExternalLink,
  Headphones,
  PlayCircle,
  Youtube,
  ChevronRight,
} from "lucide-react";
import Navbar from "@/components/navbar";
import Footer from "@/components/footer";
import LiteYouTubeEmbed from "@/components/LiteYouTubeEmbed";
import SpotifyEmbed from "@/components/SpotifyEmbed";
import PodcastShareBar from "@/components/PodcastShareBar";
import PodcastDetailAdminActions from "@/components/PodcastDetailAdminActions";
import PodcastEngagement from "@/components/PodcastEngagement";
import { resolveServerSiteOrigin } from "@/lib/blogShare";
import {
  getInitialPodcastComments,
  getPodcastDetailById,
  getRelatedPodcasts,
} from "@/lib/podcastServerData";
import {
  buildCanonicalPodcastUrl,
  buildPodcastJsonLd,
  buildPodcastMetaDescription,
  formatPodcastDate,
  getEffectivePodcastDate,
  sanitizePodcastDescription,
  serializeSafeJsonLd,
} from "@/lib/podcastUtils";

export async function generateMetadata({ params }) {
  const { id } = await params;
  const headerStore = await headers();
  const siteOrigin = resolveServerSiteOrigin(headerStore);
  const canonicalUrl = buildCanonicalPodcastUrl({
    podcastId: id,
    origin: siteOrigin,
  });

  const podcast = await getPodcastDetailById(id);

  if (!podcast) {
    notFound();
  }

  const title = podcast.title || "JuriLingo Podcast";
  const description = buildPodcastMetaDescription(podcast);
  const effectiveDate = getEffectivePodcastDate(podcast);
  const publishedTime = effectiveDate
    ? new Date(effectiveDate).toISOString()
    : undefined;

  const hasYoutubeThumb = Boolean(podcast.youtubeId);
  const ogImageUrl = hasYoutubeThumb
    ? `https://i.ytimg.com/vi/${encodeURIComponent(podcast.youtubeId)}/hqdefault.jpg`
    : siteOrigin
    ? `${siteOrigin}/logonav.png`
    : "/logonav.png";

  return {
    title: `${title} | JuriLingo Podcasts`,
    description,
    ...(canonicalUrl ? { alternates: { canonical: canonicalUrl } } : {}),
    openGraph: {
      type: "article",
      siteName: "JuriLingo",
      title,
      description,
      ...(canonicalUrl ? { url: canonicalUrl } : {}),
      ...(publishedTime ? { publishedTime } : {}),
      images: [
        {
          url: ogImageUrl,
          alt: title,
        },
      ],
    },
    twitter: {
      card: hasYoutubeThumb ? "summary_large_image" : "summary",
      title,
      description,
      images: [ogImageUrl],
    },
  };
}

export default async function PodcastDetailPage({ params }) {
  const { id } = await params;
  const podcast = await getPodcastDetailById(id);

  if (!podcast) {
    notFound();
  }

  const headerStore = await headers();
  const siteOrigin = resolveServerSiteOrigin(headerStore);
  const canonicalUrl = buildCanonicalPodcastUrl({
    podcastId: podcast._id,
    origin: siteOrigin,
  });

  const [{ items: relatedPodcasts, matchType }, initialCommentsData] =
    await Promise.all([
      getRelatedPodcasts(podcast, 3),
      getInitialPodcastComments(podcast._id),
    ]);

  const hasYoutube = Boolean(podcast.youtubeId);
  const hasSpotify = Boolean(podcast.spotifyId);
  const formattedDate = formatPodcastDate(getEffectivePodcastDate(podcast));
  const metaDescription = buildPodcastMetaDescription(podcast);
  const checkedDesc = sanitizePodcastDescription(podcast.description || "");
  const safeDescriptionHtml = !checkedDesc.error ? checkedDesc.description : "";

  const jsonLd = buildPodcastJsonLd({
    podcast,
    canonicalUrl,
    siteOrigin,
  });
  const safeJsonLd = serializeSafeJsonLd(jsonLd);

  return (
    <div className="min-h-screen font-sans bg-[#F5F5F0] flex flex-col">
      <Navbar />

      {safeJsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: safeJsonLd }}
        />
      )}

      <main className="flex-1 w-full py-10 md:py-14 px-4 md:px-8">
        <div className="max-w-4xl mx-auto">
          {/* Top Navigation & Admin Action */}
          <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
            <Link
              href="/podcasts"
              className="group inline-flex items-center text-sm font-semibold text-gray-600 hover:text-[#005F63] transition-colors"
            >
              <ArrowLeft
                size={18}
                className="mr-2 transition-transform duration-200 group-hover:-translate-x-0.5"
              />
              Back to Podcasts
            </Link>

            <PodcastDetailAdminActions podcastId={podcast._id} />
          </div>

          {/* Main Episode Card */}
          <article className="bg-white rounded-2xl shadow-md border border-gray-100 overflow-hidden">
            {/* Primary Media Slot */}
            {hasYoutube ? (
              <div className="w-full bg-black">
                <LiteYouTubeEmbed
                  videoId={podcast.youtubeId}
                  title={podcast.title}
                />
              </div>
            ) : hasSpotify ? (
              <div className="w-full bg-[#002B36] p-4 sm:p-6">
                <SpotifyEmbed
                  spotifyId={podcast.spotifyId}
                  spotifyType={podcast.spotifyType}
                  title={podcast.title}
                  compact={false}
                />
              </div>
            ) : null}

            {/* Episode Content */}
            <div className="p-6 sm:p-8 md:p-10">
              {/* Metadata Row */}
              <div className="flex flex-wrap items-center gap-3 mb-4">
                {podcast.category && (
                  <span className="inline-block px-3 py-1 rounded-full text-xs font-bold bg-[#005F63]/10 text-[#005F63]">
                    {podcast.category}
                  </span>
                )}

                <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#C59D5F]">
                  {hasYoutube ? (
                    <Youtube size={14} className="shrink-0" />
                  ) : (
                    <Headphones size={14} className="shrink-0" />
                  )}
                  {hasYoutube && hasSpotify
                    ? "Video & Audio Episode"
                    : hasSpotify
                    ? "Spotify Episode"
                    : "Video Episode"}
                </span>

                {formattedDate && (
                  <span className="inline-flex items-center text-xs font-medium text-gray-500">
                    <Calendar
                      size={14}
                      className="mr-1.5 text-[#E3B65B] shrink-0"
                    />
                    {formattedDate}
                  </span>
                )}
              </div>

              {/* Title */}
              <h1 className="text-2xl sm:text-3xl md:text-4xl font-bold font-serif text-[#002B36] leading-tight mb-5">
                {podcast.title}
              </h1>

              {/* Optional Sanitized Rich-Text Description (rendered only when stored) */}
              {safeDescriptionHtml && (
                <div
                  className="event-rich-content text-base mb-6 leading-relaxed"
                  dangerouslySetInnerHTML={{ __html: safeDescriptionHtml }}
                />
              )}

              {/* Secondary Spotify Player for Dual-Platform Episodes */}
              {hasYoutube && hasSpotify && (
                <div className="mb-6 p-4 rounded-xl bg-[#F5F5F0] border border-gray-200/80">
                  <p className="text-xs font-bold uppercase tracking-wider text-[#005F63] mb-3 flex items-center gap-1.5">
                    <Headphones size={14} />
                    Also available on Spotify
                  </p>
                  <SpotifyEmbed
                    spotifyId={podcast.spotifyId}
                    spotifyType={podcast.spotifyType}
                    title={podcast.title}
                    compact
                  />
                </div>
              )}

              {/* External Platform Links */}
              {(hasYoutube || hasSpotify) && (
                <div className="flex flex-wrap items-center gap-3">
                  {hasYoutube && podcast.youtubeUrl && (
                    <a
                      href={podcast.youtubeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="jl-btn inline-flex items-center gap-2 px-5 py-2.5 rounded-lg font-bold text-sm text-white bg-[#005F63] hover:bg-[#004a4d] shadow-sm"
                    >
                      <PlayCircle size={17} />
                      Watch on YouTube
                      <ExternalLink size={14} />
                    </a>
                  )}

                  {hasSpotify && podcast.spotifyUrl && (
                    <a
                      href={podcast.spotifyUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="jl-btn inline-flex items-center gap-2 px-5 py-2.5 rounded-lg font-bold text-sm bg-[#E3B65B] text-[#002B36] hover:brightness-105 shadow-sm"
                    >
                      <Headphones size={17} />
                      Listen on Spotify
                      <ExternalLink size={14} />
                    </a>
                  )}
                </div>
              )}

              {/* Social Sharing Bar */}
              <PodcastShareBar
                podcastId={podcast._id}
                title={podcast.title}
                description={metaDescription}
                canonicalUrl={canonicalUrl}
              />

              {/* Engagement: Likes, Page Views & Paginated Comments */}
              <PodcastEngagement
                podcastId={podcast._id}
                initialLikesCount={podcast.likesCount}
                initialViewsCount={podcast.viewsCount}
                initialCommentsCount={
                  initialCommentsData.totalCount || podcast.commentsCount
                }
                initialComments={initialCommentsData.comments}
                initialHasMore={initialCommentsData.hasMore}
              />
            </div>
          </article>
        </div>

        {/* Related Podcasts Section */}
        {relatedPodcasts.length > 0 && (
          <section className="max-w-6xl mx-auto mt-14">
            <div className="flex items-end justify-between gap-4 mb-6">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#005F63] mb-1">
                  Continue Exploring
                </p>
                <h2 className="text-2xl font-bold font-serif text-[#002B36]">
                  {matchType === "category" && podcast.category
                    ? `Related in ${podcast.category}`
                    : "More Podcasts from JuriLingo"}
                </h2>
              </div>

              <Link
                href="/podcasts"
                className="group hidden sm:inline-flex items-center gap-1 text-sm font-semibold text-[#005F63] hover:underline shrink-0"
              >
                View All Podcasts
                <ChevronRight
                  size={16}
                  className="transition-transform duration-200 group-hover:translate-x-0.5"
                />
              </Link>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {relatedPodcasts.map((rel) => {
                const relDate = formatPodcastDate(getEffectivePodcastDate(rel));
                const relHasYt = Boolean(rel.youtubeId);
                const relHasSp = Boolean(rel.spotifyId);

                return (
                  <article
                    key={rel._id}
                    className="jl-card bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden flex flex-col"
                  >
                    <Link
                      href={`/podcasts/${rel._id}`}
                      className="block relative aspect-video w-full bg-[#002B36] overflow-hidden group"
                    >
                      {relHasYt ? (
                        <>
                          <Image
                            src={`https://i.ytimg.com/vi/${encodeURIComponent(rel.youtubeId)}/hqdefault.jpg`}
                            alt={rel.title}
                            fill
                            sizes="(max-width: 768px) 100vw, 33vw"
                            loading="lazy"
                            className="jl-img-fade object-cover transition-transform duration-300 group-hover:scale-105"
                          />
                          <div className="absolute inset-0 bg-black/25 group-hover:bg-black/35 transition-colors flex items-center justify-center">
                            <span className="w-12 h-12 rounded-full bg-[#005F63]/90 text-white flex items-center justify-center shadow-md">
                              <PlayCircle size={24} />
                            </span>
                          </div>
                        </>
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center text-[#E3B65B] bg-gradient-to-br from-[#005F63] to-[#002B36] p-4">
                          <Headphones size={38} className="mb-2" />
                          <span className="text-xs font-semibold uppercase tracking-wider text-white/90">
                            {relHasSp ? "Spotify Episode" : "JuriLingo Podcast"}
                          </span>
                        </div>
                      )}
                    </Link>

                    <div className="p-5 grow flex flex-col">
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                        {relDate && (
                          <span className="inline-flex items-center text-xs text-gray-500">
                            <Calendar
                              size={12}
                              className="mr-1 text-[#E3B65B] shrink-0"
                            />
                            {relDate}
                          </span>
                        )}

                        {rel.category && (
                          <span className="inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#005F63]/10 text-[#005F63]">
                            {rel.category}
                          </span>
                        )}
                      </div>

                      <h3 className="text-base font-bold text-[#002B36] mb-3 line-clamp-2 leading-snug">
                        <Link
                          href={`/podcasts/${rel._id}`}
                          className="hover:text-[#005F63] transition-colors"
                        >
                          {rel.title}
                        </Link>
                      </h3>

                      <Link
                        href={`/podcasts/${rel._id}`}
                        className="group mt-auto inline-flex items-center gap-1 text-sm font-semibold text-[#005F63] hover:underline"
                      >
                        View Episode
                        <ChevronRight
                          size={15}
                          className="transition-transform duration-200 group-hover:translate-x-0.5"
                        />
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        )}
      </main>

      <Footer />
    </div>
  );
}
