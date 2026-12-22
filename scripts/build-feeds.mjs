import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getAllFeeds } from '../lib/feeds.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(__dirname, '..', 'public', 'data');
const outFile = path.join(outDir, 'feeds.json');

await fs.mkdir(outDir, { recursive: true });
const data = await getAllFeeds({ force: true, category: 'all' });

if (!Array.isArray(data.items) || data.items.length === 0) {
  console.error('Refusing to overwrite feeds.json with empty items');
  process.exit(1);
}

await fs.writeFile(outFile, JSON.stringify(data, null, 2), 'utf8');
const ok = data.sources.filter((s) => s.status === 'ok').length;
console.log(`Wrote ${data.items.length} stories from ${ok}/${data.sources.length} sources to ${outFile}`);
