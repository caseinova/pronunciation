import { compare } from './alignment.js';
import { decodeAudio, secondsLimit } from './audio.js';
import { audioProcessing, recognizeAudio, referenceFromText } from './engine.js';
import { getWords, makeReference } from './speech.js';

const find = (id) => document.getElementById(id);
const sentence = find('sentence');
const accent = find('accent');
const example = find('example');
const record = find('record');
const listen = find('listen');
const upload = find('upload');
const audioFile = find('audio-file');
const status = find('record-status');
const errorMessage = find('record-error');
const feedbackSentence = find('feedback-sentence');
const feedbackNote = find('feedback-note');
const defaultSentence = 'She sells seashells by the seashore.';
const exampleReference = makeReference(defaultSentence, getWords(defaultSentence), [
  ['ʃ', 'i'], ['s', 'ɛ', 'l', 'z'], ['s', 'i', 'ʃ', 'ɛ', 'l', 'z'], ['b', 'aɪ'], ['ð', 'ə'], ['s', 'i', 'ʃ', 'o', 'ɹ'],
]);
const exampleHeard = [...exampleReference.phones];
exampleHeard[8] = 's';

let state = 'idle';
let reference;
let referenceRequest;
let revision = 0;
let textTimer;
let recorder;
let recordingTimer;
let stopMeter;

function makeWave(container, heights, fade = false) {
  return heights.map((height, index) => {
    const bar = document.createElement('i');
    bar.style.setProperty('--height', `${height}px`);
    if (fade) bar.style.setProperty('--opacity', 0.25 + 0.7 * index / heights.length);
    container.append(bar);
    return bar;
  });
}

makeWave(find('hero-wave'), Array.from({ length: 57 }, (_, index) => {
  const envelope = 10 + 105 * Math.exp(-(((index - 29) / 10) ** 2)) + 58 * Math.exp(-(((index - 45) / 5) ** 2));
  return 5 + Math.abs(Math.sin(index * 1.41) * Math.sin(index * .33 + 1.2)) * envelope;
}), true);
const idleBars = [5, 10, 18, 9, 23, 12, 27, 17, 31, 12, 19];
const meterBars = [
  ...makeWave(find('left-wave'), idleBars),
  ...makeWave(find('right-wave'), [...idleBars].reverse()),
];

function showError(message = '') {
  errorMessage.textContent = message;
  errorMessage.hidden = !message;
}

function syncControls() {
  const hasSentence = getWords(sentence.value).length > 0;
  const busy = state !== 'idle';
  const hasMic = Boolean(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);
  sentence.readOnly = busy;
  accent.disabled = busy;
  example.disabled = busy;
  listen.disabled = busy || !hasSentence || !window.speechSynthesis;
  upload.disabled = busy || !hasSentence;
  record.disabled = state !== 'recording' && (busy || !hasSentence || !hasMic);
  if (!busy) status.textContent = hasMic ? 'Tap to record' : 'Microphone unavailable';
  record.dataset.active = String(state === 'recording');
  record.setAttribute('aria-label', state === 'recording' ? 'Stop recording and analyze' : 'Start recording');
  record.querySelector('use').setAttribute('href', state === 'recording' ? '#stop-icon' : '#mic-icon');
}

function setState(next, label) {
  state = next;
  if (label) status.textContent = label;
  syncControls();
}

function renderPhones(container, phones, matched, owners, empty) {
  container.replaceChildren();
  if (!phones.length) {
    const placeholder = document.createElement('span');
    placeholder.className = 'phone-placeholder';
    placeholder.textContent = empty;
    container.append(placeholder);
    return;
  }
  const chips = phones.map((phone, index) => {
    const chip = document.createElement('span');
    chip.className = 'phone-chip';
    chip.textContent = phone;
    if (owners && owners[index - 1] !== owners[index]) chip.classList.add('word-start');
    if (matched && !matched.has(index)) {
      chip.classList.add('unmatched');
      chip.title = 'Unmatched sound';
    }
    return chip;
  });
  container.append(...chips);
}

