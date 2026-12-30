# Bücherregal

Übersicht über die Bücher zu Hause, als Regal: https://guschd85-tech.github.io/Buecherregal/

- Bücher per Strichcode, Foto, ISBN oder Titel aufnehmen
- sortiert nach Genre oder Reihe, innerhalb der Reihe nach Band
- fehlende Bände erscheinen blass, Tipp darauf öffnet Band und Kaufmöglichkeit
- Suche bei Thalia, Amazon und Hugendubel bei jedem Buch
- eigene Genres, Bücher und Reihen beliebig zuordnen
- Gelesene Bücher bewerten (elf Kriterien, Gesamtnote, Notiz), „Lese ich gerade“ markieren, nach beidem filtern
- Regal mit einzelnen Personen teilen, zum Ansehen oder zum gemeinsamen Bearbeiten, einzelne Bücher davon ausnehmen
- Fenster bei neuen und angekündigten Bänden deiner Reihen
- private Wunschliste mit Herz, auch für fehlende Bände, gewünschte Bücher stehen blass im Regal
- Lesestatistik nach Monat und Jahr mit Leseziel
- Fenster „Neu in der App“ nach einem Update (`NEUES` in `app.js`, neueste Fassung oben)
- Kostentracker: Kaufpreis und Kaufmonat je Buch, Ausgaben nach Monat und Jahr, nur auf dem Gerät
- Deko auf freien Plätzen, bei bekannten Reihen passend dazu, Antippen tauscht sie aus
- Cover zuschneiden, auch schräg, und groß ansehen
- Gelesene Bücher abhaken, neue gelten als ungelesen
- Verliehenes merken: an wen und seit wann
- Klappentext beim Antippen

Die Bücher bleiben im Browser des Geräts, solange das Regal nicht geteilt ist, Sicherung als Datei über das Menü. Fotos werden auf dem Gerät ausgewertet (Texterkennung in `lib/ocr`). Buchdaten und Klappentexte kommen von der Deutschen Nationalbibliothek, Cover von Google Books und Open Library.

## Teilen

Menü → **Teilen** → Namen antippen → **Ansehen** oder **Zusammen bearbeiten**. In der Liste steht, wer in der App seinen Namen eingetragen hat.

Geteilte Regale liegen in einer Firebase Realtime Database unter einem geheimen Schlüssel. Das Personenverzeichnis ist öffentlich lesbar und enthält Namen und wer mit wem teilt. Die Schlüssel der Regale stehen darin nur verschlüsselt für den jeweiligen Empfänger (RSA-OAEP, privater Schlüssel nur auf dessen Gerät). „Ansehen“ ist eine Sperre der App, keine der Datenbank. Ohne Anmeldung kann sich jemand unter falschem Namen eintragen. Bücher mit „Nicht teilen“ werden nie übertragen.

## Ändern

Die Deko-Bilder sind mit Blender gerendert (`pip install bpy==4.5.18`, Python 3.11): `python deko/deko3d.py <Name> <Ordner>`, danach `python deko/fertig.py <Ordner> deko`.

Dateien direkt ändern, dann `node test.js`. Jeder Push auf `main` baut die Seite (`bauen.py`) und veröffentlicht sie. Voraussetzung: **Settings → Pages → Source: GitHub Actions**.
