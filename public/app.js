import { CINEMAS } from './cinemas.js';
import { ENCRYPTED } from './config.js';
import { decrypt, deriveKey } from './crypto.js';
import {
  CHAINS, DISTRICTS, LANGUAGES, SLOTS, applyFilter, berlinNow, cinemaMatches, dayLabel, emptyFilter, filterCount, groupBy, shortDate, titleMatches, toShowings,
} from './logic.js';

function stored(name) { try { return localStorage.getItem(name); } catch { return null; } }
function store(name, value) { try { localStorage.setItem(name, value); } catch { /* Speicher voll oder gesperrt */ } }
function forget() { try { localStorage.removeItem('key'); localStorage.removeItem('programm'); } catch { /* gesperrt */ } }

const $ = (id) => document.getElementById(id);
const cinemaById = new Map(CINEMAS.map((c) => [c.id, c]));
const MAX_CINEMAS = 5;

let data = null;
let showings = [];
let loading = false;
let offline = false;
let checkedAt = 0;
let pickedDay = null;
let query = '';
let filter = emptyFilter();
let route = null;
let key = ENCRYPTED ? stored('key') : null;
const scrollPositions = new Map();

/** Baut ein Element. Texte landen immer als Text im DOM, nie als HTML. */
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === 'on') node.addEventListener('click', value);
    else if (key === 'class') node.className = value;
    else node.setAttribute(key, value);
  }
  node.append(...children.flat().filter((c) => c != null && c !== false));
  return node;
}
const p = (cls, text) => el('p', { class: cls }, text);
const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const toggle = (list, item) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);
const chip = (label, on, action) => el('button', { class: 'chip', 'aria-pressed': on, on: action }, label);
const title = (id) => data.films[id]?.title ?? '';
const tag = (cinema) => cinema.chain === 'Cineplex' && el('span', { class: 'tag' }, 'Cineplex');

const ICONS = {
  pin: '<path d="M12 21s7-6 7-11a7 7 0 0 0-14 0c0 5 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.5 2"/>',
  speech: '<path d="M4 5h16v11H11l-5 4v-4H4z"/>',
  film: '<path d="M4 5h16v14H4zM8 5v14M16 5v14M4 12h16"/>',
  seat: '<path d="M7 12V6a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v6M4 11v6h16v-6M7 17v3M17 17v3"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8v.1"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4.5 20a7.5 7.5 0 0 1 15 0"/>',
  link: '<path d="M14 5h5v5M19 5l-8 8M10 6H5v13h13v-5"/>',
  filter: '<path d="M4 8h9M19 8h1M4 16h1M11 16h9"/><circle cx="16" cy="8" r="2.5"/><circle cx="8" cy="16" r="2.5"/>',
};
/** Nur Icons aus der festen Liste oben. */
function icon(name) {
  const t = document.createElement('template');
  t.innerHTML = `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;
  return t.content;
}
const fact = (name, text, cls = '') => el('span', { class: `fact ${cls}` }, icon(name), el('span', {}, text));
const facts = (...items) => el('p', { class: 'facts' }, items);
const time = (s) => el('span', {}, s.time, s.version && el('small', {}, s.version));

function setFilter(next) { filter = next; render(); }
const toggleFilter = (group, item) => setFilter({ ...filter, [group]: toggle(filter[group], item) });

function timesRow(href, name, detail, list, badge) {
  return el('a', { class: 'row', href }, el('div', {},
    p('name', name), badge, detail && facts(fact('pin', detail)),
    el('div', { class: 'times' }, list.map(time))));
}
const cinemaTimes = (list) => {
  const by = groupBy(list, (s) => s.cinema);
  return CINEMAS.filter((c) => by.has(c.id)).map((c) => timesRow(`#cinema/${c.id}`, c.name, c.district, by.get(c.id), tag(c)));
};

