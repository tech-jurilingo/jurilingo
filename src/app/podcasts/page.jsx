import PodcastsList from '@/components/podcastlist';
import Navbar from "@/components/navbar";
import Footer from "@/components/footer";
import { getPublicPodcastsList } from '@/lib/publicPagesData';

export const revalidate = 60;

export default async function PodcastsPage() {
  const initialPodcasts = await getPublicPodcastsList();

  return (
    <div className="min-h-screen font-sans bg-gray-50 flex flex-col">
      <Navbar />
      <main className="flex-1">
        <PodcastsList initialPodcasts={initialPodcasts} />
      </main>
      <Footer />
    </div>
  );
}
