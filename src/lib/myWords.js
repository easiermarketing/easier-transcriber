// "My words": names and made-up words the visitor wants spelled their way.
// Kept only in this browser, like everything else on the page.
const KEY = 'transcribe-my-words';
export const MAX_WORDS = 40;
const MAX_LEN = 40;

export function getWords() {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(list) ? list.filter((w) => typeof w === 'string' && w.trim()).slice(0, MAX_WORDS) : [];
  } catch {
    return [];
  }
}

export function saveWords(list) {
  try { localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX_WORDS))); } catch { /* private mode */ }
}

export function cleanWord(raw) {
  return String(raw || '').replace(/\s+/g, ' ').trim().slice(0, MAX_LEN);
}

// Whisper reads this before it listens, so the listed words win close calls.
// A sentence works better than a bare list (tested 30 Nov on large-v3-turbo and small.en).
export function promptSentence(words) {
  if (!words.length) return '';
  const list = words.length === 1 ? words[0] : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;
  return `We are talking about ${list}.`;
}

const squash = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/**
 * Safe spelling pass: joins what Whisper split ("data x-ray", "Data-Xray") back into the listed
 * word ("DataXray"). It only joins 2 or 3 words, or 1 word with a hyphen or dot in it, so a plain
 * "easier" in a sentence is never turned into "Easier".
 */
export function fixSpelling(text, words) {
  const targets = words.map((w) => ({ w, key: squash(w) })).filter((t) => t.key.length >= 4);
  if (!targets.length || !text) return text;
  const parts = text.split(/(\s+)/); // words at even indexes, spaces at odd
  for (let i = 0; i < parts.length; i += 2) {
    for (const size of [3, 2, 1]) {
      const end = i + (size - 1) * 2;
      if (end >= parts.length) continue;
      const span = parts.slice(i, end + 1).join('');
      const tail = span.match(/[.,!?;:'")\]]*$/)[0];
      const lead = span.match(/^['"(\[]*/)[0];
      const core = span.slice(lead.length, span.length - tail.length);
      if (size === 1 && !/[-.]/.test(core)) continue;
      const hit = targets.find((t) => t.key === squash(core));
      if (!hit || core === hit.w) continue;
      parts.splice(i, end - i + 1, lead + hit.w + tail);
      break;
    }
  }
  return parts.join('');
}

export function fixTranscript(transcript, words) {
  if (!transcript || !words.length) return transcript;
  const segments = transcript.segments?.map((s) => ({ ...s, text: fixSpelling(s.text, words) }));
  return { ...transcript, ...(segments ? { segments } : {}), ...(typeof transcript.text === 'string' ? { text: fixSpelling(transcript.text, words) } : {}) };
}
