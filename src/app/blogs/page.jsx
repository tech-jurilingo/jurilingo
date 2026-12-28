import BlogsList from '@/components/bloglist';
import Navbar from "@/components/navbar";
import Footer from "@/components/footer";
import { getPublicBlogsList } from '@/lib/blogServerData';

export const revalidate = 60;

export default async function BlogsPage() {
  const initialBlogs = await getPublicBlogsList();

  return (
    <div className="min-h-screen font-sans bg-gray-50 flex flex-col">
      <Navbar />
      <main className="flex-1">
        <BlogsList initialBlogs={initialBlogs} />
      </main>
      <Footer />
    </div>
  );
}