function filmList(today, dayShowings, all) {
  const searching = query.trim() !== '';
  const films = [...groupBy(searching ? all : dayShowings, (s) => s.film)]
    .filter(([id]) => !searching || titleMatches(title(id), query))
    .sort((a, b) => b[1].length - a[1].length || title(a[0]).localeCompare(title(b[0]), 'de'));
  const out = [];
  if (searching) out.push(p('soft', `Suche über alle Tage bis ${shortDate(showings.at(-1).day)}`));
  if (!films.length) {
    out.push(p('msg', searching
      ? (filterCount(filter) ? 'Kein Film passt zu deiner Suche und deinem Filter.' : 'Kein Film passt zu deiner Suche. Es sind nur Tage mit veröffentlichtem Programm enthalten.')
      : (filterCount(filter) ? 'An diesem Tag passt kein Film zu deinem Filter.' : 'An diesem Tag läuft nichts mehr. Wähle einen anderen Tag.')));
  }
  for (const [id, list] of films) {
    const cinemas = [...groupBy(list, (s) => s.cinema).values()];
    let lines;
    if (searching) {
      lines = cinemas.slice(0, MAX_CINEMAS).map((own) => {
        const s = own[0];
        const more = own.length > 1 ? `, ${count(own.length - 1, 'weiterer Termin', 'weitere Termine')}` : '';
        return el('div', { class: 'hit' }, p('', cinemaById.get(s.cinema).name),
          p('hot', `${dayLabel(s.day, today)} um ${s.time}${s.version ? ` (${s.version})` : ''}${more}`));
      });
      if (cinemas.length > MAX_CINEMAS) lines.push(p('soft hit', `und ${count(cinemas.length - MAX_CINEMAS, 'weiteres Kino', 'weitere Kinos')}`));
    } else {
      const versions = [...new Set(list.map((s) => s.version).filter(Boolean))].sort();
      lines = [facts(fact('pin', count(cinemas.length, 'Kino', 'Kinos')), fact('clock', `ab ${list[0].time}`),
        versions.length > 0 && fact('speech', `${list.every((s) => s.version) ? 'nur ' : ''}${versions.join(', ')}`))];
    }
    out.push(el('a', { class: searching ? 'row' : 'row big', href: `#film/${id}` }, el('div', {}, p('name', title(id)), lines)));
  }
  return out;
}

function cinemaList(dayShowings) {
  const by = groupBy(dayShowings, (s) => s.cinema);
  const limits = filter.languages.length || filter.slots.length || filter.formats.length;
  const rows = CINEMAS.flatMap((c, i) => {
    if (!cinemaMatches(filter, c) || (limits && !by.has(c.id))) return [];
    const films = new Set(by.get(c.id)?.map((s) => s.film)).size;
    return el('a', { class: 'row', href: `#cinema/${c.id}` }, el('span', { class: 'rank' }, String(i + 1)), el('div', {},
      p('name', c.name), tag(c), facts(fact('pin', c.district), fact('seat', `${c.seats.toLocaleString('de-DE')} Plätze, ${count(c.screens, 'Saal', 'Säle')}`),
        fact('film', films ? count(films, 'Film', 'Filme') : 'Keine Vorstellungen mehr'))));
  });
  return [p('soft', 'Die größten Kinos der Stadt, sortiert nach Sitzplätzen.'), ...(rows.length ? rows : [p('msg', 'Kein Kino passt an diesem Tag zu deinem Filter.')])];
}

const nothing = (label) => p('msg', filterCount(filter)
  ? `${label}: keine Vorstellungen für deinen Filter. Ändere den Filter oder den Tag.`
  : `${label}: keine weiteren Vorstellungen. Wähle oben einen anderen Tag.`);

function filmPage(id, label, today, dayShowings, all) {
  const own = dayShowings.filter((s) => s.film === id);
  const other = all.filter((s) => s.film === id);
  const out = [];
  if (own.length) return [...out, ...cinemaTimes(own)];
  if (!other.length) return [...out, nothing(label)];
  out.push(p('msg', `${label}: keine Vorstellungen. Das sind die anderen Termine:`));
  for (const [day, list] of groupBy(other, (s) => s.day)) out.push(el('h3', { class: 'day' }, dayLabel(day, today)), ...cinemaTimes(list));
  return out;
}

