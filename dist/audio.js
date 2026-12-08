export const secondsLimit = 20;
export const maxAudioDuration = secondsLimit + 0.75;
export const sampleRate = 16_000;

export async function decodeAudio(blob) {
  if (!blob.size) throw new Error('No audio was captured. Try recording again.');
  if (blob.size > 30_000_000) throw new Error('Choose an audio file smaller than 30 MB.');
  const context = new AudioContext();
  let decoded;
  try {
    decoded = await context.decodeAudioData(await blob.arrayBuffer());
  } catch {
    throw new Error('This audio format could not be opened. Try WAV, MP3, or WebM.');
  } finally {
    await context.close().catch(() => {});
  }

  if (decoded.duration > maxAudioDuration) throw new Error(`Choose a recording under ${secondsLimit} seconds.`);
  if (decoded.duration < 0.35) throw new Error('That recording was too short. Read the sentence aloud and try again.');

  const offline = new OfflineAudioContext(1, Math.ceil(decoded.duration * sampleRate), sampleRate);
  const source = offline.createBufferSource();
  source.buffer = decoded;
  source.connect(offline.destination);
  source.start();
  const mono = (await offline.startRendering()).getChannelData(0);
  let first = mono.length;
  let last = 0;
  const window = 320;
  for (let start = 0; start + window <= mono.length; start += window) {
    let squares = 0;
    for (let i = start; i < start + window; i++) squares += mono[i] ** 2;
    if (squares / window > 0.000009) {
      first = Math.min(first, start);
      last = start + window;
    }
  }
  if (last - first < sampleRate * 0.12) {
    throw new Error('I couldn’t detect speech. Check your microphone and try again.');
  }
  const padding = Math.round(sampleRate * 0.2);
  return mono.slice(Math.max(0, first - padding), Math.min(mono.length, last + padding));
}
