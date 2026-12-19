// Liest die Kino- und Filmseiten von berlin.de/kino.
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', auml: 'ä', ouml: 'ö', uuml: 'ü', Auml: 'Ä', Ouml: 'Ö', Uuml: 'Ü', szlig: 'ß', eacute: 'é', ndash: '–', mdash: '—' };
const decode = (s) => s.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (all, hex, dec, name) =>
  hex ? String.fromCodePoint(parseInt(hex, 16)) : dec ? String.fromCodePoint(+dec) : NAMED[name] ?? all);
const text = (html) => decode(html.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();

const SUFFIX = /\s*\((OV|OF|O[mdef][^()\s]*U[^()]*)\)\s*$/;

/** Wirft einen Fehler, wenn die Seite anders aufgebaut ist. So sieht ein Umbau nicht aus wie "keine Vorstellungen". */
export function parseCinema(html, cinemaId) {
  if (!html.includes('<h1 class="top">') || !html.includes('street-address')) throw new Error(`Unerwarteter Seitenaufbau für Kino ${cinemaId}`);
  const films = {};
  const showings = new Map();
  for (const panel of html.split(/<div class="js-accordion__panel"/).slice(1)) {
    const link = panel.match(/<a href="[^"]*filmdetail\.php\/(\d+)[^>]*>([\s\S]*?)<\/a>/);
    if (!link) continue;
    const [, filmId, label] = link;
    const raw = text(label);
    const titleVersion = raw.match(SUFFIX)?.[1] ?? null;
    films[filmId] = raw.replace(SUFFIX, '');
    for (const [, dayCell, timeCell] of panel.matchAll(/<td>([^<]*)<\/td>\s*<td>([\s\S]*?)<\/td>/g)) {
      const day = dayCell.match(/(\d\d)\.(\d\d)\.(\d\d)/);
      if (!day) continue;
      for (const [, time, version] of text(timeCell).matchAll(/(\d{1,2}:\d{2})(?:\s*\(([^)]*)\))?/g)) {
        const row = [filmId, cinemaId, `20${day[3]}-${day[2]}-${day[1]} ${time.padStart(5, '0')}`, version || titleVersion];
        showings.set(row.join('|'), row);
      }
    }
  }
  if (Object.keys(films).length && !showings.size) throw new Error(`Keine Zeiten lesbar für Kino ${cinemaId}`);
  return { films, showings: [...showings.values()] };
}

export function parseFilm(html) {
  const block = html.slice(Math.max(0, html.indexOf('article-attributes')));
  const v = {};
  for (const [, key, value] of block.matchAll(/<dt[^>]*>([\s\S]*?)<\/dt>\s*<dd[^>]*>([\s\S]*?)<\/dd>/g)) v[text(key).replace(/:$/, '')] = text(value);
  const length = v['Länge'] && !v['Länge'].startsWith('0 ') ? v['Länge'] : '';
  const origin = [v.Land, v.Jahr].filter(Boolean).join(' ');
  return {
    line: [v.Genre, length, v.FSK && `FSK ${v.FSK}`, origin].filter(Boolean).join(' · '),
    director: v.Regie || null,
    cast: v.Darsteller || null,
  };
}
