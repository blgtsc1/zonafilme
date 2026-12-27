'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Loader2,
  MessageCircle,
  Reply,
  Send,
  ThumbsDown,
  ThumbsUp,
  X,
} from 'lucide-react';
import type { PublicComment, ReactionType } from '@/lib/communityTypes';
import {
  formatDateRo,
  getSavedCommenter,
  getVisitorId,
  saveCommenter,
} from '@/lib/userLibrary';

interface CommentsSectionProps {
  movieSlug: string;
  movieTitle: string;
}

export function CommentsSection({ movieSlug, movieTitle }: CommentsSectionProps) {
  const [comments, setComments] = useState<PublicComment[]>([]);
  const [loading, setLoading] = useState(true);
  const [sort, setSort] = useState<'top' | 'newest'>('newest');

  // Main form state
  const [author, setAuthor] = useState('');
  const [email, setEmail] = useState('');
  const [content, setContent] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  // Inline reply state
  const [replyToId, setReplyToId] = useState<string | null>(null);
  const [replyAuthor, setReplyAuthor] = useState('');
  const [replyContent, setReplyContent] = useState('');
  const [replySubmitting, setReplySubmitting] = useState(false);
  const [replyError, setReplyError] = useState<string | null>(null);
  const [votingId, setVotingId] = useState<string | null>(null);

  useEffect(() => {
    const saved = getSavedCommenter();
    const id = window.requestAnimationFrame(() => {
      if (saved.author) {
        setAuthor(saved.author);
        setReplyAuthor(saved.author);
      }
      if (saved.email) {
        setEmail(saved.email);
      }
    });
    return () => window.cancelAnimationFrame(id);
  }, []);

  const fetchComments = useCallback(
    async (sortMode: 'top' | 'newest') => {
      const visitorId = getVisitorId();
      try {
        const res = await fetch(
          `/api/comments?slug=${encodeURIComponent(movieSlug)}&sort=${sortMode}&visitorId=${encodeURIComponent(visitorId)}`,
          { cache: 'no-store' }
        );
        if (!res.ok) return;
        const data = (await res.json()) as { comments?: PublicComment[] };
        if (Array.isArray(data.comments)) {
          setComments(data.comments);
        }
      } catch {
        // non-fatal
      } finally {
        setLoading(false);
      }
    },
    [movieSlug]
  );

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      if (active) void fetchComments(sort);
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [fetchComments, sort]);

  const handleCreateComment = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);

    if (author.trim().length < 2) {
      setFormError('Introdu numele tău (minim 2 caractere).');
      return;
    }
    if (content.trim().length < 2) {
      setFormError('Scrie un comentariu înainte de a trimite.');
      return;
    }

    setSubmitting(true);
    try {
      const visitorId = getVisitorId();
      const res = await fetch('/api/comments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create',
          slug: movieSlug,
          movieTitle,
          author: author.trim(),
          email: email.trim(),
          content: content.trim(),
          visitorId,
          website: honeypot,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        comment?: PublicComment;
        error?: string;
      };

      if (!res.ok || !data.comment) {
        setFormError(data.error || 'Nu s-a putut trimite comentariul.');
        return;
      }

      saveCommenter(author.trim(), email.trim());
      setReplyAuthor(author.trim());
      setContent('');
      setComments((prev) => [data.comment!, ...prev]);
      setFormSuccess('Comentariul tău a fost publicat!');
      setTimeout(() => setFormSuccess(null), 3500);
    } catch {
      setFormError('Eroare de conexiune. Încearcă din nou.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateReply = async (e: React.FormEvent, parentId: string) => {
    e.preventDefault();
    setReplyError(null);

    const activeAuthor = (replyAuthor || author).trim();
    if (activeAuthor.length < 2) {
      setReplyError('Introdu un nume (minim 2 caractere).');
      return;
    }
    if (replyContent.trim().length < 2) {
      setReplyError('Scrie răspunsul înainte de a trimite.');
      return;
    }

    setReplySubmitting(true);
    try {
      const visitorId = getVisitorId();
      const res = await fetch('/api/comments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create',
          slug: movieSlug,
          movieTitle,
          parentId,
          author: activeAuthor,
          email: email.trim(),
          content: replyContent.trim(),
          visitorId,
          website: honeypot,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        comment?: PublicComment;
        error?: string;
      };
      if (!res.ok || !data.comment) {
        setReplyError(data.error || 'Nu s-a putut trimite răspunsul.');
        return;
      }

      saveCommenter(activeAuthor, email.trim());
      setAuthor(activeAuthor);
      setReplyContent('');
      setReplyToId(null);
      setComments((prev) => [...prev, data.comment!]);
    } catch {
      setReplyError('Eroare de conexiune. Încearcă din nou.');
    } finally {
      setReplySubmitting(false);
    }
  };

  const handleVote = async (commentId: string, vote: ReactionType) => {
    if (votingId === commentId) return;
    setVotingId(commentId);
    try {
      const visitorId = getVisitorId();
      const res = await fetch('/api/comments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'vote',
          commentId,
          vote,
          visitorId,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; comment?: PublicComment };
      if (res.ok && data.comment) {
        setComments((prev) =>
          prev.map((item) => (item.id === commentId ? data.comment! : item))
        );
      }
    } catch {
      // ignore
    } finally {
      setVotingId(null);
    }
  };

  const { rootComments, repliesByParent } = useMemo(() => {
    const roots: PublicComment[] = [];
    const byParent = new Map<string, PublicComment[]>();
    const existingIds = new Set(comments.map((c) => c.id));

    for (const c of comments) {
      if (c.parentId && existingIds.has(c.parentId)) {
        const list = byParent.get(c.parentId) || [];
        list.push(c);
        byParent.set(c.parentId, list);
      } else {
        roots.push(c);
      }
    }

    for (const list of byParent.values()) {
      list.sort((a, b) => a.createdAt - b.createdAt);
    }

    return { rootComments: roots, repliesByParent: byParent };
  }, [comments]);

  const renderCommentRow = (comment: PublicComment, isReply = false) => {
    const replies = isReply ? [] : repliesByParent.get(comment.id) || [];
    const isReplyingHere = replyToId === comment.id;

    return (
      <div
        key={comment.id}
        className={
          isReply
            ? 'pl-4 sm:pl-5 border-l-2 border-[var(--zf-border-strong)] pt-3.5'
            : 'py-4 border-b border-[var(--zf-border)] last:border-b-0'
        }
      >
        <div className="flex items-start gap-3">
          {/* Colorful emoji avatar */}
          <div
            aria-hidden="true"
            className={`w-9 h-9 rounded-full border flex items-center justify-center text-base shrink-0 select-none ${comment.avatarBg}`}
          >
            {comment.avatarEmoji}
          </div>

          <div className="flex-1 min-w-0 space-y-2">
            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
              <span className="text-sm font-bold text-[var(--zf-text)]">{comment.author}</span>
              <time
                dateTime={new Date(comment.createdAt).toISOString()}
                className="text-xs text-[var(--zf-muted)]"
              >
                {formatDateRo(comment.createdAt)}
              </time>
            </div>

            <p className="text-sm text-[var(--zf-text-soft)] leading-relaxed whitespace-pre-line break-words">
              {comment.content}
            </p>

            {/* Vote pills & Reply link */}
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <button
                type="button"
                onClick={() => handleVote(comment.id, 'like')}
                disabled={votingId === comment.id}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border transition-colors cursor-pointer ${
                  comment.userVote === 'like'
                    ? 'bg-[#f5b800]/15 border-[#f5b800]/50 text-[#f5b800]'
                    : 'bg-[var(--zf-surface-2)] border-[var(--zf-border)] text-[var(--zf-muted)] hover:text-[var(--zf-text)]'
                }`}
              >
                <ThumbsUp className="w-3.5 h-3.5" />
                <span>Îmi place</span>
                {comment.likes > 0 && (
                  <span className="font-mono tabular-nums">{comment.likes}</span>
                )}
              </button>

              <button
                type="button"
                onClick={() => handleVote(comment.id, 'dislike')}
                disabled={votingId === comment.id}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border transition-colors cursor-pointer ${
                  comment.userVote === 'dislike'
                    ? 'bg-rose-500/15 border-rose-500/50 text-rose-400'
                    : 'bg-[var(--zf-surface-2)] border-[var(--zf-border)] text-[var(--zf-muted)] hover:text-[var(--zf-text)]'
                }`}
              >
                <ThumbsDown className="w-3.5 h-3.5" />
                <span>Nu-mi place</span>
                {comment.dislikes > 0 && (
                  <span className="font-mono tabular-nums">{comment.dislikes}</span>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  setReplyError(null);
                  setReplyToId((prev) => (prev === comment.id ? null : comment.id));
                }}
                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold text-[#f5b800] hover:underline cursor-pointer"
              >
                <Reply className="w-3.5 h-3.5" />
                Răspunde
              </button>
            </div>

            {/* Inline Reply Form */}
            {isReplyingHere && (
              <form
                onSubmit={(e) => handleCreateReply(e, comment.parentId || comment.id)}
                className="mt-3 p-3.5 rounded-xl bg-[var(--zf-surface-2)] border border-[var(--zf-border)] space-y-2.5"
              >
                <div className="flex items-center justify-between text-xs text-[var(--zf-muted)]">
                  <span>
                    Răspunzi lui <strong className="text-[var(--zf-text)]">{comment.author}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => setReplyToId(null)}
                    aria-label="Închide răspunsul"
                    className="p-0.5 hover:text-[var(--zf-text)] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <input
                  type="text"
                  value={replyAuthor}
                  onChange={(e) => setReplyAuthor(e.target.value)}
                  placeholder="Numele tău *"
                  maxLength={50}
                  className="w-full sm:w-64 h-9 px-3 rounded-lg bg-[var(--zf-surface)] border border-[var(--zf-border)] text-xs text-[var(--zf-text)] placeholder:text-[var(--zf-muted)] focus:outline-none focus:border-[#f5b800]"
                />

                <textarea
                  value={replyContent}
                  onChange={(e) => setReplyContent(e.target.value)}
                  rows={2}
                  maxLength={1500}
                  placeholder="Scrie răspunsul tău..."
                  className="w-full p-3 rounded-lg bg-[var(--zf-surface)] border border-[var(--zf-border)] text-sm text-[var(--zf-text)] placeholder:text-[var(--zf-muted)] focus:outline-none focus:border-[#f5b800] resize-y"
                />

                {replyError && <p className="text-xs text-rose-400">{replyError}</p>}

                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setReplyToId(null)}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium text-[var(--zf-muted)] hover:text-[var(--zf-text)] cursor-pointer"
                  >
                    Anulează
                  </button>
                  <button
                    type="submit"
                    disabled={replySubmitting}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#f5b800] hover:bg-[#ffca28] text-[#111318] text-xs font-bold transition-colors disabled:opacity-60 cursor-pointer"
                  >
                    {replySubmitting ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Send className="w-3.5 h-3.5" />
                    )}
                    Trimite răspunsul
                  </button>
                </div>
              </form>
            )}

            {/* Nested Replies */}
            {replies.length > 0 && (
              <div className="mt-2 space-y-1">
                {replies.map((reply) => renderCommentRow(reply, true))}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <section
      id="comentarii"
      aria-label="Comentarii film"
      className="space-y-5 pt-2"
    >
      {/* Header + Segmented Sort Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <MessageCircle className="w-5 h-5 text-[#f5b800]" />
          <h2 className="font-display text-lg sm:text-xl font-bold text-[var(--zf-text)]">
            Comentarii ({comments.length})
          </h2>
        </div>

        <div
          role="tablist"
          aria-label="Ordonează comentariile"
          className="inline-flex items-center p-1 rounded-xl bg-[var(--zf-surface)] border border-[var(--zf-border)]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={sort === 'newest'}
            onClick={() => setSort('newest')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              sort === 'newest'
                ? 'bg-[#f5b800] text-[#111318]'
                : 'text-[var(--zf-muted)] hover:text-[var(--zf-text)]'
            }`}
          >
            Cele mai noi
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={sort === 'top'}
            onClick={() => setSort('top')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              sort === 'top'
                ? 'bg-[#f5b800] text-[#111318]'
                : 'text-[var(--zf-muted)] hover:text-[var(--zf-text)]'
            }`}
          >
            Apreciate
          </button>
        </div>
      </div>

      {/* Guest Comment Form Card */}
      <form
        onSubmit={handleCreateComment}
        className="rounded-2xl bg-[var(--zf-surface)] border border-[var(--zf-border)] p-4 sm:p-5 space-y-3.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[var(--zf-text)]">
            Spune-ți părerea despre film
          </h3>
          <span className="text-[11px] text-[var(--zf-muted)]">
            Fără cont obligatoriu · Emailul rămâne confidențial
          </span>
        </div>

        {/* Hidden anti-bot honeypot */}
        <input
          type="text"
          name="website"
          value={honeypot}
          onChange={(e) => setHoneypot(e.target.value)}
          tabIndex={-1}
          autoComplete="off"
          aria-hidden="true"
          className="hidden"
        />

        <textarea
          name="comment"
          value={content}
          onChange={(e) => setContent(e.target.value)}
          rows={3}
          maxLength={1500}
          placeholder="Scrie comentariul tău despre film, subtitrare sau impresii..."
          className="w-full p-3.5 rounded-xl bg-[var(--zf-surface-2)] border border-[var(--zf-border)] text-sm text-[var(--zf-text)] placeholder:text-[var(--zf-muted)] focus:outline-none focus:border-[#f5b800] resize-y"
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input
            type="text"
            name="author"
            value={author}
            onChange={(e) => setAuthor(e.target.value)}
            placeholder="Nume *"
            maxLength={50}
            required
            className="h-10 px-3.5 rounded-xl bg-[var(--zf-surface-2)] border border-[var(--zf-border)] text-sm text-[var(--zf-text)] placeholder:text-[var(--zf-muted)] focus:outline-none focus:border-[#f5b800]"
          />
          <input
            type="email"
            name="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Email (opțional, nu va fi publicat)"
            maxLength={120}
            className="h-10 px-3.5 rounded-xl bg-[var(--zf-surface-2)] border border-[var(--zf-border)] text-sm text-[var(--zf-text)] placeholder:text-[var(--zf-muted)] focus:outline-none focus:border-[#f5b800]"
          />
        </div>

        {formError && (
          <p className="text-xs text-rose-400 font-medium">{formError}</p>
        )}
        {formSuccess && (
          <p className="text-xs text-emerald-400 font-medium">{formSuccess}</p>
        )}

        <div className="flex items-center justify-end">
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#f5b800] hover:bg-[#ffca28] text-[#111318] text-sm font-bold transition-colors disabled:opacity-60 cursor-pointer"
          >
            {submitting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Send className="w-4 h-4" />
            )}
            Adaugă comentariu
          </button>
        </div>
      </form>

      {/* Comments List */}
      <div className="rounded-2xl bg-[var(--zf-surface)] border border-[var(--zf-border)] px-4 sm:px-5">
        {loading ? (
          <div className="py-10 flex items-center justify-center gap-2 text-sm text-[var(--zf-muted)]">
            <Loader2 className="w-4 h-4 animate-spin text-[#f5b800]" />
            <span>Se încarcă comentariile...</span>
          </div>
        ) : rootComments.length === 0 ? (
          <div className="py-10 text-center space-y-1.5">
            <p className="text-sm font-semibold text-[var(--zf-text)]">
              Nu există încă comentarii pentru acest film
            </p>
            <p className="text-xs text-[var(--zf-muted)]">
              Fii primul care își spune părerea folosind formularul de mai sus!
            </p>
          </div>
        ) : (
          <div>{rootComments.map((comment) => renderCommentRow(comment, false))}</div>
        )}
      </div>
    </section>
  );
}
