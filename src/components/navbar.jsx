'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { ChevronDown, Menu, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/app/contexts/AuthContext';

const Navbar = () => {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isAboutOpen, setIsAboutOpen] = useState(false);
  const [isAdminOpen, setIsAdminOpen] = useState(false);
  const { user, loading, isAdmin, clearAuth } = useAuth();
  const router = useRouter();

  const colors = {
    teal: '#005F63',
    gold: '#E3B65B',
  };

  const navLinks = [
    { name: 'Blogs', href: '/blogs' },
    { name: 'Podcasts', href: '/podcasts' },
    { name: 'Events', href: '/events' },
  ];

  const handleLogout = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
      clearAuth();
      router.push('/');
      router.refresh();
    } catch (error) {
      console.error('Logout error:', error);
    }
  };

  return (
    <nav
      className="w-full px-4 md:px-8 py-3 shadow-md relative z-50"
      style={{ backgroundColor: colors.teal }}
    >
      <div className="max-w-7xl mx-auto flex justify-between items-center h-20">

        {/* LOGO */}
        <Link href="/" className="flex items-center gap-3 group">
          <div className="relative h-16 w-16 md:h-14 md:w-14">
            <Image
              src="/logonav.png"
              alt="JuriLingo Logo"
              fill
              sizes="(max-width: 768px) 64px, 56px"
              priority
              className="object-contain transform group-hover:scale-110 transition-transform duration-300"
            />
          </div>

          <div className="flex flex-col">
            <h1 className="text-white font-bold text-2xl leading-tight tracking-tight font-sans">
              JuriLingo
            </h1>
            <span className="text font-medium tracking-wide" style={{ color: colors.gold }}>
              Unlocking the Language of Justice
            </span>
          </div>
        </Link>

        {/* DESKTOP NAVIGATION */}
        <div className="hidden md:flex items-center gap-8">
          {navLinks.map((link) => (
            <Link
              key={link.name}
              href={link.href}
              className="jl-nav-link text-lg font-medium text-white transition-colors hover:text-[#E3B65B]"
            >
              {link.name}
            </Link>
          ))}

          {/* ⭐ DASHBOARD LINK FOR LOGGED-IN USER */}
          {!loading && user && (
            <Link
              href="/dashboard"
              className="jl-nav-link text-lg font-medium text-white transition-colors hover:text-[#E3B65B]"
            >
              Dashboard
            </Link>
          )}

          {/* ABOUT DROPDOWN */}
          <div className="relative">
            <button
              onClick={() => setIsAboutOpen((v) => !v)}
              onMouseEnter={() => setIsAboutOpen(true)}
              className="flex items-center gap-1 text-lg font-medium text-white transition-colors hover:text-[#E3B65B]"
            >
              About
              <ChevronDown
                size={18}
                className={`transition-transform duration-200 ${isAboutOpen ? 'rotate-180' : ''}`}
              />
            </button>

            {isAboutOpen && (
              <div
                className="jl-dropdown-enter absolute top-full right-0 mt-2 w-48 bg-white rounded-md shadow-lg border border-gray-100 py-2"
                onMouseLeave={() => setIsAboutOpen(false)}
              >
                <Link href="/about/jurilingo" className="block px-4 py-2 transition-colors hover:bg-gray-100">
                  JuriLingo
                </Link>
                <Link href="/about/founder" className="block px-4 py-2 transition-colors hover:bg-gray-100">
                  Founder
                </Link>
                <Link href="/about/team" className="block px-4 py-2 transition-colors hover:bg-gray-100">
                  The Team
                </Link>
              </div>
            )}
          </div>

          {/* ADMIN DROPDOWN */}
          {isAdmin && (
            <div className="relative">
              <button
                onClick={() => setIsAdminOpen((v) => !v)}
                onMouseEnter={() => setIsAdminOpen(true)}
                className="flex items-center gap-1 text-lg font-medium text-white transition-colors hover:text-[#E3B65B]"
              >
                Admin
                <ChevronDown
                  size={18}
                  className={`transition-transform duration-200 ${isAdminOpen ? 'rotate-180' : ''}`}
                />
              </button>

              {isAdminOpen && (
                <div
                  className="jl-dropdown-enter absolute top-full right-0 mt-2 w-52 bg-white rounded-md shadow-lg border border-gray-100 py-2"
                  onMouseLeave={() => setIsAdminOpen(false)}
                >
                  <Link href="/blogs/new" className="block px-4 py-2 transition-colors hover:bg-gray-100">Add Blogs</Link>
                  <Link href="/events/new" className="block px-4 py-2 transition-colors hover:bg-gray-100">Add Event</Link>
                  <Link href="/podcasts/new" className="block px-4 py-2 transition-colors hover:bg-gray-100">Add Podcasts</Link>
                  <Link href="/announcements/new" className="block px-4 py-2 transition-colors hover:bg-gray-100 font-semibold" style={{ color: '#005F63' }}>Add Announcement</Link>
                </div>
              )}
            </div>
          )}

          {/* AUTH BUTTONS */}
          {!loading && (
            <div className="flex items-center gap-6 ml-4">
              {user ? (
                <button
                  onClick={handleLogout}
                  className="jl-nav-link text-white text-lg font-medium transition-colors hover:text-[#E3B65B]"
                >
                  Logout
                </button>
              ) : (
                <>
                  <Link href="/auth/login" className="jl-nav-link text-white text-lg transition-colors hover:text-[#E3B65B]">
                    Login
                  </Link>
                  <Link
                    href="/auth/register"
                    className="jl-btn px-6 py-2 rounded-md font-bold text-lg shadow-sm hover:shadow-md hover:brightness-105"
                    style={{ backgroundColor: colors.gold, color: colors.teal }}
                  >
                    Register
                  </Link>
                </>
              )}
            </div>
          )}
        </div>

        {/* MOBILE MENU BUTTON */}
        <div className="md:hidden">
          <button
            onClick={() => setIsMobileMenuOpen((v) => !v)}
            aria-label={isMobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="text-white p-1.5 rounded-md hover:bg-white/10 active:scale-95 transition-all"
          >
            {isMobileMenuOpen ? <X size={28} /> : <Menu size={28} />}
          </button>
        </div>
      </div>

      {/* MOBILE DROPDOWN */}
      {isMobileMenuOpen && (
        <div className="jl-drawer-enter md:hidden pt-4 pb-6 border-t border-white/20 mt-2 space-y-4">

          {navLinks.map((link) => (
            <Link
              key={link.name}
              href={link.href}
              className="block px-2 text-white text-lg hover:text-[#E3B65B]"
              onClick={() => setIsMobileMenuOpen(false)}
            >
              {link.name}
            </Link>
          ))}

          {/* ⭐ MOBILE DASHBOARD LINK */}
          {!loading && user && (
            <Link
              href="/dashboard"
              className="block px-2 text-white text-lg hover:text-[#E3B65B]"
              onClick={() => setIsMobileMenuOpen(false)}
            >
              Dashboard
            </Link>
          )}

          {/* ABOUT */}
          <div className="px-2">
            <span className="text-sm uppercase tracking-wider text-white/70">About</span>
            <div className="pl-4 border-l-2 border-[#E3B65B] mt-2 space-y-2">
              <Link href="/about/jurilingo" className="block py-1 text-white hover:text-[#E3B65B]" onClick={() => setIsMobileMenuOpen(false)}>JuriLingo</Link>
              <Link href="/about/founder" className="block py-1 text-white hover:text-[#E3B65B]" onClick={() => setIsMobileMenuOpen(false)}>Founder</Link>
              <Link href="/about/team" className="block py-1 text-white hover:text-[#E3B65B]" onClick={() => setIsMobileMenuOpen(false)}>The Team</Link>
            </div>
          </div>

          {/* ADMIN (Mobile) */}
          {isAdmin && (
            <div className="px-2">
              <span className="text-sm uppercase tracking-wider text-white/70">Admin</span>
              <div className="pl-4 border-l-2 border-[#E3B65B] mt-2 space-y-2">
                <Link href="/blogs/new" className="block py-1 text-white hover:text-[#E3B65B]" onClick={() => setIsMobileMenuOpen(false)}>Add Blogs</Link>
                <Link href="/events/new" className="block py-1 text-white hover:text-[#E3B65B]" onClick={() => setIsMobileMenuOpen(false)}>Add Event</Link>
                <Link href="/podcasts/new" className="block py-1 text-white hover:text-[#E3B65B]" onClick={() => setIsMobileMenuOpen(false)}>Add Podcasts</Link>
                <Link href="/announcements/new" className="block py-1 text-[#E3B65B] font-semibold" onClick={() => setIsMobileMenuOpen(false)}>Add Announcement</Link>
              </div>
            </div>
          )}

          {/* AUTH */}
          {!loading && (
            <div className="pt-4 flex flex-col gap-3 px-2">
              {user ? (
                <button
                  onClick={() => {
                    handleLogout();
                    setIsMobileMenuOpen(false);
                  }}
                  className="jl-btn py-2 text-white border border-white rounded hover:bg-white/10"
                >
                  Logout
                </button>
              ) : (
                <>
                  <Link href="/auth/login" className="jl-btn py-2 text-white border border-white rounded text-center hover:bg-white/10" onClick={() => setIsMobileMenuOpen(false)}>Login</Link>

                  <Link
                    href="/auth/register"
                    className="jl-btn py-2 font-bold text-center rounded hover:brightness-105"
                    style={{ backgroundColor: colors.gold, color: colors.teal }}
                    onClick={() => setIsMobileMenuOpen(false)}
                  >
                    Register
                  </Link>
                </>
              )}
            </div>
          )}
        </div>
      )}
    </nav>
  );
};

export default Navbar;
