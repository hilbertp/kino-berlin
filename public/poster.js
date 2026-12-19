// Generierte Filmplakate: Farbe, Form und Schrift statt geschützter Bilder.
// [Grund, Form, Schrift], Schrift auf Grund hat immer mindestens 4,5:1 Kontrast.
const COLORS = [
  ['#c8102e', '#ff9f1c', '#ffffff'], ['#12355b', '#ff6b4a', '#ffffff'], ['#f2b705', '#c2410c', '#1d1503'], ['#4b2a8c', '#f2b705', '#ffffff'],
  ['#f4a6c0', '#c8102e', '#3a0a1e'], ['#0b6e4f', '#f4d35e', '#ffffff'], ['#ff7a3d', '#12355b', '#2a0d00'], ['#a8d5e5', '#0a5c8a', '#07293a'],
  ['#3a3546', '#f4a6c0', '#ffffff'], ['#cfe36b', '#2f6b2f', '#202a00'],
];
const seats = Array.from({ length: 15 }, (_, i) => `<rect x="${(i % 5) * 22 - 4 + (Math.floor(i / 5) % 2) * 10}" y="${30 + Math.floor(i / 5) * 24}" width="18" height="30" rx="7" opacity="${[0.4, 0.7, 1][Math.floor(i / 5)]}"/>`).join('');
const SHAPES = [
  '<path d="M8 40 110 -12V92Z" opacity=".45"/><path d="M8 40 110 12V68Z"/><circle cx="10" cy="40" r="7"/>', // Projektor
  '<circle cx="66" cy="46" r="36"/><circle cx="30" cy="30" r="17" opacity=".5"/>', // zwei Monde
  '<g fill="none" stroke="currentColor" stroke-width="7"><circle cx="50" cy="84" r="20"/><circle cx="50" cy="84" r="36"/><circle cx="50" cy="84" r="52" opacity=".7"/><circle cx="50" cy="84" r="68" opacity=".4"/></g>', // Bögen
  '<path d="M-10 70 60 -10H78L8 70Z"/><path d="M26 80 96 0H114L44 80Z" opacity=".5"/>', // Scheinwerfer
  '<path d="M6 80V44H24V80ZM28 80V22H46V80ZM50 80V54H68V80ZM72 80V10H92V80Z"/><circle cx="20" cy="18" r="9" opacity=".5"/>', // Stadt
  '<path fill-rule="evenodd" d="M50 6a34 34 0 1 1 0 68 34 34 0 0 1 0-68Zm0 8a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 34a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM33 31a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm34 0a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z"/>', // Filmrolle
  seats, // Kinosessel
];

let looks = new Map();
const base = (title) => title.replace(/ 3D$/, '');

/** Verteilt die Plakate nach Häufigkeit, damit benachbarte Filme verschieden aussehen. 3D-Fassungen teilen sich den Look. */
export function assignLooks(data) {
  const counts = new Map();
  for (const [film] of data.showings) { const t = base(data.films[film].title); counts.set(t, (counts.get(t) ?? 0) + 1); }
  looks = new Map([...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'de')).map(([t], i) => [t, i]));
}

export function look(title) {
  const i = looks.get(base(title)) ?? 0;
  const [ground, shape, ink] = COLORS[i % COLORS.length];
  return { style: `--ground:${ground};--shape:${shape};--on:${ink}`, art: SHAPES[(i * 3 + Math.floor(i / COLORS.length)) % SHAPES.length] };
}

/** Nur die Zeichnung; das SVG stammt vollständig aus der Liste oben. */
export function art(title) {
  const box = document.createElement('div');
  box.className = 'art';
  box.setAttribute('aria-hidden', 'true');
  box.innerHTML = `<svg viewBox="0 0 100 80" preserveAspectRatio="xMidYMid slice">${look(title).art}</svg>`;
  return box;
}