function cinemaPage(id, label, dayShowings) {
  const c = cinemaById.get(id);
  if (!c) return [p('msg', 'Dieses Kino gibt es hier nicht.')];
  const films = [...groupBy(dayShowings.filter((s) => s.cinema === id), (s) => s.film)].sort((a, b) => title(a[0]).localeCompare(title(b[0]), 'de'));
  return films.length ? films.map(([film, list]) => timesRow(`#film/${film}`, title(film), null, list)) : [nothing(label)];
}

/** Der Kopf der Detailseiten: Titel mit Angaben, beim Kino Name und Adresse. */
function renderHero(page, id) {
  const film = page === 'film' && data ? data.films[id] : null;
  const c = page === 'cinema' ? cinemaById.get(id) : null;
  const link = (href, name, text) => el('a', { class: 'link', href, target: '_blank', rel: 'noopener' }, icon(name), text);
  const about = film?.facts;
  $('hero').replaceChildren(...(film ? [el('h2', {}, film.title),
    el('div', { class: 'about' }, about?.line && fact('info', about.line), about?.director && fact('film', `Regie: ${about.director}`), about?.cast && fact('user', `Mit ${about.cast}`)),
    link(`https://www.berlin.de/kino/_bin/filmdetail.php/${encodeURIComponent(id)}/`, 'link', 'Beschreibung auf berlin.de')]
    : c ? [el('h2', {}, c.name), tag(c), el('div', { class: 'about' }, fact('pin', c.address)), link(`https://maps.apple.com/?q=${encodeURIComponent(`${c.name}, ${c.address}`)}`, 'link', 'Auf Karte zeigen')]
      : page === 'film' && data ? [el('h2', {}, 'Film nicht mehr im Programm')] : []).filter(Boolean));
}

function notices() {
  const out = [];
  if (offline) out.push(p('msg', 'Keine Verbindung. Du siehst das zuletzt geladene Programm.'));
  if (data.failed.length) {
    const names = data.failed.length > 3 ? `${data.failed.length} Kinos` : data.failed.map((id) => cinemaById.get(id)?.name).join(', ');
    out.push(p('msg', `Nicht aktualisiert: ${names}. Zeiten können fehlen oder veraltet sein.`));
  }
  return out;
}

function skeleton() {
  return el('div', { role: 'status', 'aria-label': 'Programm wird geladen' },
    [70, 50, 85, 60, 75].map((w) => el('div', { class: 'row big' }, el('div', {}, el('div', { class: 'bone', style: `width:${w}%` }), el('div', { class: 'bone small' })))));
}

const dayButton = (d, today, on) => el('button', { class: 'dayb', 'aria-pressed': on, 'aria-label': dayLabel(d, today), on: () => { pickedDay = d; render(); } },
  el('span', {}, d === today ? 'Heute' : shortDate(d).slice(0, 2)), el('b', {}, String(+d.slice(8))));

