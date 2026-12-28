# Bücherregal

Übersicht über die Bücher zu Hause, als Regal: https://guschd85-tech.github.io/Buecherregal/

- Bücher per Strichcode, Foto, ISBN oder Titel aufnehmen
- sortiert nach Genre oder Reihe, innerhalb der Reihe nach Band
- fehlende Bände erscheinen blass, mit Link zu Thalia und Amazon
- Klappentext beim Antippen

Die Bücher bleiben im Browser des Geräts, Sicherung als Datei über das Menü. Fotos werden auf dem Gerät ausgewertet (Texterkennung in `lib/ocr`). Buchdaten und Klappentexte kommen von der Deutschen Nationalbibliothek, Cover von Google Books und Open Library.

## Ändern

Dateien direkt ändern, dann `node test.js`. Jeder Push auf `main` veröffentlicht die Seite. Voraussetzung: **Settings → Pages → Source: GitHub Actions**.
