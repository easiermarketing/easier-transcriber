import React, { useRef, useState } from 'react';
import { isValidFile, formatFileSize, ALL_SUPPORTED } from '../lib/utils';
import { classifyLink } from '../lib/links';
import MyWords from './MyWords';

// One box for everything: drop a file, choose one, or paste a link.
export default function DropBox({ onFileSelect, onLink, onIntent }) {
  const fileInputRef = useRef(null);
  const [isDragging, setIsDragging] = useState(false);
  const [link, setLink] = useState('');
  const [error, setError] = useState('');
  const touch = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;

  const pick = (file) => {
    setError('');
    if (!isValidFile(file)) {
      setError(`That file type isn't supported. Try ${ALL_SUPPORTED.map((e) => e.toUpperCase()).join(', ')}.`);
      return;
    }
    if (file.size > 2 * 1024 * 1024 * 1024) {
      const ok = window.confirm(`This file is ${formatFileSize(file.size)}. Browsers struggle with files over 2 GB, so it may fail. Try anyway?`);
      if (!ok) return;
    }
    onFileSelect(file);
  };

  const submitLink = (value) => {
    if (!classifyLink(value)) {
      setError('Paste a YouTube link, or a link that starts with https:// and ends in an audio or video file.');
      return;
    }
    setError('');
    onLink(value.trim());
  };

  return (
    <div
      onDragEnter={onIntent}
      onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setIsDragging(false); }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        const [file] = Array.from(e.dataTransfer.files);
        if (file) pick(file);
        else {
          const text = e.dataTransfer.getData('text');
          if (text) submitLink(text);
          else setError('No file found in what you dropped.');
        }
      }}
      className={`dropbox rounded-[var(--r-xl)] border px-5 py-8 sm:px-10 sm:py-10 text-center ${isDragging ? 'dropbox-over' : ''}`}
    >
      <input
        ref={fileInputRef}
        type="file"
        onChange={(e) => {
          const [file] = Array.from(e.target.files);
          e.target.value = '';
          if (file) pick(file);
        }}
        accept={ALL_SUPPORTED.map((ext) => `.${ext}`).join(',')}
      />

      <button
        type="button"
        onClick={() => fileInputRef.current?.click()}
        className="w-full rounded-[var(--r-l)] py-3 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-[var(--focus)]"
        aria-label="Choose an audio or video file to transcribe"
      >
        <svg width="44" height="44" viewBox="0 0 48 48" fill="none" aria-hidden="true" className="mx-auto mb-3 text-[var(--brand)]">
          <circle cx="24" cy="24" r="22.5" stroke="currentColor" strokeWidth="2" />
          <path d="M24 32V15m0 0-7 7m7-7 7 7" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <span className="block text-xl font-semibold">{isDragging ? 'Drop it here' : touch ? 'Choose a video or audio file' : 'Drop a video or audio file'}</span>
        <span className="block text-sm text-[var(--fg-muted)] mt-1">
          {touch ? 'from your phone or tablet' : <>or <span className="text-[var(--brand)] font-semibold underline underline-offset-2">choose one</span></>}
        </span>
      </button>

      <form
        onSubmit={(e) => { e.preventDefault(); submitLink(link); }}
        className="mt-6 flex flex-col sm:flex-row gap-3 max-w-xl mx-auto"
      >
        <label htmlFor="media-link" className="sr-only">Paste a YouTube link</label>
        <input
          id="media-link"
          type="url"
          inputMode="url"
          value={link}
          onChange={(e) => setLink(e.target.value)}
          onFocus={onIntent}
          placeholder="or paste a YouTube link"
          className="flex-1 min-w-0 bg-[var(--card)] rounded-full px-5 py-3 text-base text-[var(--fg)] placeholder:text-[var(--fg-faint)] border border-[var(--line)] focus:border-[var(--brand)] focus:outline-none"
        />
        <button
          type="submit"
          disabled={!link.trim()}
          className="px-6 py-3 rounded-full text-base font-semibold bg-[var(--brand-fill)] hover:bg-[var(--brand-hover)] text-[var(--on-brand)] whitespace-nowrap"
        >
          Get transcript
        </button>
      </form>

      <p className="text-sm text-[var(--fg-muted)] mt-5">English only for now. MP3, MP4, M4A, WAV, MOV, MKV and more.</p>
      <MyWords />

      {error && (
        <p className="mt-4 text-sm text-[var(--bad)]" role="alert">{error}</p>
      )}
    </div>
  );
}
