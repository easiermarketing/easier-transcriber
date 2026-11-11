import React, { useEffect, useState } from 'react';
import { FORMAT_EXTENSIONS, clock, formatTranscript } from '@local/formats.js';
import { copyToClipboard, downloadBlob } from '../lib/utils';
import { AI_APPS, buildAskPrompt } from '../lib/askAI';

const TABS = [
  { id: 'text', label: 'Text' },
  { id: 'timestamped', label: 'Timestamped' },
  { id: 'srt', label: 'SRT' },
  { id: 'vtt', label: 'VTT' },
];

const SOURCE_LABELS = {
  'youtube-captions': "From the video's own captions",
  'youtube-auto-captions': "From YouTube's automatic captions",
  whisper: 'Transcribed in your browser',
  helper: 'Transcribed on your computer',
};

function fileName(transcript, format) {
  const base = (transcript.title || 'transcript')
    .replace(/\.[a-z0-9]{2,4}$/i, '')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 60) || 'transcript';
  return `${base}${FORMAT_EXTENSIONS[format]}`;
}

export default function TranscriptOutput({ transcript, onAnother }) {
  const [format, setFormat] = useState('text');
  const [edits, setEdits] = useState({});
  const [copied, setCopied] = useState(false);
  const [pasteHint, setPasteHint] = useState('');
  const [maxChars, setMaxChars] = useState(84);
  const longTranscript = buildAskPrompt(edits.text ?? formatTranscript(transcript, 'text', { maxChars }), transcript.title).needsPaste;
  const isSubtitles = format === 'srt' || format === 'vtt';

  // A new transcript throws away edits to the old one.
  useEffect(() => setEdits({}), [transcript.source, transcript.title]);

  const generated = formatTranscript(transcript, format, { maxChars });
  const value = edits[format] ?? generated;

  const handleAsk = (app) => {
    const text = edits.text ?? formatTranscript(transcript, 'text', { maxChars });
    const { prompt, needsPaste } = buildAskPrompt(text, transcript.title);
    if (needsPaste) {
      copyToClipboard(text);
      setPasteHint(`Your transcript is copied. When ${app.name} opens, press paste (Ctrl+V, or Cmd+V on a Mac) and send.`);
    } else {
      setPasteHint('');
    }
    window.open(app.url(prompt), '_blank', 'noopener');
  };


  const handleCopy = async () => {
    await copyToClipboard(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const handleDownload = () => {
    downloadBlob(new Blob([value], { type: 'text/plain;charset=utf-8' }), fileName(transcript, format));
  };

  const label = transcript.via === 'helper' ? SOURCE_LABELS.helper : SOURCE_LABELS[transcript.method];
  const words = value.split(/\s+/).filter(Boolean).length;
  const ext = FORMAT_EXTENSIONS[format];

  return (
    <div className="space-y-6">
      <div className="min-w-0">
        <h2 className="text-xl font-semibold truncate" title={transcript.title}>{transcript.title || 'Transcript'}</h2>
        <p className="text-sm text-[var(--fg-muted)]">
          {transcript.duration ? `${clock(transcript.duration)} · ` : ''}
          {words.toLocaleString()} words{label ? ` · ${label}` : ''}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button
          onClick={handleCopy}
          disabled={!value}
          className="min-h-[48px] px-8 rounded-full text-base font-semibold bg-[var(--brand-fill)] hover:bg-[var(--brand-hover)] text-[var(--on-brand)]"
        >
          {copied ? 'Copied' : 'Copy text'}
        </button>
        <button
          onClick={handleDownload}
          disabled={!value}
          className="min-h-[48px] px-6 rounded-full text-base font-semibold border border-[var(--line)] hover:border-[var(--brand)] text-[var(--fg)]"
        >
          Save {ext}
        </button>
        {onAnother && (
          <button onClick={onAnother} className="min-h-[48px] px-4 text-base font-medium text-[var(--brand)] hover:underline sm:ml-auto">
            Transcribe another
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Transcript format">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            role="tab"
            aria-selected={format === tab.id}
            onClick={() => setFormat(tab.id)}
            className={`px-4 py-2 rounded-full text-sm font-semibold ${
              format === tab.id ? 'bg-[var(--brand-soft)] text-[var(--brand)]' : 'text-[var(--fg-muted)] hover:text-[var(--fg)]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {isSubtitles && (
        <div className="flex items-center gap-3">
          <label htmlFor="max-chars" className="text-sm text-[var(--fg-muted)] whitespace-nowrap">Longest subtitle</label>
          <input
            id="max-chars"
            type="range"
            min="30"
            max="200"
            step="2"
            value={maxChars}
            onChange={(e) => {
              setMaxChars(Number(e.target.value));
              setEdits((current) => ({ ...current, srt: undefined, vtt: undefined }));
            }}
            className="flex-1 h-1 accent-[var(--brand-fill)] cursor-pointer"
          />
          <span className="text-sm text-[var(--brand)] w-28 text-right">{maxChars} characters</span>
        </div>
      )}

      <textarea
        value={value}
        onChange={(e) => setEdits((current) => ({ ...current, [format]: e.target.value }))}
        spellCheck={format === 'text'}
        aria-label="Transcript"
        className={`w-full h-[28rem] bg-[var(--card)] rounded-[var(--r-l)] p-5 sm:p-8 leading-relaxed text-[var(--fg)] border border-[var(--line-soft)] focus:border-[var(--brand)] focus:outline-none ${
          isSubtitles ? 'font-mono text-sm' : 'text-lg'
        }`}
        style={isSubtitles ? undefined : { fontFamily: 'var(--font-body)' }}
      />
      <p className="text-sm text-[var(--fg-faint)]">
        {edits[format] !== undefined ? 'Edited. Copy and Save keep your changes.' : 'You can edit the text before you copy it.'}
      </p>

      <div className="rounded-[var(--r-l)] bg-[var(--bg-soft)] p-5 space-y-3">
        <p className="text-base font-semibold">Ask an AI about this</p>
        <div className="flex flex-col sm:flex-row gap-3">
          {Object.entries(AI_APPS).map(([id, app]) => (
            <button
              key={id}
              onClick={() => handleAsk(app)}
              className="min-h-[44px] flex-1 px-6 rounded-full text-base font-semibold border border-[var(--line)] hover:border-[var(--brand)] text-[var(--fg)]"
            >
              Start in {app.name}
            </button>
          ))}
        </div>
        <p className="text-sm text-[var(--fg-muted)]">
          {longTranscript
            ? 'This one is long. We copy the transcript, open the app, and you press paste (Ctrl+V, or hold and paste on a phone) and send.'
            : 'Opens the app with your transcript and a summary request ready to go.'}
        </p>
        {pasteHint && <p className="text-sm font-semibold text-[var(--brand)]" role="status">{pasteHint}</p>}
      </div>
    </div>
  );
}
