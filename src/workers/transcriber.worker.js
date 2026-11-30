/**
 * Web Worker for Whisper transcription.
 * Loads the model and runs inference off the main thread, in ~30 second
 * blocks so the page can show real progress and text as it arrives.
 *
 * With a working GPU (WebGPU) it uses Whisper small. Without one it uses
 * Whisper base on the CPU (WASM), which is about twice as fast as small there.
 */

import { pipeline, env, Tensor } from '@huggingface/transformers';
import { SAMPLE_RATE, dropRepeats, isSilent, round, splitAtQuietPoints, toSegments } from '@local/blocks.js';

env.allowLocalModels = false;
env.allowRemoteModels = true;
// ONNX Runtime uses 4 threads by default; more helps a lot on bigger machines.
env.backends.onnx.wasm.numThreads = Math.min(8, Math.max(2, Math.floor((navigator.hardwareConcurrency || 4) * 0.75)));

const GPU_MODEL = 'onnx-community/whisper-small.en';
const CPU_MODEL = 'onnx-community/whisper-base.en';
const BLOCK_SECONDS = 30;
const FIRST_BLOCK_SECONDS = 10;
// Some GPUs (and some browser setups) accept WebGPU work but crawl through
// it. A one-second test run must finish within this time or we use the CPU.
// The first run also compiles the GPU shaders, which can take over 30 seconds
// on a phone, and falling back means downloading a second model.
const GPU_TEST_MS = 120000;
// Setting the model up on the GPU (after any download) must finish within this.
const GPU_SETUP_MS = 60000;

let transcriber = null;
let loading = null;
let onGpu = false;

/*
 * My words: on the graphics chip (Whisper small) the word list goes in as a prompt, so close calls
 * like "midge" / "Mage" go the listed way. transformers.js 4.3 has no prompt_ids, so we pass
 * <|startofprev|> + the sentence + <|startoftranscript|> as decoder_input_ids and cut the prompt off
 * the output again. Not on the processor (Whisper base): there it broke the timestamps and, on quiet
 * audio, repeated the prompt (tested 30 Nov).
 */
let promptWrapped = false;
function promptIds(sentence) {
  const tok = transcriber.tokenizer;
  const id = (s) => tok.convert_tokens_to_ids([s])[0];
  const prompt = tok.encode(` ${sentence}`, { add_special_tokens: false }).slice(-200);
  return [id('<|startofprev|>'), ...prompt, id('<|startoftranscript|>')];
}
function wrapGenerate() {
  if (promptWrapped) return;
  promptWrapped = true;
  const model = transcriber.model;
  const generate = model.generate.bind(model);
  const sot = transcriber.tokenizer.convert_tokens_to_ids(['<|startoftranscript|>'])[0];
  model.generate = async (args) => {
    const out = await generate(args);
    if (!args.decoder_input_ids) return out;
    const seq = out.sequences ?? out;
    const ids = seq.tolist()[0];
    const at = ids.findIndex((x) => Number(x) === sot);
    if (at <= 0) return out;
    const kept = ids.slice(at);
    const tensor = new Tensor('int64', BigInt64Array.from(kept.map((x) => BigInt(x))), [1, kept.length]);
    return out.sequences ? { ...out, sequences: tensor } : tensor;
  };
}
const squash = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
// On near-silence Whisper can say the prompt back. Drop any segment that is only that.
function notPromptEcho(sentence) {
  const p = squash(sentence);
  return (seg) => {
    const t = squash(seg.text || '');
    return !t || !p.includes(t);
  };
}

async function hasWebGPU() {
  try {
    return Boolean(await navigator.gpu?.requestAdapter());
  } catch {
    return false;
  }
}

function withTimeout(promise, ms) {
  return Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error('timed out')), ms))]);
}

/** Rejects if `poke` isn't called for `ms`. Downloads poke it; GPU setup gets `ms` once they finish. */
function stallGuard(ms) {
  let timer;
  let fail;
  const promise = new Promise((_, reject) => {
    fail = reject;
  });
  const poke = () => {
    clearTimeout(timer);
    timer = setTimeout(() => fail(new Error('stalled')), ms);
  };
  poke();
  return { promise, poke, stop: () => clearTimeout(timer) };
}

