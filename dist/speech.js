import { align } from './alignment.js';

const wordPattern = /[\p{L}\p{M}]+(?:['’][\p{L}\p{M}]+)*|\p{N}+(?:[.,]\p{N}+)*/gu;
const phonePattern = /tʃ|dʒ|eɪ|aɪ|ɔɪ|aʊ|oʊ|əʊ|ɪə|eə|ʊə|[^\p{M}\s]/gu;

export function getWords(sentence) {
  return Array.from(sentence.matchAll(wordPattern), (match) => ({
    text: match[0], start: match.index, end: match.index + match[0].length,
  }));
}

export function parsePhones(ipa) {
  return (ipa.normalize('NFC')
    .replace(/[ˈˌːˑ͜͡.˞]/gu, '')
    .replace(/ɚ/gu, 'əɹ').replace(/ɝ/gu, 'ɜɹ')
    .replace(/ɡ/gu, 'g').replace(/ᵻ/gu, 'ɪ')
    .match(phonePattern) ?? []).filter((phone) => /\p{L}/u.test(phone));
}

export function makeReference(sentence, words, groups) {
  const phones = groups.flat();
  const owners = groups.flatMap((group, wordIndex) => group.map(() => wordIndex));
  return { sentence, words, phones, owners };
}

export async function buildReference(sentence, accent, phonemize) {
  const words = getWords(sentence);
  if (!words.length) return makeReference(sentence, words, []);

  const phrase = (await phonemize(sentence.replaceAll('’', "'"), accent))
    .join(' ').trim().split(/\s+/u).map(parsePhones).filter((group) => group.length);
  if (phrase.length === words.length && !words.some((word) => /^\p{N}/u.test(word.text))) {
    return makeReference(sentence, words, phrase);
  }

  // eSpeak may expand a number or group words together. Transfer boundaries
  // from isolated words to the full-phrase pronunciation while retaining context.
  const isolated = await Promise.all(words.map(async (word) =>
    parsePhones((await phonemize(word.text.replaceAll('’', "'"), accent)).join(' '))));
  const standalone = makeReference(sentence, words, isolated);
  const phones = phrase.flat();
  const groups = words.map(() => []);
  for (const operation of align(standalone.phones, phones)) {
    if (operation.kind === 'delete') continue;
    const previous = standalone.owners[operation.expected - 1];
    const next = standalone.owners[operation.expected];
    const owner = operation.kind === 'insert' ? previous ?? next ?? 0 : next;
    groups[owner].push(phones[operation.heard]);
  }
  return makeReference(sentence, words, groups);
}
