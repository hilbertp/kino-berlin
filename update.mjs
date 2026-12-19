// Holt das Programm der 20 Kinos und schreibt public/programm.json.
import { readFile, rename, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { CINEMAS } from './public/cinemas.js';
import { parseCinema, parseFilm } from './parser.mjs';

const BASE = 'https://www.berlin.de/kino/_bin';
const FILE = new URL('./public/programm.json', import.meta.url);

async function httpGet(url) {
  // Die Nutzungsbedingungen von berlin.de verlangen, dass sich Programme zu erkennen geben.
  const res = await fetch(url, { headers: { 'User-Agent': 'BerlinKinoApp/1.0 (Web; automated)' }, signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} für ${url}`);
  return res.text();
}

/** Höchstens drei Anfragen gleichzeitig, um berlin.de zu schonen. */
async function eachLimited(items, work) {
  const queue = [...items];
  await Promise.all(Array.from({ length: 3 }, async () => { while (queue.length) await work(queue.shift()); }));
}

/** Fällt ein Kino aus, bleiben seine alten Termine erhalten und es steht in "failed". */
export async function build(previous, get = httpGet, now = Date.now()) {
  const next = { cinemas: {}, failed: [], films: {}, showings: [] };
  await eachLimited(CINEMAS, async ({ id }) => {
    try {
      const { films, showings } = parseCinema(await get(`${BASE}/kinodetail.php/${id}`), id);
      for (const [filmId, title] of Object.entries(films)) next.films[filmId] = { title, facts: previous?.films?.[filmId]?.facts ?? null };
      next.showings.push(...showings);
      next.cinemas[id] = now;
    } catch (error) {
      console.error(error.message);
      next.failed.push(id);
      const old = previous?.showings?.filter((s) => s[1] === id) ?? [];
      for (const s of old) next.films[s[0]] ??= previous.films[s[0]];
      next.showings.push(...old);
      if (previous?.cinemas?.[id]) next.cinemas[id] = previous.cinemas[id];
    }
  });
  if (next.failed.length < CINEMAS.length) {
    await eachLimited(Object.entries(next.films).filter(([, f]) => !f.facts), async ([id, film]) => {
      try { film.facts = parseFilm(await get(`${BASE}/filmdetail.php/${id}/`)); } catch (error) { console.error(error.message); }
    });
  }
  next.showings.sort((a, b) => a[2].localeCompare(b[2]));
  return next;
}

export async function update() {
  const previous = await readFile(FILE, 'utf8').then(JSON.parse).catch(() => null);
  const next = await build(previous);
  if (!next.showings.length) throw new Error('Kein Programm geladen, alte Datei bleibt unverändert');
  const tmp = new URL('./public/programm.json.tmp', import.meta.url);
  await writeFile(tmp, JSON.stringify(next));
  await rename(tmp, FILE);
  console.log(`${Object.keys(next.films).length} Filme, ${next.showings.length} Vorstellungen, ${next.failed.length} Kinos ausgefallen`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await update();
