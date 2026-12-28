'use client';

import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Check,
  Facebook,
  Link2,
  MessageCircle,
  Send,
  Share2,
} from 'lucide-react';
import {
  buildFacebookShareUrl,
  buildNativeShareData,
  buildTelegramShareUrl,
  buildWhatsAppShareUrl,
  extractPlainTextSummary,
  resolveClientCanonicalBlogUrl,
} from '@/lib/blogShare';

const fallbackCopyText = (text) => {
  if (typeof document === 'undefined' || !document.body) {
    return false;
  }

  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.top = '0';
  textarea.style.left = '-9999px';
  textarea.style.opacity = '0';

  document.body.appendChild(textarea);

  try {
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    document.body.removeChild(textarea);
  }
};

const BlogShareMenu = ({ blogId, title, content, description }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [alignRight, setAlignRight] = useState(false);
  const [canNativeShare, setCanNativeShare] = useState(false);
  const [shareUrl, setShareUrl] = useState('');
  const [copyStatus, setCopyStatus] = useState('idle');
  const [statusMessage, setStatusMessage] = useState('');
  const [showManualCopy, setShowManualCopy] = useState(false);

  const containerRef = useRef(null);
  const triggerRef = useRef(null);
  const menuRef = useRef(null);
  const manualInputRef = useRef(null);
  const resetTimerRef = useRef(null);

  const menuId = useId();

  const cleanTitle = useMemo(
    () => String(title || 'JuriLingo Blog').trim(),
    [title]
  );

  const shortDescription = useMemo(() => {
    const provided = String(description || '').trim();
    if (provided) return provided;
    return extractPlainTextSummary(content, 160);
  }, [content, description]);

  useEffect(() => {
    return () => {
      if (resetTimerRef.current) {
        clearTimeout(resetTimerRef.current);
      }
    };
  }, []);

  // Close panel when clicking outside or pressing Escape.
  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (event) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target)
      ) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const scheduleStatusReset = (delayMs = 2500) => {
    if (resetTimerRef.current) {
      clearTimeout(resetTimerRef.current);
    }
    resetTimerRef.current = setTimeout(() => {
      setCopyStatus('idle');
      setStatusMessage('');
    }, delayMs);
  };

  const getActiveShareUrl = () => {
    if (shareUrl) return shareUrl;
    const resolved = resolveClientCanonicalBlogUrl(blogId);
    if (resolved) {
      setShareUrl(resolved);
    }
    return resolved;
  };

  const toggleMenu = () => {
    const nextOpen = !isOpen;

    if (nextOpen) {
      if (triggerRef.current && typeof window !== 'undefined') {
        const rect = triggerRef.current.getBoundingClientRect();
        const estimatedMenuWidth = 248;
        const overflowsRight = rect.left + estimatedMenuWidth > window.innerWidth - 16;
        const fitsOnLeft = rect.right - estimatedMenuWidth >= 16;
        setAlignRight(overflowsRight && fitsOnLeft);
      }

      setCanNativeShare(
        typeof navigator !== 'undefined' && typeof navigator.share === 'function'
      );
      setShareUrl(resolveClientCanonicalBlogUrl(blogId));
      setShowManualCopy(false);
    }

    setIsOpen(nextOpen);
  };

  const handleMenuKeyDown = (event) => {
    if (!menuRef.current) return;

    const items = Array.from(
      menuRef.current.querySelectorAll('[role="menuitem"]')
    );
    if (items.length === 0) return;

    const currentIndex = items.indexOf(document.activeElement);

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      const nextIndex = currentIndex < 0 ? 0 : (currentIndex + 1) % items.length;
      items[nextIndex]?.focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      const prevIndex =
        currentIndex <= 0 ? items.length - 1 : currentIndex - 1;
      items[prevIndex]?.focus();
    } else if (event.key === 'Home') {
      event.preventDefault();
      items[0]?.focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      items[items.length - 1]?.focus();
    }
  };

  const handleNativeShare = async () => {
    const activeUrl = getActiveShareUrl();
    if (!activeUrl || typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
      setCanNativeShare(false);
      return;
    }

    const shareData = buildNativeShareData({
      title: cleanTitle,
      description: shortDescription,
      url: activeUrl,
    });

    try {
      await navigator.share(shareData);
      setIsOpen(false);
    } catch (err) {
      if (err?.name === 'AbortError') {
        return;
      }
      setStatusMessage('Device sharing was unavailable. Use an option below.');
      scheduleStatusReset(3500);
    }
  };

  const handleCopyLink = async () => {
    const activeUrl = getActiveShareUrl();
    if (!activeUrl) {
      setCopyStatus('error');
      setStatusMessage('Unable to determine blog link.');
      scheduleStatusReset(3500);
      return;
    }

    let copied = false;

    if (
      typeof navigator !== 'undefined' &&
      navigator.clipboard &&
      typeof navigator.clipboard.writeText === 'function'
    ) {
      try {
        await navigator.clipboard.writeText(activeUrl);
        copied = true;
      } catch {
        copied = fallbackCopyText(activeUrl);
      }
    } else {
      copied = fallbackCopyText(activeUrl);
    }

    if (copied) {
      setShowManualCopy(false);
      setCopyStatus('copied');
      setStatusMessage('Blog link copied to clipboard.');
      scheduleStatusReset(2500);
    } else {
      setCopyStatus('error');
      setShowManualCopy(true);
      setStatusMessage('Clipboard permission blocked. Copy the link below.');
      setTimeout(() => {
        manualInputRef.current?.focus();
        manualInputRef.current?.select();
      }, 0);
    }
  };

  const whatsappHref = useMemo(
    () => buildWhatsAppShareUrl({ title: cleanTitle, url: shareUrl }),
    [cleanTitle, shareUrl]
  );

  const telegramHref = useMemo(
    () =>
      buildTelegramShareUrl({
        title: cleanTitle,
        description: shortDescription,
        url: shareUrl,
      }),
    [cleanTitle, shortDescription, shareUrl]
  );

  const facebookHref = useMemo(
    () => buildFacebookShareUrl({ url: shareUrl }),
    [shareUrl]
  );

  if (!blogId) return null;

  return (
    <div ref={containerRef} className="relative inline-flex items-center">
      <button
        ref={triggerRef}
        type="button"
        onClick={toggleMenu}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-controls={menuId}
        aria-label="Share this blog"
        title="Share this blog"
        className="jl-btn inline-flex items-center gap-2 text-sm font-semibold text-gray-600 hover:text-[#005F63] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#005F63]/40 rounded-md cursor-pointer"
      >
        <Share2 size={20} />
        <span>Share</span>
      </button>

      {copyStatus === 'copied' && !isOpen && (
        <span
          role="status"
          aria-live="polite"
          className="ml-2 text-xs font-medium text-[#005F63]"
        >
          Link copied!
        </span>
      )}

      {isOpen && (
        <div
          id={menuId}
          ref={menuRef}
          role="menu"
          aria-label="Share options"
          onKeyDown={handleMenuKeyDown}
          className={`jl-dropdown-enter absolute top-full mt-2 w-60 max-w-[calc(100vw-2rem)] bg-white border border-gray-200 rounded-lg shadow-lg py-1.5 z-30 ${
            alignRight ? 'right-0' : 'left-0'
          }`}
        >
          <div className="px-3.5 py-2 border-b border-gray-100">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#005F63]">
              Share Article
            </p>
          </div>

          {canNativeShare && (
            <>
              <button
                type="button"
                role="menuitem"
                onClick={handleNativeShare}
                className="w-full flex items-center gap-3 px-3.5 py-2.5 text-sm text-gray-700 hover:bg-gray-50 hover:text-[#005F63] focus:bg-gray-50 focus:text-[#005F63] focus:outline-none transition-colors text-left cursor-pointer"
              >
                <Share2 size={16} className="text-[#005F63] shrink-0" />
                <span>Share via device</span>
              </button>
              <div className="my-1 border-t border-gray-100" role="separator" />
            </>
          )}

          <a
            href={whatsappHref || '#'}
            target="_blank"
            rel="noopener noreferrer"
            role="menuitem"
            onClick={() => setIsOpen(false)}
            className="w-full flex items-center gap-3 px-3.5 py-2.5 text-sm text-gray-700 hover:bg-gray-50 hover:text-[#005F63] focus:bg-gray-50 focus:text-[#005F63] focus:outline-none transition-colors"
          >
            <MessageCircle size={16} className="text-[#005F63] shrink-0" />
            <span>WhatsApp</span>
          </a>

          <a
            href={telegramHref || '#'}
            target="_blank"
            rel="noopener noreferrer"
            role="menuitem"
            onClick={() => setIsOpen(false)}
            className="w-full flex items-center gap-3 px-3.5 py-2.5 text-sm text-gray-700 hover:bg-gray-50 hover:text-[#005F63] focus:bg-gray-50 focus:text-[#005F63] focus:outline-none transition-colors"
          >
            <Send size={16} className="text-[#005F63] shrink-0" />
            <span>Telegram</span>
          </a>

          <a
            href={facebookHref || '#'}
            target="_blank"
            rel="noopener noreferrer"
            role="menuitem"
            onClick={() => setIsOpen(false)}
            className="w-full flex items-center gap-3 px-3.5 py-2.5 text-sm text-gray-700 hover:bg-gray-50 hover:text-[#005F63] focus:bg-gray-50 focus:text-[#005F63] focus:outline-none transition-colors"
          >
            <Facebook size={16} className="text-[#005F63] shrink-0" />
            <span>Facebook</span>
          </a>

          <div className="my-1 border-t border-gray-100" role="separator" />

          <button
            type="button"
            role="menuitem"
            onClick={handleCopyLink}
            className="w-full flex items-center gap-3 px-3.5 py-2.5 text-sm text-gray-700 hover:bg-gray-50 hover:text-[#005F63] focus:bg-gray-50 focus:text-[#005F63] focus:outline-none transition-colors text-left cursor-pointer"
          >
            {copyStatus === 'copied' ? (
              <Check size={16} className="text-[#005F63] shrink-0" />
            ) : (
              <Link2 size={16} className="text-[#005F63] shrink-0" />
            )}
            <span>{copyStatus === 'copied' ? 'Link copied!' : 'Copy link'}</span>
          </button>

          {statusMessage && (
            <p
              role="status"
              aria-live="polite"
              className={`px-3.5 py-2 text-xs border-t border-gray-100 ${
                copyStatus === 'error' ? 'text-amber-700' : 'text-[#005F63]'
              }`}
            >
              {statusMessage}
            </p>
          )}

          {showManualCopy && shareUrl && (
            <div className="px-3.5 pb-2.5">
              <label htmlFor={`${menuId}-manual-url`} className="sr-only">
                Blog URL
              </label>
              <input
                id={`${menuId}-manual-url`}
                ref={manualInputRef}
                type="text"
                readOnly
                value={shareUrl}
                onFocus={(event) => event.target.select()}
                className="w-full px-2.5 py-1.5 text-xs text-gray-700 bg-gray-50 border border-gray-200 rounded focus:outline-none focus:border-[#005F63]"
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default BlogShareMenu;
