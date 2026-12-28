"use client";

import React, { useEffect, useRef, useState } from "react";

/**
 * Progressive-enhancement scroll reveal wrapper.
 * - Renders fully visible during SSR and when JS / IntersectionObserver is unavailable.
 * - Never hides above-the-fold content (preserves LCP).
 * - Respects prefers-reduced-motion.
 */
export default function ScrollReveal({
  children,
  className = "",
  delayMs = 0,
}) {
  const ref = useRef(null);
  // "idle" (SSR/visible), "pending" (below fold awaiting intersect), "visible" (revealed)
  const [state, setState] = useState("idle");

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof window === "undefined") return;

    if (
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ||
      typeof IntersectionObserver === "undefined"
    ) {
      return;
    }

    const rect = el.getBoundingClientRect();
    // Only animate elements genuinely below the initial viewport fold
    if (rect.top <= window.innerHeight * 0.94) {
      return;
    }

    let rafId = null;
    rafId = window.requestAnimationFrame(() => {
      setState("pending");
    });

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          if (rafId) window.cancelAnimationFrame(rafId);
          setState("visible");
          observer.disconnect();
        }
      },
      { rootMargin: "0px 0px -36px 0px", threshold: 0.05 }
    );

    observer.observe(el);

    // Safety fallback so content can never remain subtly dimmed
    const fallbackTimer = setTimeout(() => {
      if (rafId) window.cancelAnimationFrame(rafId);
      setState("visible");
      observer.disconnect();
    }, 3500);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      clearTimeout(fallbackTimer);
      observer.disconnect();
    };
  }, []);

  const revealClass =
    state === "pending"
      ? "jl-reveal-pending"
      : state === "visible"
      ? "jl-reveal-in"
      : "";

  const clampedDelay = Math.min(Math.max(Number(delayMs) || 0, 0), 240);

  return (
    <div
      ref={ref}
      className={`${revealClass} ${className}`.trim()}
      style={
        state === "visible" && clampedDelay > 0
          ? { transitionDelay: `${clampedDelay}ms` }
          : undefined
      }
    >
      {children}
    </div>
  );
}
