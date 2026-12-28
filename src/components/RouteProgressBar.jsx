"use client";

import React, { Suspense, useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

function RouteProgressBarInner() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [visible, setVisible] = useState(false);
  const [progress, setProgress] = useState(0);
  const hideTimerRef = useRef(null);
  const trickleTimerRef = useRef(null);
  const navigatingRef = useRef(false);

  const clearTimers = () => {
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    if (trickleTimerRef.current) clearInterval(trickleTimerRef.current);
  };

  // Complete progress bar smoothly whenever route navigation finishes
  useEffect(() => {
    clearTimers();
    if (!navigatingRef.current) return clearTimers;

    navigatingRef.current = false;
    const rafId = window.requestAnimationFrame(() => {
      setProgress(100);
    });
    hideTimerRef.current = setTimeout(() => {
      setVisible(false);
      setProgress(0);
    }, 220);

    return () => {
      window.cancelAnimationFrame(rafId);
      clearTimers();
    };
  }, [pathname, searchParams]);

  // Start bar immediately on internal link clicks for tactile navigation feedback
  useEffect(() => {
    const handleClick = (event) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }

      const target = event.target;
      if (!(target instanceof Element)) return;
      const anchor = target.closest("a[href]");
      if (!anchor) return;

      const href = anchor.getAttribute("href") || "";
      const targetAttr = anchor.getAttribute("target");
      if (
        !href ||
        targetAttr === "_blank" ||
        href.startsWith("#") ||
        href.startsWith("mailto:") ||
        href.startsWith("tel:")
      ) {
        return;
      }

      try {
        const dest = new URL(href, window.location.origin);
        if (dest.origin !== window.location.origin) return;
        if (
          dest.pathname === window.location.pathname &&
          dest.search === window.location.search
        ) {
          return;
        }
      } catch {
        return;
      }

      clearTimers();
      navigatingRef.current = true;
      setVisible(true);
      setProgress(28);
      trickleTimerRef.current = setInterval(() => {
        setProgress((prev) => (prev < 86 ? prev + Math.max(2, (90 - prev) * 0.14) : prev));
      }, 180);

      // Safety cleanup if navigation is aborted
      hideTimerRef.current = setTimeout(() => {
        clearTimers();
        navigatingRef.current = false;
        setVisible(false);
        setProgress(0);
      }, 8000);
    };

    document.addEventListener("click", handleClick, true);
    return () => {
      document.removeEventListener("click", handleClick, true);
      clearTimers();
    };
  }, []);

  if (!visible) return null;

  return (
    <div
      aria-hidden="true"
      className="fixed top-0 left-0 right-0 z-[100] h-[2.5px] pointer-events-none"
    >
      <div
        className="h-full bg-[#E3B65B] shadow-[0_0_8px_rgba(227,182,91,0.7)] transition-all duration-200 ease-out"
        style={{ width: `${progress}%` }}
      />
    </div>
  );
}

export default function RouteProgressBar() {
  return (
    <Suspense fallback={null}>
      <RouteProgressBarInner />
    </Suspense>
  );
}
