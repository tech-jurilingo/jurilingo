import Navbar from "@/components/navbar";
import Footer from "@/components/footer";
import TheTeam from "@/components/theteam";
import { getPublicTeamMembers } from "@/lib/publicPagesData";

export const revalidate = 300;

export default async function TheTeamPage() {
  const initialMembers = await getPublicTeamMembers();

  return (
    <div className="min-h-screen font-sans bg-gray-50 flex flex-col">
      <Navbar />
      <main className="flex-1">
        <TheTeam initialMembers={initialMembers} />
      </main>
      <Footer />
    </div>
  );
}
