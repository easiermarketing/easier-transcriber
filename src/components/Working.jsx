import React, { useEffect, useRef, useState } from 'react';
import { formatFileSize, formatTimeShort } from '../lib/utils';

const BIG_FILE = 100 * 1024 * 1024;

// One progress line for the whole job. It runs through the stages and never goes back to 0.
// Each stage says how long it takes and why.
export default function Working({ label, kind, model, status, audioReady, fileSize, words, onCancel }) {
  const [now, setNow] = useState(Date.now());
  const needsModel = useRef(!model.ready); // true if the model still had to be fetched when we started
  const downloadStart = useRef(0);
  const lastChange = useRef(Date.now());
  const lastKey = useRef('');

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const isFile = kind === 'file';
  const modelPct = Math.round((model.progress || 0) * 100);
  if (modelPct > 0 && !downloadStart.current) downloadStart.current = now;

  // Which stage are we in?
  let stage;
  if (!isFile) stage = 'single';
  else if (!audioReady && status.message && /Reading|Pulling|Downloading the file|Getting the video reader/.test(status.message)) stage = 'audio';
  else if (!model.ready) stage = 'model';
  else stage = 'text';

  // Overall progress: model 35% (only if it had to be fetched), audio 10%, text the rest.
  const wModel = isFile && needsModel.current ? 0.35 : 0;
  const wAudio = isFile ? 0.1 : 0;
  const wText = 1 - wModel - wAudio;
  let overall;
  if (!isFile) overall = status.progress || 0;
  else {
    const m = wModel * (model.ready ? 1 : model.progress || 0);
    const a = wAudio * (audioReady ? 1 : Math.min(status.progress || 0, 0.95));
    const t = audioReady && model.ready ? wText * (status.progress || 0) : 0;
    overall = m + a + t;
  }
  const pct = Math.min(100, Math.round(overall * 100));

  // Time left and the reason for the wait, per stage.
  let title;
  let reason;
  let numbers = '';
  if (stage === 'model') {
    const downloading = modelPct > 0 && modelPct < 100;
    const setting = modelPct >= 100;
    const mb = model.mb ? `${model.mb} MB` : 'the speech model';
    title = setting ? 'Setting up the speech model' : 'Getting the speech model';
    const elapsed = downloadStart.current ? (now - downloadStart.current) / 1000 : 0;
    const left = downloading && modelPct >= 3 ? (elapsed / modelPct) * (100 - modelPct) : 0;
    numbers = setting ? 'a few seconds to a minute' : downloading ? `${modelPct}% of ${mb}${left > 0 ? `, about ${formatTimeShort(left)} left` : ''}` : mb;
    reason = setting
      ? 'The download is done. It sets itself up on your device the first time only.'
      : 'One time only, so your file never has to leave your device. It is saved here, and next time this step is skipped.';
  } else if (stage === 'audio' && /video reader/.test(status.message)) {
    title = 'Getting the video reader';
    numbers = 'about 32 MB, one time';
    reason = 'This kind of file needs a helper tool. It comes once from unpkg.com, a public code host, and is saved on your device. Your file is not sent anywhere.';
  } else if (stage === 'audio') {
    title = kind === 'file' && /Pulling/.test(status.message) ? 'Pulling the audio out of the video' : status.message || 'Reading the audio';
    numbers = status.progress > 0 ? `${Math.round(status.progress * 100)}%` : fileSize ? formatFileSize(fileSize) : '';
    reason = fileSize >= BIG_FILE ? 'A big file takes longer to read. It all happens on your device.' : 'Reading the sound from the file, on your device.';
  } else if (stage === 'text') {
    const p = Math.round((status.progress || 0) * 100);
    title = 'Turning it into text';
    numbers = status.eta > 0 ? `${p}%, about ${formatTimeShort(status.eta)} left` : p > 0 ? `${p}%` : 'first part under way';
    reason = fileSize >= BIG_FILE
      ? 'Your computer does the listening, which is why a long file takes a while. Keep this tab open.'
      : 'Your computer does the listening, so nothing is uploaded. Keep this tab open.';
  } else {
    title = status.message || 'Working';
    numbers = status.eta > 0 ? `about ${formatTimeShort(status.eta)} left` : '';
    reason = 'Asking YouTube for the video\'s own captions.';
  }

  // Never sit still: say so when nothing has moved for 5 seconds.
  const key = `${model.progress}|${status.progress}|${words}|${stage}`;
  if (key !== lastKey.current) { lastKey.current = key; lastChange.current = now; }
  const still = (now - lastChange.current) / 1000;

  const live = words ? words.slice(-700) : '';

  return (
    <div className="rounded-[var(--r-xl)] border border-[var(--line-soft)] bg-[var(--card)] p-5 sm:p-8" role="status" aria-live="polite">
      <div className="flex items-start justify-between gap-4 mb-1">
        <p className="text-sm text-[var(--fg-faint)] truncate min-w-0">{label}</p>
        <button onClick={onCancel} className="shrink-0 text-sm font-medium text-[var(--fg-muted)] hover:text-[var(--fg)] underline underline-offset-2">Cancel</button>
      </div>

      {live && <p className="live-text text-xl leading-relaxed my-4 max-w-[70ch]">{live}</p>}

      <div className="mt-4 h-2 w-full rounded-full bg-[var(--bg-soft)] overflow-hidden" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Progress">
        <div className="bar h-full rounded-full bg-[var(--brand-fill)]" style={{ width: `${Math.max(pct, 3)}%` }} />
      </div>
      <p className="mt-3 text-base font-semibold">{title}{numbers ? <span className="font-normal text-[var(--fg-muted)]">: {numbers}</span> : null}</p>
      <p className="text-sm text-[var(--fg-muted)] mt-1">{reason}</p>
      {still >= 5 && (
        <p className="text-sm text-[var(--warn)] mt-2">Still working. Nothing new for {Math.floor(still)}s, and the page has not frozen. Long steps look like this on a slower computer.</p>
      )}
    </div>
  );
}
