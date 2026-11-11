import { parseYouTubeId } from './youtube';

// What a pasted or typed link is: a YouTube video, a direct media link, or neither.
export function classifyLink(value) {
  const text = (value || '').trim();
  if (parseYouTubeId(text) && /youtu/.test(text)) return 'youtube';
  try {
    if (/^https?:$/.test(new URL(text).protocol)) return 'media';
  } catch {
    /* not a link */
  }
  return null;
}
