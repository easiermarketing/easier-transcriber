import React from 'react';

export default function Header() {
  return (
    <header className="relative z-10">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between gap-3">
        <a href="/" className="flex items-center gap-3 min-w-0">
          <img src="/easier-mark.png" alt="" width="36" height="36" className="w-9 h-9 shrink-0" />
          <span className="text-lg font-semibold whitespace-nowrap">Easier Transcribe</span>
        </a>
        <a
          href="https://easiernow.co"
          target="_blank"
          rel="noopener noreferrer"
          className="shrink-0 text-sm text-[var(--fg-muted)] hover:text-[var(--brand)]"
        >
          By Easier Now
        </a>
      </div>
    </header>
  );
}
