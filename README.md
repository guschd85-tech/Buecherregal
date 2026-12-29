# Bücherregal

Übersicht über die Bücher zu Hause, als Regal: https://guschd85-tech.github.io/Buecherregal/

- Bücher per Strichcode, Foto, ISBN oder Titel aufnehmen
- sortiert nach Genre oder Reihe, innerhalb der Reihe nach Band
- fehlende Bände erscheinen blass, Tipp darauf öffnet Band und Kaufmöglichkeit
- Suche bei Thalia, Amazon und Hugendubel bei jedem Buch
- eigene Genres, Bücher und Reihen beliebig zuordnen
- Gelesene Bücher bewerten (elf Kriterien, Gesamtnote, Notiz), „Lese ich gerade“ markieren, nach beidem filtern
- Gruppe: ein Link, alle sehen gegenseitig ihre Regale
- Deko auf freien Plätzen, bei bekannten Reihen passend dazu, Antippen tauscht sie aus
- Cover zuschneiden, auch schräg, und groß ansehen
- Gelesene Bücher abhaken, neue gelten als ungelesen
- Verliehenes merken: an wen und seit wann
- Klappentext beim Antippen
- auf Wunsch ein gemeinsames Regal für mehrere Geräte

Die Bücher bleiben im Browser des Geräts, solange das Regal nicht geteilt ist, Sicherung als Datei über das Menü. Fotos werden auf dem Gerät ausgewertet (Texterkennung in `lib/ocr`). Buchdaten und Klappentexte kommen von der Deutschen Nationalbibliothek, Cover von Google Books und Open Library.

## Regale von anderen ansehen

Menü → **Teilen** → **Link zum Ansehen teilen**. Beim Empfänger erscheint das Regal oben als eigene Auswahl neben „Mein Regal“, ohne Bearbeiten. Das ist eine Sperre der App, keine der Datenbank: Der Link enthält denselben Schlüssel wie der zum gemeinsamen Regal.

## Gemeinsam nutzen

Menü → **Teilen** → Adresse einer Firebase Realtime Database eintragen → Link schicken. Die Anleitung für eine Datenbank steht in der App. Wer den Link hat, kann das Regal lesen und ändern. Den Link nicht in dieses Repository schreiben.

## Ändern

Die Deko-Bilder sind mit Blender gerendert (`pip install bpy==4.5.18`, Python 3.11): `python deko/deko3d.py <Name> <Ordner>`, danach `python deko/fertig.py <Ordner> deko`.

Dateien direkt ändern, dann `node test.js`. Jeder Push auf `main` baut die Seite (`bauen.py`) und veröffentlicht sie. Voraussetzung: **Settings → Pages → Source: GitHub Actions**.
