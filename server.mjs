import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
const root = fileURLToPath(new URL('./dist/', import.meta.url));
const port = Number(process.env.PORT || 4173);
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png' };
const server = createServer((req, res) => {
  let pathname;
  try { pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname); } catch { res.writeHead(400).end(); return; }
  const file = resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
  if ((!file.startsWith(resolve(root) + sep)) || !existsSync(file) || !statSync(file).isFile()) { res.writeHead(404).end('Not found'); return; }
  res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
  createReadStream(file).pipe(res);
});
server.on('error', error => {
  if (error.code === 'EADDRINUSE') {
    console.log(`Port ${port} is already in use. If the game is already open, use its browser tab.`);
    if (process.argv.includes('--open') && process.platform === 'win32') spawn('explorer.exe', [`http://127.0.0.1:${port}`], { windowsHide: true });
  } else console.error(error.message);
  process.exitCode = 1;
});
server.listen(port, '127.0.0.1', () => {
  console.log(`云阶 Local: http://127.0.0.1:${port}`);
  console.log('Keep this window open while playing. Press Ctrl+C to stop.');
  if (process.argv.includes('--open') && process.platform === 'win32') spawn('explorer.exe', [`http://127.0.0.1:${port}`], { windowsHide: true });
});