function renderFeedback(target, result, isExample = false, pendingText = 'Enter a sentence to see its phonemes.') {
  find('example-label').hidden = !isExample;
  find('score').hidden = !result;
  if (result) find('score-value').textContent = `${result.percentage}%`;

  feedbackSentence.replaceChildren();
  feedbackSentence.classList.toggle('is-empty', !target);
  if (target) {
    let cursor = 0;
    target.words.forEach((word, index) => {
      feedbackSentence.append(target.sentence.slice(cursor, word.start));
      if (result?.affected.has(index)) {
        const mark = document.createElement('mark');
        mark.textContent = word.text;
        mark.title = 'Try this word again';
        feedbackSentence.append(mark);
      } else {
        feedbackSentence.append(word.text);
      }
      cursor = word.end;
    });
    feedbackSentence.append(target.sentence.slice(cursor));
  } else {
    feedbackSentence.textContent = pendingText;
  }

  const notes = [];
  if (result?.affected.size) notes.push('Try the underlined words again.');
  if (result?.extra) notes.push(`${result.extra} extra ${result.extra === 1 ? 'sound' : 'sounds'} detected.`);
  if (result && !notes.length) notes.push('All reference sounds matched.');
  feedbackNote.textContent = notes.join(' ');
  feedbackNote.hidden = !notes.length;
  renderPhones(find('expected-phones'), target?.phones ?? [], result?.expectedMatches, target?.owners, '—');
  renderPhones(find('heard-phones'), result?.heard ?? [], result?.heardMatches, null, 'Your recording will appear here.');
}

function loadExample() {
  clearTimeout(textTimer);
  revision++;
  referenceRequest = undefined;
  sentence.value = defaultSentence;
  accent.value = 'en-us';
  reference = exampleReference;
  showError();
  find('character-count').textContent = `${sentence.value.length} / ${sentence.maxLength}`;
  syncControls();
  renderFeedback(reference, compare(reference, exampleHeard), true);
}

function prepareReference() {
  if (reference) return Promise.resolve(reference);
  if (referenceRequest) return referenceRequest;
  const version = revision;
  renderFeedback(null, null, false, 'Preparing the reference phonemes…');
  referenceRequest = referenceFromText(sentence.value, accent.value).then((target) => {
    if (!target.phones.length) throw new Error('Enter a short English sentence to get reference phonemes.');
    if (version === revision) {
      reference = target;
      renderFeedback(target);
    }
    return target;
  }).catch((error) => {
    if (version === revision) {
      referenceRequest = undefined;
      const message = audioProcessing === 'browser'
        ? 'The reference could not be prepared. Check your connection and try again.'
        : error.message;
      renderFeedback(null, null, false, message);
    }
    throw error;
  });
  return referenceRequest;
}

function editSentence() {
  clearTimeout(textTimer);
  revision++;
  reference = undefined;
  referenceRequest = undefined;
  showError();
  find('character-count').textContent = `${sentence.value.length} / ${sentence.maxLength}`;
  syncControls();
  if (getWords(sentence.value).length) {
    renderFeedback(null, null, false, 'Preparing the reference phonemes…');
    textTimer = setTimeout(() => prepareReference().catch(() => {}), 300);
  } else {
    renderFeedback(null);
  }
}

function startMeter(stream) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return () => {};
  let context;
  let frame;
  try {
    context = new AudioContext();
    const analyser = context.createAnalyser();
    analyser.fftSize = 256;
    context.createMediaStreamSource(stream).connect(analyser);
    const bins = new Uint8Array(analyser.frequencyBinCount);
    function draw() {
      analyser.getByteFrequencyData(bins);
      meterBars.forEach((bar, index) => {
        const band = Math.abs(index - 10.5) + 1;
        bar.style.setProperty('--height', `${4 + bins[Math.floor(band * 1.7)] * .108}px`);
      });
      frame = requestAnimationFrame(draw);
    }
    draw();
  } catch {
    void context?.close().catch(() => {});
    return () => {};
  }
  return () => {
    cancelAnimationFrame(frame);
    void context.close().catch(() => {});
    meterBars.forEach((bar, index) => {
      bar.style.setProperty('--height', `${idleBars[index < idleBars.length ? index : meterBars.length - 1 - index]}px`);
    });
  };
}

