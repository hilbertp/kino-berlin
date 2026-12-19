# Kino Berlin (Web-App für iPhone, Android und Computer)

Ohne Abhängigkeiten, braucht nur Node 20 oder neuer.

    npm start      # Server im WLAN auf Port 8765, erneuert das Programm alle 3 Stunden
    npm run update # nur public/programm.json erneuern
    npm test

## Auf dem iPhone

1. `npm start` auf dem Mac, Mac und iPhone im selben WLAN.
2. Auf dem iPhone in Safari die angezeigte Adresse öffnen.
3. Teilen, dann "Zum Home-Bildschirm".

Im WLAN läuft die App nur, solange der Server läuft. Offline-Start gibt es erst mit HTTPS.

## Online mit Passwort (GitHub Pages)

`.github/workflows/pages.yml` holt das Programm alle drei Stunden, verschlüsselt es und veröffentlicht `dist/`.
Der Code ist öffentlich, das Programm nur mit Passwort lesbar. Das Passwort liegt als Repository-Secret
`KINO_PASSWORT` bei GitHub. Zum Ändern das Secret neu setzen und den Workflow starten.

Wer die verschlüsselte Datei herunterlädt, kann beliebig oft Passwörter ausprobieren. Für Kinozeiten reicht das,
für vertrauliche Daten nicht. Ein Passwort ersetzt auch nicht die Nutzungsbedingungen von berlin.de.
