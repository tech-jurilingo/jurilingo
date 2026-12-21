'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import TiptapLink from '@tiptap/extension-link';
import TextAlign from '@tiptap/extension-text-align';

import {
  Calendar,
  Save,
  Bold,
  Italic,
  Underline as UnderlineIcon,
  Heading2,
  Heading3,
  Pilcrow,
  List,
  ListOrdered,
  Link2,
  Unlink,
  Quote,
  Undo,
  Redo,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  ArrowLeft,
  X,
  ExternalLink,
} from 'lucide-react';

import {
  extractPlainText,
  formatLegacyOrHtmlDescription,
  normalizeSafeWebUrl,
  sanitizeEventHtml,
  toDateInputValue,
} from '@/lib/eventUtils';

const ToolbarButton = ({
  onClick,
  isActive,
  icon: Icon,
  label,
  disabled,
}) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    title={label}
    aria-label={label}
    className={`p-2 rounded hover:bg-gray-200 transition-colors ${
      isActive ? 'text-[#005F63] bg-[#005F63]/10' : 'text-gray-600'
    } disabled:opacity-40`}
  >
    <Icon size={18} />
  </button>
);

const DateField = ({ label, name, value, onChange, required = false }) => (
  <div>
    <label
      htmlFor={`event-${name}`}
      className="block text-sm font-bold text-gray-700 mb-2"
    >
      {label}
      {required && <span className="text-red-500"> *</span>}
    </label>

    <input
      id={`event-${name}`}
      type="date"
      name={name}
      value={value}
      onChange={onChange}
      required={required}
      className="w-full px-4 py-3 border border-gray-300 rounded-md text-gray-800 focus:border-[#E3B65B] focus:ring-1 focus:ring-[#E3B65B] focus:outline-none transition-all"
    />
  </div>
);

