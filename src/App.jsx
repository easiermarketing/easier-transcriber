import React, { useEffect, useRef, useState } from 'react';
import Header from './components/Header';
import Footer from './components/Footer';
import BrowserWarning from './components/BrowserWarning';
import DropBox from './components/DropBox';
import EmailSignup from './components/EmailSignup';
import Questions from './components/Questions';
import ExtensionCTA from './components/ExtensionCTA';
import Working from './components/Working';
import TranscriptOutput from './components/TranscriptOutput';
import HelperPanel from './components/HelperPanel';
import { getWords, promptSentence, fixTranscript } from './lib/myWords';
import { isLightDevice, getAccurate, setAccurate, startOnProcessor } from './lib/modelChoice';
import { extractAudio } from './lib/audio';
import { getYouTubeCaptions } from './lib/youtube';
import { isHelperRunning, transcribeWithHelper } from './lib/helper';
import { HELPER_CAN_HELP, chooseFallback } from './lib/fallback';
import { isValidFile, isVideoFile } from './lib/utils';
import { classifyLink } from './lib/links';

// For direct links whose address has no file extension.
const MIME_EXTENSIONS = {
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/mp4': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/ogg': 'ogg',
  'audio/flac': 'flac',
  'audio/webm': 'webm',
  'video/webm': 'webm',
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'video/x-matroska': 'mkv',
};

// On a GPU, one block of audio should never take this long.
const GPU_STALL_MS = 120000;

