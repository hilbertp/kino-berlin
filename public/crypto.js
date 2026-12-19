// Verschlüsselung des Programms mit einem Passwort (PBKDF2 + AES-GCM). Läuft im Browser und in Node.
const ITERATIONS = 1_000_000;
const SALT = new TextEncoder().encode('kino-berlin/7f3c91d2a84e');
const toBase64 = (bytes) => { let s = ''; for (const b of bytes) s += String.fromCharCode(b); return btoa(s); };
const fromBase64 = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
const importKey = (raw) => crypto.subtle.importKey('raw', fromBase64(raw), 'AES-GCM', false, ['encrypt', 'decrypt']);

/** Groß- und Kleinschreibung und überzählige Leerzeichen zählen nicht, weil Handys gern automatisch großschreiben. */
export async function deriveKey(password) {
  const clean = password.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(clean), 'PBKDF2', false, ['deriveBits']);
  return toBase64(new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: SALT, iterations: ITERATIONS }, base, 256)));
}

export async function encrypt(text, key) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await importKey(key), new TextEncoder().encode(text));
  return { iv: toBase64(iv), data: toBase64(new Uint8Array(data)) };
}

/** Wirft einen Fehler, wenn der Schlüssel nicht passt. */
export async function decrypt({ iv, data }, key) {
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(iv) }, await importKey(key), fromBase64(data)));
}
