import { notFound } from 'next/navigation';
import BlogViewClient from '@/components/BlogViewClient';
import { getBlogDetailById } from '@/lib/blogServerData';

export default async function BlogViewPage({ params }) {
  const { id } = await params;
  const result = await getBlogDetailById(id);

  if (!result?.blog) {
    notFound();
  }

  return (
    <BlogViewClient
      blogId={id}
      initialBlog={result.blog}
      initialComments={result.comments}
    />
  );
}
