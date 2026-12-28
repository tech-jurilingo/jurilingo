import React from "react";
import Link from "next/link";
import ScrollReveal from "@/components/ScrollReveal";

const CTASection = () => {
  const colors = {
    teal: "#005F63",
    gold: "#E3B65B",
  };

  return (
    <section className="w-full py-20" style={{ backgroundColor: colors.gold }}>
      <ScrollReveal className="max-w-4xl mx-auto px-4 text-center">
        <h2
          className="text-3xl md:text-4xl font-bold mb-6 font-serif tracking-tight"
          style={{ color: colors.teal }}
        >
          Upcoming Events
        </h2>

        <p
          className="text-lg md:text-xl mb-10 font-medium opacity-90"
          style={{ color: colors.teal }}
        >
          Join thousands of law students, professors, and legal professionals on
          JuriLingo today.
        </p>

        <div className="flex flex-col sm:flex-row justify-center gap-4">
          
          {/* Browse Events */}
          <Link
            href="/events"
            className="jl-btn px-8 py-3 rounded-md font-bold text-lg shadow-sm hover:shadow-md hover:brightness-110 text-white"
            style={{ backgroundColor: colors.teal }}
          >
            Browse Events
          </Link>
        </div>
      </ScrollReveal>
    </section>
  );
};

export default CTASection;