function render() {
  const current = location.hash.slice(1) || 'films';
  renderInstall();
  const [page, id] = current.split('/');
  const nested = Boolean(id);
  const changed = route !== current;
  if (changed) route = current;

  $('back').hidden = !nested;
  renderHero(page, id);
  $('title').hidden = nested;
  $('title').textContent = nested ? '' : page === 'cinemas' ? 'Top 20 Kinos' : 'Kino Berlin';
  $('reload').classList.toggle('busy', loading);
  const tab = page.startsWith('cinema') ? 1 : 0;
  [...$('tabs').children].forEach((a, i) => (i === tab ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));

  const searching = page === 'films' && query.trim() !== '';
  $('searchbox').hidden = !data || page !== 'films';
  $('days').hidden = !data || searching;
  $('quick').hidden = !data;
  if (!data) {
    $('list').replaceChildren(loading ? skeleton() : p('msg', 'Das Programm konnte nicht geladen werden. Prüfe die Verbindung und tippe oben rechts auf Aktualisieren.'));
    return;
  }

  const now = berlinNow();
  const today = now.slice(0, 10);
  const upcoming = showings.filter((s) => s.start >= now);
  const days = [...new Set(showings.map((s) => s.day))].filter((d) => d >= today);
  const day = days.includes(pickedDay) ? pickedDay : days[0] ?? today;
  const all = applyFilter(filter, upcoming, data.films);
  const dayShowings = all.filter((s) => s.day === day);
  const label = dayLabel(day, today);

  const keep = ['days', 'quick'].map((row) => $(row).scrollLeft);
  $('days').replaceChildren(...days.map((d) => dayButton(d, today, d === day)));
  const n = filterCount(filter);
  $('quick').replaceChildren(
    el('button', { class: n ? 'chip on' : 'chip', 'aria-haspopup': 'dialog', on: () => $('sheet').showModal() }, icon('filter'), n ? `Filter (${n})` : 'Filter'),
    chip('Cineplex', filter.chains.includes('Cineplex'), () => toggleFilter('chains', 'Cineplex')),
    ...['OV', 'OmU'].map((l) => chip(l, filter.languages.includes(l), () => toggleFilter('languages', l))),
    ...(n ? [el('button', { class: 'text', on: () => setFilter(emptyFilter()) }, 'Zurücksetzen')] : []));
  ['days', 'quick'].forEach((row, i) => { $(row).scrollLeft = keep[i]; });

  const body = page === 'film' ? filmPage(id, label, today, dayShowings, all)
    : page === 'cinema' ? cinemaPage(id, label, dayShowings)
      : page === 'cinemas' ? cinemaList(dayShowings) : filmList(today, dayShowings, all);
  const stamps = Object.values(data.cinemas);
  const stamp = new Date(Math.min(...stamps)).toLocaleString('de-DE', { timeZone: 'Europe/Berlin', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });
  $('list').replaceChildren(...[...notices(), ...body].filter(Boolean),
    el('div', { class: 'source' }, p('', `Programm bis ${shortDate(showings.at(-1).day)} Neue Spielwochen beginnen donnerstags.`), p('', `Quelle: berlin.de/kino, Stand ${stamp} Uhr. Angaben ohne Gewähr.`)));

  renderSheet(new Set(dayShowings.map((s) => s.film)).size, n);
  if (changed) scrollTo(0, scrollPositions.get(current) ?? 0);
}

function renderSheet(films, n) {
  const group = (name, key, options) => [el('h3', {}, name), el('div', {}, options.map((o) => chip(o, filter[key].includes(o), () => toggleFilter(key, o))))];
  const focused = document.activeElement?.closest('#groups') ? document.activeElement.textContent : null;
  const top = $('groups').scrollTop;
  $('groups').replaceChildren(...group('Kinokette', 'chains', CHAINS), ...group('Fassung', 'languages', LANGUAGES),
    ...group('Uhrzeit', 'slots', Object.keys(SLOTS)), ...group('Format', 'formats', ['Nur 3D']), ...group('Bezirk', 'districts', DISTRICTS));
  $('groups').scrollTop = top;
  if (focused) [...$('groups').querySelectorAll('button')].find((b) => b.textContent === focused)?.focus({ preventScroll: true });
  $('reset').disabled = !n;
  $('done').textContent = films ? `${count(films, 'Film', 'Filme')} anzeigen` : 'Keine Treffer';
}

function use(next) {
  data = next;
  showings = toShowings(next);
}

class WrongPassword extends Error {}

