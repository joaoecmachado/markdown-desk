// Vite and Electron together: page edits hot-reload; restart this for main.js or preload.js changes.
import { spawn } from 'node:child_process';
import electron from 'electron';
import { createServer } from 'vite';

const server = await createServer();
await server.listen();
const url = server.resolvedUrls.local[0];
const child = spawn(electron, ['.', ...process.argv.slice(2)], { stdio: 'inherit', env: { ...process.env, ELECTRON_RENDERER_URL: url } });
child.on('exit', async (code) => { await server.close(); process.exit(code ?? 0); });
