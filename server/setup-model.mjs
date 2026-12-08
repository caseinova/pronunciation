import { createHash, randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, rename, rm } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { modelDirectory, modelFiles } from './model-files.mjs';

async function checksum(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

async function install({ name, source, sha256 }) {
  const destination = new URL(name, modelDirectory);
  const existingHash = await checksum(destination).catch((error) => {
    if (error.code !== 'ENOENT') throw error;
    return null;
  });
  if (existingHash === sha256) return;

  console.log(`Downloading ${name}…`);
  const temporary = new URL(`.${name}.${randomUUID()}.partial`, modelDirectory);
  try {
    const response = await fetch(source, { signal: AbortSignal.timeout(180_000) });
    if (!response.ok || !response.body) throw new Error(`Download failed (HTTP ${response.status}).`);
    await pipeline(response.body, createWriteStream(temporary, { flags: 'wx' }));
    if (await checksum(temporary) !== sha256) throw new Error(`Checksum mismatch for ${name}.`);
    await rename(temporary, destination);
  } finally {
    await rm(temporary, { force: true });
  }
}

try {
  await mkdir(modelDirectory, { recursive: true });
  for (const model of modelFiles) await install(model);
  console.log('The local speech model is ready. Run npm start to use Soundcheck.');
} catch (error) {
  console.error(`Could not install the speech model. ${error.message}`);
  if (error.cause?.message) console.error(error.cause.message);
  process.exitCode = 1;
}
