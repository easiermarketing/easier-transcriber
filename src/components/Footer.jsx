import React from 'react';

export default function Footer() {
  const link = 'text-[var(--fg-muted)] hover:text-[var(--brand)]';
  return (
    <footer className="border-t border-[var(--line-soft)] py-8 px-4 sm:px-6">
      <div className="max-w-3xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-sm">
        <nav className="flex flex-wrap justify-center gap-x-6 gap-y-2" aria-label="More">
          <a href="/privacy/" className={link}>Privacy</a>
          <a href="/questions/" className={link}>Questions</a>
          <a href="https://easiernow.co/contact" target="_blank" rel="noopener noreferrer" className={link}>Contact</a>
          <a href="https://easiernow.co" target="_blank" rel="noopener noreferrer" className={link}>Easier Now</a>
        </nav>
        <p className="text-[var(--fg-faint)] text-center">
          Powered by{' '}
          <a href="https://huggingface.co/docs/transformers.js" target="_blank" rel="noopener noreferrer" className="hover:text-[var(--brand)]">Transformers.js</a>{' '}
          and{' '}
          <a href="https://ffmpeg.org" target="_blank" rel="noopener noreferrer" className="hover:text-[var(--brand)]">FFmpeg</a>. © 2026 Easier Now
        </p>
      </div>
    </footer>
  );
}
