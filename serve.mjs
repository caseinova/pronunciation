import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { phonemize } from 'phonemizer';
import { maxAudioDuration, sampleRate } from './dist/audio.js';
import { buildReference, getWords } from './dist/speech.js';
import { checkModelFiles } from './server/model-files.mjs';
import { recognize } from './server/recognizer.mjs';

const contentTypes = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
]);
const port = Number(process.env.PORT || 4173);
const renderUrl = process.env.RENDER_EXTERNAL_URL ? new URL(process.env.RENDER_EXTERNAL_URL) : null;
const listenHost = renderUrl ? '0.0.0.0' : '127.0.0.1';
const hosts = new Set(renderUrl ? [renderUrl.host] : [`127.0.0.1:${port}`, `localhost:${port}`]);
const audioBodyLimit = Math.ceil(maxAudioDuration * sampleRate) * Float32Array.BYTES_PER_ELEMENT;
let recognizing = false;

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function json(response, status, value) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  }).end(JSON.stringify(value));
}

async function readBody(request, type, maxBytes) {
  if (request.headers['content-type']?.split(';')[0].trim().toLowerCase() !== type) {
    throw new RequestError(415, 'Unsupported request format.');
  }
  if (Number(request.headers['content-length']) > maxBytes) {
    throw new RequestError(413, 'The request is too large.');
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > maxBytes) throw new RequestError(413, 'The request is too large.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, size);
}

async function reference(request) {
  const body = await readBody(request, 'application/json', 4_096);
  let input;
  try {
    input = JSON.parse(body.toString('utf8'));
  } catch {
    throw new RequestError(400, 'The sentence could not be read.');
  }
  const sentence = input?.sentence;
  const accent = input?.accent;
  if (typeof sentence !== 'string' || sentence.length > 240 || !getWords(sentence).length) {
    throw new RequestError(400, 'Enter an English sentence up to 240 characters long.');
  }
  if (accent !== 'en-us' && accent !== 'en-gb') {
    throw new RequestError(400, 'Choose US English or UK English.');
  }
  return buildReference(sentence, accent, phonemize);
}

async function recognition(request) {
  const body = await readBody(request, 'application/octet-stream', audioBodyLimit);
  if (body.length < 800 || body.length % Float32Array.BYTES_PER_ELEMENT !== 0) {
    throw new RequestError(400, 'The recording did not contain enough audio.');
  }
  const samples = new Float32Array(body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength));
  if (!samples.every(Number.isFinite)) throw new RequestError(400, 'The recording could not be decoded.');
  if (recognizing) throw new RequestError(429, 'Another recording is being analyzed. Try again in a moment.');
  recognizing = true;
  try {
    return { phones: await recognize(samples) };
  } finally {
    recognizing = false;
  }
}

const api = new Map([['/api/reference', reference], ['/api/recognize', recognition]]);

async function servePage(path, response) {
  const file = path === '/' ? 'index.html' : path.slice(1);
  const contentType = contentTypes.get(file.slice(file.lastIndexOf('.')));
  if (!/^[\w.-]+$/.test(file) || !contentType) {
    response.writeHead(404).end('File not found');
    return;
  }
  try {
    const source = file === 'engine.js' ? './server/client-engine.js' : `./dist/${file}`;
    const data = await readFile(new URL(source, import.meta.url));
    response.writeHead(200, {
      'Content-Type': contentType,
      'Cache-Control': 'no-cache',
      'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'",
    }).end(data);
  } catch {
    response.writeHead(404).end('File not found');
  }
}

async function handleRequest(request, response) {
  const { host, origin } = request.headers;
  const expectedOrigin = renderUrl?.origin ?? `http://${host}`;
  if (!hosts.has(host) || (origin && origin !== expectedOrigin)) {
    request.resume();
    json(response, 403, { error: 'Open Soundcheck using its configured address.' });
    return;
  }
  const path = (request.url ?? '').split('?')[0];
  const endpoint = api.get(path);
  if (request.method === 'GET' && !endpoint) {
    await servePage(path, response);
  } else if (request.method === 'POST' && endpoint) {
    try {
      json(response, 200, await endpoint(request));
    } catch (error) {
      request.resume();
      if (error instanceof RequestError) {
        json(response, error.status, { error: error.message });
        return;
      }
      console.error(error);
      json(response, 500, { error: 'The speech engine failed. Try again in a moment.' });
    }
  } else {
    request.resume();
    json(response, 405, { error: 'Unsupported request method.' });
  }
}

try {
  await checkModelFiles();
} catch (error) {
  console.error(error.message);
  process.exit(1);
}

const server = createServer({ requestTimeout: 30_000 }, handleRequest);
server.on('error', (error) => {
  console.error(error.code === 'EADDRINUSE'
    ? `Port ${port} is already in use. Stop the other Soundcheck server or choose a different PORT.`
    : error.message);
  process.exitCode = 1;
});
server.listen(port, listenHost, () => {
  console.log(renderUrl
    ? `Soundcheck is listening on ${listenHost}:${port}`
    : `Soundcheck is ready at http://${listenHost}:${port}`);
});