function load({ forceWasm = false } = {}) {
  if (loading) return loading;
  loading = (async () => {
    const files = new Map();
    const progress_callback = (event) => {
      if (event.status !== 'progress' || !event.total) return;
      files.set(event.file, event);
      const all = [...files.values()];
      const done = all.reduce((sum, f) => sum + (f.loaded || 0), 0);
      const total = all.reduce((sum, f) => sum + (f.total || 0), 0);
      self.postMessage({ type: 'model-progress', progress: total ? done / total : 0 });
    };

    if (!forceWasm && (await hasWebGPU())) {
      self.postMessage({ type: 'model-info', mb: 500 });
      const guard = stallGuard(GPU_SETUP_MS);
      try {
        transcriber = await Promise.race([
          pipeline('automatic-speech-recognition', GPU_MODEL, {
            device: 'webgpu',
            // The encoder loses accuracy when quantised; the decoder barely notices.
            dtype: { encoder_model: 'fp32', decoder_model_merged: 'q4' },
            progress_callback: (event) => {
              guard.poke();
              progress_callback(event);
            },
          }),
          guard.promise,
        ]);
        guard.stop();
        // Also compiles the GPU shaders, so the first real block starts quickly.
        const test = new Float32Array(SAMPLE_RATE).map(() => (Math.random() - 0.5) * 0.02);
        await withTimeout(transcriber(test), GPU_TEST_MS);
        onGpu = true;
        self.postMessage({ type: 'model-ready', backend: 'your graphics chip (WebGPU)', model: 'small' });
        return;
      } catch (error) {
        guard.stop();
        console.warn('WebGPU is unavailable or too slow here, using the CPU instead:', error);
        // A stuck GPU job can't be cancelled, so ask for a fresh worker.
        self.postMessage({ type: 'gpu-slow' });
        throw new Error('gpu-slow');
      }
    }

    self.postMessage({ type: 'model-info', mb: 80 });
    transcriber = await pipeline('automatic-speech-recognition', CPU_MODEL, {
      device: 'wasm',
      dtype: 'q8',
      progress_callback,
    });
    self.postMessage({ type: 'model-ready', backend: 'your processor', model: 'base' });
  })().catch((error) => {
    loading = null;
    throw error;
  });
  return loading;
}

self.onmessage = async ({ data }) => {
  if (data.type === 'init') {
    try {
      await load(data);
    } catch (error) {
      if (error.message !== 'gpu-slow') self.postMessage({ type: 'error', error: `Couldn't load Whisper: ${error.message}` });
    }
    return;
  }

  if (data.type === 'transcribe') {
    try {
      await load(data);
      const samples = data.audio;
      const sentence = onGpu && typeof data.prompt === 'string' ? data.prompt.slice(0, 1000) : '';
      if (sentence) wrapGenerate();
      const promptOpts = sentence ? { decoder_input_ids: promptIds(sentence) } : {};
      const keep = sentence ? notPromptEcho(sentence) : () => true;
      const duration = samples.length / SAMPLE_RATE;
      const segments = [];

      // A short first block, so the first words show up early; the rest go in full-size blocks.
      const blocks = Array.from(splitAtQuietPoints(samples, BLOCK_SECONDS));
      if (blocks.length && (blocks[0].end - blocks[0].start) / SAMPLE_RATE > FIRST_BLOCK_SECONDS * 1.5) {
        const first = blocks[0];
        const head = Array.from(splitAtQuietPoints(samples.subarray(first.start, first.end), FIRST_BLOCK_SECONDS))[0];
        if (head && head.end > 0 && first.start + head.end < first.end) {
          blocks.splice(0, 1, { start: first.start, end: first.start + head.end }, { start: first.start + head.end, end: first.end });
        }
      }

      for (const { start, end } of blocks) {
        const offset = start / SAMPLE_RATE;
        const blockEnd = end / SAMPLE_RATE;
        const audio = samples.subarray(start, end);

        if (!isSilent(audio)) {
          const result = await transcriber(audio, { chunk_length_s: 30, stride_length_s: 5, return_timestamps: true, ...promptOpts });
          const fresh = toSegments(result, offset, blockEnd).filter(keep);
          segments.push(...fresh);
          self.postMessage({ type: 'partial', segments: fresh });
        }
        self.postMessage({ type: 'progress', progress: blockEnd / duration });
      }

      self.postMessage({ type: 'complete', result: { segments: dropRepeats(segments), duration: round(duration), method: 'whisper' } });
    } catch (error) {
      if (error.message === 'gpu-slow') return;
      self.postMessage({ type: 'error', error: `Transcription failed: ${error.message}` });
    }
  }
};
