import { readdir, readFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve, relative, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const publicDirectory = resolve(root, 'public');
const contentTypes = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
};
async function files(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const result = [];
  for (const entry of entries) {
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) result.push(...await files(path));
    else if (entry.isFile()) result.push(path);
  }
  return result;
}
const assets = {};
for (const path of (await files(publicDirectory)).sort()) {
  const extension = extname(path);
  if (!contentTypes[extension]) continue;
  assets[relative(publicDirectory, path).split('\\').join('/')] = {
    type: contentTypes[extension], data: (await readFile(path)).toString('base64'),
  };
}
// public/_headers is the single source for security headers; pages the Worker serves itself reuse its /* block.
const headers = {};
let inGlobalBlock = false;
for (const line of (await readFile(resolve(publicDirectory, '_headers'), 'utf8')).split('\n')) {
  if (/^\S/.test(line)) inGlobalBlock = line.trim() === '/*';
  else if (inGlobalBlock && line.includes(':')) {
    const separator = line.indexOf(':');
    headers[line.slice(0, separator).trim()] = line.slice(separator + 1).trim();
  }
}
const template = await readFile(resolve(root, 'worker/index.js'), 'utf8');
const api = (await readFile(resolve(root, 'worker/impact-api.js'), 'utf8')).replace(/^export\s+/gm, '');
const output = template
  .replace('/*__ASSETS__*/', `const STATIC_ASSETS = ${JSON.stringify(assets)};`)
  .replace('/*__STATIC_HEADERS__*/', () => `const STATIC_HEADERS = ${JSON.stringify(headers)};`)
  .replace('/*__IMPACT_API__*/', () => api);
await mkdir(resolve(root, 'dist/server'), { recursive: true });
await writeFile(resolve(root, 'dist/server/index.js'), output);
console.log(`Built Worker with ${Object.keys(assets).length} assets; ${(Buffer.byteLength(output) / 1048576).toFixed(2)} MiB, ${(gzipSync(output).length / 1048576).toFixed(2)} MiB gzipped.`);
