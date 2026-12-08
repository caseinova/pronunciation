import { decodePhonemes, makeSymbolList, normalizeAudio } from './phoneme-recognition.js';

const runtime = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/';
const checkpoint = 'https://huggingface.co/OpenPronounce/wav2vec2-base-phones-en/resolve/2e12ec2f203c8bf6019647add921482fa593da21/';
const weights = `${checkpoint}onnx/model_int8.onnx`;
let recognizer;

function progress(text) {
  self.postMessage({ type: 'progress', text });
}

async function downloadModel() {
  const cache = await self.caches?.open('soundcheck-phoneme-model-v1').catch(() => null);
  const cached = await cache?.match(weights).catch(() => null);
  if (cached) {
    progress('Opening the saved speech model…');
    return new Uint8Array(await cached.arrayBuffer());
  }

  progress('Downloading the speech model · 123 MB…');
  const response = await fetch(weights);
  if (!response.ok) throw new Error(`Speech model download failed (${response.status}).`);
  const length = Number(response.headers.get('Content-Length'));
  let bytes;
  if (length && response.body) {
    bytes = new Uint8Array(length);
    const reader = response.body.getReader();
    let received = 0;
    let last = -5;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes.set(value, received);
      received += value.length;
      const percent = Math.floor(received / length * 100);
      if (percent - last >= 5 || percent === 100) {
        progress(`Downloading the speech model · ${percent}%`);
        last = percent;
      }
    }
    if (received !== length) throw new Error('The speech model download was incomplete.');
  } else {
    bytes = new Uint8Array(await response.arrayBuffer());
  }
  cache?.put(weights, new Response(bytes)).catch(() => {});
  return bytes;
}

async function loadRecognizer() {
  const [ort, vocab, model] = await Promise.all([
    import(`${runtime}ort.wasm.min.mjs`),
    fetch(`${checkpoint}vocab.json`).then((response) => {
      if (!response.ok) throw new Error('The phoneme vocabulary could not be downloaded.');
      return response.json();
    }),
    downloadModel(),
  ]);
  progress('Preparing the speech model…');
  ort.env.wasm.wasmPaths = runtime;
  ort.env.wasm.numThreads = 1;
  const session = await ort.InferenceSession.create(model, { executionProviders: ['wasm'] });
  return { ort, session, symbols: makeSymbolList(vocab), blank: vocab['<pad>'] };
}

async function recognize(samples) {
  const { ort, session, symbols, blank } = await (recognizer ??= loadRecognizer());
  progress('Listening for phonemes…');
  const input = new ort.Tensor('float32', normalizeAudio(samples), [1, samples.length]);
  const { logits } = await session.run({ input_values: input }, ['logits']);
  return decodePhonemes(logits, symbols, blank);
}

self.onmessage = async ({ data }) => {
  try {
    self.postMessage({ type: 'result', phones: await recognize(data.samples) });
  } catch (error) {
    recognizer = undefined;
    self.postMessage({ type: 'error', text: error.message || 'Speech analysis failed.' });
  }
};
