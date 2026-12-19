// Lokaler Server für das eigene WLAN: liefert public/ aus und erneuert das Programm alle drei Stunden.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { update } from './update.mjs';

const PORT = Number(process.env.PORT) || 8765;
const DIST = process.argv.includes('--dist'); // Online-Version lokal ansehen
const INTERVAL = 3 * 60 * 60 * 1000;
const FILES = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/style.css': ['style.css', 'text/css; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/logic.js': ['logic.js', 'text/javascript; charset=utf-8'],
  '/config.js': ['config.js', 'text/javascript; charset=utf-8'],
  '/crypto.js': ['crypto.js', 'text/javascript; charset=utf-8'],
  '/programm.enc.json': ['programm.enc.json', 'application/json; charset=utf-8'],
  '/poster.js': ['poster.js', 'text/javascript; charset=utf-8'],
  '/fonts/archivo-latin-wdth-normal.woff2': ['fonts/archivo-latin-wdth-normal.woff2', 'font/woff2'],
  '/fonts/archivo-latin-ext-wdth-normal.woff2': ['fonts/archivo-latin-ext-wdth-normal.woff2', 'font/woff2'],
  '/cinemas.js': ['cinemas.js', 'text/javascript; charset=utf-8'],
  '/sw.js': ['sw.js', 'text/javascript; charset=utf-8'],
  '/manifest.webmanifest': ['manifest.webmanifest', 'application/manifest+json'],
  '/icon-180.png': ['icon-180.png', 'image/png'],
  '/icon-192.png': ['icon-192.png', 'image/png'],
  '/icon-maskable-192.png': ['icon-maskable-192.png', 'image/png'],
  '/icon-maskable-512.png': ['icon-maskable-512.png', 'image/png'],
  '/icon-512.png': ['icon-512.png', 'image/png'],
  '/programm.json': ['programm.json', 'application/json; charset=utf-8'],
};
const path = (name) => new URL(`./${DIST ? 'dist' : 'public'}/${name}`, import.meta.url);

createServer(async (req, res) => {
  const from = req.socket.remoteAddress;
  if (from !== '127.0.0.1') console.log(`${new Date().toLocaleTimeString('de-DE')} Zugriff von ${from}: ${req.url} (${req.headers['user-agent'] ?? 'unbekannt'})`);
  const entry = FILES[req.url.split('?')[0]]; // feste Liste: andere Dateien des Macs sind nicht erreichbar
  if (!entry) return res.writeHead(404).end();
  try {
    const body = await readFile(path(entry[0]));
    res.writeHead(200, { 'Content-Type': entry[1], 'Cache-Control': 'no-cache' }).end(body);
  } catch {
    res.writeHead(404).end();
  }
}).listen(PORT, DIST ? '127.0.0.1' : '0.0.0.0', () => {
  console.log(`Auf diesem Mac: http://localhost:${PORT}`);
  for (const list of Object.values(networkInterfaces())) for (const a of list) if (a.family === 'IPv4' && !a.internal) console.log(`Auf dem iPhone im selben WLAN: http://${a.address}:${PORT}`);
});

const refresh = () => update().catch((error) => console.error(error.message));
const age = await stat(path('programm.json')).then((s) => Date.now() - s.mtimeMs, () => Infinity);
if (!DIST) {
  if (age > INTERVAL) await refresh();
  setInterval(refresh, INTERVAL);
}
