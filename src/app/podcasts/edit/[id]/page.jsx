import PodcastEditor from "@/components/podcasteditor";
import Navbar from "@/components/navbar";
import Footer from "@/components/footer";

export default async function EditPodcastPage({ params }) {
  const { id } = await params;

  return (
    <div className="min-h-screen font-sans bg-gray-50 flex flex-col">
      <Navbar />
      <main className="flex-1">
        <PodcastEditor podcastId={id} />
      </main>
      <Footer />
    </div>
  );
}