async function analyze(blob) {
  showError();
  setState('processing', 'Preparing your recording…');
  try {
    const [target, samples] = await Promise.all([prepareReference(), decodeAudio(blob)]);
    const heard = await recognizeAudio(samples, (message) => { status.textContent = message; });
    if (!heard.length) throw new Error('I couldn’t identify any sounds. Try reading clearly and recording again.');
    renderFeedback(target, compare(target, heard));
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error || '');
    showError(detail === 'Failed to fetch' || detail.includes('dynamically imported module')
      ? 'The speech libraries could not be downloaded. Check your connection and try again.'
      : detail || 'The recording could not be analyzed. Please try again.');
  } finally {
    setState('idle');
  }
}

async function toggleRecording() {
  if (state === 'recording' && recorder?.state === 'recording') {
    setState('processing', 'Finishing your recording…');
    recorder.stop();
    return;
  }
  if (state !== 'idle') return;
  window.speechSynthesis?.cancel();
  showError();
  setState('permission', 'Waiting for microphone access…');
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    recorder = new MediaRecorder(stream);
    const chunks = [];
    let failed = false;
    const cleanUp = () => {
      clearInterval(recordingTimer);
      stopMeter?.();
      stopMeter = undefined;
      stream.getTracks().forEach((track) => track.stop());
      recorder = undefined;
    };
    recorder.addEventListener('dataavailable', (event) => { if (event.data.size) chunks.push(event.data); });
    recorder.addEventListener('stop', () => {
      const type = recorder?.mimeType || chunks[0]?.type;
      cleanUp();
      if (!failed) void analyze(new Blob(chunks, { type }));
    }, { once: true });
    recorder.addEventListener('error', () => {
      failed = true;
      cleanUp();
      showError('The microphone stopped working. Try recording again or choose an audio file.');
      setState('idle');
    }, { once: true });
    recorder.start();
    stopMeter = startMeter(stream);
    setState('recording', 'Recording · 0:00');
    const start = performance.now();
    recordingTimer = setInterval(() => {
      const elapsed = Math.floor((performance.now() - start) / 1000);
      if (elapsed >= secondsLimit && state === 'recording') {
        void toggleRecording();
      } else if (state === 'recording') {
        status.textContent = `Recording · 0:${String(elapsed).padStart(2, '0')}`;
      }
    }, 150);
  } catch (error) {
    stream?.getTracks().forEach((track) => track.stop());
    recorder = undefined;
    showError(error.name === 'NotAllowedError'
      ? 'Allow microphone access in your browser, or use an audio file.'
      : 'No microphone could be opened. Check your audio settings or use an audio file.');
    setState('idle');
  }
}

function playReference() {
  const synthesis = window.speechSynthesis;
  synthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(sentence.value);
  utterance.lang = accent.value;
  utterance.rate = .87;
  const voice = synthesis.getVoices().find((candidate) => candidate.localService && candidate.lang.toLowerCase() === accent.value);
  if (audioProcessing === 'local' && !voice) {
    showError('Install an offline voice for the selected English accent to play the reference.');
    return;
  }
  if (voice) utterance.voice = voice;
  showError();
  utterance.onerror = ({ error }) => {
    if (error !== 'canceled' && error !== 'interrupted') showError('Reference playback is unavailable in this browser.');
  };
  synthesis.speak(utterance);
}

sentence.addEventListener('input', editSentence);
accent.addEventListener('change', editSentence);
example.addEventListener('click', loadExample);
listen.addEventListener('click', playReference);
record.addEventListener('click', toggleRecording);
upload.addEventListener('click', () => audioFile.click());
audioFile.addEventListener('change', () => {
  const [file] = audioFile.files;
  audioFile.value = '';
  if (file && state === 'idle') {
    window.speechSynthesis?.cancel();
    void analyze(file);
  }
});
const privacyMessages = {
  browser: 'Audio is processed in your browser.',
  local: 'Audio is processed on this computer.',
  hosted: 'Audio is sent to the server for analysis.',
};
find('privacy-message').textContent = privacyMessages[audioProcessing];
loadExample();
