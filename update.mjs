// Holt das Programm der 20 Kinos und schreibt public/programm.json.
import { readFile, rename, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { CINEMAS } from './public/cinemas.js';
import { parseCinema, parseFilm } from './parser.mjs';

const BASE = 'https://www.berlin.de/kino/_bin';
const FILE = new URL('./public/programm.json', import.meta.url);

const PAUSE_MS = 6000;
let pause = PAUSE_MS;
const MAX_FACTS = 25; // neue Filmseiten je Durchlauf, der Rest folgt beim nächsten Mal
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const BUDGET_MS = 8 * 60_000; // danach wird veröffentlicht, was da ist
const STALE_MS = 12 * 60 * 60_000; // erst ab diesem Alter gilt ein Kino als nicht aktualisiert
let refused = false;
let deadline = Infinity;

/** Eine Anfrage nach der anderen, mit Pause. Bei 429 so lange warten, wie der Server verlangt, und notfalls aufhören. */
async function httpGet(url) {
  for (let attempt = 0; ; attempt++) {
    if (refused || Date.now() + pause > deadline) throw new Error(`Auf den nächsten Durchlauf verschoben: ${url}`);
    await sleep(pause);
    // Die Nutzungsbedingungen von berlin.de verlangen, dass sich Programme zu erkennen geben.
    const res = await fetch(url, { headers: { 'User-Agent': 'BerlinKinoApp/1.0 (Web; automated)' }, signal: AbortSignal.timeout(30_000) });
    if (res.ok) {
      pause = Math.max(PAUSE_MS, pause * 0.8);
      return res.text();
    }
    const wait = Number(res.headers.get('retry-after')) || 60;
    if (res.status !== 429) throw new Error(`HTTP ${res.status} für ${url}`);
    console.error(`HTTP 429, verlangte Wartezeit: ${res.headers.get('retry-after') ?? 'keine Angabe'}`);
    pause = Math.min(pause * 2, 48_000);
    if (attempt >= 2 || wait > 180) refused = true;
    else await sleep(wait * 1000);
  }
}

/** Fällt ein Kino aus, bleiben seine alten Termine erhalten und es steht in "failed". */
export async function build(previous, get = httpGet, now = Date.now()) {
  const next = { cinemas: {}, failed: [], films: {}, showings: [] };
  // Älteste Daten zuerst, damit kein Kino dauerhaft zu kurz kommt.
  const byAge = [...CINEMAS].sort((a, b) => (previous?.cinemas?.[a.id] ?? 0) - (previous?.cinemas?.[b.id] ?? 0));
  for (const { id } of byAge) {
    try {
      const { films, showings } = parseCinema(await get(`${BASE}/kinodetail.php/${id}`), id);
      for (const [filmId, title] of Object.entries(films)) next.films[filmId] = { title, facts: previous?.films?.[filmId]?.facts ?? null };
      next.showings.push(...showings);
      next.cinemas[id] = now;
    } catch (error) {
      console.error(error.message);
      if (now - (previous?.cinemas?.[id] ?? 0) > STALE_MS) next.failed.push(id);
      const old = previous?.showings?.filter((s) => s[1] === id) ?? [];
      for (const s of old) next.films[s[0]] ??= previous.films[s[0]];
      next.showings.push(...old);
      if (previous?.cinemas?.[id]) next.cinemas[id] = previous.cinemas[id];
    }
  }
  if (next.failed.length < CINEMAS.length) {
    for (const [id, film] of Object.entries(next.films).filter(([, f]) => !f.facts).slice(0, MAX_FACTS)) {
      try { film.facts = parseFilm(await get(`${BASE}/filmdetail.php/${id}/`)); } catch (error) { console.error(error.message); }
    }
  }
  next.showings.sort((a, b) => a[2].localeCompare(b[2]));
  return next;
}

export async function update() {
  refused = false;
  pause = PAUSE_MS;
  deadline = Date.now() + BUDGET_MS;
  const previous = await readFile(FILE, 'utf8').then(JSON.parse).catch(() => null);
  const next = await build(previous);
  if (!next.showings.length) throw new Error('Kein Programm geladen, alte Datei bleibt unverändert');
  const tmp = new URL('./public/programm.json.tmp', import.meta.url);
  await writeFile(tmp, JSON.stringify(next));
  await rename(tmp, FILE);
  console.log(`${Object.keys(next.films).length} Filme, ${next.showings.length} Vorstellungen, ${Object.keys(next.cinemas).length} von ${CINEMAS.length} Kinos, ${Object.values(next.films).filter((f) => f.facts).length} Filme mit Details`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await update();
