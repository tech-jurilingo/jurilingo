import React from "react";
import Link from "next/link";
import { ArrowLeft, Mic2 } from "lucide-react";
import Navbar from "@/components/navbar";
import Footer from "@/components/footer";

export default function PodcastNotFound() {
  return (
    <div className="min-h-screen font-sans bg-[#F5F5F0] flex flex-col">
      <Navbar />
      <main className="flex-1 flex items-center justify-center px-4 py-16">
        <div className="max-w-md w-full bg-white rounded-2xl shadow-md border border-gray-100 p-8 sm:p-10 text-center">
          <div className="w-16 h-16 rounded-full bg-[#005F63]/10 text-[#005F63] flex items-center justify-center mx-auto mb-5">
            <Mic2 size={30} />
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold font-serif text-[#002B36] mb-3">
            Podcast Not Found
          </h1>
          <p className="text-sm text-gray-600 leading-relaxed mb-7">
            The podcast episode you&apos;re looking for may have been removed or
            the link may be invalid.
          </p>
          <Link
            href="/podcasts"
            className="jl-btn inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-lg font-bold text-sm text-white bg-[#005F63] hover:bg-[#004a4d] shadow-sm"
          >
            <ArrowLeft size={16} />
            Back to Podcasts
          </Link>
        </div>
      </main>
      <Footer />
    </div>
  );
}
