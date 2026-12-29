# Bücherregal

Das Bücherregal und die Einkaufsliste (`guschd85-tech/Einkaufsliste`) sind zwei getrennte Apps. Arbeit an der einen darf die andere nicht beeinflussen.

- Bei Aufträgen zum Bücherregal nur dieses Repository ändern, bei Aufträgen zur Einkaufsliste nur ihres.
- Beide Seiten liegen auf derselben Adresse (`guschd85-tech.github.io`) und teilen sich deshalb in einem Browser den Speicher. Darum hier:
  - `localStorage` nur mit Schlüsseln, die mit `buecherregal` beginnen, nie `localStorage.clear()`
  - Das Regal selbst liegt in IndexedDB unter dem Namen `buecherregal`, keine andere Datenbank anfassen
  - Caches nur `buecherregal`, `cover` und `gaeste`, nie alle Caches löschen
  - Service Worker nur für `/Buecherregal/`
  - nichts lesen oder schreiben, was der Einkaufsliste gehört (`ek-…`, Cache `ek`)
- Ändert sich, wie etwas bedient wird, auch die Erklärungen `UEBER` in `app.js` anpassen.
- `node test.js` prüft das vor jeder Veröffentlichung.
