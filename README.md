# Bücherregal

Übersicht über die Bücher zu Hause, als Regal: https://guschd85-tech.github.io/Buecherregal/

- Bücher per Strichcode, Foto, ISBN oder Titel aufnehmen
- sortiert nach Genre oder Reihe, innerhalb der Reihe nach Band
- fehlende Bände erscheinen blass, Tipp darauf öffnet Band und Kaufmöglichkeit
- Suche bei Thalia, Amazon und Hugendubel bei jedem Buch
- eigene Genres, Bücher und Reihen beliebig zuordnen
- Deko auf freien Plätzen, Antippen tauscht sie aus
- Klappentext beim Antippen
- auf Wunsch ein gemeinsames Regal für mehrere Geräte

Die Bücher bleiben im Browser des Geräts, solange das Regal nicht geteilt ist, Sicherung als Datei über das Menü. Fotos werden auf dem Gerät ausgewertet (Texterkennung in `lib/ocr`). Buchdaten und Klappentexte kommen von der Deutschen Nationalbibliothek, Cover von Google Books und Open Library.

## Gemeinsam nutzen

Menü → **Regal teilen** → Adresse einer Firebase Realtime Database eintragen → Link schicken. Die Datenbank der Einkaufsliste passt ohne Änderung (gleiche Regeln), die Anleitung für eine neue steht in der App. Wer den Link hat, kann das Regal lesen und ändern. Den Link nicht in dieses Repository schreiben.

## Ändern

Dateien direkt ändern, dann `node test.js`. Jeder Push auf `main` veröffentlicht die Seite. Voraussetzung: **Settings → Pages → Source: GitHub Actions**.
