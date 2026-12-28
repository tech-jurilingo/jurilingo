import BlogViewClient from '@/components/BlogViewClient';
import { getBlogDetailById } from '@/lib/blogServerData';

export default async function BlogViewPage({ params }) {
  const { id } = await params;
  const result = await getBlogDetailById(id);

  return (
    <BlogViewClient
      blogId={id}
      initialBlog={result?.blog || null}
      initialComments={result?.comments || null}
    />
  );
}
