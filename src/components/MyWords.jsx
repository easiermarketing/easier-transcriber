import React, { useState } from 'react';
import { MAX_WORDS, cleanWord, getWords, saveWords } from '../lib/myWords';

// Names and made-up words to spell your way. Saved in this browser only.
export default function MyWords() {
  const [words, setWords] = useState(getWords);
  const [draft, setDraft] = useState('');
  const [open, setOpen] = useState(false);

  const update = (next) => {
    setWords(next);
    saveWords(next);
  };
  const add = () => {
    const w = cleanWord(draft);
    if (!w) return;
    if (!words.some((x) => x.toLowerCase() === w.toLowerCase()) && words.length < MAX_WORDS) update([...words, w]);
    setDraft('');
  };

  return (
    <div className="mt-4 text-sm">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="text-[var(--brand)] font-semibold underline underline-offset-2"
      >
        {words.length ? `My words (${words.length})` : 'Names it might get wrong? Add your words'}
      </button>

      {open && (
        <div className="mt-3 max-w-xl mx-auto text-left">
          <p className="text-[var(--fg-muted)]">
            Names, brands and made-up words, spelled how you want them. Kept in this browser only.
          </p>
          {words.length > 0 && (
            <ul className="flex flex-wrap gap-2 mt-3" aria-label="Your words">
              {words.map((w) => (
                <li key={w} className="flex items-center gap-1 rounded-full border border-[var(--line)] bg-[var(--card)] pl-3 pr-1 py-1">
                  <span>{w}</span>
                  <button
                    type="button"
                    onClick={() => update(words.filter((x) => x !== w))}
                    aria-label={`Remove ${w}`}
                    className="w-7 h-7 rounded-full text-[var(--fg-muted)] hover:text-[var(--fg)]"
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          )}
          <form onSubmit={(e) => { e.preventDefault(); add(); }} className="mt-3 flex gap-2">
            <label htmlFor="my-word" className="sr-only">A word or name to add</label>
            <input
              id="my-word"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              autoCapitalize="words"
              maxLength={40}
              placeholder="A word or name"
              className="flex-1 min-w-0 bg-[var(--card)] rounded-full px-4 py-2 text-base text-[var(--fg)] placeholder:text-[var(--fg-faint)] border border-[var(--line)] focus:border-[var(--brand)] focus:outline-none"
            />
            <button
              type="submit"
              disabled={!draft.trim() || words.length >= MAX_WORDS}
              className="shrink-0 px-5 py-2 rounded-full font-semibold bg-[var(--brand-fill)] hover:bg-[var(--brand-hover)] text-[var(--on-brand)]"
            >
              Add
            </button>
          </form>
          <p className="text-[var(--fg-faint)] mt-2">
            Works best with the larger model (the switch under a finished result). The smaller one only joins split words, like "data x-ray" to "DataXray".
          </p>
        </div>
      )}
    </div>
  );
}
