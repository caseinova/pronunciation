import { buildReference } from './speech.js';

const phonemizerUrl = 'https://cdn.jsdelivr.net/npm/phonemizer@1.2.1/dist/phonemizer.js';
let phonemizerImport;
let acousticWorker;

export const audioProcessing = 'browser';

export async function referenceFromText(sentence, accent) {
  let phonemize;
  try {
    ({ phonemize } = await (phonemizerImport ??= import(phonemizerUrl)));
  } catch (error) {
    phonemizerImport = undefined;
    throw error;
  }
  return buildReference(sentence, accent, phonemize);
}

export function recognizeAudio(samples, onProgress) {
  acousticWorker ??= new Worker(new URL('./acoustic.worker.js', import.meta.url), { type: 'module' });
  return new Promise((resolve, reject) => {
    const worker = acousticWorker;
    function abort(error) {
      clearTimeout(timeout);
      worker.terminate();
      acousticWorker = undefined;
      reject(error);
    }
    const timeout = setTimeout(() => abort(new Error('Speech analysis timed out. Check your connection and try again.')), 240_000);
    worker.onmessage = ({ data }) => {
      if (data.type === 'progress') {
        onProgress(data.text);
        return;
      }
      clearTimeout(timeout);
      if (data.type === 'result') resolve(data.phones);
      else reject(new Error(data.text || 'Speech analysis failed.'));
    };
    worker.onerror = () => abort(new Error('This browser could not start speech analysis. Try Chrome or Edge.'));
    worker.postMessage({ samples }, [samples.buffer]);
  });
}
