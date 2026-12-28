"use client";

import React, { useCallback, useContext, useEffect, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { usePathname } from "next/navigation";

const AuthContext = React.createContext(null);

export function AuthProvider({ children }) {
  const queryClient = useQueryClient();
  const pathname = usePathname();
  const previousPathnameRef = useRef(pathname);

  const { data, isPending } = useQuery({
    queryKey: ["validateToken"],
    queryFn: async () => {
      const res = await fetch("/api/auth/validate-token", {
        credentials: "include",
        cache: "no-store",
      });

      if (!res.ok) return null;
      return res.json();
    },
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    retry: 0,
  });

  // Automatically re-sync auth state after returning from login or OTP registration
  useEffect(() => {
    const prev = previousPathnameRef.current;
    previousPathnameRef.current = pathname;

    if (prev && prev.startsWith("/auth/") && !pathname?.startsWith("/auth/")) {
      queryClient.invalidateQueries({ queryKey: ["validateToken"] });
    }
  }, [pathname, queryClient]);

  const refreshAuth = useCallback(() => {
    return queryClient.invalidateQueries({ queryKey: ["validateToken"] });
  }, [queryClient]);

  const clearAuth = useCallback(() => {
    queryClient.setQueryData(["validateToken"], null);
  }, [queryClient]);

  const showToast = useCallback(async ({ message, type }) => {
    if (typeof window === "undefined" || !message) return;
    try {
      const { toast } = await import("react-toastify");
      if (type === "SUCCESS") toast.success(message);
      else toast.error(message);
    } catch {
      // Fallback safely if toast container is not mounted
    }
  }, []);

  const user = data || null;
  const role = user?.role || null;
  const userId = user?.userId || null;

  const isLoggedIn = Boolean(userId);
  const isAdmin = role === "admin";
  const isCompetitor = role === "competitor";

  return (
    <AuthContext.Provider
      value={{
        user,
        loading: isPending,
        isLoggedIn,
        isAdmin,
        isCompetitor,
        role,
        userId,
        refreshAuth,
        clearAuth,
        showToast,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
