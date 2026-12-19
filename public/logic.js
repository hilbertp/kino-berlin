// Reine Logik ohne Oberfläche, wird auch von den Tests benutzt.
import { CINEMAS } from './cinemas.js';

export const LANGUAGES = ['Deutsch', 'OV', 'OmU'];
export const SLOTS = { 'Vor 17 Uhr': [5, 17], '17 bis 20 Uhr': [17, 20], 'Ab 20 Uhr': [20, 29] };
export const CHAINS = ['Cineplex', 'CineStar', 'UCI', 'Andere Kinos'];
export const DISTRICTS = [...new Set(CINEMAS.map((c) => c.district))].sort((a, b) => a.localeCompare(b, 'de'));
export const emptyFilter = () => ({ chains: [], languages: [], slots: [], formats: [], districts: [] });
export const filterCount = (f) => Object.values(f).reduce((n, list) => n + list.length, 0);

const berlin = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
/** "2026-12-19 14:00" in Berliner Zeit, direkt vergleichbar mit den Startzeiten. */
export const berlinNow = (date = new Date()) => berlin.format(date);

const addDay = (iso) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };
export const shortDate = (iso) => `${['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'][new Date(`${iso}T12:00:00Z`).getUTCDay()]}, ${+iso.slice(8)}.${+iso.slice(5, 7)}.`;
export const dayLabel = (iso, today) => (iso === today ? 'Heute' : iso === addDay(today) ? 'Morgen' : shortDate(iso));

export const toShowings = (data) => data.showings.map(([film, cinema, start, version]) => ({ film, cinema, start, day: start.slice(0, 10), time: start.slice(11), version }));

const language = (s) => (!s.version ? 'Deutsch' : s.version.includes('U') ? 'OmU' : 'OV');
export const cinemaMatches = (f, c) => (!f.chains.length || f.chains.includes(c.chain)) && (!f.districts.length || f.districts.includes(c.district));

/** Innerhalb einer Gruppe gilt "oder", zwischen den Gruppen "und". */
export function applyFilter(f, showings, films) {
  const cinemas = new Set(CINEMAS.filter((c) => cinemaMatches(f, c)).map((c) => c.id));
  return showings.filter((s) => {
    const h = +s.time.slice(0, 2);
    const hour = h < 5 ? h + 24 : h; // nach Mitternacht zählt zum späten Abend
    return cinemas.has(s.cinema)
      && (!f.languages.length || f.languages.includes(language(s)))
      && (!f.slots.length || f.slots.some((name) => hour >= SLOTS[name][0] && hour < SLOTS[name][1]))
      && (!f.formats.length || films[s.film]?.title.endsWith(' 3D'));
  });
}

export function groupBy(list, key) {
  const map = new Map();
  for (const item of list) { const k = key(item); if (map.has(k)) map.get(k).push(item); else map.set(k, [item]); }
  return map;
}

const ARTICLES = new Set(['der', 'die', 'das', 'the', 'a', 'an', 'ein', 'eine', 'le', 'la', 'les']);
const words = (t) => t.toLowerCase().normalize('NFD').replace(/\p{M}+/gu, '').replace(/ß/g, 'ss').split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** Artikel zählen nicht, kleine Tippfehler sind erlaubt: "the odyssey" findet "Die Odyssee". */
export function titleMatches(title, query) {
  const inTitle = words(title);
  const all = words(query);
  const strong = all.filter((w) => !ARTICLES.has(w));
  return (strong.length ? strong : all).every((q) => inTitle.some((w) => w.includes(q) || (q.length >= 5 && distance(w, q) <= (q.length >= 8 ? 2 : 1))));
}

function distance(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}
