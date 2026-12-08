import { access } from 'node:fs/promises';

const checkpoint = 'https://huggingface.co/OpenPronounce/wav2vec2-base-phones-en/resolve/2e12ec2f203c8bf6019647add921482fa593da21/';
export const modelDirectory = new URL('../models/', import.meta.url);
export const modelFiles = [
  {
    name: 'model_int8.onnx',
    source: new URL('onnx/model_int8.onnx', checkpoint),
    sha256: '52103da71501481a503681ac90c6d6fcf01e08bfeeb14d155998cbf7dc6ea811',
  },
  {
    name: 'vocab.json',
    source: new URL('vocab.json', checkpoint),
    sha256: 'd732ab2456c0c017930001dc9af0b41b3b93d25b2eb9740bf9d925508d7d87d0',
  },
];

export async function checkModelFiles() {
  try {
    await Promise.all(modelFiles.map(({ name }) => access(new URL(name, modelDirectory))));
  } catch {
    throw new Error('The local speech model is missing. Run npm run setup once while online.');
  }
}
