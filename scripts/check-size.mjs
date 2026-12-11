// Budget (SPEC §16): initial JS ≤ 180 KB gzipped. Initial = scripts referenced by dist/index.html + their static imports.
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';

const dist = join(import.meta.dirname, '..', 'apps', 'web', 'dist');
const html = readFileSync(join(dist, 'index.html'), 'utf8');
const seen = new Set();
const queue = [...html.matchAll(/<script[^>]+src="([^"]+)"/g), ...html.matchAll(/<link[^>]+rel="modulepreload"[^>]+href="([^"]+)"/g)].map((m) => m[1]);
let total = 0;
while (queue.length) {
  const url = queue.shift();
  const file = url.replace(/^.*\/assets\//, 'assets/');
  if (seen.has(file) || !file.endsWith('.js')) continue;
  seen.add(file);
  const src = readFileSync(join(dist, file));
  total += gzipSync(src).length;
  for (const m of src.toString().matchAll(/(?:^|[;\s])import\s*(?:[\w*{}\s,$]+from\s*)?["']\.\/([^"']+\.js)["']/g)) queue.push(`assets/${m[1]}`);
}
const kb = (total / 1024).toFixed(1);
const limit = 180;
console.log(`initial JS: ${kb} KB gzipped across ${seen.size} file(s) (budget ${limit} KB)`);
if (total / 1024 > limit) {
  console.error('over budget');
  process.exit(1);
}
