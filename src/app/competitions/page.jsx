import CompetitionList from '@/components/competitionlist';
import Navbar from '@/components/navbar';
import Footer from '@/components/footer';
import { getPublicEventsList } from '@/lib/eventsServerData';

export const revalidate = 60;

export default async function CompetitionsPage() {
  const initialEvents = await getPublicEventsList();

  return (
    <div className="min-h-screen font-sans bg-gray-50 flex flex-col">
      <Navbar />
      <main className="flex-1">
        <CompetitionList initialEvents={initialEvents} />
      </main>
      <Footer />
    </div>
  );
}