export default function App() {
  const [phase, setPhase] = useState('idle'); // idle | working | done | helper | error
  const [job, setJob] = useState(null); // { kind: 'file' | 'youtube' | 'helper', label, link }
  const [status, setStatus] = useState({ message: '', progress: 0, eta: 0 });
  const [partial, setPartial] = useState([]);
  const [transcript, setTranscript] = useState(null);
  const [error, setError] = useState('');
  const [helperReason, setHelperReason] = useState('');
  const [helperTitle, setHelperTitle] = useState('');
  const [checkingHelper, setCheckingHelper] = useState(false);
  const [model, setModel] = useState({ ready: false, progress: 0, backend: '', loading: false });
  const [audioReady, setAudioReady] = useState(false);

  const workerRef = useRef(null);
  const abortRef = useRef(null);
  const startedRef = useRef(0);
  const fileRef = useRef(null);
  const audioSentRef = useRef(false);
  const audioRef = useRef(null);
  const startedWithoutModel = useRef(false);
  const modelReadyRef = useRef(false);
  const forceWasmRef = useRef(startOnProcessor());
  const [accurate, setAccurateState] = useState(getAccurate());
  const onGpuRef = useRef(false);
  const lastProgressRef = useRef(0);
  const runningOnRef = useRef('Transcribing');
  const resultRef = useRef(null);

  useEffect(() => () => workerRef.current?.terminate(), []);
  const phaseRef = useRef('idle');
  phaseRef.current = phase;
  // Start fetching the speech model as soon as someone shows they are about to use it,
  // so most of the first-run download is done by the time a file is chosen.
  const warmUp = (e) => {
    // A click means the person is choosing a file now, so always start. Hover, drag, focus and idle
    // only start on a fast, non-phone connection that is not in saved-data mode.
    const chosen = e?.type === 'click';
    if (!chosen && (isLightDevice() || navigator.connection?.saveData)) return;
    if (phaseRef.current === 'idle' && !workerRef.current) getWorker();
  };
  useEffect(() => {
    const id = window.setTimeout(warmUp, 2500);
    return () => window.clearTimeout(id);
  }, []);
  // Keep a phone screen awake while a long job runs.
  useEffect(() => {
    if (phase !== 'working' || !navigator.wakeLock) return undefined;
    let lock;
    navigator.wakeLock.request('screen').then((l) => { lock = l; }).catch(() => {});
    return () => { lock?.release().catch(() => {}); };
  }, [phase]);
  // Percent in the tab title, because people switch tabs while it works.
  const titleRef = useRef(document.title);
  const percentRef = useRef(0);
  useEffect(() => {
    if (phase !== 'working') { document.title = titleRef.current; return undefined; }
    const timer = setInterval(() => { document.title = `${percentRef.current}% · Easier Transcribe`; }, 1000);
    return () => clearInterval(timer);
  }, [phase]);
  // Paste anywhere on the page: a link or a file goes straight in.
  useEffect(() => {
    const onPaste = (e) => {
      if (phaseRef.current !== 'idle') return;
      const tag = (e.target?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea') return;
      const [file] = Array.from(e.clipboardData?.files || []);
      if (file && isValidFile(file)) { e.preventDefault(); handleFileRef.current(file); return; }
      const text = e.clipboardData?.getData('text') || '';
      if (classifyLink(text)) { e.preventDefault(); handleAnyLinkRef.current(text.trim()); }
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  }, []);
  useEffect(() => {
    if (!resultRef.current || !['done', 'helper', 'error'].includes(phase)) return;
    // Bring the result to just under the sticky header.
    const top = resultRef.current.getBoundingClientRect().top + window.scrollY - 112;
    if (Math.abs(window.scrollY - top) > 40) window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
  }, [phase]);
  useEffect(() => {
    modelReadyRef.current = model.ready;
  }, [model.ready]);

  // If the GPU accepts work but stalls, switch to the processor.
  useEffect(() => {
    if (phase !== 'working' || job?.kind !== 'file') return undefined;
    const timer = setInterval(() => {
      if (onGpuRef.current && audioSentRef.current && Date.now() - lastProgressRef.current > GPU_STALL_MS) switchToCpu();
    }, 5000);
    return () => clearInterval(timer);
  }, [phase, job]);

  // Offered under a finished transcript: run the same file again with the larger model.
  const [hasChip, setHasChip] = useState(false);
  useEffect(() => {
    let live = true;
    Promise.resolve(navigator.gpu?.requestAdapter?.()).then((ad) => { if (live) setHasChip(Boolean(ad)); }).catch(() => {});
    return () => { live = false; };
  }, []);
  const canRunLarger = job?.kind === 'file' && !accurate && hasChip && Boolean(fileRef.current);
  const runLarger = () => {
    const file = fileRef.current;
    if (!file) return;
    setAccurate(true);
    setAccurateState(true);
    forceWasmRef.current = false;
    workerRef.current?.terminate();
    workerRef.current = null;
    modelReadyRef.current = false;
    setModel({ ready: false, progress: 0, backend: '', loading: false });
    handleFile(file);
  };

  // The way back from a remembered larger-model choice.
  const useSmaller = () => {
    setAccurate(false);
    setAccurateState(false);
    forceWasmRef.current = true;
    workerRef.current?.terminate();
    workerRef.current = null;
    modelReadyRef.current = false;
    setModel({ ready: false, progress: 0, backend: '', loading: false });
  };

  const reset = () => {
    abortRef.current?.abort();
    audioSentRef.current = false;
    audioRef.current = null;
    fileRef.current = null;
    setAudioReady(false);
    setPhase('idle');
    setJob(null);
    setTranscript(null);
    setPartial([]);
    setError('');
    setStatus({ message: '', progress: 0, eta: 0 });
  };

  const fail = (message) => {
    setError(message);
    setPhase('error');
  };

  const handleWorkerMessage = ({ data }) => {
    switch (data.type) {
      case 'model-info':
        setModel((m) => ({ ...m, mb: data.mb }));
        break;
      case 'model-progress':
        setModel((m) => ({ ...m, progress: data.progress }));
        break;
      case 'model-ready':
        setModel({ ready: true, progress: 1, backend: data.backend, model: data.model, loading: false });
        onGpuRef.current = data.backend.includes('WebGPU');
        runningOnRef.current = `Transcribing on ${data.backend}`;
        lastProgressRef.current = Date.now();
        if (audioSentRef.current) {
          startedRef.current = Date.now();
          setStatus({ message: runningOnRef.current, progress: 0, eta: 0 });
        }
        break;
      case 'gpu-slow':
        switchToCpu();
        break;
      case 'partial':
        lastProgressRef.current = Date.now();
        setPartial((current) => [...current, ...fixTranscript({ segments: data.segments }, getWords()).segments]);
        break;
      case 'progress': {
        lastProgressRef.current = Date.now();
        const elapsed = (Date.now() - startedRef.current) / 1000;
        const eta = data.progress > 0 ? Math.max(0, elapsed / data.progress - elapsed) : 0;
        setStatus({ message: runningOnRef.current, progress: data.progress, eta });
        break;
      }
      case 'complete':
        setTranscript({ ...fixTranscript(data.result, getWords()), title: fileRef.current?.name, source: fileRef.current?.name });
        setPartial([]);
        audioRef.current = null;
        setPhase('done');
        break;
      case 'error':
        if (phaseRef.current === 'idle') {
          // The background head start failed: stay quiet, try again when a file is chosen.
          workerRef.current?.terminate();
          workerRef.current = null;
          setModel({ ready: false, progress: 0, backend: '', loading: false });
          break;
        }
        setModel((m) => ({ ...m, loading: false }));
        console.error(data.error);
        fail('Something went wrong while turning the sound into text. Try again, or choose a shorter file.');
        break;
      default:
        break;
    }
  };

  const getWorker = () => {
    if (!workerRef.current) {
      workerRef.current = new Worker(new URL('./workers/transcriber.worker.js', import.meta.url), { type: 'module' });
      workerRef.current.onmessage = handleWorkerMessage;
      workerRef.current.onerror = (e) => {
        if (phaseRef.current === 'idle') {
          workerRef.current?.terminate();
          workerRef.current = null;
          setModel({ ready: false, progress: 0, backend: '', loading: false });
          return;
        }
        console.error(e);
        fail('Something went wrong while turning the sound into text. Try again, or choose a shorter file.');
      };
      workerRef.current.postMessage({ type: 'init', forceWasm: forceWasmRef.current });
      setModel((m) => ({ ...m, loading: true }));
    }
    return workerRef.current;
  };

  // A stuck GPU job can't be cancelled, so start a fresh worker on the CPU
  // and give it the audio we already have. This holds for the whole visit.
  function switchToCpu() {
    workerRef.current?.terminate();
    workerRef.current = null;
    forceWasmRef.current = true;
    onGpuRef.current = false;
    setModel({ ready: false, progress: 0, backend: '', loading: false });
    setPartial([]);
    setStatus({ message: 'Your graphics chip is slow in this browser, so switching to your processor', progress: 0, eta: 0 });
    const worker = getWorker();
    if (audioSentRef.current && audioRef.current) {
      startedRef.current = Date.now();
      worker.postMessage({ type: 'transcribe', audio: audioRef.current, forceWasm: true, prompt: promptSentence(getWords()) });
    }
  }

  const handleFile = async (file) => {
    reset();
    fileRef.current = file;
    startedWithoutModel.current = !modelReadyRef.current;
    setJob({ kind: 'file', label: file.name });
    setPhase('working');
    // Start loading Whisper while the audio is being prepared.
    getWorker();

    try {
      const isVideo = isVideoFile(file);
      setStatus({ message: isVideo ? 'Pulling the audio out of the video' : 'Reading the audio', progress: 0, eta: 0 });
      const audio = await extractAudio(file, {
        isVideo,
        onProgress: (p) => setStatus({ message: 'Pulling the audio out of the video', progress: p, eta: 0 }),
        onStage: (stage) => { if (stage === 'fetching-reader') setStatus({ message: 'Getting the video reader', progress: 0, eta: 0 }); else if (stage === 'reading') setStatus({ message: isVideo ? 'Pulling the audio out of the video' : 'Reading the audio', progress: 0, eta: 0 }); },
      });
      if (fileRef.current !== file) return; // cancelled or replaced meanwhile
      // Kept (not transferred) so we can hand it to a CPU worker if the GPU stalls.
      audioRef.current = audio;
      audioSentRef.current = true;
      setAudioReady(true);
      startedRef.current = Date.now();
      lastProgressRef.current = Date.now();
      setStatus({ message: modelReadyRef.current ? runningOnRef.current : 'Getting ready', progress: 0, eta: 0 });
      getWorker().postMessage({ type: 'transcribe', audio, forceWasm: forceWasmRef.current, prompt: promptSentence(getWords()) });
    } catch (e) {
      fail(e.message);
    }
  };

  const handleLink = async (link) => {
    reset();
    const controller = new AbortController();
    abortRef.current = controller;
    setJob({ kind: 'youtube', label: 'YouTube video', link });
    setPhase('working');
    setStatus({ message: 'Reading the captions', progress: 0, eta: 0 });

    try {
      const result = await getYouTubeCaptions(link);
      if (controller.signal.aborted) return;
      setTranscript(fixTranscript(result, getWords()));
      setPhase('done');
    } catch (e) {
      if (controller.signal.aborted) return;
      const route = await chooseFallback(e.code, isHelperRunning);
      if (controller.signal.aborted) return;
      if (route === 'helper-now') {
        runHelper(link, e.info?.title || '');
      } else if (route === 'helper-panel') {
        setHelperReason(HELPER_CAN_HELP[e.code]);
        setHelperTitle(e.info?.title || '');
        setPhase('helper');
      } else {
        fail(e.message);
      }
    }
  };

  // A direct link to a media file: download it in the browser, then treat it
  // like a dropped file. Only works when the site allows it (CORS).
  const handleMediaLink = async (link) => {
    reset();
    const controller = new AbortController();
    abortRef.current = controller;
    const name = decodeURIComponent(new URL(link).pathname.split('/').pop() || 'download');
    setJob({ kind: 'file', label: name });
    setPhase('working');
    setStatus({ message: 'Downloading the file', progress: 0, eta: 0 });
    let blob;
    try {
      const response = await fetch(link, { signal: controller.signal });
      if (!response.ok) throw new Error(`The site returned ${response.status}.`);
      blob = await response.blob();
    } catch (e) {
      if (controller.signal.aborted) return;
      fail(
        e.message.startsWith('The site')
          ? `Couldn't download that file. ${e.message}`
          : "That site doesn't let browsers fetch its files directly. Download the file and drop it in above instead."
      );
      return;
    }
    const extension = MIME_EXTENSIONS[blob.type.split(';')[0]] || 'mp4';
    const file = new File([blob], /\.[a-z0-9]{2,4}$/i.test(name) ? name : `${name}.${extension}`, { type: blob.type });
    if (!isValidFile(file)) {
      fail("That link isn't an audio or video file we can read. Try a direct link to an MP3, MP4, M4A, WAV or similar.");
      return;
    }
    handleFile(file);
  };

  const handleAnyLink = (link) => (classifyLink(link) === 'youtube' ? handleLink(link) : handleMediaLink(link));
  const handleFileRef = useRef(null);
  const handleAnyLinkRef = useRef(null);
  handleFileRef.current = handleFile;
  handleAnyLinkRef.current = handleAnyLink;

  const handleHelper = async () => {
    setCheckingHelper(true);
    const running = await isHelperRunning();
    setCheckingHelper(false);
    if (!running) {
      setHelperReason("We couldn't find the helper. Is the terminal window with it still open?");
      return;
    }

    runHelper(job.link, helperTitle);
  };

  const runHelper = async (link, title) => {
    const controller = new AbortController();
    abortRef.current = controller;
    setJob({ kind: 'helper', label: title || 'YouTube video', link });
    setPhase('working');
    setStatus({ message: 'Asking the helper to fetch the audio', progress: 0, eta: 0 });
    startedRef.current = Date.now();

    try {
      const result = await transcribeWithHelper(link, {
        signal: controller.signal,
        onProgress: ({ progress, message }) => {
          const elapsed = (Date.now() - startedRef.current) / 1000;
          setStatus({ message: message || 'Transcribing on your computer', progress, eta: progress > 0.02 ? elapsed / progress - elapsed : 0 });
        },
      });
      setTranscript(fixTranscript(result, getWords()));
      setPhase('done');
    } catch (e) {
      if (!controller.signal.aborted) fail(e.message);
    }
  };

  const handleCancel = () => {
    if (job?.kind === 'file' && workerRef.current) {
      // Stopping Whisper mid-run means starting a fresh worker. The model
      // reloads from the browser cache, so the next file starts quickly.
      workerRef.current.terminate();
      workerRef.current = null;
      setModel({ ready: false, progress: 0, backend: '', loading: false });
    }
    reset();
  };

  const working = phase === 'working';
  const words = partial.map((p) => p.text).join(' ').replace(/\s+/g, ' ').trim();
  const overallPct = (() => {
    if (!working) return 0;
    if (job?.kind !== 'file') return Math.round((status.progress || 0) * 100);
    const wModel = startedWithoutModel.current ? 0.35 : 0;
    const m = wModel * (model.ready ? 1 : model.progress || 0);
    const a = 0.1 * (audioReady ? 1 : Math.min(status.progress || 0, 0.95));
    const t = audioReady && model.ready ? (1 - wModel - 0.1) * (status.progress || 0) : 0;
    return Math.round((m + a + t) * 100);
  })();
  percentRef.current = overallPct;

  return (
    <div className="min-h-screen flex flex-col text-[var(--fg)]">
      <Header />

      <main className="flex-1 max-w-3xl w-full mx-auto px-4 sm:px-6 pb-16">
        <section className="hero text-center pt-10 sm:pt-16 pb-8 sm:pb-10">
          <h1 className="text-3xl sm:text-5xl font-bold leading-tight text-[var(--fg)]" style={{ textWrap: 'balance' }}>
            Turn any video, audio or YouTube link into text
          </h1>
          <p className="text-lg sm:text-xl text-[var(--fg-muted)] mt-4">Free. No sign-up. Your files stay on your device.</p>
        </section>

        <BrowserWarning />
        <div ref={resultRef} />

        {phase === 'idle' && (
          <section id="tool" className="mb-6">
            <div onPointerEnter={(e) => { if (e.pointerType === 'mouse') warmUp(); }} onDragEnter={warmUp} onClickCapture={warmUp} onFocusCapture={warmUp}>
              <DropBox onFileSelect={handleFile} onLink={handleAnyLink} onIntent={warmUp} />
            </div>
          </section>
        )}

        {working && (
          <section className="mb-8">
            <Working
              label={job.label}
              kind={job.kind}
              model={model}
              status={status}
              audioReady={audioReady}
              fileSize={fileRef.current?.size || 0}
              words={words}
              onCancel={handleCancel}
            />
          </section>
        )}

        {phase === 'helper' && (
          <section className="mb-12">
            <HelperPanel reason={helperReason} title={helperTitle} onRetry={handleHelper} onCancel={reset} checking={checkingHelper} />
          </section>
        )}

        {phase === 'error' && (
          <section className="mb-12 space-y-4">
            <div className="p-6 bg-[var(--bad-soft)] border border-[var(--bad)] rounded-[var(--r-l)]">
              <p className="font-semibold text-[var(--bad)] mb-1">That didn't work</p>
              <p className="text-base text-[var(--fg)]">{error}</p>
            </div>
            <div className="text-center">
              <button onClick={reset} className="px-6 py-3 rounded-full text-base font-semibold border border-[var(--line)] hover:border-[var(--brand)] text-[var(--fg)]">
                Choose another file
              </button>
            </div>
          </section>
        )}

        {phase === 'done' && transcript && (
          <section className="space-y-8 mb-12">
            <TranscriptOutput transcript={transcript} onAnother={reset} />
            {canRunLarger && (
              <p className="text-sm text-[var(--fg-muted)]">
                Want it more accurate?{' '}
                <button onClick={runLarger} className="text-[var(--brand)] font-semibold hover:underline">
                  Run it again with the larger speech model
                </button>{' '}
                (500 MB, downloaded once).
              </p>
            )}
            {job?.kind === 'file' && accurate && (
              <p className="text-sm text-[var(--fg-muted)]">
                Used the larger speech model, as you chose before.{' '}
                <button onClick={useSmaller} className="text-[var(--brand)] font-semibold hover:underline">
                  Go back to the small one (80 MB, quicker to start)
                </button>
              </p>
            )}
            <EmailSignup />
          </section>
        )}

        {phase === 'idle' && <ExtensionCTA />}
        {phase === 'idle' && <Questions />}
      </main>

      <Footer />
    </div>
  );
}