async function fetchProgramme(withKey) {
  const res = await fetch(ENCRYPTED ? 'programm.enc.json' : 'programm.json', { cache: 'no-cache' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const body = await res.json();
  if (!ENCRYPTED) return body;
  let text;
  try { text = await decrypt(body, withKey); } catch { throw new WrongPassword(); }
  return JSON.parse(text);
}

function show(next) {
  use(next);
  offline = false;
  checkedAt = Date.now();
  store('programm', JSON.stringify(next));
}

function lock(message = '') {
  key = null;
  data = null;
  forget();
  if ($('sheet').open) $('sheet').close();
  $('lock-error').textContent = message;
  $('lock').hidden = false;
  $('password').focus();
}

async function unlock(event) {
  event.preventDefault();
  const button = $('lock').querySelector('button');
  button.disabled = true;
  $('lock-error').textContent = '';
  try {
    const candidate = await deriveKey($('password').value);
    show(await fetchProgramme(candidate));
    key = candidate;
    store('key', key);
    $('password').value = '';
    $('lock').hidden = true;
    render();
  } catch (error) {
    $('lock-error').textContent = error instanceof WrongPassword ? 'Das Passwort stimmt nicht.' : 'Keine Verbindung. Versuche es noch einmal.';
  }
  button.disabled = false;
}

async function load() {
  if (loading || (ENCRYPTED && !key)) return;
  loading = true;
  render();
  try {
    show(await fetchProgramme(key));
  } catch (error) {
    if (error instanceof WrongPassword) lock('Das Passwort wurde geändert. Bitte neu eingeben.');
    else offline = true;
  }
  loading = false;
  render();
}

// Hinweis zum Installieren: Android meldet sich selbst, auf dem iPhone hilft nur eine Anleitung.
const ua = navigator.userAgent;
const isApple = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
const installed = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
let installEvent = null;

function renderInstall() {
  const wanted = location.protocol === 'https:' || location.hostname === 'localhost';
  $('install').hidden = !wanted || installed || !data || stored('install-hint') === 'no' || !(isApple || installEvent);
  $('install-go').hidden = !installEvent;
  $('install-text').textContent = installEvent ? 'Kino Berlin als App installieren?' : 'Als App nutzen: in Safari auf Teilen tippen, dann auf „Zum Home-Bildschirm“.';
}
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvent = e; renderInstall(); });
addEventListener('appinstalled', () => { installEvent = null; store('install-hint', 'no'); renderInstall(); });
$('install-go').addEventListener('click', async () => { const e = installEvent; installEvent = null; await e?.prompt(); renderInstall(); });
$('install-no').addEventListener('click', () => { store('install-hint', 'no'); renderInstall(); });

addEventListener('hashchange', render);
addEventListener('scroll', () => { if (route === (location.hash.slice(1) || 'films')) scrollPositions.set(route, scrollY); }, { passive: true });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  if (Date.now() - checkedAt > 10 * 60_000) load(); else render();
});
setInterval(() => { if (!document.hidden && data && !$('sheet').open) render(); }, 60_000);
$('back').addEventListener('click', () => { if (history.length > 1) history.back(); else location.hash = 'films'; });
$('reload').addEventListener('click', load);
$('search').addEventListener('input', (e) => { query = e.target.value; render(); });
$('search').addEventListener('keydown', (e) => { if (e.key === 'Enter') e.target.blur(); });
$('reset').addEventListener('click', () => setFilter(emptyFilter()));
$('done').addEventListener('click', () => $('sheet').close());
$('sheet').addEventListener('click', (e) => { if (e.target === $('sheet')) $('sheet').close(); });

history.scrollRestoration = 'manual';
$('lock').addEventListener('submit', unlock);
if (ENCRYPTED && !key) lock();
else {
  try { const saved = stored('programm'); if (saved) use(JSON.parse(saved)); } catch { /* keine lesbare Kopie */ }
  load();
}
// Offline-Start braucht HTTPS; im WLAN per http gibt es keinen Service Worker.
// Übernimmt eine neue Version, lädt die Seite einmal neu, damit nichts Altes stehen bleibt.
if (navigator.serviceWorker) {
  const hadVersion = Boolean(navigator.serviceWorker.controller);
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadVersion || reloading) return;
    reloading = true;
    location.reload();
  });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {});
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) navigator.serviceWorker.getRegistration().then((r) => r?.update()).catch(() => {});
  });
}
