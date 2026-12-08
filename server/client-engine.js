const localHost = ['127.0.0.1', 'localhost'].includes(globalThis.location?.hostname);
export const audioProcessing = localHost ? 'local' : 'hosted';

async function post(path, type, body) {
  let response;
  try {
    response = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': type },
      body,
      signal: AbortSignal.timeout(120_000),
    });
  } catch (error) {
    throw new Error(error.name === 'TimeoutError'
      ? 'The speech server took too long. Try again.'
      : 'Could not reach the Soundcheck server. Try again in a moment.');
  }
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result;
}

export function referenceFromText(sentence, accent) {
  return post('./api/reference', 'application/json', JSON.stringify({ sentence, accent }));
}

export async function recognizeAudio(samples, onProgress) {
  onProgress(localHost ? 'Analyzing on this computer…' : 'Analyzing on the server…');
  const result = await post('./api/recognize', 'application/octet-stream', samples);
  return result.phones;
}
