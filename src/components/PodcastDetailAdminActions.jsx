"use client";

import React from "react";
import Link from "next/link";
import { Pencil } from "lucide-react";
import { useAuth } from "@/app/contexts/AuthContext";

const PodcastDetailAdminActions = ({ podcastId }) => {
  const { isAdmin, loading } = useAuth();

  if (loading || !isAdmin || !podcastId) return null;

  return (
    <Link
      href={`/podcasts/edit/${podcastId}`}
      className="jl-btn inline-flex items-center gap-2 px-4 py-2 rounded-md font-semibold text-sm bg-[#005F63] text-white hover:bg-[#004a4d] shadow-sm"
    >
      <Pencil size={15} />
      Edit Podcast
    </Link>
  );
};

export default PodcastDetailAdminActions;
