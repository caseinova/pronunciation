import { readFile } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { decodePhonemes, makeSymbolList, normalizeAudio } from '../dist/phoneme-recognition.js';
import { modelDirectory } from './model-files.mjs';

let recognizer;

async function loadRecognizer() {
  const modelPath = fileURLToPath(new URL('model_int8.onnx', modelDirectory));
  const vocabPath = new URL('vocab.json', modelDirectory);
  const [ort, vocab] = await Promise.all([
    import('onnxruntime-node'),
    readFile(vocabPath, 'utf8').then(JSON.parse),
  ]);
  const session = await ort.InferenceSession.create(modelPath, {
    executionProviders: ['cpu'],
    intraOpNumThreads: Math.min(4, availableParallelism()),
  });
  return { ort, session, symbols: makeSymbolList(vocab), blank: vocab['<pad>'] };
}

export async function recognize(samples) {
  recognizer ??= loadRecognizer().catch((error) => {
    recognizer = undefined;
    throw error;
  });
  const { ort, session, symbols, blank } = await recognizer;
  const input = new ort.Tensor('float32', normalizeAudio(samples), [1, samples.length]);
  const { logits } = await session.run({ input_values: input }, ['logits']);
  return decodePhonemes(logits, symbols, blank);
}
