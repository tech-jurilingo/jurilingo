import Navbar from "@/components/navbar";
import Hero from "@/components/hero";
import AnnouncementsSection from "@/components/announcementssection";
import RecentBlogs from "@/components/RecentBlogs";
import RecentCompetitions from "@/components/recentcompetition";
import Features from "@/components/features";
import CTASection from "@/components/ctasection";
import RecentPodcasts from "@/components/recentpodcast";
import Footer from "@/components/footer";
import { getHomepageData } from "@/lib/homepageData";

export const revalidate = 60;

export default async function HomePage() {
  const { announcements, blogs, events, podcasts } = await getHomepageData();

  return (
    <div className="min-h-screen font-sans bg-gray-50 flex flex-col">
      <Navbar />

      <main className="flex-1">
        <Hero />
        <AnnouncementsSection initialAnnouncements={announcements} />
        <RecentBlogs blogs={blogs} />
        <RecentCompetitions initialEvents={events} />
        <Features />
        <RecentPodcasts initialPodcasts={podcasts} />
        <CTASection />
      </main>

      <Footer />
    </div>
  );
}
