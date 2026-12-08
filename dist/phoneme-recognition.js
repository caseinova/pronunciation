import { parsePhones } from './speech.js';

export function normalizeAudio(samples) {
  const mean = samples.reduce((sum, value) => sum + value, 0) / samples.length;
  const energy = samples.reduce((sum, value) => sum + (value - mean) ** 2, 0) / samples.length;
  const scale = Math.sqrt(energy + 1e-7);
  return samples.map((sample) => (sample - mean) / scale);
}

export function makeSymbolList(vocab) {
  const symbols = [];
  for (const [symbol, id] of Object.entries(vocab)) symbols[id] = symbol;
  return symbols;
}

export function decodePhonemes(logits, symbols, blank) {
  const classes = logits.dims.at(-1);
  const tokens = [];
  let previous = blank;
  for (let offset = 0; offset < logits.data.length; offset += classes) {
    let best = 0;
    for (let id = 1; id < classes; id++) {
      if (logits.data[offset + id] > logits.data[offset + best]) best = id;
    }
    const symbol = symbols[best];
    if (best !== previous && best !== blank && symbol && !symbol.startsWith('<')) tokens.push(symbol);
    previous = best;
  }
  return tokens.flatMap(parsePhones);
}