const CompetitionEditor = ({ eventId = null }) => {
  const router = useRouter();
  const isEditing = Boolean(eventId);

  const [formData, setFormData] = useState({
    title: '',
    registrationFee: '',
    startDate: '',
    endDate: '',
    registrationStartDate: '',
    registrationEndDate: '',
    status: 'active',
    registrationOpen: true,
  });

  // Track original ISO dates in edit mode so untouched dates keep their stored timestamps
  const originalDatesRef = useRef({
    startDate: { input: '', raw: null },
    endDate: { input: '', raw: null },
    registrationStartDate: { input: '', raw: null },
    registrationEndDate: { input: '', raw: null },
  });

  const [loadedDescription, setLoadedDescription] = useState(null);
  const [isLoadingExisting, setIsLoadingExisting] = useState(isEditing);
  const [loadError, setLoadError] = useState('');
  const [authState, setAuthState] = useState({ loading: true, isAdmin: false });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  // Inline hyperlink panel state (allows entering URL + display text safely without window.prompt)
  const [linkPanelOpen, setLinkPanelOpen] = useState(false);
  const [linkUrlInput, setLinkUrlInput] = useState('');
  const [linkTextInput, setLinkTextInput] = useState('');
  const [linkError, setLinkError] = useState('');
  const [hadTextSelection, setHadTextSelection] = useState(false);

  const colors = {
    teal: '#005F63',
    gold: '#E3B65B',
    bg: '#F5F5F0',
  };

  // --------------------------------------------------
  // RICH TEXT EDITOR (TipTap - matches BlogEditor patterns)
  // --------------------------------------------------

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        link: false,
      }),
      TiptapLink.configure({
        openOnClick: false,
        autolink: true,
        linkOnPaste: true,
        protocols: ['http', 'https'],
        isAllowedUri: (url) => Boolean(normalizeSafeWebUrl(url)),
        HTMLAttributes: {
          target: '_blank',
          rel: 'noopener noreferrer',
        },
      }),
      TextAlign.configure({
        types: ['heading', 'paragraph'],
      }),
    ],

    content: '',

    editorProps: {
      attributes: {
        class:
          'event-rich-content focus:outline-none min-h-[260px] max-w-none p-4',
      },
    },

    immediatelyRender: false,
  });

  // --------------------------------------------------
  // VERIFY ADMIN ACCESS ON CLIENT (server also enforces auth)
  // --------------------------------------------------

  useEffect(() => {
    let cancelled = false;

    const checkAuth = async () => {
      try {
        const response = await fetch('/api/auth/validate-token', {
          credentials: 'include',
        });
        if (!cancelled) {
          if (response.ok) {
            const data = await response.json().catch(() => null);
            setAuthState({ loading: false, isAdmin: data?.role === 'admin' });
          } else {
            setAuthState({ loading: false, isAdmin: false });
          }
        }
      } catch {
        if (!cancelled) {
          setAuthState({ loading: false, isAdmin: false });
        }
      }
    };

    checkAuth();

    return () => {
      cancelled = true;
    };
  }, []);

  // --------------------------------------------------
  // LOAD EXISTING EVENT WHEN EDITING
  // --------------------------------------------------

  useEffect(() => {
    if (!eventId) return;

    let cancelled = false;

    const loadEvent = async () => {
      try {
        setIsLoadingExisting(true);
        setLoadError('');

        const response = await fetch(`/api/competition/by-id/${eventId}`, {
          cache: 'no-store',
          credentials: 'include',
        });

        const data = await response.json().catch(() => null);

        if (!response.ok || !data?.competition) {
          throw new Error(data?.message || 'Unable to load event details.');
        }

        if (cancelled) return;

        const item = data.competition;

        const startInput = toDateInputValue(item.startDate);
        const endInput = toDateInputValue(item.endDate);
        const regStartInput = toDateInputValue(item.registrationStartDate);
        const regEndInput = toDateInputValue(item.registrationEndDate);

        originalDatesRef.current = {
          startDate: { input: startInput, raw: item.startDate || null },
          endDate: { input: endInput, raw: item.endDate || null },
          registrationStartDate: {
            input: regStartInput,
            raw: item.registrationStartDate || null,
          },
          registrationEndDate: {
            input: regEndInput,
            raw: item.registrationEndDate || null,
          },
        };

        setFormData({
          title: item.title || '',
          registrationFee:
            item.registrationFee !== undefined && item.registrationFee !== null
              ? String(item.registrationFee)
              : '0',
          startDate: startInput,
          endDate: endInput,
          registrationStartDate: regStartInput,
          registrationEndDate: regEndInput,
          status: item.status === 'inactive' ? 'inactive' : 'active',
          registrationOpen:
            typeof item.registrationOpen === 'boolean'
              ? item.registrationOpen
              : true,
        });

        setLoadedDescription(formatLegacyOrHtmlDescription(item.description || ''));
      } catch (err) {
        if (!cancelled) {
          setLoadError(err.message || 'Unable to load event details.');
        }
      } finally {
        if (!cancelled) {
          setIsLoadingExisting(false);
        }
      }
    };

    loadEvent();

    return () => {
      cancelled = true;
    };
  }, [eventId]);

  // Populate editor once both the TipTap instance and fetched event description are ready
  useEffect(() => {
    if (editor && loadedDescription !== null) {
      editor.commands.setContent(loadedDescription || '<p></p>');
    }
  }, [editor, loadedDescription]);

  // --------------------------------------------------
  // FORM INPUT HANDLER
  // --------------------------------------------------

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;

    setFormData((prev) => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value,
    }));
  };

  // --------------------------------------------------
  // HYPERLINK PANEL HANDLERS
  // --------------------------------------------------

  const openLinkPanel = () => {
    if (!editor) return;

    setLinkError('');
    const previousUrl = editor.getAttributes('link').href || '';
    const { from, to, empty } = editor.state.selection;
    const selectedText = empty
      ? ''
      : editor.state.doc.textBetween(from, to, ' ');

    setHadTextSelection(!empty);
    setLinkUrlInput(previousUrl);
    setLinkTextInput(selectedText);
    setLinkPanelOpen(true);
  };

  const closeLinkPanel = () => {
    setLinkPanelOpen(false);
    setLinkUrlInput('');
    setLinkTextInput('');
    setLinkError('');
    setHadTextSelection(false);
  };

  const handleApplyLink = () => {
    if (!editor) return;

    const rawUrl = linkUrlInput.trim();
    if (!rawUrl) {
      editor.chain().focus().extendMarkRange('link').unsetLink().run();
      closeLinkPanel();
      return;
    }

    const safeUrl = normalizeSafeWebUrl(rawUrl);
    if (!safeUrl) {
      setLinkError(
        'Please enter a valid http:// or https:// URL (e.g. https://meet.google.com/... or https://forms.office.com/...). Unsafe protocols like javascript: are not allowed.'
      );
      return;
    }

    const displayLabel = linkTextInput.trim();

    if (hadTextSelection && !displayLabel) {
      // Keep selected text and apply link
      editor
        .chain()
        .focus()
        .extendMarkRange('link')
        .setLink({
          href: safeUrl,
          target: '_blank',
          rel: 'noopener noreferrer',
        })
        .run();
    } else if (hadTextSelection && displayLabel) {
      // Replace selection with updated label and link
      editor
        .chain()
        .focus()
        .extendMarkRange('link')
        .insertContent({
          type: 'text',
          text: displayLabel,
          marks: [
            {
              type: 'link',
              attrs: {
                href: safeUrl,
                target: '_blank',
                rel: 'noopener noreferrer',
              },
            },
          ],
        })
        .run();
    } else if (editor.isActive('link') && !displayLabel) {
      editor
        .chain()
        .focus()
        .extendMarkRange('link')
        .setLink({
          href: safeUrl,
          target: '_blank',
          rel: 'noopener noreferrer',
        })
        .run();
    } else {
      const textToInsert = displayLabel || safeUrl;
      editor
        .chain()
        .focus()
        .insertContent({
          type: 'text',
          text: textToInsert,
          marks: [
            {
              type: 'link',
              attrs: {
                href: safeUrl,
                target: '_blank',
                rel: 'noopener noreferrer',
              },
            },
          ],
        })
        .run();
    }

    closeLinkPanel();
  };

  // --------------------------------------------------
  // RESOLVE DATE VALUE (preserve untouched timestamps when editing)
  // --------------------------------------------------

  const resolveDatePayloadValue = (fieldName) => {
    const currentInput = formData[fieldName];
    if (!currentInput) {
      return isEditing ? null : undefined;
    }

    if (
      isEditing &&
      originalDatesRef.current[fieldName]?.input === currentInput &&
      originalDatesRef.current[fieldName]?.raw
    ) {
      return originalDatesRef.current[fieldName].raw;
    }

    return currentInput;
  };

  // --------------------------------------------------
  // CREATE OR UPDATE EVENT
  // --------------------------------------------------

  const handleSubmit = async (e) => {
    if (e) e.preventDefault();
    setFormError('');

    if (!formData.title.trim() || !formData.startDate || !formData.endDate) {
      setFormError(
        'Please fill in the required fields: event title, start date, and end date.'
      );
      return;
    }

    if (!editor) return;

    const sanitizedHtml = sanitizeEventHtml(editor.getHTML());
    if (!extractPlainText(sanitizedHtml)) {
      setFormError('Please enter an event description.');
      return;
    }

    if (new Date(formData.endDate) < new Date(formData.startDate)) {
      setFormError('Event end date cannot be earlier than its start date.');
      return;
    }

    if (
      formData.registrationStartDate &&
      formData.registrationEndDate &&
      new Date(formData.registrationEndDate) <
        new Date(formData.registrationStartDate)
    ) {
      setFormError(
        'Registration end date cannot be earlier than its start date.'
      );
      return;
    }

    if (
      formData.registrationFee !== '' &&
      (!Number.isFinite(Number(formData.registrationFee)) ||
        Number(formData.registrationFee) < 0)
    ) {
      setFormError('Registration fee must be a valid non-negative amount.');
      return;
    }

    const payload = {
      title: formData.title.trim(),
      description: sanitizedHtml,
      registrationFee:
        formData.registrationFee !== '' ? Number(formData.registrationFee) : 0,
      startDate: resolveDatePayloadValue('startDate'),
      endDate: resolveDatePayloadValue('endDate'),
      registrationStartDate: resolveDatePayloadValue('registrationStartDate'),
      registrationEndDate: resolveDatePayloadValue('registrationEndDate'),
    };

    if (isEditing) {
      payload.status = formData.status;
      payload.registrationOpen = formData.registrationOpen;
    }

    setIsSubmitting(true);

    try {
      const endpoint = isEditing
        ? `/api/competition/by-id/${eventId}`
        : '/api/competition';
      const method = isEditing ? 'PUT' : 'POST';

      const res = await fetch(endpoint, {
        method,
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => null);

      if (!res.ok) {
        setFormError(
          data?.message ||
            (isEditing ? 'Failed to update event.' : 'Failed to create event.')
        );
        return;
      }

      alert(
        data?.message ||
          (isEditing
            ? 'Event updated successfully!'
            : 'Event created successfully!')
      );

      const savedId = data?.competition?._id || eventId;

      if (savedId) {
        router.push(`/events/by-id/${savedId}`);
      } else {
        router.push('/events');
      }
    } catch (error) {
      console.error('Error saving event:', error);
      setFormError('Server error while saving event.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // --------------------------------------------------
  // ACCESS / LOADING STATES
  // --------------------------------------------------

  if (authState.loading || isLoadingExisting) {
    return (
      <div
        className="grow w-full py-12 px-4 md:px-8 flex items-center justify-center min-h-[50vh]"
        style={{ backgroundColor: colors.bg }}
      >
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-[#005F63] mx-auto mb-4" />
          <p className="text-gray-600">
            {isEditing ? 'Loading event...' : 'Preparing Events editor...'}
          </p>
        </div>
      </div>
    );
  }

  if (!authState.isAdmin) {
    return (
      <div
        className="grow w-full py-12 px-4 md:px-8 flex items-center justify-center min-h-[50vh]"
        style={{ backgroundColor: colors.bg }}
      >
        <div className="max-w-md w-full bg-white rounded-xl shadow-md p-8 text-center border border-gray-100">
          <h2 className="text-2xl font-bold font-serif text-[#002B36] mb-3">
            Admin Access Required
          </h2>
          <p className="text-gray-600 text-sm mb-6">
            Only administrators can {isEditing ? 'edit' : 'add'} events.
          </p>
          <div className="flex justify-center gap-3">
            <Link
              href="/events"
              className="px-5 py-2 rounded-md font-semibold text-[#005F63] bg-gray-100 hover:bg-gray-200 transition-colors"
            >
              Back to Events
            </Link>
            <Link
              href="/auth/login"
              className="px-5 py-2 rounded-md font-semibold text-white bg-[#005F63] hover:bg-[#004a4d] transition-colors"
            >
              Log In
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div
        className="grow w-full py-12 px-4 md:px-8 flex items-center justify-center min-h-[50vh]"
        style={{ backgroundColor: colors.bg }}
      >
        <div className="max-w-md w-full bg-white rounded-xl shadow-md p-8 text-center border border-gray-100">
          <p className="text-red-600 mb-4">{loadError}</p>
          <Link
            href="/events"
            className="inline-flex items-center text-[#005F63] font-semibold hover:underline"
          >
            <ArrowLeft size={18} className="mr-2" />
            Back to Events
          </Link>
        </div>
      </div>
    );
  }

  // --------------------------------------------------
  // INTERFACE
  // --------------------------------------------------

  return (
    <div
      className="grow w-full py-12 px-4 md:px-8"
      style={{ backgroundColor: colors.bg }}
    >
      <div className="max-w-4xl mx-auto">
        <Link
          href={isEditing ? `/events/by-id/${eventId}` : '/events'}
          className="inline-flex items-center text-gray-500 hover:text-[#005F63] mb-6 transition-colors text-sm font-medium"
        >
          <ArrowLeft size={18} className="mr-2" />
          {isEditing ? 'Back to Event' : 'Back to Events'}
        </Link>

        <div className="bg-white rounded-xl shadow-lg overflow-hidden">
          {/* HEADER */}

          <div className="px-8 py-6 border-b border-gray-100 flex justify-between items-center">
            <div>
              <div className="flex items-center gap-2">
                <Calendar className="text-[#005F63]" size={24} />

                <h1 className="text-2xl font-bold font-serif text-[#002B36]">
                  {isEditing ? 'Edit Event' : 'Add Event'}
                </h1>
              </div>

              <p className="text-sm text-gray-500 mt-2">
                {isEditing
                  ? 'Update event details, rich-text formatting, dates, and external links.'
                  : 'Create and publish legal events, workshops, webinars, conferences, and moot courts.'}
              </p>
            </div>

            <div className="hidden sm:block">
              <Image
                src="/logo.png"
                alt="JuriLingo Logo"
                width={80}
                height={80}
                priority
              />
            </div>
          </div>

          {/* FORM */}

          <form onSubmit={handleSubmit} className="p-8 space-y-7">
            {formError && (
              <div className="p-4 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">
                {formError}
              </div>
            )}

            {/* EVENT TITLE */}

            <div>
              <label
                htmlFor="event-title"
                className="block text-sm font-bold text-gray-700 mb-2"
              >
                Event Title <span className="text-red-500">*</span>
              </label>

              <input
                id="event-title"
                type="text"
                name="title"
                placeholder="E.g., 5th International Humanitarian Law Moot"
                value={formData.title}
                onChange={handleChange}
                required
                className="w-full text-xl font-medium text-gray-800 placeholder-gray-300 border border-gray-300 rounded-md px-4 py-3 focus:border-[#E3B65B] focus:ring-1 focus:ring-[#E3B65B] focus:outline-none transition-all"
              />
            </div>

            {/* EVENT DESCRIPTION (RICH TEXT EDITOR) */}

            <div>
              <label className="block text-sm font-bold text-gray-700 mb-2">
                Event Description, Rules &amp; External Links{' '}
                <span className="text-red-500">*</span>
              </label>

              <div className="border border-gray-300 rounded-lg overflow-hidden">
                {/* RICH TEXT TOOLBAR */}

                <div className="flex flex-wrap items-center gap-1 border-b border-gray-200 p-2 bg-gray-50">
                  <ToolbarButton
                    onClick={() => editor?.chain().focus().toggleBold().run()}
                    isActive={editor?.isActive('bold')}
                    icon={Bold}
                    label="Bold"
                    disabled={!editor}
                  />

                  <ToolbarButton
                    onClick={() => editor?.chain().focus().toggleItalic().run()}
                    isActive={editor?.isActive('italic')}
                    icon={Italic}
                    label="Italic"
                    disabled={!editor}
                  />

                  <ToolbarButton
                    onClick={() =>
                      editor?.chain().focus().toggleUnderline().run()
                    }
                    isActive={editor?.isActive('underline')}
                    icon={UnderlineIcon}
                    label="Underline"
                    disabled={!editor}
                  />

                  <div className="w-px h-6 bg-gray-300 mx-1" />

                  <ToolbarButton
                    onClick={() => editor?.chain().focus().setParagraph().run()}
                    isActive={editor?.isActive('paragraph')}
                    icon={Pilcrow}
                    label="Paragraph"
                    disabled={!editor}
                  />

                  <ToolbarButton
                    onClick={() =>
                      editor?.chain().focus().toggleHeading({ level: 2 }).run()
                    }
                    isActive={editor?.isActive('heading', { level: 2 })}
                    icon={Heading2}
                    label="Heading 2"
                    disabled={!editor}
                  />

                  <ToolbarButton
                    onClick={() =>
                      editor?.chain().focus().toggleHeading({ level: 3 }).run()
                    }
                    isActive={editor?.isActive('heading', { level: 3 })}
                    icon={Heading3}
                    label="Heading 3"
                    disabled={!editor}
                  />

                  <ToolbarButton
                    onClick={() =>
                      editor?.chain().focus().toggleBulletList().run()
                    }
                    isActive={editor?.isActive('bulletList')}
                    icon={List}
                    label="Bullet List"
                    disabled={!editor}
                  />

                  <ToolbarButton
                    onClick={() =>
                      editor?.chain().focus().toggleOrderedList().run()
                    }
                    isActive={editor?.isActive('orderedList')}
                    icon={ListOrdered}
                    label="Numbered List"
                    disabled={!editor}
                  />

                  <ToolbarButton
                    onClick={() =>
                      editor?.chain().focus().toggleBlockquote().run()
                    }
                    isActive={editor?.isActive('blockquote')}
                    icon={Quote}
                    label="Blockquote"
                    disabled={!editor}
                  />

                  <div className="w-px h-6 bg-gray-300 mx-1" />

                  <ToolbarButton
                    onClick={() =>
                      editor?.chain().focus().setTextAlign('left').run()
                    }
                    isActive={editor?.isActive({ textAlign: 'left' })}
                    icon={AlignLeft}
                    label="Align Left"
                    disabled={!editor}
                  />

                  <ToolbarButton
                    onClick={() =>
                      editor?.chain().focus().setTextAlign('center').run()
                    }
                    isActive={editor?.isActive({ textAlign: 'center' })}
                    icon={AlignCenter}
                    label="Align Center"
                    disabled={!editor}
                  />

                  <ToolbarButton
                    onClick={() =>
                      editor?.chain().focus().setTextAlign('right').run()
                    }
                    isActive={editor?.isActive({ textAlign: 'right' })}
                    icon={AlignRight}
                    label="Align Right"
                    disabled={!editor}
                  />

                  <ToolbarButton
                    onClick={() =>
                      editor?.chain().focus().setTextAlign('justify').run()
                    }
                    isActive={editor?.isActive({ textAlign: 'justify' })}
                    icon={AlignJustify}
                    label="Justify"
                    disabled={!editor}
                  />

                  <div className="w-px h-6 bg-gray-300 mx-1" />

                  <ToolbarButton
                    onClick={openLinkPanel}
                    isActive={editor?.isActive('link') || linkPanelOpen}
                    icon={Link2}
                    label="Insert or edit hyperlink"
                    disabled={!editor}
                  />

                  <ToolbarButton
                    onClick={() =>
                      editor
                        ?.chain()
                        .focus()
                        .extendMarkRange('link')
                        .unsetLink()
                        .run()
                    }
                    icon={Unlink}
                    label="Remove hyperlink"
                    disabled={!editor || !editor.isActive('link')}
                  />

                  <div className="w-px h-6 bg-gray-300 mx-1" />

                  <ToolbarButton
                    onClick={() => editor?.chain().focus().undo().run()}
                    icon={Undo}
                    label="Undo"
                    disabled={!editor || !editor.can().undo()}
                  />

                  <ToolbarButton
                    onClick={() => editor?.chain().focus().redo().run()}
                    icon={Redo}
                    label="Redo"
                    disabled={!editor || !editor.can().redo()}
                  />
                </div>

                {/* INLINE HYPERLINK INSERTION PANEL */}

                {linkPanelOpen && (
                  <div className="p-4 bg-[#F5F5F0] border-b border-gray-200 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-sm font-bold text-[#002B36]">
                        <ExternalLink size={16} className="text-[#005F63]" />
                        <span>Insert Hyperlink</span>
                      </div>
                      <button
                        type="button"
                        onClick={closeLinkPanel}
                        aria-label="Close link panel"
                        className="text-gray-500 hover:text-gray-700"
                      >
                        <X size={16} />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div>
                        <label
                          htmlFor="event-link-text"
                          className="block text-xs font-semibold text-gray-700 mb-1"
                        >
                          Display Text
                        </label>
                        <input
                          id="event-link-text"
                          type="text"
                          placeholder="E.g., Join Google Meet / Register via Microsoft Forms"
                          value={linkTextInput}
                          onChange={(e) => setLinkTextInput(e.target.value)}
                          className="w-full px-3 py-2 text-sm bg-white border border-gray-300 rounded-md focus:border-[#005F63] focus:outline-none"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="event-link-url"
                          className="block text-xs font-semibold text-gray-700 mb-1"
                        >
                          Link URL (https:// or http://)
                        </label>
                        <input
                          id="event-link-url"
                          type="text"
                          placeholder="https://meet.google.com/... or https://forms.office.com/..."
                          value={linkUrlInput}
                          onChange={(e) => {
                            setLinkUrlInput(e.target.value);
                            if (linkError) setLinkError('');
                          }}
                          className="w-full px-3 py-2 text-sm bg-white border border-gray-300 rounded-md focus:border-[#005F63] focus:outline-none"
                        />
                      </div>
                    </div>

                    {linkError && (
                      <p className="text-xs text-red-600 font-medium">
                        {linkError}
                      </p>
                    )}

                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={closeLinkPanel}
                        className="px-3 py-1.5 text-xs font-semibold text-gray-600 bg-white border border-gray-300 rounded-md hover:bg-gray-100"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={handleApplyLink}
                        className="px-4 py-1.5 text-xs font-semibold text-white bg-[#005F63] rounded-md hover:bg-[#004a4d]"
                      >
                        Apply Link
                      </button>
                    </div>
                  </div>
                )}

                {/* EDITOR CONTENT */}

                <div className="min-h-[260px] bg-white">
                  {editor && <EditorContent editor={editor} />}
                </div>
              </div>

              <p className="text-xs text-gray-500 mt-2">
                Use the toolbar to format text and insert external links (Google
                Meet, Microsoft Forms, Google Forms, registration pages, or
                event resources). Links open safely in a new tab.
              </p>
            </div>

            {/* REGISTRATION FEE */}

            <div>
              <label
                htmlFor="event-registrationFee"
                className="block text-sm font-bold text-gray-700 mb-2"
              >
                Registration Fee (INR)
              </label>

              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-gray-500 text-sm">
                  INR
                </div>

                <input
                  id="event-registrationFee"
                  type="number"
                  name="registrationFee"
                  min="0"
                  placeholder="0"
                  value={formData.registrationFee}
                  onChange={handleChange}
                  className="w-full pl-12 pr-4 py-3 border border-gray-300 rounded-md text-gray-800 focus:border-[#E3B65B] focus:ring-1 focus:ring-[#E3B65B] focus:outline-none transition-all"
                />
              </div>
            </div>

            {/* REGISTRATION PERIOD (DATE ONLY) */}

            <div>
              <h2 className="text-lg font-bold font-serif text-[#005F63] mb-4">
                Registration Period
              </h2>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <DateField
                  label="Registration Start Date"
                  name="registrationStartDate"
                  value={formData.registrationStartDate}
                  onChange={handleChange}
                />

                <DateField
                  label="Registration End Date"
                  name="registrationEndDate"
                  value={formData.registrationEndDate}
                  onChange={handleChange}
                />
              </div>
            </div>

            {/* EVENT PERIOD (DATE ONLY) */}

            <div>
              <h2 className="text-lg font-bold font-serif text-[#005F63] mb-4">
                Event Dates
              </h2>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <DateField
                  label="Event Start Date"
                  name="startDate"
                  value={formData.startDate}
                  onChange={handleChange}
                  required
                />

                <DateField
                  label="Event End Date"
                  name="endDate"
                  value={formData.endDate}
                  onChange={handleChange}
                  required
                />
              </div>
            </div>

            {/* EVENT STATUS & REGISTRATION CONTROLS (EDIT MODE) */}

            {isEditing && (
              <div className="pt-2 border-t border-gray-100">
                <h2 className="text-lg font-bold font-serif text-[#005F63] mb-4">
                  Event Settings
                </h2>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
                  <div>
                    <label
                      htmlFor="event-status"
                      className="block text-sm font-bold text-gray-700 mb-2"
                    >
                      Event Status
                    </label>
                    <select
                      id="event-status"
                      name="status"
                      value={formData.status}
                      onChange={handleChange}
                      className="w-full px-4 py-3 border border-gray-300 rounded-md text-gray-800 bg-white focus:border-[#E3B65B] focus:ring-1 focus:ring-[#E3B65B] focus:outline-none"
                    >
                      <option value="active">Active</option>
                      <option value="inactive">Inactive</option>
                    </select>
                  </div>

                  <div className="pt-5">
                    <label className="inline-flex items-center gap-3 cursor-pointer">
                      <input
                        type="checkbox"
                        name="registrationOpen"
                        checked={formData.registrationOpen}
                        onChange={handleChange}
                        className="w-5 h-5 rounded border-gray-300 text-[#005F63] focus:ring-[#005F63]"
                      />
                      <span className="text-sm font-bold text-gray-700">
                        Registration Open
                      </span>
                    </label>
                  </div>
                </div>
              </div>
            )}

            {/* ACTIONS */}

            <div className="flex justify-end gap-4 pt-6 border-t border-gray-100">
              <Link
                href={isEditing ? `/events/by-id/${eventId}` : '/events'}
                className="px-6 py-2 rounded-md font-medium text-gray-600 hover:bg-gray-100 transition-colors"
              >
                Cancel
              </Link>

              <button
                type="submit"
                className="px-8 py-2 rounded-md font-bold text-[#005F63] shadow-sm hover:shadow-md transform hover:-translate-y-0.5 transition-all flex items-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed"
                style={{ backgroundColor: colors.gold }}
                disabled={isSubmitting || !editor}
              >
                <Save size={18} />

                {isSubmitting
                  ? isEditing
                    ? 'Saving...'
                    : 'Creating...'
                  : isEditing
                  ? 'Save Changes'
                  : 'Create Event'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};

export default CompetitionEditor;
