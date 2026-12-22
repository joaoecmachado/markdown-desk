// `npm start` runs the built page; build it when it is missing or older than its source.
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { build } from 'vite';

const time = (p) => { try { return statSync(p).mtimeMs; } catch { return 0; } };
const newest = (dir) => Math.max(...readdirSync(dir, { recursive: true }).map((f) => time(join(dir, f))));
const source = Math.max(newest('src'), time('index.html'), time('vite.config.mts'), time('package-lock.json'));
if (time('renderer/index.html') < source) await build({ logLevel: 'warn' });
