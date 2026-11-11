import React from 'react';

export const QUESTIONS = [
  ['Is my file uploaded?', "No. A file you pick never leaves your device. It is turned into text inside your browser. A YouTube link is the one exception: our site asks YouTube for the video's captions and passes them back, and stores nothing. The privacy page has the detail."],
  ['What can I drop in?', 'Video or audio: MP3, MP4, M4A, WAV, MOV, MKV, WebM, OGG and FLAC. Files up to about 2 GB work, and a longer recording simply takes longer. Files are transcribed in English only for now. A YouTube link gives you the captions the video already has, in its own language.'],
  ['Is it really free?', 'Yes. No account, no ads, no limit. Easier Now makes it, and the speech recognition runs on your own computer, so it costs us nothing to run for you.'],
];

export default function Questions() {
  return (
    <section aria-labelledby="questions-heading" className="mt-16">
      <h2 id="questions-heading" className="text-xl font-semibold mb-4">Questions</h2>
      <div className="divide-y divide-[var(--line-soft)] border-y border-[var(--line-soft)]">
        {QUESTIONS.map(([q, a]) => (
          <details key={q} className="py-4 group">
            <summary className="font-medium cursor-pointer list-none flex items-center justify-between gap-4">
              {q}
              <span aria-hidden="true" className="text-[var(--fg-faint)] group-open:rotate-45 transition-transform">+</span>
            </summary>
            <p className="text-base text-[var(--fg-muted)] mt-2 max-w-prose">{a}</p>
          </details>
        ))}
        <p className="py-4 text-sm"><a className="text-[var(--brand)] font-medium hover:underline" href="/questions/">More questions and answers</a></p>
      </div>
    </section>
  );
}
