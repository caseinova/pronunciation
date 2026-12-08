export const usesLocalServer = true;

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
      ? 'The local server took too long. Try a shorter recording.'
      : 'Could not reach the local Soundcheck server. Make sure it is running.');
  }
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result;
}

export function referenceFromText(sentence, accent) {
  return post('./api/reference', 'application/json', JSON.stringify({ sentence, accent }));
}

export async function recognizeAudio(samples, onProgress) {
  onProgress('Analyzing on this computer…');
  const result = await post('./api/recognize', 'application/octet-stream', samples);
  return result.phones;
}
