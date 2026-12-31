'use client';

import React, { useEffect, useState } from 'react';
import { ChevronUp } from 'lucide-react';

export function StreamitScrollTop() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      setVisible((window.scrollY || document.documentElement.scrollTop || 0) > 420);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  if (!visible) return null;

  return (
    <button
      type="button"
      onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
      aria-label="Înapoi sus"
      title="Înapoi sus"
      className="zf-streamit-only fixed bottom-36 lg:bottom-22 right-5 z-40 w-11 h-11 rounded-full bg-[#e50914] hover:bg-[#b70710] text-white items-center justify-center shadow-xl shadow-black/60 border border-white/15 transition-colors cursor-pointer"
    >
      <ChevronUp className="w-5 h-5" />
    </button>
  );
}
