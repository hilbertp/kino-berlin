// Baut die Online-Version in dist/: gleiche App, aber das Programm nur verschlüsselt.
//   node publish.mjs                 public/ nach dist/ bauen
//   node publish.mjs restore <url>   letzten veröffentlichten Stand nach public/programm.json holen
// Das Passwort kommt aus der Umgebungsvariable KINO_PASSWORT und steht nirgends im Code.
import { cp, readFile, rm, writeFile } from 'node:fs/promises';
import { decrypt, deriveKey, encrypt } from './public/crypto.js';

const password = process.env.KINO_PASSWORT;
if (!password?.trim()) throw new Error('KINO_PASSWORT fehlt');
const key = await deriveKey(password);
const source = new URL('./public/', import.meta.url);
const target = new URL('./dist/', import.meta.url);

if (process.argv[2] === 'restore') {
  try {
    const res = await fetch(`${process.argv[3]}/programm.enc.json`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    await writeFile(new URL('programm.json', source), await decrypt(await res.json(), key));
    console.log('Letzter Stand geladen');
  } catch (error) {
    console.log(`Kein früherer Stand nutzbar (${error.message})`);
  }
} else {
  const programme = await readFile(new URL('programm.json', source), 'utf8');
  await rm(target, { recursive: true, force: true });
  await cp(source, target, { recursive: true, filter: (path) => !/programm\.json/.test(path) });
  await writeFile(new URL('programm.enc.json', target), JSON.stringify(await encrypt(programme, key)));
  await writeFile(new URL('config.js', target), 'export const ENCRYPTED = true;\n');
  await writeFile(new URL('robots.txt', target), 'User-agent: *\nDisallow: /\n');
  console.log('dist/ ist fertig, das Programm ist verschlüsselt');
}
