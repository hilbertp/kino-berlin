import { CINEMAS } from './cinemas.js';
import { ENCRYPTED } from './config.js';
import { decrypt, deriveKey } from './crypto.js';
import { art, assignLooks, look } from './poster.js';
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

const sizeClass = (t) => (t.length > 34 || /\S{17,}/.test(t) ? 'title long' : t.length > 17 || /\S{12,}/.test(t) ? 'title mid' : 'title');
const thumb = (t) => el('div', { class: 'thumb', style: look(t).style }, art(t));
const time = (s) => el('span', {}, s.time, s.version && el('small', {}, s.version));

function setFilter(next) { filter = next; render(); }
const toggleFilter = (group, item) => setFilter({ ...filter, [group]: toggle(filter[group], item) });

function timesRow(href, name, detail, list, badge, picture) {
  return el('a', { class: 'row', href }, picture, el('div', {},
    p('name', name), badge, detail && p('soft', detail),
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
  const wall = el('div', { class: 'wall' });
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
      lines = [p('', `${count(cinemas.length, 'Kino', 'Kinos')}, ab ${list[0].time}`),
        versions.length > 0 && p('soft', `${list.every((s) => s.version) ? 'Nur' : 'Auch'} als ${versions.join(', ')}`)];
    }
    if (searching) out.push(el('a', { class: 'row', href: `#film/${id}` }, thumb(title(id)), el('div', {}, p('name', title(id)), lines)));
    else {
      wall.append(el('a', { class: wall.childElementCount ? 'film' : 'film lead', href: `#film/${id}` },
        el('div', { class: 'poster', style: look(title(id)).style, 'data-film': id }, art(title(id)), el('span', { class: sizeClass(title(id)) }, title(id))), lines));
    }
  }
  if (wall.childElementCount) out.push(wall);
  return out;
}

function cinemaList(dayShowings) {
  const by = groupBy(dayShowings, (s) => s.cinema);
  const limits = filter.languages.length || filter.slots.length || filter.formats.length;
  const rows = CINEMAS.flatMap((c, i) => {
    if (!cinemaMatches(filter, c) || (limits && !by.has(c.id))) return [];
    const films = new Set(by.get(c.id)?.map((s) => s.film)).size;
    return el('a', { class: 'row', href: `#cinema/${c.id}` }, el('span', { class: 'rank' }, String(i + 1)), el('div', {},
      p('name', c.name), tag(c), p('soft', `${c.district}, ${count(c.screens, 'Saal', 'Säle')}, ${c.seats.toLocaleString('de-DE')} Plätze`),
      p('', films ? count(films, 'Film', 'Filme') : 'Keine Vorstellungen mehr')));
  });
  return [p('soft', 'Die größten Kinos der Stadt, sortiert nach Sitzplätzen.'), ...(rows.length ? rows : [p('msg', 'Kein Kino passt an diesem Tag zu deinem Filter.')])];
}

function filterIcon() {
  const t = document.createElement('template');
  t.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h9M19 8h1M4 16h1M11 16h9"/><circle cx="16" cy="8" r="2.5"/><circle cx="8" cy="16" r="2.5"/></svg>';
  return t.content;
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
  return films.length ? films.map(([film, list]) => timesRow(`#film/${film}`, title(film), null, list, null, thumb(title(film)))) : [nothing(label)];
}

/** Der Kopf der Detailseiten: beim Film sein Plakat, beim Kino Name und Adresse. */
function renderHero(page, id) {
  const film = page === 'film' && data ? data.films[id] : null;
  const c = page === 'cinema' ? cinemaById.get(id) : null;
  $('top').className = film ? 'film' : '';
  $('top').setAttribute('style', film ? look(film.title).style : '');
  const link = (href, text) => el('a', { class: 'link', href, target: '_blank', rel: 'noopener' }, text);
  const { facts } = film ?? {};
  $('hero').replaceChildren(...(film ? [art(film.title), el('h2', { class: 'title' }, film.title),
    facts?.line && p('', facts.line), facts?.director && p('', `Regie: ${facts.director}`), facts?.cast && p('', `Mit ${facts.cast}`),
    link(`https://www.berlin.de/kino/_bin/filmdetail.php/${encodeURIComponent(id)}/`, 'Beschreibung auf berlin.de')]
    : c ? [el('h2', {}, c.name), tag(c), p('soft', c.address), link(`https://maps.apple.com/?q=${encodeURIComponent(`${c.name}, ${c.address}`)}`, 'Auf Karte zeigen')]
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
  return el('div', { class: 'wall', role: 'status', 'aria-label': 'Programm wird geladen' },
    [0, 1, 2, 3, 4].map((i) => el('div', { class: i ? 'film' : 'film lead' }, el('div', { class: 'poster bone' }))));
}

const dayButton = (d, today, on) => el('button', { class: 'dayb', 'aria-pressed': on, 'aria-label': dayLabel(d, today), on: () => { pickedDay = d; render(); } },
  el('span', {}, d === today ? 'Heute' : shortDate(d).slice(0, 2)), el('b', {}, String(+d.slice(8))));

/** Beim Öffnen wächst das Plakat zum Kopf der Filmseite und beim Zurückgehen wieder in die Liste. */
async function navigate() {
  const next = location.hash.slice(1) || 'films';
  const film = [route, next].find((r) => r?.startsWith('film/'))?.slice(5);
  if (!document.startViewTransition || !film || matchMedia('(prefers-reduced-motion: reduce)').matches) return render();
  const mark = (name) => {
    const inView = (n) => { const r = n.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; };
    const node = $('top').classList.contains('film') ? $('top') : [...document.querySelectorAll('.poster')].find((n) => n.dataset.film === film);
    if (node && inView(node)) node.style.viewTransitionName = name;
    return node;
  };
  const before = mark('poster');
  let after;
  const transition = document.startViewTransition(() => {
    before?.style.removeProperty('view-transition-name');
    render();
    after = mark('poster');
  });
  transition.ready.catch(() => {});
  await transition.finished.catch(() => {});
  after?.style.removeProperty('view-transition-name');
}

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
    el('button', { class: n ? 'chip on' : 'chip', 'aria-haspopup': 'dialog', on: () => $('sheet').showModal() }, filterIcon(), n ? `Filter (${n})` : 'Filter'),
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
  assignLooks(next);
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

addEventListener('hashchange', navigate);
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
navigator.serviceWorker?.register('sw.js').catch(() => {});
