import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { CINEMAS } from './public/cinemas.js';
import { applyFilter, berlinNow, dayLabel, emptyFilter, titleMatches, toShowings } from './public/logic.js';
import { decrypt, deriveKey, encrypt } from './public/crypto.js';
import { parseCinema, parseFilm } from './parser.mjs';
import { build } from './update.mjs';

const PAGE = `<h1 class="top">Testkino</h1><span class="street-address">Weg 1</span>
<div class="js-accordion__panel" role="region"><p>"<a href="/kino/_bin/filmdetail.php/42/" title="x">Der Film (Director&#039;s Cut) (OmU)</a>"</p>
<table><tr><th>Tag</th></tr><tr><td>Sa, 19.12.26</td><td>14:00, 17:30 (OV)</td></tr><tr><td>So, 20.12.26</td><td>9:15</td></tr></table></div>`;

test('liest Film, Zeiten und Fassung', () => {
  const r = parseCinema(PAGE, '1');
  assert.equal(r.films[42], "Der Film (Director's Cut)");
  assert.deepEqual(r.showings, [['42', '1', '2026-12-19 14:00', 'OmU'], ['42', '1', '2026-12-19 17:30', 'OV'], ['42', '1', '2026-12-20 09:15', 'OmU']]);
  assert.throws(() => parseCinema('<h1>Wartung</h1>', '1'));
});

test('ausgefallene Kinos behalten ihre alten Termine', async () => {
  const first = await build(null, async () => PAGE, 1);
  assert.equal(first.showings.length, 60);
  const second = await build(first, async (url) => { if (url.endsWith('/30209')) throw new Error('aus'); return PAGE; }, 13 * 3600_000);
  assert.deepEqual(second.failed, ['30209']);
  assert.equal(second.showings.length, 60);
  assert.equal(second.cinemas['30209'], 1);
});

test('Zeit, Suche und Filter', () => {
  assert.equal(berlinNow(new Date('2026-12-19T23:30:00Z')), '2026-12-20 00:30');
  assert.equal(dayLabel('2027-01-01', '2026-12-31'), 'Morgen');
  for (const q of ['the odyssee', 'odyssey', 'ODYS']) assert.ok(titleMatches('Die Odyssee', q), q);
  assert.ok(!titleMatches('Dune: Part Three', 'the odyssee'));
  const films = { a: { title: 'A' }, b: { title: 'B 3D' } };
  const all = toShowings({ showings: [['a', '30209', '2026-12-19 20:00', 'OV'], ['b', '37112', '2026-12-20 01:00', null]] });
  const ids = (f) => applyFilter({ ...emptyFilter(), ...f }, all, films).map((s) => s.film).join('');
  assert.equal(ids({}), 'ab');
  assert.equal(ids({ chains: ['Cineplex'] }), 'a');
  assert.equal(ids({ slots: ['Ab 20 Uhr'] }), 'ab');
  assert.equal(ids({ formats: ['Nur 3D'], languages: ['Deutsch'] }), 'b');
});

test('nur das richtige Passwort entschlüsselt', async () => {
  const box = await encrypt('Grüße', await deriveKey('test wort'));
  assert.ok(!JSON.stringify(box).includes('Grüße'));
  assert.equal(await decrypt(box, await deriveKey('  Test  Wort ')), 'Grüße');
  await assert.rejects(decrypt(box, await deriveKey('testwort')));
});

// Gleiche Seiten wie beim Android-Test: 72 Filme, 2765 Vorstellungen.
test('echte Seiten ergeben dasselbe wie die Android-App', { skip: !process.env.KINO_PAGES }, () => {
  const films = {};
  let n = 0;
  for (const { id } of CINEMAS) { const r = parseCinema(readFileSync(`${process.env.KINO_PAGES}/${id}.html`, 'utf8'), id); Object.assign(films, r.films); n += r.showings.length; }
  assert.deepEqual([Object.keys(films).length, n], [72, 2765]);
  assert.equal(parseFilm(readFileSync(`${process.env.KINO_PAGES}/film.html`, 'utf8')).line, 'Action · 165 min · FSK 12 · USA 2026');
});
