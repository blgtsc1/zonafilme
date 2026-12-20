'use client';

import React, { useMemo, useState } from 'react';
import { Loader2, Plus, Tag, Tags, Trash2 } from 'lucide-react';
import { MOVIE_GENRES, type Movie } from '@/lib/movieTypes';

interface AdminCategoriesPanelProps {
  movies: Movie[];
  customCategories: string[];
  onAddCategory: (name: string) => Promise<string | null>;
  onDeleteCategory: (name: string) => Promise<boolean>;
}

function normKey(value: string): string {
  return value
    .replace(/[ăâĂÂ]/g, 'a')
    .replace(/[îÎ]/g, 'i')
    .replace(/[șşȘŞ]/g, 's')
    .replace(/[țţȚŢ]/g, 't')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function AdminCategoriesPanel({
  movies,
  customCategories,
  onAddCategory,
  onDeleteCategory,
}: AdminCategoriesPanelProps) {
  const [newName, setNewName] = useState('');
  const [adding, setAdding] = useState(false);
  const [deletingName, setDeletingName] = useState<string | null>(null);

  const countByNorm = useMemo(() => {
    const map = new Map<string, number>();
    for (const movie of movies) {
      const seenInMovie = new Set<string>();
      for (const g of movie.genres) {
        const key = normKey(g);
        if (key && !seenInMovie.has(key)) {
          seenInMovie.add(key);
          map.set(key, (map.get(key) || 0) + 1);
        }
      }
    }
    return map;
  }, [movies]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newName.trim();
    if (!clean) return;
    setAdding(true);
    try {
      const created = await onAddCategory(clean);
      if (created) setNewName('');
    } finally {
      setAdding(false);
    }
  };

  const handleDelete = async (name: string) => {
    setDeletingName(name);
    try {
      await onDeleteCategory(name);
    } finally {
      setDeletingName(null);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="border-b border-white/[0.08] pb-5">
        <h2 className="font-display text-xl font-semibold text-zinc-100 flex items-center gap-2.5">
          <Tags className="w-5 h-5 text-rose-500" />
          Categorii & Genuri
        </h2>
        <p className="mt-1 text-sm text-zinc-400">
          Adaugă categorii personalizate (ex: <span className="text-zinc-200">Desene</span>,{' '}
          <span className="text-zinc-200">Crăciun</span>,{' '}
          <span className="text-zinc-200">Filme Românești</span>,{' '}
          <span className="text-zinc-200">Biografie</span>). Apar automat în formularul filmelor și
          pe site imediat ce au cel puțin un film.
        </p>
      </div>

      {/* Add new category form */}
      <div className="bg-[#111318] border border-white/[0.08] rounded-xl p-5 space-y-3">
        <h3 className="text-sm font-semibold text-zinc-200">Adaugă o categorie / un gen nou</h3>
        <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            maxLength={40}
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="ex: Desene, Crăciun, Filme Românești, Top 2026..."
            className="flex-1 h-10 px-3.5 bg-[#171A21] border border-white/[0.08] rounded-lg text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/60"
          />
          <button
            type="submit"
            disabled={adding || newName.trim().length < 2}
            className="inline-flex items-center justify-center gap-2 h-10 px-5 text-sm font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded-lg transition-colors cursor-pointer disabled:opacity-50 shrink-0"
          >
            {adding ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
            Adaugă categorie
          </button>
        </form>
      </div>

      {/* Custom categories list */}
      <div className="bg-[#111318] border border-white/[0.08] rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-zinc-200 flex items-center gap-2">
            <Tag className="w-4 h-4 text-rose-400" />
            Categorii personalizate ({customCategories.length})
          </h3>
        </div>

        {customCategories.length === 0 ? (
          <p className="text-xs text-zinc-500 py-4">
            Nu ai adăugat încă categorii personalizate. Folosește formularul de mai sus pentru a
            crea prima categorie.
          </p>
        ) : (
          <div className="flex flex-wrap gap-2.5">
            {customCategories.map((cat) => {
              const count = countByNorm.get(normKey(cat)) || 0;
              const isBusy = deletingName === cat;
              return (
                <div
                  key={cat}
                  className="inline-flex items-center gap-2 pl-3.5 pr-2 py-2 rounded-lg bg-[#171A21] border border-white/[0.1] text-xs text-zinc-100"
                >
                  <span className="font-medium">{cat}</span>
                  <span className="font-mono text-[11px] text-zinc-400 bg-white/[0.05] px-1.5 py-0.5 rounded">
                    {count} {count === 1 ? 'film' : 'filme'}
                  </span>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleDelete(cat)}
                    title={`Șterge categoria ${cat}`}
                    aria-label={`Șterge categoria ${cat}`}
                    className="p-1 text-zinc-400 hover:text-rose-400 rounded transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {isBusy ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Built-in categories overview */}
      <div className="bg-[#111318] border border-white/[0.08] rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-zinc-200">
            Genuri standard ({MOVIE_GENRES.length})
          </h3>
          <span className="text-xs text-zinc-500">
            Pe site apar automat doar cele care au filme
          </span>
        </div>

        <div className="flex flex-wrap gap-2">
          {MOVIE_GENRES.map((genre) => {
            const count = countByNorm.get(normKey(genre)) || 0;
            return (
              <span
                key={genre}
                className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs ${
                  count > 0
                    ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-200'
                    : 'bg-[#171A21] border-white/[0.06] text-zinc-400'
                }`}
              >
                <span>{genre}</span>
                <span className="font-mono text-[11px] opacity-80">{count}</span>
              </span>
            );
          })}
        </div>
      </div>
    </div>
  );
}
