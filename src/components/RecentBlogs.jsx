import React from 'react';
import Link from 'next/link';
import { Calendar, User, Heart, Eye, ChevronRight, BookOpen } from 'lucide-react';
import ScrollReveal from '@/components/ScrollReveal';

const RecentBlogs = ({ blogs = [] }) => {
  const colors = {
    teal: '#005F63',
    gold: '#E3B65B',
    bg: '#F5F5F0',
  };

  const formatDate = (value) => {
    if (!value) return 'Date unavailable';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return 'Date unavailable';
    return d.toLocaleDateString('en-IN', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  };

  return (
    <section className="w-full py-14 bg-white">
      <div className="max-w-7xl mx-auto px-4 md:px-8">
        <div className="flex items-end justify-between gap-4 mb-10">
          <div>
            <div className="flex items-center gap-2 text-[#005F63] mb-2">
              <BookOpen size={20} />
              <span className="text-sm font-bold uppercase tracking-[0.18em]">
                Legal Insights
              </span>
            </div>
            <h2
              className="text-2xl md:text-3xl font-bold font-serif"
              style={{ color: colors.teal }}
            >
              Latest from the Blog
            </h2>
            <p className="text-gray-500 text-sm mt-1">
              Recent legal articles, case analyses, and student-friendly explanations.
            </p>
          </div>

          <Link
            href="/blogs"
            className="group hidden sm:inline-flex items-center gap-1 text-[#005F63] font-semibold text-sm hover:underline shrink-0"
          >
            View All Blogs <ChevronRight size={17} className="transition-transform duration-200 group-hover:translate-x-0.5" />
          </Link>
        </div>

        {blogs.length === 0 ? (
          <div className="rounded-xl bg-[#F5F5F0] border border-gray-200 p-10 text-center">
            <p className="text-gray-600 text-sm mb-3">
              Explore our growing collection of legal insights and articles.
            </p>
            <Link
              href="/blogs"
              className="inline-flex items-center gap-1 text-[#005F63] font-semibold text-sm hover:underline"
            >
              Visit the Blog <ChevronRight size={16} />
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {blogs.map((blog, index) => (
              <ScrollReveal key={blog._id} delayMs={index * 60} className="h-full">
              <article
                className="jl-card h-full bg-[#F5F5F0]/60 rounded-xl shadow-sm overflow-hidden flex flex-col border border-gray-100"
              >
                <div className="p-6 grow flex flex-col">
                  <div className="flex items-center text-xs text-[#C59D5F] font-bold uppercase tracking-wider mb-3">
                    <Calendar size={14} className="mr-1.5 text-[#E3B65B]" />
                    {formatDate(blog.publishDate)}
                  </div>

                  <h3 className="text-xl font-bold font-serif text-[#002B36] mb-3 line-clamp-2 leading-snug">
                    <Link
                      href={`/blogs/view/${blog._id}`}
                      className="hover:text-[#005F63] transition-colors"
                    >
                      {blog.title}
                    </Link>
                  </h3>

                  <div className="flex items-center text-gray-500 text-sm mb-3">
                    <User size={15} className="mr-2 shrink-0" />
                    <span className="truncate">{blog.author}</span>
                  </div>

                  {blog.excerpt && (
                    <p className="text-gray-600 text-sm line-clamp-3 mb-4 leading-relaxed">
                      {blog.excerpt}
                    </p>
                  )}

                  <div className="flex items-center gap-5 border-t border-gray-200/70 pt-3 mt-auto text-xs text-gray-500">
                    <span className="inline-flex items-center gap-1.5">
                      <Heart size={15} />
                      {blog.likesCount || 0} Likes
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Eye size={15} />
                      {blog.viewCount || 0} Views
                    </span>
                  </div>
                </div>

                <div className="px-6 pb-6 pt-0">
                  <Link
                    href={`/blogs/view/${blog._id}`}
                    className="jl-btn w-full py-2.5 rounded-md font-bold text-white text-sm hover:brightness-110 flex items-center justify-center"
                    style={{ backgroundColor: colors.teal }}
                  >
                    Read Article
                  </Link>
                </div>
              </article>
              </ScrollReveal>
            ))}
          </div>
        )}

        <div className="mt-6 sm:hidden">
          <Link
            href="/blogs"
            className="inline-flex items-center gap-1 text-[#005F63] font-semibold text-sm"
          >
            View All Blogs <ChevronRight size={17} />
          </Link>
        </div>
      </div>
    </section>
  );
};

export default RecentBlogs;
