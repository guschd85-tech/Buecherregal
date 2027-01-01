const $ = id => document.getElementById(id), e = L.esc;
const KEY = 'buecherregal';
// Eine alte Kopie von index.html kennt neuere Teile nicht: ergänzen, statt beim Start abzubrechen. Seit bauen.py kommen beide zusammen.
for (const id of ['wessen', 'genreNeu', 'filtern', 'fast']) if (!$(id)) { const x = document.createElement('div'); x.id = id; x.hidden = true; $('regale').after(x); }
let st = { books: [], series: {}, deko: {} };
let art = localStorage.getItem(KEY + '-art') || 'genre', zeige = [], offen = new Set(), stopp = null, lauf = 0;

// Gemeinsames Regal: conf = "Datenbank~geheimer Schlüssel", gemerkt = zuletzt gemerkte Einträge, ungesendet = eigene Änderungen, die noch nicht in der Datenbank sind
const CONF = L.CONF;
let conf = localStorage.getItem(KEY + '-teilen') || '', gemerkt = {}, ungesendet = new Set(), fern = null, quelle = null, sendet = false;
if (!CONF.test(conf)) conf = '';

// Regale von anderen, nur zum Ansehen: fremde = [{name, conf}], gast = das gerade gezeigte samt Inhalt (st, null solange es lädt). null = eigenes Regal
let fremde = [], gast = null, gastQuelle = null;
try { fremde = JSON.parse(localStorage.getItem(KEY + '-fremde')).filter(f => typeof f.name === 'string' && CONF.test(f.conf)); } catch {}
// Frühere Gruppen gibt es nicht mehr, ihre Regale bleiben als einzelne sichtbar
try {
  for (const f of JSON.parse(localStorage.getItem(KEY + '-gruppen')).flatMap(g => g.leute)) if (typeof f.name === 'string' && CONF.test(f.conf) && !fremde.some(x => x.conf === f.conf)) fremde.push({ name: f.name, conf: f.conf });
  localStorage.setItem(KEY + '-fremde', JSON.stringify(fremde)); localStorage.removeItem(KEY + '-gruppen');
} catch {}
// ich = {id, name, key} auf diesem Gerät, 'spaeter' = nach dem Namen gefragt, aber nicht beantwortet
// personen = [{id, name, conf, art, nein}]: wer sein Regal mit mir teilt. nein = Einladung zum gemeinsamen Regal abgelehnt
let ich = null, personen = [];
try { ich = JSON.parse(localStorage.getItem(KEY + '-ich')); } catch {}
try { personen = JSON.parse(localStorage.getItem(KEY + '-personen')).filter(p => typeof p.name === 'string' && CONF.test(p.conf)); } catch {}
// Teilt eine Person direkt, gilt das statt eines älteren Links unter demselben Namen
const alle = () => {
  const da = new Set(personen.map(p => L.norm(p.name)));
  return [...new Map([...fremde.filter(f => !da.has(L.norm(f.name))), ...personen].filter(f => f.conf !== conf).map(f => [f.conf, f])).values()];
};
const sicht = () => gast ? gast.st || { books: [], series: {}, deko: {} } : st;

// ---- Lager: Regal und ungesendete Änderungen liegen in IndexedDB. localStorage fasst nur rund 5 MB, das reicht nicht für viele eigene Cover. ----
// Auf dem iPhone kann die Verbindung hängen oder im Hintergrund abreißen: Frist setzen und einmal neu öffnen.
let db = null, imLager = false, reihum = Promise.resolve();
const frist = p => Promise.race([p, new Promise((_, nein) => setTimeout(() => nein(Error('Der Speicher antwortet nicht.')), 5000))]);
const lagerOeffnen = () => new Promise((ok, nein) => {
  const r = indexedDB.open(KEY, 1);
  r.onupgradeneeded = () => r.result.createObjectStore('regal');
  r.onsuccess = () => { db = r.result; db.onclose = () => { db = null; }; ok(); };
  r.onerror = () => nein(r.error);
});
const lager = async (art, tun) => {
  const lauf = async () => {
    if (!db) await lagerOeffnen();
    return new Promise((ok, nein) => {
      const t = db.transaction('regal', art), r = tun(t.objectStore('regal'));
      t.commit?.();   // sofort sichern, die App kann gleich geschlossen werden
      t.oncomplete = () => ok(r.result); t.onabort = t.onerror = () => nein(t.error || r.error);
    });
  };
  try { return await frist(lauf()); } catch { db = null; return frist(lauf()); }
};
const regalAblegen = () => lager('readwrite', l => l.put({ st: JSON.stringify(st), ungesendet: [...ungesendet] }, 'st'));
function merken() {
  const fehler = () => melden('Änderung nicht gesichert. Lege unter ⋮, „Mehr“ eine Sicherung an.');
  if (imLager) { reihum = regalAblegen().catch(fehler); return; }
  try { localStorage.setItem(KEY + '-ungesendet', JSON.stringify([...ungesendet])); localStorage.setItem(KEY, JSON.stringify(st)); } catch { fehler(); }
}
async function lagerLesen() {
  const umgezogen = localStorage.getItem(KEY + '-lager');
  let da = null;
  try { da = await lager('readonly', l => l.get('st')); imLager = true; } catch (f) { if (umgezogen) throw f; }   // sonst sähe das Regal leer aus und würde überschrieben
  if (da && (umgezogen || !localStorage.getItem(KEY))) {   // liegt die alte Kopie noch da, ist der Umzug nicht fertig geworden
    st = { ...st, ...JSON.parse(da.st) }; ungesendet = new Set(da.ungesendet); }
  else {
    try { st = { ...st, ...JSON.parse(localStorage.getItem(KEY)) }; } catch {}
    try { ungesendet = new Set(JSON.parse(localStorage.getItem(KEY + '-ungesendet'))); } catch {}
    // Umzug: erst ablegen und gegenlesen, dann die alte Kopie entfernen
    if (imLager) try {
      await regalAblegen();
      if ((await lager('readonly', l => l.get('st'))).st !== JSON.stringify(st)) throw Error('Kopie weicht ab');
    } catch { imLager = false; }
  }
  if (imLager) { localStorage.removeItem(KEY); localStorage.removeItem(KEY + '-ungesendet'); localStorage.setItem(KEY + '-lager', '1'); }
  gemerkt = L.flach(st);
}
function speichern() {
  const neu = L.flach(st);
  if (conf) for (const k of new Set([...Object.keys(gemerkt), ...Object.keys(neu)])) if (gemerkt[k] !== neu[k]) ungesendet.add(k);
  gemerkt = neu;
  merken(); zeichnen(); senden();
}
let toastZeit;
function melden(t) { $('toast').textContent = t; $('toast').hidden = false; clearTimeout(toastZeit); toastZeit = setTimeout(() => $('toast').hidden = true, 3500); }

// ---- Regal ----
const FARBEN = ['#7a2f2a', '#2f4f73', '#7b5a1e', '#4d3a63', '#34603f', '#8a4a2b', '#285e66', '#6b2f4f'];
const farbe = b => FARBEN[[...L.norm(b.series || b.title)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % FARBEN.length];
const name = b => b.title || `Band ${b.vol}`;
// Findet sich kein Cover, bleibt der gestaltete Einband mit Titel sichtbar
// Welche Quelle passte? Kurzname der Quellenliste -> Nummer der Quelle, oder -Zeitpunkt, wenn keine ein Cover hatte. Bleibt gespeichert, damit nicht jeder Start neu sucht.
let gut = {};
try { gut = JSON.parse(localStorage.getItem(KEY + '-cover')) || {}; } catch {}
let gutZeit;
const gutMerken = () => { clearTimeout(gutZeit); gutZeit = setTimeout(() => { try { localStorage.setItem(KEY + '-cover', JSON.stringify(gut)); } catch {} }, 500); };
for (const k in gut) if (gut[k] < 0 && Date.now() + gut[k] > 864e5) delete gut[k];   // nach einem Tag noch einmal suchen
const bild = b => {
  const q = L.cover(b, sicht().series[L.norm(b.series)]), i = gut[L.coverName(q)];
  return !q.length || i < 0 ? '' : `<img src="${e(q[i || 0])}" data-q="${e(q.join(' '))}" data-i="${i || 0}" alt=""${b.schnitt ? ` data-s="${e(JSON.stringify(b.schnitt))}"` : ''}${i >= 0 ? b.schnitt ? '' : ' class="da"' : ' loading="lazy"'}>`;
};
// Zuschnitt anwenden. Er gilt nur für das Bild, für das er gemacht wurde.
function schneiden(m) {
  const s = m.dataset.s && JSON.parse(m.dataset.s), passt = s && s.q === L.bildname(m.getAttribute('src')), d = m.parentElement;
  m.classList.toggle('schnitt', !!passt);
  m.style.transform = passt && d.clientWidth ? `matrix3d(${L.schnittMatrix(s.p, d.clientWidth, d.clientHeight, m.naturalWidth / m.naturalHeight)})` : '';
}
function naechstes(img) {
  const q = img.dataset.q.split(' '), k = L.coverName(q);
  if (navigator.onLine && gut[k] >= 0) { delete gut[k]; gutMerken(); img.dataset.i = -1; img.classList.remove('da'); }   // gemerkte Quelle ist weg: von vorn suchen
  const i = ++img.dataset.i;
  if (q[i]) img.src = q[i]; else { if (navigator.onLine) { gut[k] = -Date.now(); gutMerken(); } img.remove(); }
}
// Gefundene Cover dauerhaft auf dem Gerät ablegen, sw.js liefert sie von dort. Cover entfernter Bücher bleiben liegen (je rund 15 KB).
async function ablegen(url) {
  if (!self.caches || !url.startsWith('https:')) return;
  try { const c = await caches.open('cover'); if (!await c.match(url, { ignoreVary: true })) await c.put(url, await fetch(url, { mode: 'no-cors' })); } catch {}
}
document.addEventListener('error', ev => { if (ev.target.dataset?.q) naechstes(ev.target); }, true);
document.addEventListener('load', ev => {
  const m = ev.target; if (!m.dataset?.q) return;
  if (m.src.includes('books.google') && m.naturalWidth === 128 && [170, 184].includes(m.naturalHeight)) return naechstes(m);   // Googles zwei Platzhalterbilder
  const k = L.coverName(m.dataset.q.split(' '));
  if (gut[k] !== +m.dataset.i) { gut[k] = +m.dataset.i; gutMerken(); }
  schneiden(m); m.classList.add('da'); ablegen(m.src);
}, true);
const haken = gold => `<svg class="haken" viewBox="0 0 20 20" aria-hidden="true"><path fill="${gold ? '#b8860b' : '#2f8a52'}" d="M0 0h20v20z"/><path fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" d="M10.6 5.6l2.2 2.2 4-4.6"/></svg>`;
const SCHLOSS = '<svg class="schloss" viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.4" d="M8 11V8a4 4 0 0 1 8 0v3"/><rect x="5.5" y="11" width="13" height="9" rx="2" fill="currentColor"/></svg>';
const LESEZEICHEN = '<svg class="zeichen" viewBox="0 0 14 28" aria-hidden="true"><path fill="#c8452c" d="M0 0h14v28l-7-6-7 6z"/><path fill="#fff" fill-opacity=".25" d="M0 0h3v25.400L0 28z"/></svg>';
const deckel = (b, ecke) => `<span class="deckel" style="--c:${farbe(b)}"><b lang="de">${e(name(b))}</b>${bild(b)}${b.an ? `<span class="leih">bei ${e(b.an)}</span>` : ''}${ecke ? haken(L.bewertet(b)) : ''}${b.liest ? LESEZEICHEN : ''}${b.privat ? SCHLOSS : ''}${b.vol ? `<span class="nr">${b.vol}</span>` : ''}</span>`;

// Deko für freie Plätze: Bilder in deko/, gerendert mit deko/deko3d.py. Die ersten elf wechseln sich ab, der Rest kommt von selbst nur bei passenden Reihen, siehe L.wesen.
const DEKO = ['Pflanze', 'Kaktus', 'Efeu', 'Perlen', 'Lampe', 'Booknook', 'Monstera', 'Orchidee', 'Ampel', 'Bogenhanf', 'Vase', 'Drache', 'Ork', 'Golddrache', 'Eule', 'Ring', 'Thron', 'Bogen', 'Rose', 'Apfel', 'Katze'];
// Efeu und Perlen ranken 50 unter die Brettkante, die Ampel hängt am Brett darüber
const REIHUM = DEKO.slice(0, 11), dekoHoch = { Efeu: 160, Perlen: 160, Ampel: 136 }, dekoBild = n => `<img src="deko/${n}.webp" class="${n}" width="72" height="${dekoHoch[n] || 110}" alt="" draggable="false">`;
// Ein Stück ans freie Ende jeder Brettreihe, bei viel Platz ein zweites. Von Hand Gewähltes steht in st.deko, Schlüssel: Platz 1/2, s = Reihe oder e = Einzelbände eines Bretts, Name.
function deko() {
  document.querySelectorAll('.deko').forEach(x => x.remove());
  let nr = 0, fantasie = 0;
  const wahl = sicht().deko;
  for (const regal of document.querySelectorAll('.regal')) {
    const spalten = getComputedStyle(regal).gridTemplateColumns.split(' ').length, gruppen = [];
    for (const t of regal.children) if (t.classList.contains('neu') || !gruppen.length) gruppen.push([t]); else gruppen.at(-1).push(t);
    for (const g of gruppen) {
      const frei = (spalten - g.length % spalten) % spalten, buecher = g.filter(t => t.dataset.b).map(t => zeige[t.dataset.b]);
      let wesen = L.wesen(buecher);
      if (frei && wesen === 'fantasy') wesen = ['Drache', '', 'Ork', ''][fantasie++ % 4];
      const platz = buecher[0]?.series ? 's ' + L.norm(buecher[0].series) : 'e ' + L.norm(regal.parentElement.dataset.brett);
      const stueck = (i, nummer, von) => {
        const k = nummer + platz, n = DEKO.includes(wahl[k]) ? wahl[k] : von;
        return `<button class="deko" data-deko="${e(k)}" ${gast ? 'disabled aria-hidden="true"' : `aria-label="Deko ${n}, ändern"`} style="grid-column-start:${i}">${dekoBild(n)}</button>`;
      };
      if (frei) g.at(-1).insertAdjacentHTML('afterend', (frei > 4 ? stueck(spalten - Math.floor(frei / 2), 2, REIHUM[(nr + 1) % REIHUM.length]) : '') + stueck(spalten, 1, wesen || REIHUM[nr % REIHUM.length]));
      nr += 2;
    }
  }
}

let dekoPlatz = '';
function dekoWaehlen(k) {
  dekoPlatz = k;
  blatt('Deko auswählen', `<div class="dekowahl">${DEKO.map(n => `<button data-stelle="${n}" aria-pressed="${st.deko[k] === n}">${dekoBild(n)}${n}</button>`).join('')}</div>
  <button class="knopf" data-stelle="auto">Automatisch wählen</button>`);
}

// Zugeklappte Bretter, je Ansicht: 'genre krimi'. Beim Suchen und Filtern ist alles offen, sonst blieben Treffer versteckt.
let zu = new Set();
try { zu = new Set(JSON.parse(localStorage.getItem(KEY + '-zu'))); } catch {}
const zuKey = name => art + ' ' + name.toLowerCase();
function klappen(namen, schliessen) {
  for (const n of namen) if (schliessen) zu.add(zuKey(n)); else zu.delete(zuKey(n));
  localStorage.setItem(KEY + '-zu', JSON.stringify([...zu])); zeichnen();
}

// Reihenfolge im Brett. Erscheinungsjahre holt die App einmal je ISBN aus dem Katalog und merkt sie sich auf dem Gerät.
const SORTEN = { autor: 'Autor', titel: 'Titel', neu: 'Zuletzt hinzugefügt', jahr: 'Erscheinungsjahr' };
let sorte = localStorage.getItem(KEY + '-sorte'), jahre = {}, jahreLaeuft = false;
if (!SORTEN[sorte]) sorte = 'autor';
try { jahre = JSON.parse(localStorage.getItem(KEY + '-jahre')) || {}; } catch {}
const sortNach = () => ({ autor: '', titel: 'titel', neu: b => L.seit(b.id), jahr: b => jahre[b.isbn] || 0 })[sorte];
async function jahreLaden() {
  const fehlen = [...new Set(sicht().books.map(b => b.isbn).filter(i => i && !(i in jahre)))];
  if (jahreLaeuft || !fehlen.length) return;
  jahreLaeuft = true;
  try {
    for (let i = 0; i < fehlen.length; i += 20) {
      const teil = fehlen.slice(i, i + 20), r = (await dnb(teil.map(x => 'num=' + x).join(' or '), 1, 100)).buecher;
      for (const x of teil) jahre[x] = +(r.find(b => b.isbns.includes(x))?.jahr || 0);
    }
  } catch { melden('Die Erscheinungsjahre lassen sich gerade nicht laden.'); } finally {
    jahreLaeuft = false; localStorage.setItem(KEY + '-jahre', JSON.stringify(jahre)); zeichnen();
  }
}

function zeichnen() {
  const st = sicht();
  const gefiltert = Object.keys(filter).length;
  let regale = L.regale(st, art, $('suche').value, gefiltert ? b => L.passt(b, filter) : null, sortNach());
  // Bei anderen zählt nur, was wirklich da ist
  if (gast) regale = regale.map(r => ({ ...r, plaetze: r.plaetze.filter(b => !b.fehlt) })).filter(r => r.plaetze.length);
  document.querySelector('h1').textContent = gast ? `Bücher von ${gast.name}` : 'Meine Bibliothek';
  const andere = alle();
  $('wessen').hidden = !andere.length;
  $('wessen').innerHTML = [{ name: 'Mein Regal' }, ...andere].map((f, i) => `<button data-regal="${i}" aria-pressed="${f.conf === gast?.conf}">${e(f.name)}</button>`).join('');
  $('plus').hidden = $('wunsch').hidden = $('fast').hidden = !!gast; $('korb').hidden = !!gast || !imKorb().length;
  zeige = [];
  const kachel = (b, neu) => { zeige.push(b); return `<button class="buch${b.fehlt ? ' fehlt' : ''}${neu ? ' neu' : ''}" data-b="${zeige.length - 1}" aria-label="${e(name(b) + (b.vol ? `, ${b.series} Band ${b.vol}` : '') + (b.wunsch ? ', auf der Wunschliste' : b.fehlt ? gewuenscht(b) ? ', fehlt, auf der Wunschliste' : ', fehlt' : '') + (b.fehlt || gast ? '' : b.gelesen ? L.bewertet(b) ? ', gelesen und bewertet' : ', gelesen' : ', ungelesen') + (b.liest ? gast ? ', wird gerade gelesen' : ', lese ich gerade' : '') + (b.privat ? ', wird nicht geteilt' : '') + (b.an ? `, verliehen an ${b.an}` : ''))}">${deckel(b, b.gelesen && !gast)}${b.fehlt && gewuenscht(b) ? HERZ : ''}</button>`; };
  const klappbar = !gefiltert && !$('suche').value.trim(), alleZu = regale.every(r => zu.has(zuKey(r.name)));
  $('regale').innerHTML = (regale.length ? `<div class="ordnen"><label>Sortiert nach <select id="sorte">${Object.entries(SORTEN).map(([k, n]) => `<option value="${k}"${k === sorte ? ' selected' : ''}>${n}</option>`).join('')}</select></label>` : '') + (klappbar && regale.length > 1 ? `<button class="alleklapp" data-tu="alleKlappen">${alleZu ? 'Alle aufklappen' : 'Alle zuklappen'}</button>` : '') + (regale.length ? '</div>' : '') + regale.map(r => {
    const geschlossen = klappbar && zu.has(zuKey(r.name));
    // Fehlen mehrere Bände einer Reihe, steht am Ende der Reihe ein leeres Buch mit der Anzahl. Tippen klappt sie auf und zu.
    // Jede Reihe beginnt auf einem eigenen Brett, Einzelbände teilen sich eins (.neu)
    let vor = null;
    const html = geschlossen ? '' : r.plaetze.map((b, i) => {
      const k = L.norm(b.series), n = k ? r.plaetze.filter(x => x.fehlt && L.norm(x.series) === k && !gewuenscht(x)).length : 0, auf = offen.has(k);
      const ende = n > 1 && L.norm(r.plaetze[i + 1]?.series) !== k;
      const zeigen = !(b.fehlt && n > 1 && !auf && !gewuenscht(b)), neu = zeigen && k !== vor;
      if (zeigen) vor = k;
      return (zeigen ? kachel(b, neu) : '') + (ende ? `<button class="buch fehlt mehr" data-mehr="${e(k)}" aria-expanded="${auf}" aria-label="${e(b.series)}: ${n} fehlende Bände ${auf ? 'zuklappen' : 'zeigen'}"><span class="deckel">${auf ? '<span>wieder<br>schließen</span>' : `<span><strong>${n}</strong>fehlen</span>`}</span></button>` : '');
    }).join('');
    const da = r.plaetze.filter(b => !b.fehlt).length, wunsch = gast ? 0 : r.plaetze.filter(b => b.fehlt && gewuenscht(b)).length, fehlt = r.plaetze.length - da - wunsch;
    const stift = !gast && art === 'reihe' && da && r.plaetze[0].series ? `<button class="stift" data-name="${e(r.name)}" aria-label="${e(r.name)} umbenennen"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M4 20l1-5L16.5 3.5l4 4L9 19z"/></svg></button>` : '';
    return `<section data-brett="${e(r.name)}"><h2><span>${klappbar ? `<button class="klapp" data-klapp="${e(r.name)}" aria-expanded="${!geschlossen}"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 9l7 7 7-7"/></svg>${e(r.name)}</button>` : e(r.name)}${stift}</span><small>${[da && `${da} da`, fehlt && `${fehlt} fehlen`, wunsch && `${wunsch} gewünscht`].filter(Boolean).join(', ')}</small></h2>${geschlossen ? '' : `<div class="regal">${html}</div>`}</section>`;
  }).join('') || (st.books.length ? '<p class="leer">Nichts gefunden.</p>' : gast ? `<p class="leer">${gast.st ? 'Hier stehen noch keine Bücher.' : gast.fehler || 'Wird geladen …'}</p>` : '<div class="leer"><h2>Dein Regal ist noch leer</h2><p>Scanne den Strichcode auf der Rückseite eines Buchs. Titel, Cover, Genre und Reihe kommen von selbst dazu.</p><button class="knopf" data-tu="neu">Erstes Buch hinzufügen</button></div>');
  $('genreNeu').hidden = gast || art !== 'genre' || !st.books.length;
  const fehlt = gast ? 0 : L.regale(st).flatMap(r => r.plaetze).filter(b => b.fehlt && !b.wunsch && st.books.some(x => L.norm(x.series) === L.norm(b.series))).length;
  const leih = st.books.filter(b => b.an).length, liest = st.books.filter(b => b.liest).length;
  $('filtern').setAttribute('aria-pressed', !!gefiltert);
  $('zahl').innerHTML = gefiltert ? `${st.books.filter(b => L.passt(b, filter)).length} von ${st.books.length} Büchern, <button data-tu="filterAus">Filter aufheben</button>` : st.books.length ? `${st.books.length} ${st.books.length === 1 ? 'Buch' : 'Bücher'}${fehlt ? `, ${fehlt} fehlen in deinen Reihen` : ''}${leih ? `, <button data-tu="leihliste">${leih} verliehen</button>` : ''}${liest ? `, <button data-tu="filterLiest">${gast ? `gerade gelesen: ${liest}` : `lese gerade ${liest}`}</button>` : ''}` : '';
  document.querySelectorAll('[data-art]').forEach(b => b.setAttribute('aria-pressed', b.dataset.art === art));
  deko();
}

// ---- Deutsche Nationalbibliothek ----
async function dnb(query, start = 1, max = 100) {
  const r = await fetch('https://services.dnb.de/sru/dnb?' + new URLSearchParams({ version: '1.1', operation: 'searchRetrieve', recordSchema: 'MARC21-xml', maximumRecords: max, startRecord: start, query }));
  if (!r.ok) throw Error('DNB ' + r.status);
  const xml = await r.text();
  return { zahl: +(xml.match(/<numberOfRecords>(\d+)/)?.[1] || 0), buecher: L.marc(xml).map(L.buch).filter(b => b.title) };
}
const cql = s => '"' + String(s).replace(/["\\*?^]/g, ' ').trim() + '"';

async function nachIsbn(isbn) {
  const b = (await dnb('num=' + isbn, 1, 5)).buecher[0];
  if (b) return ergaenzen({ ...b, isbn });
  const o = Object.values(await (await fetch(`https://openlibrary.org/api/books?bibkeys=ISBN:${isbn}&jscmd=data&format=json`)).json())[0];
  return o && { isbn, title: o.title, author: o.authors?.[0]?.name || '', genre: '', series: '', vol: 0, blurb: '', blurbUrl: '', cover: o.cover?.medium || '' };
}
// Ältere Datensätze nennen oft keine Reihe: aus anderen Ausgaben desselben Buchs übernehmen
async function ergaenzen(b, streng) {
  if (b.series && b.genre && b.blurbUrl || !b.author) return b;
  // Manchmal nennt nur das E-Book die Reihe: erst die gedruckten Ausgaben, dann die E-Books
  for (const art of ['books', 'online']) try {
    if (art === 'online' && b.series) break;
    const reihen = (await dnb(`tit=${cql(b.title)} and per=${cql(L.nachname(b.author))} and mat=${art}`, 1, 50)).buecher.filter(x => x.deutsch && x.einzeln);
    const gleich = reihen.filter(x => L.norm(x.title) === L.norm(b.title));
    const r = gleich.find(x => x.vol);
    if (!b.vol && r) { b.series = r.series; b.vol = r.vol; }
    else if (!b.series && gleich.length < 50) {
      const k = L.norm(b.title), reihe = reihen.find(x => x.vol && L.norm(x.series) === k);
      if (reihe) { b.series = reihe.series; b.vol = 1; }   // Band 1 heißt wie die Reihe
    }
    b.genre = b.genre && b.genre !== 'Sachbuch' ? b.genre : gleich.map(x => x.genre).find(g => g && g !== 'Sachbuch') || b.genre;
    if (b.genre === 'Jugendbuch' && gleich.some(x => x.genre === 'Fantasy')) b.genre = 'Fantasy';
    b.blurbUrl ||= gleich.find(x => x.blurbUrl)?.blurbUrl || '';
  } catch (f) { if (streng) throw f; }
  return b;
}
async function nachText(text) {
  const w = L.woerter(text), da = new Map();
  const punkte = b => { const t = ` ${L.norm([b.title, b.author, b.series].join(' '))} `; return w.filter(x => t.includes(` ${L.norm(x)} `)).length; };
  // Fotos liefern auch Falsches: erst alle Wörter, dann immer kleinere Auswahlen, mindestens zwei
  for (let k = w.length; k >= Math.min(2, w.length) && k; k--) {
    const alle = await Promise.allSettled(L.auswahl(w, k).slice(0, 5).map(x => dnb(x.map(y => 'woe=' + y).join(' and ') + ' and mat=books', 1, 40)));
    const r = alle.filter(x => x.value).map(x => x.value);
    if (!r.length) throw alle[0].reason;   // einzelne Ausfälle sind verkraftbar, alle nicht
    for (const b of r.flatMap(x => x.buecher)) { const s = L.norm(b.title + b.author); if (b.deutsch && b.isbn && b.einzeln && !da.has(s)) da.set(s, b); }
    if (da.size) break;
  }
  return [...da.values()].map(b => [b, punkte(b)]).sort((x, y) => y[1] - x[1] || x[0].title.length - y[0].title.length).map(x => x[0]).slice(0, 15);
}
async function reiheLaden(series, author) {
  const k = L.norm(series);
  if (!k) return;
  try {
    let vols = {};
    const namen = st.series[k]?.alias || [series];
    // Umbenannte Reihen unter ihren Katalognamen suchen
    for (const name of namen) {
      const q = `tit=${cql(name)}${author ? ' and per=' + cql(L.nachname(author)) : ''} and mat=books and spr=ger`;
      const eins = await dnb(q), alle = eins.buecher;
      for (let s = 101; s <= Math.min(eins.zahl, 500); s += 100) alle.push(...(await dnb(q, s)).buecher);
      vols = { ...L.baende(name, alle), ...vols };
    }
    // Kennen die gedruckten Ausgaben höchstens einen Band, nennen die E-Books oft alle. Gibt es den Band auch gedruckt, zählt diese Ausgabe.
    if (author && Object.keys(vols).length < 2) for (const name of namen) {
      const per = `per=${cql(L.nachname(author))}`, mehr = L.baende(name, (await dnb(`tit=${cql(name)} and ${per} and mat=online and spr=ger`)).buecher);
      await Promise.all(Object.entries(mehr).filter(([n]) => !vols[n]).slice(0, 20).map(async ([, v]) => {
        const d = (await dnb(`tit=${cql(v.title)} and ${per} and mat=books and spr=ger`, 1, 20)).buecher.find(x => x.isbn && x.einzeln && L.norm(x.title) === L.norm(v.title));
        if (d) Object.assign(v, { isbn: d.isbn, alt: [v.isbn, ...v.alt].slice(0, 2), blurbUrl: d.blurbUrl || v.blurbUrl, ab: d.ab });
      }));
      vols = { ...mehr, ...vols };
    }
    for (const name of namen) vols = { ...L.nachtrag(name), ...vols };
    if (![...st.books, ...(st.wunsch || [])].some(b => L.norm(b.series) === k)) return;   // inzwischen umbenannt oder entfernt
    // Termine liegen getrennt von den Bänden
    const ab = Object.fromEntries(Object.entries(vols).filter(([, v]) => v.ab).map(([n, v]) => [n, v.ab]));
    for (const n in vols) delete vols[n].ab;
    for (const [n, v] of Object.entries(st.series[k]?.vols || {})) if (v.cover || v.schnitt || v.hand) vols[n] = v;   // fehlende Bände mit eigenem Cover, Zuschnitt oder selbst eingetragenem Titel (hand) bleiben ganz, wie sie sind
    st.series[k] = { ...st.series[k], vols: namen.length > 1 ? { ...st.series[k]?.vols, ...vols } : vols, ab, stand: Date.now() };
    speichern();
    return true;
  } catch {}
}

// ---- Blätter ----
function blatt(titel, html) {
  stopp?.(); stopp = null; lauf++;
  $('blatt').innerHTML = `<div class="zeile"><h2>${e(titel)}</h2><button class="rund" data-tu="zu" aria-label="Schließen"><svg width="20" height="20" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M5 5l14 14M19 5L5 19"/></svg></button></div>${html}`;
  $('d').classList.remove('popup');
  if (!$('d').open) $('d').showModal();
  $('d').scrollTop = 0;
}
$('d').addEventListener('close', () => { stopp?.(); stopp = null; lauf++; statJahr = 0; $('blatt').innerHTML = ''; });
$('d').addEventListener('click', ev => { if (ev.target === $('d')) $('d').close(); });

let jetzt = null, treffer = [], eigenesCover = '';
const klappentext = b => b.blurb ? `<p class="text">${e(b.blurb)}</p>`
  : b.blurbUrl && navigator.onLine ? `<iframe src="${e(b.blurbUrl)}" title="Klappentext" sandbox="allow-popups" referrerpolicy="no-referrer"></iframe>`
  : `<p class="leise">${b.blurbUrl ? 'Zum Laden brauchst du Internet.' : 'Kein Klappentext gefunden.' + (b.fehlt || gast ? '' : ' Unter „Bearbeiten“ kannst du ihn eintragen oder abfotografieren.')}</p>`;
const eigen = b => (b.cover || '').startsWith('data:');
const shops = b => `<details class="shops"><summary aria-label="Im Shop suchen"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.500 4H5l2.600 11h10.200L20.500 7.500H6"/><circle cx="9" cy="19.500" r="1.300"/><circle cx="16.500" cy="19.500" r="1.300"/></svg></summary><div>${['Thalia', 'Amazon', 'Hugendubel'].map(s => `<a target="_blank" rel="noopener" href="${e(L.kaufen(b, s.toLowerCase()))}">${s}</a>`).join('')}<button data-tu="korb">${gewuenscht(b)?.korb ? 'Warenkorb ansehen' : 'In den Warenkorb'}</button></div></details>`;
// ---- Wunschliste: st.wunsch, bleibt wie die Leseziele (st.ziel) auf dem Gerät und in der Sicherung ----
const HERZ = '<svg class="herz" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5C5 15.5 2.8 12 2.8 8.7A4.9 4.9 0 0 1 12 6.3a4.9 4.9 0 0 1 9.2 2.4c0 3.3-2.2 6.8-9.2 11.8z"/></svg>';
const gewuenscht = b => (st.wunsch || []).find(w => L.gleich(w, b));
const herzKnopf = b => `<button class="rund herzknopf" data-tu="herz" aria-label="Auf der Wunschliste" aria-pressed="${!!gewuenscht(b)}">${HERZ}</button>`;
function wuenschen({ isbn, title, author, genre, series, vol, blurb, blurbUrl, cover, schnitt }) {
  const id = 'w' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  st.wunsch = [...(st.wunsch || []), L.pruefen({ books: [{ id, isbn, title: title || `${series} ${vol}`, author, genre, series, vol, blurb, blurbUrl, cover, schnitt }] }).books[0]];
  merken(); zeichnen();
  if (series && !st.series[L.norm(series)]?.stand) reiheLaden(series, author);   // die ganze Reihe mit ihren Lücken anlegen
}
function herzTippen(b, knopf) {
  const w = gewuenscht(b);
  if (w) {
    st.wunsch = st.wunsch.filter(x => x !== w);
    const k = L.norm(w.series);   // war die Reihe nur gewünscht, geht sie mit, außer es gibt dort eigene Cover
    if (k && ![...st.books, ...st.wunsch].some(x => L.norm(x.series) === k) && !Object.values(st.series[k]?.vols || {}).some(v => v.cover)) delete st.series[k];
    merken(); zeichnen();
  } else wuenschen(b);
  knopf.setAttribute('aria-pressed', !w);
  melden(w ? 'Von der Wunschliste genommen.' : 'Steht auf deiner Wunschliste.');
}
function wunschListe(meldung = '') {
  const l = st.wunsch || [];
  blatt('Wunschliste', `<p id="meldung" role="status">${e(meldung)}</p>${l.map(b => `<button class="treffer" data-wunsch="${e(b.id)}">${deckel({ ...b, vol: 0 })}<span><b>${e(b.title)}</b><span class="leise">${e([b.author, b.series && `${b.series}${b.vol ? ' ' + b.vol : ''}`].filter(Boolean).join(', '))}</span></span></button>`).join('') || '<p>Noch leer. Tippe bei einem fehlenden Band oder bei einem Buch von anderen auf das Herz, oder scanne in der Buchhandlung den Strichcode.</p>'}
  ${imKorb().length ? `<button class="knopf" data-tu="korbListe">Warenkorb (${imKorb().length})</button>` : ''}<button class="knopf voll" data-tu="wunschScan">Strichcode scannen</button><button class="knopf" data-tu="wunschNeu">Anders hinzufügen</button><p class="leise">Die Bücher stehen auch blass mit Herz in deinem Regal. Das siehst nur du.</p>`);
}
// ---- Warenkorb: Wünsche mit korb (siehe L.pruefen). Füllen lässt sich der Korb im Shop von außen nicht, darum öffnet die App dort Buch für Buch. ----
const LAEDEN = ['Thalia', 'Amazon', 'Hugendubel'];
let laden = localStorage.getItem(KEY + '-shop'), preise = {};   // preise: aus dem Katalog, {ISBN: Cent oder 0}, nur für diese Sitzung
if (!LAEDEN.includes(laden)) laden = LAEDEN[0];
const imKorb = () => (st.wunsch || []).filter(w => w.korb);
function korbSetzen(ids, wert) {   // 0 nimmt heraus, auf der Wunschliste bleibt das Buch
  st.wunsch = (st.wunsch || []).map(({ korb, ...w }) => { const k = ids.includes(w.id) ? wert : korb; return k ? { ...w, korb: k } : w; });
  merken(); zeichnen();
}
function korbListe() {
  const l = imKorb(), naechstes = l.find(b => b.korb === 1), auf = l.filter(b => b.korb === 2).length, summe = l.reduce((a, b) => a + (preise[b.isbn] || 0), 0), ohne = l.filter(b => !preise[b.isbn]).length;
  const ziel = b => `target="_blank" rel="noopener" href="${e(L.kaufen(b, laden.toLowerCase()))}" data-auf="${e(b.id)}"`;
  blatt('Warenkorb', !l.length ? '<p>Noch leer. Tippe bei einem Buch auf den Einkaufswagen, dann auf „In den Warenkorb“.</p>' : `<div class="laeden" role="group" aria-label="Shop">${LAEDEN.map(s => `<button data-laden="${s}" aria-pressed="${s === laden}">${s}</button>`).join('')}</div>
  ${l.map(b => `<div class="neuer"><a class="treffer" ${ziel(b)}>${deckel({ ...b, vol: 0 })}<span><b>${e(b.title)}</b><span class="leise">${e([b.author, b.series && `${b.series}${b.vol ? ' ' + b.vol : ''}`].filter(Boolean).join(', '))}</span><span>${preise[b.isbn] ? euro(preise[b.isbn]) : '<span class="leise">Preis unbekannt</span>'}${b.korb === 2 ? ' <b class="auf">✓ geöffnet</b>' : ''}</span></span></a><button class="rund" data-raus="${e(b.id)}" aria-label="${e(b.title)} aus dem Warenkorb nehmen"><svg width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg></button></div>`).join('')}
  ${summe ? `<p class="summe"><span>Ungefähr${ohne ? `, ${ohne} ohne Preis` : ''}</span><b>${euro(summe)}</b></p>` : ''}
  ${naechstes ? `<a class="knopf voll" ${ziel(naechstes)}>${l.length > 1 ? `Buch ${auf + 1} von ${l.length}` : 'Buch'} bei ${laden} öffnen</a><p class="leise">Lege es dort in den Warenkorb und komm zurück. Bestellt und bezahlt wird im Shop.</p>` : `<p>Alle Bücher sind geöffnet. Bestelle jetzt bei ${laden} im Warenkorb.</p><button class="knopf voll" data-tu="korbLeer">Bestellt, Warenkorb leeren</button><button class="knopf" data-tu="korbNeu">Noch einmal von vorn</button>`}`);
  const fehlen = [...new Set(l.map(b => b.isbn).filter(i => i && !(i in preise)))].slice(0, 40);
  if (fehlen.length && navigator.onLine) dnb(fehlen.map(i => 'num=' + i).join(' or ')).then(({ buecher }) => {
    for (const i of fehlen) preise[i] = buecher.find(b => b.preise[i])?.preise[i] || 0;
    if ($('d').open && document.querySelector('.laeden')) korbListe();
  }).catch(() => {});
}
// ---- Neue Bände: höchstens einmal pro Woche je Reihe nachsehen. gesehen bleibt auf dem Gerät, so meldet sich beim gemeinsamen Regal jedes einmal. ----
let neuheiten = [], prueft = false;
const monatJetzt = () => heute().slice(0, 7);
const termin = b => { const ab = b.vol && sicht().series[L.norm(b.series)]?.ab?.[b.vol]; return ab >= monatJetzt() ? new Date(ab + '-01T12:00').toLocaleDateString('de', { month: 'long', year: 'numeric' }) : ''; };
const erscheint = b => termin(b) && `<p class="leise">Erscheint voraussichtlich im ${termin(b)}</p>`;
async function neueBaende(alleReihen) {   // true: Fenster gezeigt oder vorgemerkt
  if (prueft) return true;
  prueft = true;
  try {
    let gesehen = {}, erinnert = [];
    try { erinnert = JSON.parse(localStorage.getItem(KEY + '-erinnert')).filter(x => typeof x === 'string' && x.slice(-7) >= monatJetzt()); } catch {}
    try { gesehen = JSON.parse(localStorage.getItem(KEY + '-gesehen')) || {}; } catch {}
    const keys = [];
    for (const [k, b] of new Map([...(st.wunsch || []), ...st.books].filter(b => b.series).map(b => [L.norm(b.series), b]))) {
      const alt = alleReihen || !gesehen[k] || !(Date.now() - st.series[k]?.stand < 7 * 864e5);
      const da = Object.entries(st.series[k]?.vols || {}).filter(([, v]) => v.title).map(([n]) => +n);
      if (!gesehen[k] && da.length) gesehen[k] = da;   // steht schon blass im Regal, ist also nicht neu
      if (alt && await reiheLaden(b.series, b.author) || gesehen[k]) keys.push(k);
      // War bisher höchstens ein Band bekannt, sind die übrigen nachgetragen und nicht neu erschienen
      if (da.length < 2 && gesehen[k]) gesehen[k] = [...new Set([...gesehen[k], ...Object.keys(st.series[k]?.vols || {}).map(Number).filter(n => !(st.series[k].ab?.[n] >= monatJetzt()))])];
    }
    const n = L.neuheiten(st, keys, gesehen, monatJetzt()), bald = L.baldig(st, erinnert, monatJetzt()), merke = () => {
      localStorage.setItem(KEY + '-gesehen', JSON.stringify(n.gesehen)); localStorage.setItem(KEY + '-erinnert', JSON.stringify([...erinnert, ...bald.map(x => x.key)]));
    };
    const b = bald.map(x => x.b), neu = n.neu.filter(x => !b.some(y => L.gleich(x, y)));   // beides zugleich: nur einmal nennen
    if (!neu.length && !b.length) { merke(); return false; }
    const zeigen = () => {
      if ($('d').open || $('gross').open) return ($('d').open ? $('d') : $('gross')).addEventListener('close', () => setTimeout(zeigen, 400), { once: true });   // nicht beim Eintragen stören
      if (gast) return;   // beim nächsten Öffnen wieder
      neuheiten = [...b, ...neu]; neuFenster(b.length); merke();
    };
    zeigen();
    return true;
  } finally { prueft = false; }
}
// Einmal je Start. Beim geteilten Regal erst, wenn sein aktueller Stand da ist: Sonst überschriebe ein alter Stand neuere Cover der anderen.
let nachgesehen = false;
function vonSelbst() {
  if (nachgesehen || !navigator.onLine || conf && !fern) return;
  nachgesehen = true;
  wunschReihen().catch(() => {}).then(() => neueBaende()).catch(() => {});
}
// Einmalig: Wünsche von früher, deren Reihe damals nicht erkannt wurde. Ohne Antwort vom Katalog beim nächsten Start wieder.
async function wunschReihen() {
  if (localStorage.getItem(KEY + '-wunschreihen')) return;
  for (const w of [...(st.wunsch || [])]) if (!w.series) {
    const { series, vol } = await ergaenzen({ ...w, genre: '' }, true);
    if (!series || !vol || !st.wunsch?.some(x => x.id === w.id)) continue;
    st.wunsch = st.wunsch.map(x => x.id === w.id ? { ...x, series, vol } : x);
    merken(); zeichnen();
  }
  // Kennt die App von einer gewünschten Reihe höchstens einen Band, lädt neueBaende sie gleich neu
  for (const w of st.wunsch || []) { const i = st.series[L.norm(w.series)]; if (i && Object.keys(i.vols || {}).length < 2) i.stand = 1; }
  localStorage.setItem(KEY + '-wunschreihen', '1');
}
function neuFenster(bald) {   // die ersten neuheiten erscheinen demnächst, der Rest ist neu im Katalog
  const zeile = (b, i) => `<div class="neuer"><button class="treffer" data-neu="${i}">${deckel({ ...b, vol: 0, an: '', privat: false })}<span><b>${e(name(b))}</b><span class="leise">${e(b.series)}, Band ${b.vol}</span>${termin(b) ? `<span>${i < bald ? 'Dieser Band erscheint demnächst, voraussichtlich im' : 'Voraussichtlich'} ${termin(b)}.</span>` : ''}</span></button>${b.fehlt ? `<button class="rund herzknopf" data-neuherz="${i}" aria-label="${e(name(b))}: auf der Wunschliste" aria-pressed="${!!gewuenscht(b)}">${HERZ}</button>` : ''}</div>`;
  const alle = neuheiten.map(zeile), neu = alle.length - bald, titel = neu > 1 ? 'Neue Bände in deinen Reihen' : 'Neuer Band in deiner Reihe';
  blatt(bald ? 'Erscheint demnächst' : titel, `${alle.slice(0, bald).join('')}${bald && neu ? `<h3>${titel}</h3>` : ''}${alle.slice(bald).join('')}
  ${neuheiten.some(b => b.fehlt) ? '<p class="leise">Das Herz setzt den Band auf deine Wunschliste.</p>' : ''}<button class="knopf voll" data-tu="zu">Fertig</button>`);
  $('d').classList.add('popup');
}
// ---- Lesestatistik ----
const heute = () => new Date().toLocaleDateString('sv');
const datumFeld = b => `<input type="date" data-am="${e(b.id)}" value="${b.am || ''}" max="${heute()}" aria-label="${e(b.title)}: gelesen am">`;
const buecher = n => n === 1 ? '1 Buch' : `${n} Bücher`;
let statJahr = 0;
// Beide Blätter der Statistik teilen sich Umschalter, Jahreswahl und Monatsbalken
const MONATE = [...Array(12)].map((_, i) => new Date(2000, i, 1).toLocaleDateString('de', { month: 'long' }));
const statKopf = (art, jahr, erstes) => `<div class="wahl reiter" role="group" aria-label="Statistik">${[['statistik', 'Lesestatistik'], ['kosten', 'Kostentracker']].map(([t, n]) => `<button data-tu="${t}" aria-pressed="${t === art}">${n}</button>`).join('')}</div>
  <div class="jahr"><button class="rund" data-jahr="${jahr - 1}" aria-label="Jahr davor"${jahr > erstes ? '' : ' disabled'}>‹</button><b>${jahr}</b><button class="rund" data-jahr="${jahr + 1}" aria-label="Jahr danach"${jahr < +heute().slice(0, 4) ? '' : ' disabled'}>›</button></div>`;
const balken = (werte, oben, sagen) => { const hoch = Math.max(1, ...werte); return `<h3>Pro Monat</h3><div class="monate">${werte.map((w, i) => `<button data-monat="${i}" aria-label="${MONATE[i]}: ${sagen(i)}"${sagen(i) ? '' : ' disabled'}><span>${w ? oben(w) : ''}</span><i style="height:${w / hoch * 100}px"></i><small>${MONATE[i][0]}</small></button>`).join('')}</div><div id="monat" role="status"></div>`; };
let statArt = 'statistik';
const statZeigen = jahr => statArt === 'kosten' ? kostenBlatt(jahr) : statistik(jahr);
function statistik(jahr) {
  if (gast) regalZeigen();
  statJahr = jahr; statArt = 'statistik';
  const s = L.statistik(st.books, jahr), jetztJahr = +heute().slice(0, 4), ziel = st.ziel?.[jahr];
  blatt('Statistik', `${statKopf('statistik', jahr, s.erstes)}
  <p class="gross-zahl"><b>${s.zahl}</b> ${s.zahl === 1 ? 'Buch' : 'Bücher'} gelesen</p>
  ${ziel ? `<div class="ziel" role="progressbar" aria-label="Leseziel" aria-valuemin="0" aria-valuemax="${ziel}" aria-valuenow="${Math.min(s.zahl, ziel)}"><i style="width:${Math.min(100, s.zahl / ziel * 100)}%"></i></div><p class="leise">${s.zahl >= ziel ? `Ziel von ${buecher(ziel).replace('Bücher', 'Büchern')} geschafft` : `Ziel ${buecher(ziel)}, noch ${ziel - s.zahl}`}</p>` : ''}
  ${jahr === jetztJahr ? `<details class="zielwahl"${ziel ? '' : ' open'}><summary>${ziel ? 'Ziel ändern' : 'Leseziel setzen'}</summary><form class="frage" data-form="ziel"><input name="ziel" type="number" inputmode="numeric" min="0" max="999" value="${ziel || ''}" placeholder="Bücher in ${jahr}" aria-label="Leseziel: Bücher in ${jahr}"><button class="knopf">Speichern</button></form></details>` : ''}
  <p id="meldung" role="status"></p>
  ${balken(s.monate.map(m => m.length), w => w, i => s.monate[i].length ? buecher(s.monate[i].length) : '')}
  ${s.schnitt ? `<h3>Am besten bewertet</h3>${s.beste.map(b => `<button class="treffer" data-leih="${e(b.id)}">${deckel({ ...b, vol: 0, an: '', privat: false })}<span><b>${e(b.title)}</b><span class="leise">${L.note(b)} von 10</span></span></button>`).join('')}<p class="leise">Durchschnittsnote ${s.schnitt.toLocaleString('de', { maximumFractionDigits: 1 })}</p>` : ''}
  <h3>Insgesamt</h3><p>${buecher(s.gesamt)} gelesen${s.ohne.length ? `, davon ${s.ohne.length} ohne Lesedatum` : ''}.</p>${s.ohne.length ? '<button class="knopf" data-tu="nachtragen">Lesedatum nachtragen</button>' : ''}`);
}
// ---- Kostentracker: st.kosten, siehe L.kosten ----
const euro = p => (p / 100).toLocaleString('de', { style: 'currency', currency: 'EUR' });
const monatText = m => m ? `${MONATE[m.slice(5) - 1]} ${m.slice(0, 4)}` : '';
function kostenBlatt(jahr) {
  if (gast) regalZeigen();
  statJahr = jahr; statArt = 'kosten';
  const s = L.kosten(st, jahr);
  blatt('Statistik', `${statKopf('kosten', jahr, s.erstes)}
  <p class="gross-zahl"><b>${euro(s.summe)}</b><br>${s.zahl ? `für ${buecher(s.zahl)} ausgegeben` : 'ausgegeben'}</p><p id="meldung" role="status"></p>
  ${balken(s.monate.map(m => m.p), w => Math.round(w / 100).toLocaleString('de'), i => s.monate[i].l.length ? `${euro(s.monate[i].p)} für ${buecher(s.monate[i].l.length)}` : '')}<p class="leise">Beträge über den Balken in Euro, gerundet.</p>
  <h3>Insgesamt</h3><p>${euro(s.gesamt)} für ${buecher(s.erfasst)}${s.ohneMonat ? `, davon ${s.ohneMonat} ohne Kaufmonat` : ''}.</p>
  ${s.ohne.length ? `<p class="leise">Bei ${s.ohne.length === 1 ? '1 Buch' : `${s.ohne.length} Büchern`} fehlt der Preis.</p>` : ''}${st.books.length ? '<button class="knopf" data-tu="preise">Preise eintragen</button>' : ''}<p class="leise">Preise siehst nur du, auch in einem gemeinsamen Regal.</p>`);
}
let preisVon = '';   // nach dem Speichern zurück in die 'liste' oder ins Buch
const preisFelder = (k, monat) => {
  const [j, m] = (k?.m || monat).split('-'), dies = +heute().slice(0, 4);
  return `<label>Kaufpreis in Euro<input name="preis" inputmode="decimal" autocomplete="off" placeholder="z. B. 12,99" value="${k ? (k.p / 100).toFixed(2).replace('.', ',') : ''}"></label>
  <div class="zwei"><label>Monat<select name="kaufm"><option value="">–</option>${MONATE.map((n, i) => { const w = String(i + 1).padStart(2, '0'); return `<option value="${w}"${w === m ? ' selected' : ''}>${n}</option>`; }).join('')}</select></label>
  <label>Jahr<select name="kaufj"><option value="">–</option>${Array.from({ length: dies - 1949 }, (_, i) => dies - i).map(x => `<option${x === +j ? ' selected' : ''}>${x}</option>`).join('')}</select></label></div>`;
};
// Eingaben lesen: {p, m}, null ohne Preis. Bei Fehlern steht der Hinweis im Blatt und es kommt undefined zurück
function preisLesen(f) {
  if (!f.preis.trim()) return null;
  const p = L.preis(f.preis), m = f.kaufm && f.kaufj ? `${f.kaufj}-${f.kaufm}` : '';
  if (p === null) return sag('Gib den Preis so ein: 12,99');
  if (!f.kaufm !== !f.kaufj) return sag('Wähle Monat und Jahr, oder lass beides leer.');
  if (m > monatJetzt()) return sag('Dieser Monat liegt in der Zukunft.');
  return { p, m };
}
function preisSetzen(id, k) {
  const { [id]: _, ...rest } = st.kosten || {};
  st.kosten = k ? { ...rest, [id]: k } : rest; merken();
}
function preisBlatt(b) {
  jetzt = b;
  const k = st.kosten?.[b.id];
  blatt('Kaufpreis', `<p><b>${e(b.title)}</b></p><form data-form="preis">${preisFelder(k, '')}<p id="meldung" role="status"></p><button class="knopf voll">Speichern</button></form>${k ? '<button class="knopf" data-tu="preisWeg">Preis entfernen</button>' : ''}`);
}
const preisFertig = () => preisVon === 'liste' ? preisListe() : detail(st.books.find(b => b.id === jetzt.id));
function preisListe() {
  blatt('Preise eintragen', '<div class="frage"><input id="filter" type="search" placeholder="Buch suchen" aria-label="Buch suchen"></div><div id="treffer"></div><button class="knopf voll" data-tu="kosten">Fertig</button>');
  const zeigen = () => {
    const q = L.norm($('filter').value), l = st.books.filter(b => L.norm([b.title, b.author, b.series].join(' ')).includes(q)).sort((x, y) => !!st.kosten?.[x.id] - !!st.kosten?.[y.id] || x.title.localeCompare(y.title, 'de'));   // ohne Preis zuerst
    $('treffer').innerHTML = l.map(b => { const k = st.kosten?.[b.id]; return `<button class="treffer" data-preis="${e(b.id)}">${deckel({ ...b, vol: 0, an: '', privat: false, liest: false })}<span><b>${e(b.title)}</b><span class="leise">${k ? [euro(k.p), monatText(k.m)].filter(Boolean).join(', ') : 'Noch kein Preis'}</span></span></button>`; }).join('') || '<p>Kein Buch gefunden.</p>';
  };
  $('filter').oninput = zeigen; zeigen();
}
// ---- Cover: eigenes Bild und Zuschnitt ----
function coverSichern(b, felder, zeigen = true) {
  const w = b.fehlt && gewuenscht(b);
  if (b.wunsch && !w) { $('d').close(); return melden('Dieses Buch steht nicht mehr auf der Wunschliste.'); }
  if (w) st.wunsch = st.wunsch.map(x => x === w ? { ...w, ...felder } : x);
  if (w && !(b.series && b.vol)) speichern();
  else if (b.fehlt) {
    const k = L.norm(b.series), s = st.series[k] || {};
    st.series[k] = { ...s, vols: { ...s.vols, [b.vol]: { ...s.vols?.[b.vol], ...felder } } };
    speichern();
  } else {
    const da = st.books.find(x => x.id === b.id);
    if (!da) { $('d').close(); return melden('Dieses Buch steht nicht mehr im Regal.'); }   // inzwischen auf einem anderen Gerät entfernt
    sichern({ ...da, ...felder });
  }
  if (zeigen) detail({ ...b, ...felder });
}
// Cover groß: ganzes Bild oder Zuschnitt in seinen eigenen Seitenverhältnissen. Antippen daneben schließt.
function gross(img) {
  if (!img?.naturalWidth) return;
  const src = img.getAttribute('src'), s = img.classList.contains('schnitt') && JSON.parse(img.dataset.s), seiten = img.naturalWidth / img.naturalHeight;
  const g = $('gross'), rahmen = g.querySelector('div'), m = new Image();
  const setzen = u => { if (s) m.dataset.s = JSON.stringify({ ...s, q: L.bildname(u) }); m.src = u; };
  rahmen.style.setProperty('--r', s ? L.schnittSeiten(s.p, seiten) : seiten);
  m.alt = name(jetzt); m.onload = () => schneiden(m);
  setzen(src); rahmen.replaceChildren(m);
  g.onclick = ev => { if (!rahmen.contains(ev.target)) g.close(); };
  g.showModal();
  // Open Library hat dasselbe Bild auch größer. Google liefert ohne Anmeldung nur 128 px Breite.
  if (/^https:\/\/covers\.openlibrary\.org\/.*-M\.jpg/.test(src)) { const l = new Image(); l.onload = () => l.naturalWidth > img.naturalWidth && setzen(l.src); l.src = src.replace('-M.jpg', '-L.jpg'); }
}
// Cover, die andere für dasselbe Buch haben. Dafür werden ihre Regale einmal ganz geladen, ohne Internet hilft die gemerkte Fassung.
async function regalHolen(f) {
  if (gast?.conf === f.conf && gast.st) return gast.st;
  let d;
  try { const r = await fetch(adresse(f.conf)); d = r.ok && await r.json(); } catch {}
  if (d) { const flach = {}; L.einspielen(flach, '/', d); return L.ausFlach(flach); }
  return L.ausFlach(await (await (await caches.open('gaeste')).match(kopie(f.conf))).json());
}
async function coverWahl(b) {
  if (!b) return;
  blatt('Cover übernehmen', `<p><b>${e(name(b))}</b></p><p id="meldung" role="status">Cover der anderen werden geladen …</p><div class="coverwahl"></div>`);
  const n = lauf, leute = alle(), regale = await Promise.allSettled(leute.map(regalHolen));
  if (n !== lauf) return;
  const mein = st.books.find(x => x.id === b.id), bilder = new Map();
  if (!mein) { $('d').close(); return melden('Dieses Buch steht nicht mehr im Regal.'); }
  // Gleiche Bilder mit gleichem Zuschnitt stehen nur einmal da
  const dazu = (x, wer) => { const q = L.cover(x, st.series[L.norm(x.series)]); if (!q.length) return; const k = [L.bildname(q[0]), x.cover || !x.foto ? '' : L.bildname(x.foto), JSON.stringify(x.schnitt?.p)].join(' '), da = bilder.get(k); if (da) da.wer.push(wer); else bilder.set(k, { x, wer: [wer] }); };
  dazu(mein, 'Du');
  regale.forEach((r, i) => { const x = r.value?.books.find(y => L.gleich(y, mein)); if (x) dazu(x, leute[i].name); });
  const weg = leute.filter((f, i) => !regale[i].value).map(f => f.name);
  document.querySelector('.coverwahl').innerHTML = [...bilder.values()].map(({ x, wer }) => `<button data-cover="${wer.includes('Du') ? '' : e(JSON.stringify(x.schnitt || {}))}" aria-pressed="${wer.includes('Du')}">${deckel({ ...x, vol: 0, an: '', liest: false })}<span>${e(wer.join(', '))}</span></button>`).join('');
  const andere = [...bilder.values()].filter(({ wer }) => !wer.includes('Du')).length;
  sag((andere ? 'Tippe das Cover an, das du in deinem Regal haben willst.' : 'Die anderen haben für dieses Buch kein anderes Cover.') + (weg.length ? ` Nicht erreichbar: ${weg.join(', ')}.` : ''));
  $('meldung').dataset.id = mein.id;
}
function coverNehmen(knopf) {
  const img = knopf.querySelector('img.da'), b = st.books.find(x => x.id === $('meldung').dataset.id);
  if (!knopf.dataset.cover || !img || !b) return;   // eigenes Cover oder noch nicht geladen
  if (eigen(b) && !confirm('Dein eigenes Bild für dieses Buch ersetzen?')) return;
  const cover = img.getAttribute('src'), s = JSON.parse(knopf.dataset.cover);
  coverSichern(b, { cover, schnitt: s.q === L.bildname(cover) ? s : undefined }, !gast);
  if (gast) $('d').close();
  melden('Cover steht jetzt in deinem Regal.');
}
const GANZ = [0, 0, 1, 0, 1, 1, 0, 1];
let schnitt = null;
function zuschneiden(b, img) {
  if (!img) return;
  const src = img.getAttribute('src'), q = L.bildname(src), s = schnitt = { b, q, p: b.schnitt?.q === q ? [...b.schnitt.p] : [...GANZ] };
  // Griffe: vier Ecken (je ein Punkt) und vier Seiten (je zwei Punkte)
  const griffe = [[0], [1], [2], [3], [0, 1], [1, 2], [2, 3], [3, 0]], namen = ['Ecke links oben', 'Ecke rechts oben', 'Ecke rechts unten', 'Ecke links unten', 'Kante oben', 'Kante rechts', 'Kante unten', 'Kante links'];
  blatt('Cover zuschneiden', `<p class="leise">Ziehe Ecken und Kanten auf den Rand des Covers. Schräge Kanten werden gerade gezogen.</p>
  <div class="schneiden"><div id="flaeche"><img src="${e(src)}" alt="" draggable="false"><svg viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true"><path fill="#000a" fill-rule="evenodd"/><polygon fill="none" stroke="#fff" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>${namen.map((n, i) => `<button data-griff="${i}" class="${i > 3 ? 'kante' : 'ecke'}" aria-label="${n}, mit Pfeiltasten verschieben"></button>`).join('')}</div>
  <div id="vorschau">${deckel({ ...b, vol: 0, an: '', schnitt: { q, p: s.p } })}<small class="leise">So wird es</small></div></div>
  <button class="knopf voll" data-tu="schnittSichern">Speichern</button><button class="knopf" data-tu="schnittGanz">Ganzes Bild zeigen</button>`);
  const f = $('flaeche'), vorschau = document.querySelector('#vorschau img');
  s.zeigen = () => {
    const ecke = i => [s.p[2 * i], s.p[2 * i + 1]], punkte = [0, 1, 2, 3].map(i => ecke(i).join(' '));
    f.querySelector('path').setAttribute('d', `M0 0H1V1H0zM${punkte.join('L')}z`);
    f.querySelector('polygon').setAttribute('points', punkte.join(' '));
    f.querySelectorAll('[data-griff]').forEach((g, i) => ['left', 'top'].forEach((seite, a) => g.style[seite] = griffe[i].reduce((sum, j) => sum + ecke(j)[a], 0) / griffe[i].length * 100 + '%'));
    if (vorschau) { vorschau.dataset.s = JSON.stringify({ q, p: s.p }); if (vorschau.naturalWidth) schneiden(vorschau); }
  };
  // Verschiebt vom Ausgangsstand p aus; was das Viereck verdrehen würde, wird nicht übernommen
  const schiebe = (i, p, dx, dy) => {
    const neu = [...p];
    for (const j of griffe[i]) { neu[2 * j] = Math.min(1, Math.max(0, p[2 * j] + dx)); neu[2 * j + 1] = Math.min(1, Math.max(0, p[2 * j + 1] + dy)); }
    if (L.schnittGut(neu)) { s.p = neu; s.zeigen(); }
  };
  f.querySelectorAll('[data-griff]').forEach((g, i) => {
    g.onpointerdown = ev => {
      ev.preventDefault(); g.focus({ preventScroll: true }); g.setPointerCapture(ev.pointerId);
      const p = s.p, x = ev.clientX, y = ev.clientY, r = f.getBoundingClientRect();
      g.onpointermove = m => schiebe(i, p, (m.clientX - x) / r.width, (m.clientY - y) / r.height);
      g.onpointerup = g.onpointercancel = () => { g.onpointermove = null; };
    };
    g.onkeydown = ev => {
      const w = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[ev.key];
      if (w) { ev.preventDefault(); schiebe(i, s.p, w[0] * .005, w[1] * .005); }
    };
  });
  s.zeigen();
}

// ---- Bewerten und filtern ----
// Schieber 0 bis 10, ganz links = nicht bewertet oder egal
const regler = (n, titel, wert, leer, mehr = '') => `<label class="regler"><span>${titel}<output></output></span><input type="range" name="${n}" min="0" max="10" step="1" value="${wert || 0}" data-leer="${leer}"${mehr}></label>`;
function reglerZeigen(r) {
  const w = +r.value, t = w ? (r.form.dataset.form === 'filter' ? `ab ${w}` : `${w}`) : r.dataset.leer;
  r.style.setProperty('--p', w / 10); r.classList.toggle('ohne', !w);
  r.previousElementSibling.querySelector('output').textContent = t; r.setAttribute('aria-valuetext', t);
}
const STRAHL = `<div class="strahl" aria-hidden="true">${['–', 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => `<span>${n}</span>`).join('')}</div>`;
const kriterien = (werte, leer) => {
  const gruppe = eig => Object.entries(L.KRITERIEN).filter(([n]) => L.EIGENSCHAFTEN.includes(n) === eig).map(([n, t]) => regler(n, t, werte[n], leer)).join('');
  return [gruppe(false), gruppe(true)];
};
function bewertung(b) {
  if (!b.gelesen || b.fehlt) return '';
  const w = b.wertung, note = L.note(b);
  if (!w) return gast ? '' : '<button class="knopf" data-tu="bewerten">Bewerten</button>';
  return `<h3>${gast ? `Bewertung von ${e(gast.name)}` : 'Bewertung'}</h3><div class="wertung">${note ? `<p class="note"><b>${note}</b> von 10</p>` : ''}
  ${Object.keys(w.k).length ? `<dl>${Object.keys(L.KRITERIEN).filter(n => w.k[n]).map(n => `<div${L.EIGENSCHAFTEN.includes(n) ? ' class="eig"' : ''}><dt>${L.KRITERIEN[n]}</dt><dd style="--p:${w.k[n] / 10}">${w.k[n]}</dd></div>`).join('')}</dl>` : ''}
  ${w.text ? `<p class="text">${e(w.text)}</p>` : ''}</div>${gast ? '' : '<button class="knopf" data-tu="bewerten">Bewertung ändern</button>'}`;
}
function bewerten(b) {
  jetzt = b;
  const w = b.wertung || { k: {} }, [k, eig] = kriterien(w.k, '–');
  blatt('Bewerten', `<form data-form="wertung"><p><b>${e(name(b))}</b></p><p class="leise">Schieber ganz links heißt: nicht bewertet.</p>
  <div class="gesamt">${regler('note', 'Gesamtnote', w.note || L.vorschlag(w.k), '–')}${STRAHL}<p class="leise" id="vorschlag"></p></div>
  <h3>Kriterien</h3>${k}<h3>Eigenschaften</h3><p class="leise">Von wenig bis viel, zählen nicht zur Note.</p>${eig}
  <label>Notiz<textarea name="text" rows="4" maxlength="2000">${e(w.text || '')}</textarea></label>
  <button class="knopf voll">Speichern</button></form>`);
  const f = document.querySelector('[data-form=wertung]');
  f.dataset.hand = w.note || '';   // von Hand gesetzte Note, leer = Vorschlag gilt
  noteZeigen(f);
}
const werte = f => Object.fromEntries(Object.keys(L.KRITERIEN).filter(n => +f.elements[n].value).map(n => [n, +f.elements[n].value]));
function noteZeigen(f) {
  const v = L.vorschlag(werte(f)), hand = +f.dataset.hand;
  f.elements.note.value = hand || v;
  $('vorschlag').innerHTML = hand && v && hand !== v ? `Vorschlag aus den Kriterien: ${v} <button type="button" data-tu="vorschlag">Übernehmen</button>` : hand ? 'Von dir gesetzt.' : v ? 'Vorschlag aus den Kriterien. Du kannst ihn verschieben.' : 'Ergibt sich aus den Kriterien, oder du setzt sie selbst.';
  f.querySelectorAll('[type=range]').forEach(reglerZeigen);
}
let fastListe = [], filter = {};   // siehe L.passt, gilt bis zum Neustart
const filterWerte = f => Object.fromEntries([...['autor', 'genre'].filter(n => f.elements[n].value).map(n => [n, f.elements[n].value]), ...(f.elements.liest.checked ? [['liest', true]] : []), ...['note', ...Object.keys(L.KRITERIEN)].filter(n => +f.elements[n].value).map(n => [n, +f.elements[n].value])]);
function filterBlatt() {
  const [k, eig] = kriterien(filter, 'egal'), { autoren, genres } = L.filterListen(sicht().books);
  // Die gesetzte Auswahl bleibt wählbar, auch wenn sie im gerade gezeigten Regal nicht vorkommt
  const wahl = (n, titel, liste) => `<label>${titel}<select name="${n}"><option value="">Alle</option>${[...new Set([...(filter[n] ? [filter[n]] : []), ...liste])].map(x => `<option${x === filter[n] ? ' selected' : ''}>${e(x)}</option>`).join('')}</select></label>`;
  blatt('Bücher filtern', `<form data-form="filter"><div class="zwei">${wahl('autor', 'Autor', autoren)}${wahl('genre', 'Genre', genres)}</div><div class="liste" style="margin-top:14px"><label><input type="checkbox" name="liest"${filter.liest ? ' checked' : ''}><span>${gast ? 'Wird gerade gelesen' : 'Lese ich gerade'}</span></label></div>
  <h3>Bewertung</h3><p class="leise">Mindestwert wählen. Nur bewertete Bücher erscheinen, mehrere Werte lassen sich kombinieren.</p>
  <div class="gesamt">${regler('note', 'Gesamtnote', filter.note, 'egal')}${STRAHL}</div>${eig}${k}
  <button class="knopf voll" id="filterZahl"></button><button type="button" class="knopf" data-tu="filterAus">Filter aufheben</button></form>`);
  filterZahl(document.querySelector('[data-form=filter]'));
}
function filterZahl(f) {
  const w = filterWerte(f), n = sicht().books.filter(b => L.passt(b, w)).length;
  $('filterZahl').textContent = n === 1 ? '1 Buch zeigen' : `${n} Bücher zeigen`;
  f.querySelectorAll('[type=range]').forEach(reglerZeigen);
}
document.addEventListener('input', ev => {
  const f = ev.target.form;
  if (f?.dataset.form === 'filter') filterZahl(f);
  if (f?.dataset.form === 'wertung' && ev.target.type === 'range') { if (ev.target.name === 'note') f.dataset.hand = +ev.target.value || ''; noteZeigen(f); }
});

// ---- Verleihen: an = Name, seit = JJJJ-MM-TT am Buch ----
const datum = b => b.seit ? `<br><span class="leise">seit ${b.seit.split('-').reverse().join('.')}</span>` : '';
function verleihen(b) {
  jetzt = b;
  const namen = [...new Map([...alle().map(f => f.name), ...st.books.map(x => x.an)].filter(Boolean).map(n => [L.norm(n), n])).values()].sort((x, y) => x.localeCompare(y, 'de'));
  blatt('Verleihen an …', `<p><b>${e(b.title)}</b></p><div class="chips">${namen.map(n => `<button type="button" data-an="${e(n)}">${e(n)}</button>`).join('')}</div>
  <form data-form="leih"><label>${namen.length ? 'Jemand anderes' : 'Name'}<input name="an" required maxlength="30" autocomplete="off"></label><p id="meldung" role="status"></p><button class="knopf voll">Verleihen</button></form>`);
}
function leihen(id, an) {
  const da = st.books.find(x => x.id === id);
  $('d').close();
  if (!da) return melden('Dieses Buch steht nicht mehr im Regal.');
  const { an: _, seit: __, ...b } = da;
  sichern(an ? { ...b, an, seit: new Date().toLocaleDateString('sv') } : b);   // 'sv' schreibt JJJJ-MM-TT
  melden(an ? `Verliehen an ${an}.` : 'Steht wieder im Regal.');
}
function leihListe() {
  const l = sicht().books.filter(b => b.an).sort((x, y) => x.an.localeCompare(y.an, 'de') || (x.seit || '').localeCompare(y.seit || ''));
  blatt('Verliehen', l.map(b => `<button class="treffer" data-leih="${e(b.id)}">${deckel({ ...b, vol: 0, an: '' })}<span><b>${e(b.title)}</b><span>${e(b.an)}${datum(b)}</span></span></button>`).join(''));
}
function detail(b) {
  jetzt = b;
  blatt(name(b), `<div class="kopf"><div class="links">${deckel(b, b.gelesen && !gast)}<button class="lupe" data-tu="gross" aria-label="Cover groß ansehen"></button>${gast ? '' : `<button class="glas bildwahl${eigen(b) ? ' eigen' : ''}" data-tu="bild">${eigen(b) ? 'Bild ändern' : 'Bild auswählen'}</button>${eigen(b) ? '<button class="bildweg" data-tu="bildWeg">Bild entfernen</button>' : ''}<button class="glas zuschnitt" data-tu="zuschneiden" aria-label="Cover zuschneiden"><svg viewBox="0 0 24 24" aria-hidden="true"><g transform="rotate(38 12 12)"><path fill="currentColor" d="M7.1 1.8C6 4.6 6.7 7.6 8.3 10.1L13.6 17.2 15.3 16z"/><circle cx="16.6" cy="19" r="2.7" fill="none" stroke="currentColor" stroke-width="1.6"/><g transform="matrix(-1 0 0 1 24 0)"><path fill="currentColor" d="M7.1 1.8C6 4.6 6.7 7.6 8.3 10.1L13.6 17.2 15.3 16z"/><circle cx="16.6" cy="19" r="2.7" fill="none" stroke="currentColor" stroke-width="1.6"/></g><circle cx="12" cy="12.9" r=".9" fill="#fff"/></g></svg></button>`}</div><div><p>${e(b.author)}</p>${b.series ? `<p>${e(b.series)}${b.vol ? `, Band ${b.vol}` : ''}</p>` : ''}${b.genre ? `<p>${e(b.genre)}</p>` : ''}${b.isbn ? `<p class="leise">ISBN ${b.isbn}</p>` : ''}${erscheint(b)}${!gast && !b.fehlt && st.kosten?.[b.id] ? `<p class="leise">Gekauft für ${euro(st.kosten[b.id].p)}${st.kosten[b.id].m ? `, ${monatText(st.kosten[b.id].m)}` : ''}</p>` : ''}${b.fehlt ? b.wunsch ? '' : '<p><b>Fehlt in deinem Regal</b></p>' : gast ? '' : `<button class="textknopf gelesen" data-tu="gelesen" aria-pressed="${!!b.gelesen}">${b.gelesen ? '<span aria-hidden="true">✓</span>Gelesen' : 'Als gelesen abhaken'}</button>${b.gelesen ? `<label class="am">am ${datumFeld(b)}</label>` : ''}<button class="textknopf liest" data-tu="liest" aria-pressed="${!!b.liest}">${b.liest ? `${LESEZEICHEN}Lese ich gerade` : 'Lese ich gerade'}</button><button class="textknopf privat" data-tu="privat" aria-pressed="${!!b.privat}">${b.privat ? `${SCHLOSS}Wird nicht geteilt` : 'Nicht teilen'}</button>`}${gast && b.liest ? `<p class="liest">${LESEZEICHEN}<b>Wird gerade gelesen</b></p>` : ''}${b.an ? `<p><b>${gast && L.norm(b.an) === L.norm(localStorage.getItem(KEY + '-name')) ? 'An dich verliehen' : `Verliehen an ${e(b.an)}`}</b>${datum(b)}</p>` : ''}${gast ? `<p class="leise">${b.an ? 'Gehört' : 'Steht bei'} ${e(gast.name)}</p>` : ''}</div><div class="rand">${shops(b)}${b.fehlt || gast && !st.books.some(x => L.gleich(x, b)) ? herzKnopf(b) : ''}</div></div>
  ${b.fehlt ? `<button class="knopf voll" data-tu="habich">${b.wunsch ? 'Habe ich jetzt' : 'Habe ich schon'}</button>${st.books.length && b.series && b.vol ? '<button class="knopf" data-tu="einsetzen">Buch aus dem Regal einsetzen</button>' : ''}${gast ? '' : `<div class="tun">${b.series && b.vol ? '<button class="knopf" data-tu="band">Titel und ISBN</button>' : ''}${b.series ? '<button class="knopf" data-tu="anzahl">Anzahl der Bände</button>' : ''}<button class="knopf" data-tu="genre">Genre ändern</button></div>`}` : ''}
  ${gast && st.books.some(x => L.gleich(x, b)) ? '<button class="knopf uebernehmen" data-tu="coverWahl">Cover übernehmen</button>' : ''}${bewertung(b)}
  <h3>Klappentext</h3>${klappentext(b)}
  ${b.fehlt || gast ? '' : `<div class="tun">${b.an ? '<button class="knopf voll" data-tu="zurueck">Ist wieder da</button>' : '<button class="knopf" data-tu="verleihen">Verleihen</button>'}<button class="knopf" data-tu="preis">${st.kosten?.[b.id] ? 'Preis ändern' : 'Preis eintragen'}</button><button class="knopf" data-tu="bearbeiten">Bearbeiten</button><button class="knopf" data-tu="zuordnen">${b.series ? 'Reihe ändern' : 'Reihe zuordnen'}</button>${b.series ? '<button class="knopf" data-tu="umbenennen">Reihe umbenennen</button>' : ''}<button class="knopf" data-tu="genre">Genre ändern</button>${alle().length ? '<button class="knopf" data-tu="coverWahl">Cover von anderen</button>' : ''}<button class="knopf weg" data-tu="loeschen">Entfernen</button></div>`}`);
}

let fuerWunsch = false;   // „Buch hinzufügen“ wurde aus der Wunschliste geöffnet
function hinzu(text = '', meldung = '') {
  eigenesCover = '';
  blatt(fuerWunsch ? 'Auf die Wunschliste' : 'Buch hinzufügen', `<button class="knopf voll" data-tu="scan">Strichcode scannen</button>
  ${fuerWunsch ? '' : `<button class="knopf" data-tu="serie">Mehrere Bücher scannen${serie.length ? ` (${serie.length} offen)` : ''}</button>`}
  <button class="knopf" data-tu="foto">Cover oder Rückseite fotografieren</button>
  <form class="frage" data-form="suche"><input id="frage" value="${e(text)}" placeholder="ISBN oder Titel" aria-label="ISBN oder Titel" autocomplete="off" enterkeyhint="search"><button class="knopf">Suchen</button></form>
  <p id="meldung" role="status">${e(meldung)}</p><div id="treffer"></div>
  <button class="knopf" data-tu="leer">Von Hand eintragen</button>`);
}
const sag = t => { if ($('meldung')) $('meldung').textContent = t; };

async function suchen(text) {
  const n = ++lauf, isbn = L.isbn(text);
  if (!text.trim()) return sag('Gib eine ISBN oder einen Titel ein.');
  if (!isbn && /^[\d\sXx-]{10,}$/.test(text)) return sag('Diese ISBN stimmt nicht. Prüfe die Ziffern.');
  $('treffer').innerHTML = ''; sag('Suche läuft …');
  try {
    if (isbn) {
      const da = st.books.find(x => x.isbn === isbn);   // schon im Regal: sofort zeigen, auch ohne Internet
      const b = da ? { isbn, title: da.title, author: da.author, genre: da.genre, series: da.series, vol: da.vol, blurb: '', blurbUrl: da.blurbUrl, cover: eigen(da) ? '' : da.cover } : await nachIsbn(isbn);
      if (n !== lauf) return;
      return b ? formular(b) : sag('Zu dieser ISBN gibt es keinen Eintrag. Suche nach dem Titel oder trage das Buch von Hand ein.');
    }
    const t = await nachText(text);
    if (n !== lauf) return;
    treffer = t;
    sag(t.length ? 'Welches Buch ist es?' : 'Nichts gefunden. Ändere den Text oder trage das Buch von Hand ein.');
    $('treffer').innerHTML = t.map((b, i) => `<button class="treffer" data-t="${i}">${deckel({ ...b, vol: 0 })}<span><b>${e(b.title)}</b><span class="leise">${e([b.author, b.series && b.vol ? `${b.series} ${b.vol}` : '', b.jahr].filter(Boolean).join(', '))}</span></span></button>`).join('');
  } catch { if (n === lauf) sag('Die Buchdatenbank ist gerade nicht erreichbar. Prüfe dein Internet und versuche es noch einmal.'); }
}

const genreListe = () => [...new Set([...[...st.books, ...(st.wunsch || [])].map(x => x.genre), 'Biografie', 'Comic & Manga', 'Fantasy', 'Historischer Roman', 'Horror', 'Jugendbuch', 'Kinderbuch', 'Kochen', 'Krimi', 'Liebesroman', 'Ratgeber', 'Reise', 'Roman', 'Sachbuch', 'Science-Fiction', 'Thriller'])].filter(Boolean).sort((x, y) => x.localeCompare(y, 'de'));
// Ein Buch (samt Reihe) in ein vorhandenes oder neues Genre stellen
function genreAendern(b) {
  // Eine Lücke hat selbst keinen Eintrag, es gilt das Genre ihrer Reihe
  if (!b.id) b = [...st.books, ...(st.wunsch || [])].find(x => L.norm(x.series) === L.norm(b.series)) || b;
  jetzt = b;
  blatt('Genre ändern', `<p><b>${e(b.series || b.title)}</b></p>${b.series ? '<p class="leise">Gilt für alle Bände der Reihe.</p>' : ''}
  <div class="chips">${genreListe().map(g => `<button type="button" data-genre="${e(g)}" aria-pressed="${g === b.genre}">${e(g)}</button>`).join('')}</div>
  <form data-form="genre"><input type="hidden" name="buch" value="${e(b.id)}"><label>Neues Genre<input name="name" required autocomplete="off"></label><p id="meldung" role="status"></p><button class="knopf voll">Speichern</button></form>`);
}
// Neues Genre anlegen und gleich mehrere Bücher hineinstellen. Reihen stehen als ein Eintrag.
function genreNeu() {
  const l = [...new Map(st.books.map(b => [b.series ? 'r' + L.norm(b.series) : b.id, b])).values()].sort((x, y) => (x.series || x.title).localeCompare(y.series || y.title, 'de'));
  blatt('Genre hinzufügen', `<form data-form="genre"><label>Name des Genres<input name="name" required autocomplete="off"></label><p class="leise">Welche Bücher gehören dazu?</p>
  <div class="liste">${l.map(b => `<label><input type="checkbox" name="buch" value="${e(b.id)}"><span>${e(b.series || b.title)}<small>${e([b.series && 'ganze Reihe', b.genre || 'Ohne Genre'].filter(Boolean).join(', '))}</small></span></label>`).join('')}</div>
  <p id="meldung" role="status"></p><button class="knopf voll">Speichern</button></form>`);
}
function genreSichern(ids, name) {
  const g = L.genreSetzen(st, ids, name);
  speichern(); $('d').close(); melden(`Steht jetzt unter „${g}“.`);
}

function formular(b) {
  b = { ...b, series: L.regalname(st, b.series || '') };
  jetzt = b;
  const habIch = !b.id && b.title ? L.habIch(st, b) : {}, schon = habIch.da, genres = genreListe();
  const reihe = st.books.find(x => b.series && L.norm(x.series) === L.norm(b.series)), i = st.series[L.norm(b.series)] || {};
  const feld = (n, t, w, mehr = '') => `<label>${t}<input name="${n}" value="${e(w || '')}" ${mehr}></label>`;
  blatt(b.id ? 'Buch bearbeiten' : b.title ? 'Buch gefunden' : 'Neues Buch', `<form data-form="buch">
  ${habIch.text ? `<p class="habich${schon ? ' da' : ''}" role="status">${e(habIch.text)}</p>` : ''}
  ${b.title ? `<div class="kopf">${deckel(b)}<div><p><b>${e(b.title)}</b></p><p>${e(b.author)}</p></div></div>` : ''}
  <button class="knopf voll">${b.id ? 'Speichern' : fuerWunsch ? 'Auf die Wunschliste' : schon ? 'Noch einmal ins Regal stellen' : 'Ins Regal stellen'}</button>${b.id || schon || fuerWunsch ? '' : '<button class="knopf" name="ziel" value="wunsch">Auf die Wunschliste</button>'}
  ${feld('title', 'Titel', b.title, 'required')}${feld('author', 'Autor', b.author)}
  ${feld('genre', 'Genre', reihe?.genre || b.genre, 'list="genres"')}<datalist id="genres">${genres.map(g => `<option value="${e(g)}">`).join('')}</datalist>
  ${feld('series', 'Reihe', reihe?.series || b.series)}
  <div class="zwei">${feld('vol', 'Band', b.vol, 'inputmode="decimal"')}${feld('total', 'Bände insgesamt', i.total, 'inputmode="numeric" placeholder="automatisch"')}</div>
  ${feld('isbn', 'ISBN', b.isbn, 'inputmode="numeric"')}
  ${fuerWunsch && !b.id ? '' : preisFelder(st.kosten?.[b.id], b.id ? '' : monatJetzt())}
  <label>Eigener Klappentext<textarea name="blurb" rows="4">${e(b.blurb)}</textarea></label>
  <button type="button" class="knopf" data-tu="textfoto">Klappentext abfotografieren</button><button type="button" class="knopf" data-tu="coverfoto">Cover fotografieren</button><p id="meldung" role="status"></p></form>`);
}

// ---- Reihen von Hand ----
const reihenListe = () => [...new Map(st.books.filter(b => b.series).map(b => [L.norm(b.series), b])).values()].sort((x, y) => x.series.localeCompare(y.series, 'de'));
function freieBaende() {
  const s = document.querySelector('[name=reihe]').value, f = $('frei');
  $('neu').hidden = !!s;
  const frei = s ? L.plaetze(s, st.books, st.series[L.norm(s)]).filter(x => x.fehlt) : [];
  f.innerHTML = frei.length ? `<p class="leise">Freie Plätze:</p><div class="chips">${frei.slice(0, 40).map(x => `<button type="button" data-band="${x.vol}">${x.vol}${x.title ? ` <span>${e(x.title)}</span>` : ''}</button>`).join('')}</div>` : '';
}
function zuordnen(b) {
  jetzt = b;
  const liste = reihenListe(), nah = L.norm(L.nachname(b.author)), wahl = b.series || liste.find(x => L.norm(L.nachname(x.author)) === nah)?.series || '';
  blatt('Zu einer Reihe hinzufügen', `<form data-form="reihe"><p><b>${e(b.title)}</b></p>
  <label>Reihe<select name="reihe"><option value="">Neue Reihe anlegen</option>${liste.map(x => `<option value="${e(x.series)}"${L.norm(x.series) === L.norm(wahl) ? ' selected' : ''}>${e(x.series)}</option>`).join('')}</select></label>
  <label id="neu">Name der neuen Reihe<input name="name" autocomplete="off"></label>
  <label>Band<input name="vol" inputmode="decimal" value="${b.vol || ''}"></label><div id="frei"></div>
  <p id="meldung" role="status"></p><button class="knopf voll">Speichern</button>
  ${b.series ? '<button type="button" class="knopf weg" data-tu="ausReihe">Aus der Reihe nehmen</button>' : ''}</form>`);
  freieBaende();
}
function umbenennen(name) {
  blatt('Reihe umbenennen', `<form data-form="name" data-alt="${e(name)}"><label>Name der Reihe<input name="name" value="${e(name)}" required autocomplete="off"></label><p id="meldung" role="status"></p><button class="knopf voll">Speichern</button></form>`);
}
function inReihe(b, series, vol) {
  const r = st.books.find(x => x.id !== b.id && L.norm(x.series) === L.norm(series));
  sichern({ ...b, series: r?.series || series, vol, genre: r?.genre || b.genre });
  $('d').close(); melden(`„${b.title}“ ist jetzt ${r?.series || series}${vol ? `, Band ${vol}` : ''}.`);
}
function einsetzen(platz) {
  jetzt = platz;
  blatt(`Buch als Band ${platz.vol} einsetzen`, `<p class="leise">${e(platz.series)}</p><div class="frage"><input id="filter" type="search" placeholder="Buch suchen" aria-label="Buch suchen"></div><div id="treffer"></div>`);
  const zeigen = () => {
    const q = L.norm($('filter').value), a = L.norm(L.nachname(platz.author)), rang = b => (L.norm(L.nachname(b.author)) === a ? 0 : 2) + (b.series ? 1 : 0);
    const l = st.books.filter(b => L.norm([b.title, b.author, b.series].join(' ')).includes(q)).sort((x, y) => rang(x) - rang(y) || x.title.localeCompare(y.title, 'de'));
    $('treffer').innerHTML = l.map(b => `<button class="treffer" data-ein="${e(b.id)}">${deckel({ ...b, vol: 0 })}<span><b>${e(b.title)}</b><span class="leise">${e([b.author, b.series && `${b.series}${b.vol ? ' ' + b.vol : ''}`].filter(Boolean).join(', '))}</span></span></button>`).join('') || '<p>Kein Buch gefunden.</p>';
  };
  $('filter').oninput = zeigen; zeigen();
}

function sichern(b, still) {   // still: gehört zu mehreren, der Aufrufer speichert am Ende
  if (st.wunsch) st.wunsch = st.wunsch.filter(w => !L.gleich(w, b));   // steht jetzt im Regal
  if (st.books.some(x => x.id === b.id)) st.books = st.books.map(x => x.id === b.id ? b : x);
  else st.books.push(b = { ...b, id: b.id || Date.now().toString(36) + Math.random().toString(36).slice(2, 6) });
  // Eine Reihe steht immer zusammen: gleiches Genre für alle Bände
  if (b.series) for (const x of st.books) if (L.norm(x.series) === L.norm(b.series)) { x.genre = b.genre; x.series = b.series; }
  if (still) return;
  speichern();
  if (b.series && !st.series[L.norm(b.series)]?.stand) reiheLaden(b.series, b.author);
  navigator.storage?.persist?.();
}
const rein = ({ id, isbn, title, author, genre, series, vol, blurb, blurbUrl, cover, foto, schnitt, gelesen, am, liest, privat, wertung, an, seit }) => ({ id, isbn, title, author, genre, series, vol, blurb: blurb || '', blurbUrl: blurbUrl || '', cover: cover || '', foto: foto || '', ...(schnitt ? { schnitt } : {}), ...(gelesen ? { gelesen } : {}), ...(am ? { am } : {}), ...(liest ? { liest } : {}), ...(privat ? { privat } : {}), ...(wertung ? { wertung } : {}), ...(an ? { an, seit } : {}) });

// ---- Gemeinsames Regal (Firebase Realtime Database über REST) ----
const adresse = c => `https://${c.replace('~', '/lists/')}.json`;
// "seit" steht immer dabei: So ist ein leeres Regal von einer gelöschten Datenbank zu unterscheiden
async function schreiben(c, werte) {
  const r = await fetch(adresse(c), { method: 'PATCH', body: JSON.stringify({ ...werte, seit: Date.now() }) });
  if (!r.ok) throw Error('Firebase ' + r.status);
}
// Bei gleichzeitiger Änderung desselben Buchs gilt die zuletzt gesendete Fassung
async function senden() {
  if (!conf || sendet || !ungesendet.size) return;
  sendet = true;
  const c = conf;
  try {
    while (c === conf && ungesendet.size) {
      const w = Object.fromEntries([...ungesendet].map(k => [k, gemerkt[k] ?? null]));
      await schreiben(c, w);
      if (c !== conf) break;
      for (const k in w) { if (fern) L.einspielen(fern, k, w[k]); if ((gemerkt[k] ?? null) === w[k]) ungesendet.delete(k); }
      merken();
    }
  } catch { setTimeout(senden, 30000); } finally { sendet = false; }
}
function strom(c, nimm) {
  const q = new EventSource(adresse(c));
  q.addEventListener('put', ev => { const m = JSON.parse(ev.data); nimm([[m.path, m.data]]); });
  q.addEventListener('patch', ev => { const m = JSON.parse(ev.data); nimm(Object.entries(m.data || {}).map(([k, v]) => [m.path + '/' + k, v])); });
  return q;
}
function hoeren() {
  quelle?.close(); fern = null;
  const q = quelle = strom(conf, teile => {
    if (q !== quelle) return;
    fern ??= {};
    for (const [pfad, daten] of teile) {
      // Datenbank gelöscht: nicht das Regal leeren, sondern neu hochladen
      if (pfad === '/' && daten === null) { fern = {}; ungesendet = new Set(Object.keys(gemerkt)); } else L.einspielen(fern, pfad, daten);
    }
    const f = { ...fern };
    for (const k of ungesendet) L.einspielen(f, k, gemerkt[k]);
    const neu = L.behalten(L.ausFlach(f), st), flach = L.flach(neu), namen = Object.keys(flach);
    if (namen.length !== Object.keys(gemerkt).length || namen.some(k => flach[k] !== gemerkt[k])) { st = { ...neu, stand: st.stand }; gemerkt = flach; merken(); zeichnen(); }
    senden(); vonSelbst();
  });
}
// ---- Regale von anderen ansehen ----
// Die letzte Fassung liegt im Cache-Speicher, nicht im localStorage: So verdrängt sie nie das eigene Regal
const kopie = c => 'gast/' + encodeURIComponent(c);
async function regalZeigen(f) {
  gastQuelle?.close(); gastQuelle = null;
  const g = gast = f ? { ...f, st: null } : null;
  scrollTo(0, 0); zeichnen();
  if (!g) return;
  let da = null;
  const zeigen = () => { g.st = L.ausFlach(da); if (g === gast) zeichnen(); };
  const klappt = grund => { if (g === gast && !g.st) { g.fehler = grund; zeichnen(); } };
  gastQuelle = strom(g.conf, async teile => {
    if (g !== gast) return;
    if (teile[0][0] === '/' && teile[0][1] === null) return klappt('Dieses Regal gibt es nicht mehr.');
    if (teile[0][0] === '/') da = {};
    for (const [pfad, daten] of teile) L.einspielen(da, pfad, daten);
    zeigen();
    try { await (await caches.open('gaeste')).put(kopie(g.conf), new Response(JSON.stringify(da))); } catch {}
  });
  gastQuelle.onerror = () => { if (!da) klappt('Das Regal ist gerade nicht erreichbar. Prüfe dein Internet.'); };
  try {
    const alt = await (await (await caches.open('gaeste')).match(kopie(g.conf)))?.json();
    if (alt && !da) { da = alt; zeigen(); }
  } catch {}
}
const fremdeMerken = () => localStorage.setItem(KEY + '-fremde', JSON.stringify(fremde));
function aufnehmen({ name, conf: c }) {   // Links aus früheren Versionen
  adresszeile();
  if (c === conf) return melden('Das ist dein eigenes Regal.');
  const f = { name: name || 'Anderes Regal', conf: c }, i = fremde.findIndex(x => x.conf === c);
  if (i < 0) fremde.push(f); else fremde[i] = f;
  fremdeMerken(); regalZeigen(f); melden(`Du findest das Regal von ${f.name} oben.`);
}
// ---- Personen: Wer die App nutzt, trägt einmal seinen Namen ein und steht dann bei allen unter „Teilen“ ----
// Das Verzeichnis ist für jeden lesbar, der diesen Code kennt: Namen sind darin sichtbar, Regale nur für die Person, mit der sie
// geteilt sind (verschlüsselt mit ihrem Schlüssel). Grenze: Ohne Anmeldung kann sich jemand unter falschem Namen eintragen oder Einträge löschen.
const DATENBANK = 'einkaufsliste-b41c7-default-rtdb.europe-west1.firebasedatabase.app';
const VERZEICHNIS = DATENBANK + '~buecherregal-personen-v1';
const RSA = { name: 'RSA-OAEP', hash: 'SHA-256' };
const b64 = p => btoa(String.fromCharCode(...new Uint8Array(p))), bytes = t => Uint8Array.from(atob(t), z => z.charCodeAt());
const versiegeln = async (key, art, c) => art + ':' + b64(await crypto.subtle.encrypt(RSA, await crypto.subtle.importKey('spki', bytes(key), RSA, false, ['encrypt']), new TextEncoder().encode(c)));
const oeffnen = async daten => new TextDecoder().decode(await crypto.subtle.decrypt(RSA, await crypto.subtle.importKey('jwk', ich.key, RSA, false, ['decrypt']), bytes(daten)));
let register = { leute: [], geteilt: [] };
async function registerHolen() {
  const r = await fetch(adresse(VERZEICHNIS));
  if (!r.ok) throw Error('Verzeichnis ' + r.status);
  return register = L.personen(await r.json());
}
async function personenLaden() {
  if (!ich?.id) return;
  const { leute, geteilt } = await registerHolen(), neu = [];
  for (const g of geteilt) if (g.an === ich.id) {
    const p = leute.find(x => x.id === g.von); if (!p) continue;
    let c; try { c = await oeffnen(g.daten); } catch { continue; }
    if (CONF.test(c)) neu.push({ id: p.id, name: p.name, conf: c, art: g.art, ...(personen.some(x => x.id === p.id && x.conf === c && x.nein) ? { nein: true } : {}) });
  }
  // Schon dasselbe Regal, zum Beispiel über einen Link: Einladung ohne Frage bestätigen
  for (const p of neu) if (p.art === 'g' && p.conf === conf && vonMir(p.id) !== 'g') {
    await schreiben(VERZEICHNIS, { [`z/${p.id}_${ich.id}`]: await versiegeln(leute.find(x => x.id === p.id).key, 'g', conf) });
    await registerHolen();
  }
  neu.sort((a, b) => a.name.localeCompare(b.name, 'de'));
  const dazu = neu.filter(p => p.conf !== conf && !personen.some(x => x.id === p.id));
  if (JSON.stringify(neu) !== JSON.stringify(personen)) {
    const war = personen.find(p => p.conf === gast?.conf)?.id;
    personen = neu; localStorage.setItem(KEY + '-personen', JSON.stringify(personen));
    if (gast && !alle().some(f => f.conf === gast.conf)) regalZeigen(personen.find(p => p.id === war && p.conf !== conf)); else zeichnen();
  }
  if (dazu.length) melden(`${dazu.map(p => p.name).join(', ')} teilt mit dir. Du findest das Regal oben.`);
  if ($('leute')) $('leute').innerHTML = leuteListe();
  const e1 = personen.find(p => p.art === 'g' && p.conf !== conf && !p.nein);
  if (e1 && !$('d').open) einladung(e1);
}
const zusammen = id => personen.some(p => p.id === id && p.art === 'g' && p.conf === conf);
const vonMir = id => register.geteilt.find(g => g.an === id && g.von === ich.id)?.art;
const leuteListe = () => register.leute.filter(p => p.id !== ich.id).map(p => `<button class="person" data-person="${p.id}"><b>${e(p.name)}</b><span>${zusammen(p.id) ? 'Ihr bearbeitet ein Regal zusammen' : { a: 'Kann dein Regal ansehen', g: 'Eingeladen, noch nicht angenommen' }[vonMir(p.id)] || ''}</span></button>`).join('') || '<p>Noch niemand da. Teile die App. Wer dort seinen Namen einträgt, steht dann hier.</p>';
const fremdeListe = () => fremde.map((f, i) => `<div class="zeile fremd"><span>${e(f.name)}, über einen alten Link</span><button class="knopf weg" data-fremdweg="${i}">Entfernen</button></div>`).join('');
const nameFormular = () => `<p>Dann können dich andere zum Teilen auswählen. Dein Regal sieht nur, mit wem du es teilst.</p>
  ${navigator.standalone === false ? '<p><b>iPhone:</b> Nutzt du die App über das Symbol auf dem Home-Bildschirm? Dann trage deinen Namen nur dort ein.</p>' : ''}
  <form data-form="ich"><label>Dein Name<input name="name" value="${e(localStorage.getItem(KEY + '-name') || '')}" required maxlength="30" autocomplete="given-name"></label><button class="knopf voll">Fertig</button></form>`;
async function eintragen(name) {
  sag('Einen Moment …');
  try {
    const gleich = (await registerHolen()).leute.find(p => p.id !== ich?.id && L.norm(p.name) === L.norm(name));
    if (gleich && !confirm(`„${gleich.name}“ gibt es schon. Bist du das, zum Beispiel auf einem neuen Handy? Mit OK ersetzt du den alten Eintrag. Sonst brich ab und nimm einen anderen Namen.`)) return sag('Nimm einen anderen Namen, zum Beispiel mit Nachnamen.');
    if (!conf) { const [c, da] = await hochladen(DATENBANK); koppeln(c); gemerkt = da; speichern(); }
    const k = await crypto.subtle.generateKey({ ...RSA, modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) }, true, ['encrypt', 'decrypt']);
    const neu = { id: [...crypto.getRandomValues(new Uint8Array(16))].map(x => (x % 36).toString(36)).join(''), name, key: await crypto.subtle.exportKey('jwk', k.privateKey) };
    await schreiben(VERZEICHNIS, { ['p/' + neu.id]: JSON.stringify({ name, key: b64(await crypto.subtle.exportKey('spki', k.publicKey)) }), ...(gleich ? { ['p/' + gleich.id]: null } : {}) });
    ich = neu; localStorage.setItem(KEY + '-ich', JSON.stringify(ich)); localStorage.setItem(KEY + '-name', name);
    await personenLaden(); teilen();
  } catch { sag('Das hat nicht geklappt. Prüfe dein Internet und versuche es noch einmal.'); }
}
let personJetzt = null;
function person(p) {
  personJetzt = p;
  const art = vonMir(p.id), er = personen.find(x => x.id === p.id), n = e(p.name);
  blatt(p.name, `<p id="meldung" role="status"></p>` + (zusammen(p.id) ? `<p>Ihr bearbeitet dieses Regal zusammen.</p><button class="knopf weg" data-tu="trennen">Beenden</button>`
  : `${er?.art === 'g' ? '<button class="knopf voll" data-tu="einladung">Einladung ansehen</button>' : ''}
  <button class="art" data-wie="a" aria-pressed="${art === 'a'}"><b>Ansehen</b><span>${n} kann dein Regal nur anschauen.</span></button>
  <button class="art" data-wie="g" aria-pressed="${art === 'g'}"><b>Zusammen bearbeiten</b><span>Ihr habt ein Regal und könnt beide alles ändern.</span></button>
  ${art ? '<button class="knopf weg" data-wie="">Nicht mehr teilen</button>' : ''}`));
}
async function teilenMit(p, art) {
  if (art === (vonMir(p.id) || '')) return;
  sag('Einen Moment …');
  try {
    if (art && !conf) { const [c, da] = await hochladen(DATENBANK); koppeln(c); gemerkt = da; speichern(); }
    await schreiben(VERZEICHNIS, { [`z/${p.id}_${ich.id}`]: art ? await versiegeln(p.key, art, conf) : null });
    await registerHolen(); teilen(); melden({ a: `${p.name} sieht jetzt dein Regal.`, g: `${p.name} ist eingeladen.` }[art] || `${p.name} sieht dein Regal nicht mehr.`);
  } catch { sag('Das hat nicht geklappt. Prüfe dein Internet und versuche es noch einmal.'); }
}
// Nach einem Wechsel des eigenen Regals bekommen alle, mit denen ich teile, das neue
async function neuTeilen(extra = {}) {
  if (!ich?.id || !conf) return;
  const { leute, geteilt } = await registerHolen(), w = {};
  for (const g of geteilt) { const p = g.von === ich.id && leute.find(x => x.id === g.an); if (p) w[`z/${g.an}_${g.von}`] = await versiegeln(p.key, g.art, conf); }
  Object.assign(w, extra);
  if (Object.keys(w).length) await schreiben(VERZEICHNIS, w);
  await personenLaden();
}
function einladung(p) {
  personJetzt = p;
  const n = e(p.name);
  blatt('Gemeinsames Regal', `<p id="meldung" role="status"></p><p><b>${n}</b> möchte ein Regal mit dir zusammen bearbeiten.</p>
  ${st.books.some(b => !b.privat) ? `<p>Deine Bücher kommen mit dazu, außer denen, die du nicht teilst. Bei Büchern, die ihr beide habt, gelten die Angaben und Bewertungen von ${n}.</p>` : ''}
  <button class="knopf voll" data-tu="annehmen">Zusammen bearbeiten</button><button class="knopf" data-tu="ablehnen">Nur ansehen</button>`);
}
// Links "#ansehen~Name~Regal" und "#Regal" (dasselbe Regal, steht auch in der Adresse des Symbols)
async function linkOeffnen(text) {
  const l = L.link(text);
  if (l?.art) aufnehmen(l); else if (l) await beitreten(l.conf);
}
// Der Schlüssel bleibt in der Adresse: iOS übernimmt ihn so in das Symbol auf dem Home-Bildschirm
const adresszeile = () => history.replaceState(null, '', location.pathname + (conf && '#' + conf));
function koppeln(c) {
  conf = c; ungesendet.clear();
  if (c) localStorage.setItem(KEY + '-teilen', c); else localStorage.removeItem(KEY + '-teilen');
  merken(); adresszeile();
  if (c) hoeren(); else { quelle?.close(); quelle = null; }
}
const schluessel = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24)))).replace(/\+/g, '-').replace(/\//g, '_');
async function hochladen(host) { const c = host + '~' + schluessel(), da = L.flach(st); await schreiben(c, da); return [c, da]; }
async function beitreten(c, mit = false) {   // mit: angenommene Einladung, die eigenen Bücher kommen immer dazu
  if (!CONF.test(c) || c === conf) return;
  if (!mit && (conf || st.books.length) && !confirm(conf ? 'Zu diesem anderen gemeinsamen Regal wechseln?' : `Dem gemeinsamen Regal beitreten? Deine ${st.books.length} Bücher kommen mit dazu.`)) return adresszeile();
  try {
    await senden();
    if (ungesendet.size) throw Error('Ungesendete Änderungen');
    const r = await fetch(adresse(c)), daten = await r.json(), f = {};
    if (!r.ok || !daten) throw Error('Kein Regal');
    L.einspielen(f, '/', daten);
    const da = L.ausFlach(f), neu = L.behalten(conf && !mit ? da : L.dazu(da, st), st), flach = L.flach(neu), plus = Object.entries(flach).filter(([k]) => !(k in f));
    if (plus.length) await schreiben(c, Object.fromEntries(plus));
    st = { ...neu, stand: 2 }; gemerkt = flach;
    koppeln(c); zeichnen(); melden('Ihr nutzt jetzt dasselbe Regal.');
    if (!mit) neuTeilen().catch(() => {});
    return true;
  } catch { alert('Beitreten hat nicht geklappt. Prüfe dein Internet und öffne den Link noch einmal.'); }
}
async function verschicken(title, anhang) {
  const url = location.origin + location.pathname + anhang;
  try { if (navigator.share) await navigator.share({ title, url }); else { await navigator.clipboard.writeText(url); sag('Link kopiert.'); } }
  catch (err) { if (err.name !== 'AbortError') sag(url); }
  $('meldung')?.scrollIntoView({ block: 'nearest' });
}
function teilen() {
  blatt('Teilen', `<p id="meldung" role="status">${ungesendet.size ? 'Einige Änderungen sind noch nicht übertragen. Das passiert, sobald du Internet hast.' : ''}</p>
  ${ich?.id ? `<div id="leute">${leuteListe()}</div><p class="leise">Du heißt hier „${e(ich.name)}“. <button class="text" data-tu="austragen">Mich entfernen</button></p>` : nameFormular()}${fremdeListe()}
  <button class="knopf" data-tu="app">Nur die App teilen</button>`);
  if (ich?.id) personenLaden().catch(() => sag('Kein Internet: Die Liste ist vielleicht nicht aktuell.'));
}

// ---- Kamera und Foto ----
const nachladen = src => new Promise((ok, nein) => { if (document.querySelector(`script[src="${src}"]`)?.fertig) return ok(); const s = document.createElement('script'); s.src = src; s.onload = () => { s.fertig = true; ok(); }; s.onerror = () => { s.remove(); nein(Error(src)); }; document.head.append(s); });
async function leser() {
  await nachladen('lib/zxing.min.js');
  return new ZXing.BrowserMultiFormatReader(new Map([[ZXing.DecodeHintType.POSSIBLE_FORMATS, [ZXing.BarcodeFormat.EAN_13]], [ZXing.DecodeHintType.TRY_HARDER, true]]), 120);
}
// Mehrere Bücher am Stück: serie = [{isbn, b: gefundenes Buch oder null (nicht im Katalog), fehlt solange gesucht wird}]. Bleibt bis zum Einstellen auf dem Gerät.
let serie = [], serieSucht = false;
try { serie = JSON.parse(localStorage.getItem(KEY + '-serie')).filter(x => L.isbn(x?.isbn) && (!x.b || typeof x.b.title === 'string')); } catch {}
const serieMerken = () => { try { localStorage.setItem(KEY + '-serie', JSON.stringify(serie)); } catch {} };
const serieNeu = () => serie.filter(x => x.b && !L.habIch(st, x.b).da);
function serieZeigen() {
  if (!$('serie')) return;
  const n = serieNeu().length;
  $('serieRein').hidden = !n; $('serieRein').textContent = n === 1 ? '1 Buch ins Regal stellen' : `${n} Bücher ins Regal stellen`;
  $('serie').innerHTML = [...serie].reverse().map(x => {
    const h = L.habIch(st, x.b || { isbn: x.isbn, title: '', author: '' }), b = x.b || h.da;
    return `<div class="neuer">${b ? `<div class="treffer">${deckel({ ...b, vol: 0, an: '', privat: false, liest: false })}<span><b>${e(b.title)}</b><span class="leise">${e([b.author, b.series && `${b.series}${b.vol ? ' ' + b.vol : ''}`].filter(Boolean).join(', '))}</span><span class="habich${h.da ? ' da' : ''}">${e(h.text)}</span></span></div>`
      : `<div class="treffer"><span><b>ISBN ${x.isbn}</b><span class="leise">${x.b === null ? 'Steht nicht im Katalog.' : navigator.onLine ? 'Wird gesucht …' : 'Wird gesucht, sobald Internet da ist.'}</span>${x.b === null ? `<button class="textknopf" data-serienhand="${x.isbn}">Von Hand eintragen</button>` : ''}</span></div>`}<button class="rund" data-serienweg="${x.isbn}" aria-label="${e(b?.title || 'ISBN ' + x.isbn)} aus der Liste nehmen"><svg width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg></button></div>`;
  }).join('');
}
async function serieSuchen() {   // eins nach dem anderen, um den Katalog nicht zu überlasten
  if (serieSucht) return;
  serieSucht = true;
  const gestoert = new Set();   // hält die anderen nicht auf und wird später noch einmal versucht
  for (let x; x = serie.find(x => x.b === undefined && !gestoert.has(x) && !st.books.some(b => b.isbn === x.isbn));) try {
    const b = await nachIsbn(x.isbn);
    x.b = b ? { ...rein(b), series: L.regalname(st, b.series || '') } : null;
    serieMerken(); serieZeigen();
  } catch { gestoert.add(x); }
  serieSucht = false;
  if (gestoert.size && $('serie')) setTimeout(serieSuchen, 5000);
}
function serieScan(isbn) {
  const x = serie.find(x => x.isbn === isbn), da = st.books.find(b => b.isbn === isbn);
  if (!x) { serie.push({ isbn }); serieMerken(); }
  navigator.vibrate?.(60);
  $('kamera')?.animate?.([{ boxShadow: `0 0 0 6px ${da ? '#c98a1b' : '#2f8a52'}` }, { boxShadow: '0 0 0 6px transparent' }], 900);
  sag(da ? `Hast du schon: „${da.title}“.` : x ? 'Schon gescannt.' : `Gescannt, ${serie.length === 1 ? '1 Buch' : `${serie.length} Bücher`} in der Liste. Nimm gleich das nächste.`);
  serieZeigen(); serieSuchen();
}
async function serieRein() {
  const l = serieNeu(), reihen = new Map();
  let n = 0;
  for (const { b } of l) {
    if (L.habIch(st, b).da) continue;   // zwei Ausgaben desselben Buchs in der Liste: nur die erste
    const r = b.series && st.books.find(x => L.norm(x.series) === L.norm(b.series));   // Name und Genre der Reihe im Regal gelten
    sichern({ ...b, id: '', genre: r?.genre || b.genre, series: r?.series || b.series }, true); n++;
    if (b.series) reihen.set(L.norm(b.series), b);
  }
  serie = serie.filter(x => !x.b && !st.books.some(b => b.isbn === x.isbn)); serieMerken();
  speichern(); navigator.storage?.persist?.();
  const text = n === 1 ? '1 Buch steht jetzt im Regal.' : `${n} Bücher stehen jetzt im Regal.`;
  if (serie.length) { sag(text); serieZeigen(); } else { $('d').close(); melden(text); }
  for (const [k, b] of reihen) if (!st.series[k]?.stand) await reiheLaden(b.series, b.author);
}
async function scannen(mehrere) {
  if (mehrere === true) {
    serie = serie.filter(x => x.b !== null || !st.books.some(b => b.isbn === x.isbn));   // inzwischen von Hand eingetragen
    blatt('Mehrere Bücher scannen', '<video id="kamera" class="klein" playsinline muted></video><p id="meldung" role="status">Halte ein Buch nach dem anderen mit dem Strichcode vor die Kamera.</p><button class="knopf voll" id="serieRein" data-tu="serieRein" hidden></button><div id="serie"></div>');
    serieZeigen(); serieSuchen();
    return kamera(serieScan, true);
  }
  blatt('Strichcode scannen', '<video id="kamera" playsinline muted></video><p id="meldung" role="status">Halte den Strichcode auf der Rückseite vor die Kamera.</p><button class="knopf" data-tu="hinzu">ISBN eintippen</button>');
  kamera(isbn => { navigator.vibrate?.(60); hinzu(isbn); suchen(isbn); });
}
async function kamera(gelesen, mehrere) {
  const n = lauf;
  let zuletzt = '';
  try {
    const l = await leser();
    if (n !== lauf) return;
    stopp = () => l.reset();
    await l.decodeFromConstraints({ video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } } }, $('kamera'), r => {
      if (!r || n !== lauf) return;
      const isbn = L.isbn(r.getText());
      if (!isbn) return sag('Das ist kein Buch-Strichcode. Er beginnt mit 978 oder 979.');
      if (isbn === zuletzt) return;   // dasselbe Buch liegt noch vor der Kamera
      zuletzt = isbn; gelesen(isbn);
    });
    if (n !== lauf) l.reset();
  } catch (err) {
    if (n === lauf && mehrere) return sag(err.name === 'NotAllowedError' ? 'Die Kamera ist gesperrt. Erlaube sie in den Einstellungen des Browsers.' : 'Die Kamera startet nicht. Schließe die App und öffne sie neu.');
    if (n === lauf) hinzu('', err.name === 'NotAllowedError' ? 'Die Kamera ist gesperrt. Erlaube sie in den Einstellungen des Browsers oder tippe die ISBN ein.' : 'Die Kamera startet nicht. Tippe die ISBN ein oder mach ein Foto.');
  }
}
function dateiWaehlen(accept, dann) {
  const i = document.createElement('input');
  i.type = 'file'; i.accept = accept; i.hidden = true;
  i.onchange = () => { if (i.files[0]) dann(i.files[0]); i.remove(); };
  document.body.append(i);   // ohne Platz im Dokument meldet iOS die Auswahl nicht zuverlässig
  i.click();
}
const fotoWaehlen = dann => dateiWaehlen('image/*', dann);
async function skaliert(datei, groesse = 1600, nurKleiner) {
  const url = URL.createObjectURL(datei);
  try {
    const img = new Image();
    await new Promise((ok, nein) => { img.onload = ok; img.onerror = nein; img.src = url; });
    const f = Math.min(nurKleiner ? 1 : 9, groesse / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
    c.width = img.naturalWidth * f; c.height = img.naturalHeight * f;
    c.getContext('2d', { willReadFrequently: true }).drawImage(img, 0, 0, c.width, c.height);
    return c;
  } finally { URL.revokeObjectURL(url); }
}
// Graustufen aus einem Farbkanal; 'lokal' gleicht zusätzlich Licht und Hintergrund aus
function aufbereitet(quelle, art) {
  const W = quelle.width, H = quelle.height, c = document.createElement('canvas'); c.width = W; c.height = H;
  const d = quelle.getContext('2d').getImageData(0, 0, W, H), a = d.data, g = new Float32Array(W * H);
  for (let j = 0; j < g.length; j++) g[j] = art === 'rot' ? a[4 * j] : art === 'blau' ? a[4 * j + 2] : .3 * a[4 * j] + .59 * a[4 * j + 1] + .11 * a[4 * j + 2];
  if (art === 'lokal') {
    const B = W + 1, S = new Float64Array(B * (H + 1)), Q = new Float64Array(B * (H + 1)), R = Math.round(Math.max(W, H) / 22);
    for (let y = 0; y < H; y++) for (let x = 0, s = 0, q = 0; x < W; x++) { const t = g[y * W + x]; s += t; q += t * t; S[(y + 1) * B + x + 1] = S[y * B + x + 1] + s; Q[(y + 1) * B + x + 1] = Q[y * B + x + 1] + q; }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const x0 = Math.max(0, x - R), x1 = Math.min(W, x + R), y0 = Math.max(0, y - R), y1 = Math.min(H, y + R), n = (x1 - x0) * (y1 - y0);
      const summe = A => A[y1 * B + x1] - A[y0 * B + x1] - A[y1 * B + x0] + A[y0 * B + x0], m = summe(S) / n;
      g[y * W + x] = 128 + (g[y * W + x] - m) / Math.max(12, Math.sqrt(Math.max(0, summe(Q) / n - m * m))) * 60;
    }
  }
  for (let j = 0; j < g.length; j++) a[4 * j] = a[4 * j + 1] = a[4 * j + 2] = g[j];
  c.getContext('2d').putImageData(d, 0, 0);
  return c;
}
async function mitLeser(tun) {
  await nachladen('lib/ocr/tesseract.min.js');
  const pfad = new URL('lib/ocr/', location.href).href;
  const w = await Tesseract.createWorker('deu', 1, { workerPath: pfad + 'worker.min.js', corePath: pfad + 'tesseract-core-simd-lstm.wasm.js', langPath: pfad.slice(0, -1), workerBlobURL: false });
  try { return await tun(w); } finally { w.terminate(); }
}
const seiteLesen = c => mitLeser(async w => (await w.recognize(c)).data.text);
// Mehrere Aufbereitungen lesen und zusammenlegen: sichere, mehrfach und groß gelesene Wörter zuerst
const coverLesen = (c, weiter) => mitLeser(async w => {
  await w.setParameters({ tessedit_pageseg_mode: '11' });
  const funde = new Map(); let text = '';
  for (const art of ['blau', 'lokal', 'rot', 'grau']) {
    if (!weiter(art)) return;
    const d = (await w.recognize(aufbereitet(c, art), {}, { text: true, blocks: true })).data;
    text += d.text + '\n';
    for (const x of (d.blocks || []).flatMap(b => b.paragraphs).flatMap(p => p.lines).flatMap(z => z.words)) for (const t of x.text.match(/[\p{L}]{3,}/gu) || []) {
      if (x.confidence < 75) continue;
      const k = L.norm(t), f = funde.get(k) || { t, n: 0, k: 0, h: 0 };
      if (x.confidence > f.k) { f.t = t; f.k = x.confidence; }
      f.n++; f.h = Math.max(f.h, x.bbox.y1 - x.bbox.y0); funde.set(k, f);
    }
  }
  return { text, woerter: [...funde.values()].sort((a, b) => b.n * b.k - a.n * a.k || b.h - a.h).map(f => f.t) };
});
async function strichcode(datei) {
  const l = await leser();
  // Auf Fotos ist der Strichcode oft klein: erst fein, dann grob
  for (const g of [3000, 1600, 900]) try {
    const isbn = L.isbn(l.decodeBitmap(new ZXing.BinaryBitmap(new ZXing.HybridBinarizer(new ZXing.HTMLCanvasElementLuminanceSource(await skaliert(datei, g, true))))).getText());
    if (isbn) return isbn;
  } catch {}
  return '';
}
async function fotoErkennen(datei) {
  const n = ++lauf;
  $('treffer').innerHTML = ''; sag('Foto wird gelesen …');
  try {
    let isbn = await strichcode(datei).catch(() => '');
    if (n !== lauf) return;
    if (isbn) { $('frage').value = isbn; return suchen(isbn); }
    let schritt = 0;
    const d = await coverLesen(await skaliert(datei), () => { if (n === lauf) sag(`Text auf dem Buch wird gelesen, Schritt ${++schritt} von 4. Beim ersten Mal dauert es länger.`); return n === lauf; });
    if (n !== lauf) return;
    isbn = (d.text.match(/97[89][\d\s-]{10,16}/g) || []).map(L.isbn).find(Boolean) || '';
    const w = d.woerter.length ? L.woerter(d.woerter.join(' ')) : [];
    $('frage').value = isbn || w.join(' ');
    eigenesCover = (await skaliert(datei, 260)).toDataURL('image/jpeg', .75);
    if (isbn || w.length > 1) return suchen($('frage').value);
    sag(w.length ? 'Auf dem Cover war nur ein Wort lesbar. Ergänze oben den Titel und tippe auf Suchen.' : 'Die Schrift auf diesem Cover ist nicht lesbar. Fotografiere die Rückseite mit dem Strichcode oder tippe den Titel ein.');
  } catch (err) { console.warn(err); if (n === lauf) sag('Das Foto lässt sich nicht auswerten. Fotografiere die Rückseite mit dem Strichcode oder tippe den Titel ein.'); }
}

// ---- Bedienung ----
const TU = {
  zu: () => $('d').close(),
  hinzu: () => hinzu(),
  scan: () => scannen(),
  serie: () => scannen(true),
  serieRein,
  foto: () => fotoWaehlen(fotoErkennen),
  leer: () => formular({ title: '', author: '', genre: '', series: '', vol: 0, isbn: L.isbn($('frage').value), blurb: '' }),
  bearbeiten: () => formular(jetzt),
  genre: () => genreAendern(jetzt),
  genreNeu,
  gelesen() {   // ohne Angabe gilt ein Buch als ungelesen
    const da = st.books.find(x => x.id === jetzt.id);
    if (!da) { $('d').close(); return melden('Dieses Buch steht nicht mehr im Regal.'); }
    // Eine Bewertung bleibt gemerkt, auch wenn der Haken wegkommt. Fertig gelesen beendet „Lese ich gerade“.
    const { gelesen, liest, ...b } = da, neu = gelesen ? { ...b, ...(liest ? { liest } : {}) } : { ...b, gelesen: true, am: b.am || heute() };
    sichern(neu); detail(neu);
    document.querySelector('.gelesen').focus();
  },
  herz() {
    herzTippen(jetzt, document.querySelector('.herzknopf'));
  },
  neu() { fuerWunsch = false; hinzu(); },
  wunsch: () => wunschListe(),
  korbListe: () => korbListe(),
  korb() {
    const b = jetzt;
    if (gewuenscht(b)?.korb) return korbListe();
    if (!gewuenscht(b)) wuenschen(b);
    korbSetzen([gewuenscht(b).id], 1);
    document.querySelector('.herzknopf')?.setAttribute('aria-pressed', true);
    document.querySelector('.shops [data-tu=korb]').textContent = 'Warenkorb ansehen';
    document.querySelector('.shops').removeAttribute('open'); melden('Liegt im Warenkorb.');
  },
  korbLeer() { korbSetzen(imKorb().map(b => b.id), 0); $('d').close(); melden('Der Warenkorb ist leer. Auf der Wunschliste bleiben die Bücher, bis du sie hast.'); },
  korbNeu() { korbSetzen(imKorb().map(b => b.id), 1); korbListe(); },
  mehr: () => blatt('Mehr', `<p class="leise">${conf ? 'Dieses Regal ist geteilt.' : 'Deine Bücher liegen nur auf diesem Gerät.'} Sichere das Regal ab und zu als Datei.</p>
  <button class="knopf" data-tu="sicherung">Sicherung speichern</button><button class="knopf" data-tu="laden">Sicherung laden</button><button class="knopf" data-tu="reihen">Nach neuen Bänden suchen</button><button class="knopf" data-tu="ueber">Über die App</button>
  <p class="leise">Buchdaten, Cover und Klappentexte: Deutsche Nationalbibliothek, Google Books, Open Library. Fotos werden auf deinem Gerät ausgewertet.</p>`),
  wunschScan() { fuerWunsch = true; scannen(); },
  wunschNeu() { fuerWunsch = true; hinzu(); },
  statistik: () => statistik(statJahr || +heute().slice(0, 4)),
  kosten: () => kostenBlatt(statJahr || +heute().slice(0, 4)),
  preise: () => preisListe(),
  preis() { preisVon = 'buch'; preisBlatt(jetzt); },
  preisWeg() { preisSetzen(jetzt.id); preisFertig(); },
  nachtragen: () => blatt('Lesedatum nachtragen', `<p class="leise">Ein ungefähres Datum reicht. Was du leer lässt, zählt nur in der Gesamtzahl.</p>${L.statistik(st.books, statJahr).ohne.map(b => `<label class="zeile fremd"><span>${e(b.title)}</span>${datumFeld(b)}</label>`).join('')}<button class="knopf voll" data-tu="statistik">Fertig</button>`),
  privat() {
    const da = st.books.find(x => x.id === jetzt.id);
    if (!da) { $('d').close(); return melden('Dieses Buch steht nicht mehr im Regal.'); }
    if (!da.privat && conf && !confirm('Dieses Buch nicht teilen? Es verschwindet bei allen anderen und liegt dann nur noch auf diesem Gerät.')) return;
    const { privat, ...b } = da, neu = privat ? b : { ...b, privat: true };
    sichern(neu); detail(neu);
    document.querySelector('button.privat').focus();
  },
  liest() {
    const da = st.books.find(x => x.id === jetzt.id);
    if (!da) { $('d').close(); return melden('Dieses Buch steht nicht mehr im Regal.'); }
    const { liest, ...b } = da, neu = liest ? b : { ...b, liest: true };
    sichern(neu); detail(neu);
    document.querySelector('button.liest').focus();
  },
  coverWahl: () => coverWahl(gast ? st.books.find(x => L.gleich(x, jetzt)) : jetzt),
  bewerten: () => bewerten(st.books.find(x => x.id === jetzt.id) || jetzt),
  vorschlag() { const f = document.querySelector('[data-form=wertung]'); f.dataset.hand = ''; noteZeigen(f); f.elements.note.focus(); },
  filterAus() { filter = {}; $('d').close(); zeichnen(); },
  filterLiest() { filter = { liest: true }; zeichnen(); },
  verleihen: () => verleihen(jetzt),
  zurueck: () => leihen(jetzt.id, ''),
  leihliste: leihListe,
  zuordnen: () => zuordnen(jetzt),
  umbenennen: () => umbenennen(jetzt.series),
  einsetzen: () => einsetzen(jetzt),
  bildWeg() { if (confirm('Dein eigenes Bild entfernen? Danach gilt wieder das Cover aus dem Internet, falls es eins gibt.')) coverSichern(jetzt, { cover: '', schnitt: undefined }); },
  band: () => blatt('Titel und ISBN', `<p><b>${e(`${jetzt.series}, Band ${jetzt.vol}`)}</b></p><form data-form="band"><label>Titel<input name="title" value="${e(jetzt.title)}"></label><label>ISBN<input name="isbn" inputmode="numeric" value="${e(jetzt.isbn)}"></label><p class="leise">Die ISBN steht in jedem Shop beim Buch. Mit ihr findet die App meist auch das Cover.</p><p id="meldung" role="status"></p><button class="knopf voll">Speichern</button></form>`),
  alleKlappen() { const n = [...document.querySelectorAll('.klapp')].map(x => x.dataset.klapp); klappen(n, n.some(x => !zu.has(zuKey(x)))); document.querySelector('.alleklapp')?.focus({ preventScroll: true }); },
  fast() {
    fastListe = L.fastKomplett(st);
    blatt('Fast komplett', `<p class="leise">${fastListe.length ? 'In diesen Reihen fehlt dir nur noch ein Band.' : 'Gerade gibt es keine Reihe, in der genau ein Band fehlt.'}</p>${fastListe.map((b, i) => `<button class="treffer" data-fast="${i}">${deckel({ ...b, vol: 0 })}<span><b>${e(name(b))}</b><span class="leise">${e(b.series)}, Band ${b.vol}</span>${termin(b) ? `<span class="leise">Erscheint voraussichtlich im ${termin(b)}</span>` : gewuenscht(b) ? '<span class="leise">Auf der Wunschliste</span>' : ''}</span></button>`).join('')}`);
  },
  anzahl: () => blatt('Anzahl der Bände', `<p><b>${e(jetzt.series)}</b></p><form data-form="anzahl"><label>Bände insgesamt<input name="total" type="number" inputmode="numeric" min="0" max="300" value="${st.series[L.norm(jetzt.series)]?.total || ''}" placeholder="automatisch"></label><p class="leise">So viele Bände zeigt das Regal. Leer heißt: so viele, wie der Katalog kennt.</p><button class="knopf voll">Speichern</button></form>`),
  ausReihe() { sichern({ ...jetzt, series: '', vol: 0 }); $('d').close(); melden('Das Buch steht jetzt einzeln.'); },
  habich() {
    const b = { ...jetzt, id: '' }, r = b.series && st.books.find(x => L.norm(x.series) === L.norm(b.series));
    sichern(rein({ ...b, title: b.title || `${b.series} ${b.vol}`, genre: r?.genre || b.genre || '', series: r?.series || b.series }));
    $('d').close(); melden('Steht jetzt im Regal.');
  },
  loeschen() {
    if (!confirm(`„${jetzt.title}“ aus dem Regal entfernen?`)) return;
    st.books = st.books.filter(x => x.id !== jetzt.id); speichern(); $('d').close();
  },
  textfoto: () => fotoWaehlen(async f => {
    const n = lauf; sag('Text wird gelesen. Beim ersten Mal dauert das etwas länger …');
    try { const t = await seiteLesen(await skaliert(f, 2000)); if (n !== lauf) return; document.querySelector('[name=blurb]').value = t.replace(/-\n(?=\p{Ll})/gu, '').replace(/([^\n])\n(?!\n)/g, '$1 ').trim(); sag('Prüfe den Text und speichere dann.'); }
    catch { if (n === lauf) sag('Der Text lässt sich nicht lesen. Versuche es mit einem neuen Foto.'); }
  }),
  ueber: () => blatt('Über die App', `<div class="ueber">${UEBER.map(([t, x], i) => `<details name="ueber"${i ? '' : ' open'}><summary>${t}</summary>${x}</details>`).join('')}</div>`),
  gross: () => gross(document.querySelector('.kopf .deckel img.da')),
  zuschneiden: () => zuschneiden(jetzt, document.querySelector('.kopf .deckel img.da')),
  schnittSichern() {
    const { b, q, p } = schnitt, ganz = p.every((x, i) => x === GANZ[i]);
    coverSichern(b, { schnitt: ganz ? undefined : { q, p: p.map(x => +x.toFixed(4)) } });
  },
  schnittGanz() { schnitt.p = [...GANZ]; schnitt.zeigen(); },
  bild() {
    const b = jetzt, n = lauf;
    fotoWaehlen(async f => {
      let cover;
      try { cover = (await skaliert(f, 400)).toDataURL('image/jpeg', .75); } catch { return alert('Das Bild lässt sich nicht lesen. Wähle ein anderes.'); }
      coverSichern(b, { cover, schnitt: undefined }, n === lauf);
    });
  },
  coverfoto: () => fotoWaehlen(async f => {
    try { document.querySelector('[data-form=buch]').dataset.cover = (await skaliert(f, 400)).toDataURL('image/jpeg', .75); sag('Cover übernommen. Speichere jetzt das Buch.'); }
    catch { sag('Das Foto lässt sich nicht lesen.'); }
  }),
  sicherung() {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(st)], { type: 'application/json' }));
    a.download = `buecherregal-${new Date().toISOString().slice(0, 10)}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 9999);
  },
  laden() {
    dateiWaehlen('.json,application/json', async datei => {
      try {
        const neu = L.pruefen(JSON.parse(await datei.text()));
        if (st.books.length && !confirm(`Dein Regal mit ${st.books.length} Büchern durch die Sicherung mit ${neu.books.length} Büchern ersetzen?${conf ? ' Das gilt für alle, mit denen du das Regal teilst.' : ''}`)) return;
        st = neu; speichern(); $('d').close(); melden('Sicherung geladen.');
      } catch { melden('Diese Datei ist keine Bücherregal-Sicherung.'); }
    });
  },
  teilen: () => teilen(),
  app: () => verschicken('Bücherregal', ''),
  einladung: () => einladung(personen.find(p => p.id === personJetzt.id)),
  ablehnen() {
    personen = personen.map(p => p.id === personJetzt.id ? { ...p, nein: true } : p);
    localStorage.setItem(KEY + '-personen', JSON.stringify(personen)); $('d').close();
    melden(`Du findest das Regal von ${personJetzt.name} oben.`);
  },
  async annehmen() {
    const p = personJetzt, da = register.leute.find(x => x.id === p.id);
    sag('Einen Moment …');
    if (!da || !await beitreten(p.conf, true)) return sag('');
    $('d').close();
    if (gast) regalZeigen();
    // Die andere Seite erfährt so, dass wir dasselbe Regal nutzen
    try { await neuTeilen({ [`z/${p.id}_${ich.id}`]: await versiegeln(da.key, 'g', conf) }); } catch { melden('Verbunden. Die andere Seite sieht das erst, wenn du wieder Internet hast.'); }
  },
  async trennen() {   // Kopie unter neuem Schlüssel, der alte bleibt bei der anderen Person
    if (!confirm('Nicht mehr zusammen bearbeiten? Beide behalten alle Bücher, danach hat jeder sein eigenes Regal.')) return;
    sag('Einen Moment …');
    try {
      await senden(); if (ungesendet.size) throw Error('Ungesendete Änderungen');
      const weg = personen.filter(p => zusammen(p.id)).flatMap(p => [`z/${p.id}_${ich.id}`, `z/${ich.id}_${p.id}`]), [c, da] = await hochladen(DATENBANK);
      await schreiben(VERZEICHNIS, Object.fromEntries(weg.map(k => [k, null])));
      koppeln(c); gemerkt = da; speichern(); await neuTeilen(); teilen(); melden('Du hast jetzt wieder ein eigenes Regal.');
    } catch { sag('Das hat nicht geklappt. Prüfe dein Internet und versuche es noch einmal.'); }
  },
  async austragen() {
    if (!confirm('Dich aus der Liste entfernen? Du teilst dann mit niemandem mehr. Deine Bücher bleiben auf diesem Gerät.')) return;
    try {
      const { geteilt } = await registerHolen();
      await schreiben(VERZEICHNIS, { ['p/' + ich.id]: null, ...Object.fromEntries(geteilt.filter(g => g.von === ich.id || g.an === ich.id).map(g => [`z/${g.an}_${g.von}`, null])) });
    } catch { return sag('Das hat nicht geklappt. Prüfe dein Internet.'); }
    ich = 'spaeter'; personen = []; localStorage.setItem(KEY + '-ich', JSON.stringify(ich)); localStorage.removeItem(KEY + '-personen');
    koppeln(''); if (gast) regalZeigen(); else zeichnen();
    $('d').close(); melden('Du stehst nicht mehr in der Liste.');
  },
  async reihen() {
    $('d').close(); melden('Reihen werden aktualisiert …');
    if (!await neueBaende(true)) melden('Keine neuen Bände gefunden.');
  },
};
document.addEventListener('keydown', ev => { if (ev.key === 'Escape' && $('menu').open) { $('menu').open = false; $('menu').firstChild.focus(); } });
document.addEventListener('click', ev => {
  if (!ev.target.closest('.shops summary')) document.querySelector('.shops[open]')?.removeAttribute('open');
  if (!ev.target.closest('#menu summary')) $('menu').open = false;
  const b = ev.target.closest('button,[data-auf]'); if (!b) return;
  const d = b.dataset;
  if (d.tu) TU[d.tu]();
  else if (d.b) detail(zeige[d.b]);
  else if (d.band) document.querySelector('[name=vol]').value = d.band;
  else if (d.deko) dekoWaehlen(d.deko);
  else if (d.stelle) { if (d.stelle === 'auto') delete st.deko[dekoPlatz]; else st.deko[dekoPlatz] = d.stelle; speichern(); $('d').close(); }
  else if (d.an) leihen(jetzt.id, d.an);
  else if (d.fast) detail(fastListe[d.fast]);
  else if (d.neu) detail(neuheiten[d.neu]);
  else if (d.neuherz) herzTippen(neuheiten[d.neuherz], b);
  else if (d.laden) { laden = d.laden; localStorage.setItem(KEY + '-shop', laden); korbListe(); document.querySelector(`[data-laden="${laden}"]`).focus(); }
  else if (d.serienweg) { serie = serie.filter(x => x.isbn !== d.serienweg); serieMerken(); serieZeigen(); }
  else if (d.serienhand) formular({ title: '', author: '', genre: '', series: '', vol: 0, isbn: d.serienhand, blurb: '' });
  else if (d.raus) { korbSetzen([d.raus], 0); korbListe(); }
  else if (d.auf) setTimeout(() => { korbSetzen([d.auf], 2); korbListe(); }, 400);   // erst den Link öffnen lassen
  else if (d.wunsch) detail({ ...st.wunsch.find(w => w.id === d.wunsch), fehlt: true, wunsch: true });
  else if (d.jahr) statZeigen(+d.jahr);
  else if (d.preis) { preisVon = 'liste'; preisBlatt(st.books.find(x => x.id === d.preis)); }
  else if (d.monat) {
    document.querySelectorAll('[data-monat]').forEach(x => x.setAttribute('aria-pressed', x === b));
    $('monat').innerHTML = `<p><b>${e(b.getAttribute('aria-label'))}</b></p>${statArt === 'kosten' ? L.kosten(st, statJahr).monate[d.monat].l.map(x => `<p class="posten"><span>${e(x.b.title)}</span><span>${euro(x.p)}</span></p>`).join('') : `<p>${L.statistik(st.books, statJahr).monate[d.monat].map(x => e(x.title)).join('<br>')}</p>`}`;
  }
  else if (d.leih) detail(sicht().books.find(b => b.id === d.leih));
  else if (d.regal) regalZeigen(alle()[d.regal - 1]);
  else if (d.person) person(register.leute.find(p => p.id === d.person));
  else if (d.wie !== undefined) teilenMit(personJetzt, d.wie);
  else if (d.cover !== undefined) coverNehmen(b);
  else if (d.fremdweg) {
    const f = fremde[d.fremdweg];
    if (!confirm(`Das Regal von ${f.name} auf diesem Gerät nicht mehr anzeigen?`)) return;
    fremde = fremde.filter(x => x !== f); fremdeMerken(); self.caches?.open('gaeste').then(c => c.delete(kopie(f.conf))).catch(() => {});
    if (gast?.conf === f.conf) regalZeigen(); else zeichnen();
    teilen();
  }
  else if (d.genre) genreSichern([jetzt.id], d.genre);
  else if (d.name) umbenennen(d.name);
  else if (d.ein) inReihe(st.books.find(b => b.id === d.ein), jetzt.series, jetzt.vol);
  else if (d.klapp) {
    klappen([d.klapp], !zu.has(zuKey(d.klapp)));
    [...document.querySelectorAll('.klapp')].find(x => x.dataset.klapp === d.klapp)?.focus({ preventScroll: true });
  }
  else if (d.mehr) {
    if (!offen.delete(d.mehr)) offen.add(d.mehr);
    zeichnen();
    const neu = [...document.querySelectorAll('[data-mehr]')].find(x => x.dataset.mehr === d.mehr);
    neu?.focus({ preventScroll: true });
    if (!offen.has(d.mehr)) neu?.scrollIntoView({ block: 'nearest' });   // nach dem Zuklappen bleibt die Reihe im Blick
  }
  else if (d.art) { art = d.art; localStorage.setItem(KEY + '-art', art); zeichnen(); }
  else if (d.t) { const n = ++lauf; sag('Buch wird geladen …'); ergaenzen({ ...treffer[d.t], foto: eigenesCover }).then(x => n === lauf && formular(x)); }
});
$('regale').addEventListener('change', ev => {
  if (ev.target.id !== 'sorte') return;
  sorte = ev.target.value; localStorage.setItem(KEY + '-sorte', sorte); zeichnen(); $('sorte')?.focus({ preventScroll: true });
  if (sorte === 'jahr') jahreLaden();
});
document.addEventListener('change', ev => { if (ev.target.name === 'reihe') { document.querySelector('[name=vol]').value = ''; freieBaende(); } });
document.addEventListener('submit', ev => {
  ev.preventDefault();
  if (ev.target.dataset.form === 'name') {
    const alt = ev.target.dataset.alt, neu = new FormData(ev.target).get('name').trim(), k = L.norm(alt), n = L.norm(neu);
    if (!n) return sag('Der Name braucht mindestens einen Buchstaben oder eine Ziffer.');
    const ziel = k !== n && st.books.find(b => L.norm(b.series) === n);
    if (ziel && !confirm(`Die Reihe „${ziel.series}“ gibt es schon. Beide Reihen zusammenlegen?`)) return;
    L.umbenennen(st, alt, ziel ? ziel.series : neu);
    if (offen.delete(k)) offen.add(n);
    speichern(); $('d').close();
    return melden(ziel ? 'Reihen zusammengelegt.' : `Die Reihe heißt jetzt „${neu}“.`);
  }
  if (ev.target.dataset.form === 'reihe') {
    const f = new FormData(ev.target), s = (f.get('reihe') || f.get('name')).trim(), vol = L.band(f.get('vol'));
    if (!s) return sag('Gib der Reihe einen Namen.');
    if (!vol) return sag('Gib die Bandnummer ein.');
    return inReihe(jetzt, s, vol);
  }
  if (ev.target.dataset.form === 'genre') {
    const f = new FormData(ev.target), ids = f.getAll('buch');
    if (!f.get('name').trim()) return sag('Gib dem Genre einen Namen.');
    if (!ids.length) return sag('Wähle mindestens ein Buch aus.');
    return genreSichern(ids, f.get('name'));
  }
  if (ev.target.dataset.form === 'band') {
    const f = Object.fromEntries(new FormData(ev.target)), title = f.title.trim(), isbn = L.isbn(f.isbn);
    if (f.isbn.trim() && !isbn) return sag('Diese ISBN stimmt nicht. Prüfe die Ziffern oder lass das Feld leer.');
    if (!title) return sag('Gib einen Titel ein.');
    return coverSichern(jetzt, { title, isbn, hand: true, ...(isbn === jetzt.isbn ? {} : { alt: [], blurbUrl: '' }) });
  }
  if (ev.target.dataset.form === 'anzahl') {
    const k = L.norm(jetzt.series);
    st.series[k] = { ...st.series[k], total: Math.min(300, parseInt(new FormData(ev.target).get('total')) || 0) };
    offen.add(k); speichern(); $('d').close(); return melden('Anzahl gespeichert.');
  }
  if (ev.target.dataset.form === 'preis') {
    const k = preisLesen(Object.fromEntries(new FormData(ev.target)));
    if (k === undefined) return;
    if (!k) return sag('Gib den Preis so ein: 12,99');
    preisSetzen(jetzt.id, k); return preisFertig();
  }
  if (ev.target.dataset.form === 'ziel') {
    const n = Math.min(999, Math.max(0, parseInt(new FormData(ev.target).get('ziel')) || 0)), { [statJahr]: _, ...rest } = st.ziel || {};
    st.ziel = n ? { ...rest, [statJahr]: n } : rest; merken();
    return statistik(statJahr);
  }
  if (ev.target.dataset.form === 'filter') { filter = filterWerte(ev.target); $('d').close(); return zeichnen(); }
  if (ev.target.dataset.form === 'wertung') {
    const f = ev.target, da = st.books.find(x => x.id === jetzt.id);
    if (!da) { $('d').close(); return melden('Dieses Buch steht nicht mehr im Regal.'); }
    const { wertung: _, ...b } = da, w = L.wertung({ k: werte(f), note: +f.dataset.hand, text: f.elements.text.value }), neu = w ? { ...b, wertung: w } : b;
    sichern(neu); detail(neu);
    return melden(w ? 'Bewertung gespeichert.' : 'Bewertung entfernt.');
  }
  if (ev.target.dataset.form === 'leih') {
    const an = new FormData(ev.target).get('an').trim();
    return an ? leihen(jetzt.id, an) : sag('Gib einen Namen ein.');
  }
  if (ev.target.dataset.form === 'ich') {
    const name = new FormData(ev.target).get('name').trim(), k = ev.target.querySelector('.knopf');
    if (!name) return sag('Gib deinen Namen ein.');
    k.disabled = true;
    return eintragen(name).finally(() => k.disabled = false);
  }
  if (ev.target.dataset.form === 'suche') { document.activeElement?.blur(); return suchen($('frage').value); }
  const f = Object.fromEntries(new FormData(ev.target)), isbn = L.isbn(f.isbn);
  if (f.isbn.trim() && !isbn) return sag('Diese ISBN stimmt nicht. Prüfe die Ziffern oder lass das Feld leer.');
  const neu = !jetzt.id, k = L.norm(f.series);
  const b = { ...rein(jetzt), cover: ev.target.dataset.cover || jetzt.cover || '', title: f.title.trim(), author: f.author.trim(), genre: f.genre.trim(), series: f.series.trim(), vol: L.band(f.vol), isbn, blurb: f.blurb.trim() };
  if (neu && (fuerWunsch || ev.submitter?.value === 'wunsch')) {
    const text = `„${b.title}“ steht ${gewuenscht(b) ? 'schon ' : ''}auf der Wunschliste.`;
    const anzahl = Math.min(300, parseInt(f.total) || 0);
    if (k && anzahl) { st.series[k] = { ...st.series[k], total: anzahl }; speichern(); }
    if (!gewuenscht(b)) wuenschen(b);
    return fuerWunsch ? wunschListe(text) : hinzu('', text + ' Gleich das nächste?');
  }
  const kauf = preisLesen(f);
  if (kauf === undefined) return;
  b.id ||= Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  if (k) st.series[k] = { ...st.series[k], total: Math.min(300, parseInt(f.total) || 0) };
  if (kauf || st.kosten?.[b.id]) preisSetzen(b.id, kauf);
  sichern(b);
  if (neu) hinzu('', `„${b.title}“ steht im Regal. Gleich das nächste?`); else $('d').close();
});
$('blatt').addEventListener('change', ev => {   // Lesedatum
  const id = ev.target.dataset.am, da = id && st.books.find(b => b.id === id);
  if (!da) return;
  const { am, ...b } = da, neu = ev.target.value;
  sichern(neu ? { ...b, am: neu } : b);
  if (jetzt?.id === id) jetzt = st.books.find(x => x.id === id);
});
// ---- Über die App: Titel und Text. Beim Ändern von Knöpfen und Abläufen hier mitziehen. ----
// Was ist neu: neueste Fassung zuerst. Jede steht einmal nach dem Update als Fenster da. Alte Einträge braucht nur, wer lange nicht da war.
const NEUES = [
  ['2027-01-01c', '<ul><li><b>Mehrere Bücher scannen:</b> Tippe auf ⋮, dann auf „Buch hinzufügen“. Halte ein Buch nach dem anderen vor die Kamera und stelle am Ende alle auf einmal ins Regal.</li><li><b>Hast du schon:</b> Beim Scannen siehst du jetzt immer, ob ein Buch schon in deinem Regal steht.</li></ul>'],
  ['2027-01-01b', '<ul><li><b>Warenkorb:</b> Tippe bei einem Buch auf den Einkaufswagen, dann auf „In den Warenkorb“. Unter ⋮ siehst du im Warenkorb die ungefähre Summe, wählst Thalia, Amazon oder Hugendubel und öffnest dort Buch für Buch.</li></ul>'],
  ['2027-01-01', '<ul><li><b>Reihen vollständiger:</b> Die App findet mehr fehlende Bände. Kennt der Katalog nicht alle, tippe einen blassen Band an. Mit „Anzahl der Bände“ und „Titel und ISBN“ ergänzt du den Rest selbst.</li><li><b>Eigene Bilder überall:</b> „Bild auswählen“ steht jetzt unter jedem Cover, auch bei fehlenden Bänden und Wünschen.</li><li><b>Genre bei Wünschen:</b> Buch antippen, dann „Genre ändern“.</li><li><b>Zuklappen:</b> Tippe im Regal auf den Namen eines Genres oder einer Reihe.</li><li><b>Sortieren:</b> nach Autor, Titel, zuletzt hinzugefügt oder Erscheinungsjahr.</li><li><b>Fast komplett:</b> Unter ⋮ siehst du alle Reihen, in denen nur noch ein Band fehlt.</li></ul>'],
  ['2026-12-30b', '<ul><li><b>Filtern nach Autor und Genre:</b> Tippe auf das Filter-Symbol neben der Suche.</li></ul>'],
  ['2026-12-30', `<ul><li><b>Bücher für später scannen:</b> In der Buchhandlung oder Bücherei den Strichcode scannen, dann „Auf die Wunschliste“. Das Buch steht blass mit rotem Herz in deinem Regal, bei Reihen mit allen übrigen Bänden.</li><li><b>Eigene Cover für Wünsche:</b> Buch antippen, dann „Bild auswählen“ oder die Schere.</li><li><b>Kostentracker:</b> Trage ein, was ein Buch gekostet hat und in welchem Monat du es gekauft hast. Unter ⋮, dann „Statistik“ siehst du deine Ausgaben pro Monat und Jahr.</li></ul><p class="leise">Wünsche und Preise siehst nur du.</p>`],
];
function neuesZeigen(bekannt) {   // bekannt: zuletzt gesehene Fassung, leer beim ersten Mal
  const l = NEUES.filter(([d]) => d > (bekannt || ''));
  if (!l.length) return;
  blatt('Neu in der App', `<div class="ueber">${l.map(([, x]) => x).join('')}</div><button class="knopf voll" data-tu="zu">Alles klar</button>`);
  $('d').classList.add('popup');
}
const UEBER = [
  ['Was die App macht', `<p>Dein Bücherregal von zu Hause, immer dabei. Du siehst, was du hast, welche Bände einer Reihe fehlen, was du gelesen und was du verliehen hast.</p>
  <p>Deine Bücher bleiben auf deinem Gerät, solange du das Regal nicht teilst. Titel, Cover und Klappentexte kommen aus dem Internet.</p>`],
  ['Auf den Home-Bildschirm', `<p><b>iPhone</b></p><ol><li>Diese Seite in <b>Safari</b> öffnen.</li><li>Auf das Teilen-Symbol tippen, manchmal steckt es hinter ⋯.</li><li>„Zum Home-Bildschirm“, dann „Hinzufügen“.</li></ol>
  <p><b>Android</b></p><ol><li>Diese Seite in <b>Chrome</b> öffnen.</li><li>Oben rechts auf ⋮ tippen.</li><li>„Zum Startbildschirm hinzufügen“ oder „App installieren“.</li></ol>
  <p><b>Wichtig beim iPhone:</b> Safari und das Symbol speichern getrennt. Lege das Symbol am besten an, bevor du Bücher einträgst. Hast du schon welche in Safari, nimm sie über „Sicherung speichern“ und „Sicherung laden“ mit.</p>
  <p>Lösche das Symbol nicht ohne Sicherung, sonst können deine Bücher weg sein.</p>`],
  ['Bücher hinzufügen', `<p>Tippe unten rechts auf ⋮, dann auf „Buch hinzufügen“. Es gibt fünf Wege:</p><ul><li>Strichcode auf der Rückseite scannen. Die App zeigt dir gleich, ob du das Buch schon hast.</li><li>mit „Mehrere Bücher scannen“ ein Buch nach dem anderen vor die Kamera halten und am Ende alle auf einmal ins Regal stellen</li><li>Cover oder Rückseite fotografieren</li><li>ISBN oder Titel eintippen</li><li>von Hand eintragen</li></ul>
  <p>Genre, Reihe und Band füllt die App aus, soweit sie bekannt sind. Prüfe sie kurz, bevor du das Buch ins Regal stellst.</p>`],
  ['Bücher bearbeiten', `<p>Tippe ein Buch im Regal an:</p><ul><li><b>Als gelesen abhaken:</b> Das Cover bekommt eine grüne Ecke. Sobald du das Buch bewertest, wird sie golden. Neue Bücher gelten als ungelesen.</li><li><b>Lese ich gerade:</b> Das Cover bekommt ein rotes Lesezeichen. Das geht auch bei mehreren Büchern gleichzeitig.</li><li><b>Nicht teilen:</b> Das Buch bekommt ein Schloss, niemand sonst sieht es. Es liegt dann nur auf diesem Gerät und in deiner Sicherung. Alle anderen Bücher werden geteilt.</li><li><b>Bearbeiten:</b> Titel, Autor, Band oder Klappentext ändern.</li><li><b>Verleihen:</b> merkt sich, wer das Buch hat und seit wann. „Ist wieder da“ beendet das.</li><li><b>Einkaufswagen:</b> sucht das Buch bei Thalia, Amazon oder Hugendubel.</li><li><b>Entfernen:</b> nimmt es aus dem Regal.</li></ul>`],
  ['Bewerten und filtern', `<ul><li><b>Bewerten:</b> Buch öffnen und als gelesen abhaken, dann „Bewerten“ antippen. Jedes Kriterium geht von 1 bis 10. Was du nicht bewerten willst, bleibt ganz links.</li><li><b>Gesamtnote:</b> Die App schlägt den Durchschnitt der Kriterien vor. Du kannst die Note selbst verschieben. Spice und Romantik zählen nicht mit.</li><li><b>Filtern:</b> Tippe auf das Filter-Symbol neben der Suche. Du kannst nach Autor und Genre filtern oder wählen, was ein Buch mindestens haben soll, zum Beispiel Romantik ab 7. Alles lässt sich kombinieren.</li></ul>`],
  ['Wunschliste und Statistik', `<ul><li><b>Warenkorb:</b> Tippe bei einem Buch auf den Einkaufswagen, dann auf „In den Warenkorb“. Es steht damit auch auf der Wunschliste. Unter ⋮ wählst du im Warenkorb den Shop und öffnest dort Buch für Buch.</li><li><b>Wunschliste:</b> Tippe bei einem fehlenden Band oder bei einem Buch von anderen auf das Herz. Unter ⋮, dann „Wunschliste“ steht die Liste, dort scannst du in der Buchhandlung oder Bücherei den Strichcode. Beim normalen Hinzufügen geht es auch, mit „Auf die Wunschliste“. Gewünschte Bücher stehen blass mit Herz in deinem Regal, bei ihrem Genre. Gehören sie zu einer Reihe, siehst du auch deren übrige Bände. Das Cover änderst du wie bei jedem Buch: antippen, dann „Bild auswählen“ oder die Schere. „Habe ich jetzt“ stellt das Buch richtig ins Regal. Die Wünsche siehst nur du.</li><li><b>Lesedatum:</b> Beim Abhaken merkt sich die App das Datum. Du kannst es im geöffneten Buch ändern.</li><li><b>Lesestatistik:</b> ⋮, dann „Statistik“. Dort setzt du auch dein Leseziel. Tippe einen Monat an, um die Bücher zu sehen.</li><li><b>Kostentracker:</b> ⋮, dann „Statistik“ und oben „Kostentracker“. Er zeigt, was du pro Monat und Jahr für Bücher ausgegeben hast. „Preise eintragen“ zeigt alle Bücher, die ohne Preis zuerst. Preis, Monat und Jahr kannst du auch im geöffneten Buch oder beim Hinzufügen angeben. Die Preise siehst nur du.</li></ul>`],
  ['Cover ändern und zuschneiden', `<ul><li><b>Groß ansehen:</b> Buch öffnen und auf das Cover tippen. Daneben tippen schließt es.</li><li><b>Zuschneiden:</b> Schere auf dem Cover antippen, dann Ecken und Kanten auf den Rand ziehen, auch schräg. „Ganzes Bild zeigen“ nimmt den Zuschnitt zurück.</li><li><b>Bild auswählen:</b> steht unter jedem Cover, auch bei fehlenden und gewünschten Büchern. „Bild entfernen“ holt das Cover aus dem Internet zurück.</li><li><b>Cover von anderen übernehmen:</b> Öffne dein Buch und tippe auf „Cover von anderen“. Du siehst alle Cover, die die anderen für dieses Buch haben, und tippst das gewünschte an.</li></ul>`],
  ['Genres', `<p>Oben stellst du mit „Genre“ und „Reihe“ um, wonach das Regal sortiert ist. Tippe auf den Namen eines Genres oder einer Reihe, um das Brett zuzuklappen. Name und Anzahl bleiben stehen. „Alle zuklappen“ schließt alle auf einmal. Unter „Sortiert nach“ wählst du die Reihenfolge, Reihen bleiben dabei zusammen.</p><ul><li><b>Neues Genre:</b> in der Ansicht „Genre“ ganz unten auf „Genre hinzufügen“ tippen, Namen eingeben und die Bücher ankreuzen, die hineingehören.</li><li><b>Einzelnes Buch umstellen:</b> Buch antippen, dann „Genre ändern“.</li><li>Eine Reihe steht immer zusammen. Änderst du das Genre eines Bandes, wandert die ganze Reihe mit.</li><li>Steht kein Buch mehr in einem Genre, verschwindet es aus dem Regal.</li></ul>`],
  ['Reihen und fehlende Bände', `<p>Jede Reihe hat ein eigenes Brett. Blasse Bücher fehlen dir noch. Fehlen mehrere, sind sie zusammengefasst, Antippen klappt sie auf.</p><ul><li><b>Fast komplett:</b> ⋮, dann „Fast komplett“ zeigt alle Reihen, in denen nur noch ein Band fehlt.</li><li><b>Unvollständige Reihe:</b> blassen Band antippen, dann „Anzahl der Bände“. Kennt die App einen Band nicht, trägst du ihn unter „Titel und ISBN“ ein.</li><li><b>Fehlenden Band füllen:</b> antippen, dann „Habe ich schon“ oder „Buch aus dem Regal einsetzen“.</li><li><b>Buch zuordnen:</b> Buch antippen, dann „Reihe zuordnen“ oder „Reihe ändern“. Dort legst du auch neue Reihen an oder nimmst das Buch wieder heraus.</li><li><b>Umbenennen:</b> Buch antippen, dann „Reihe umbenennen“. Gibt es den Namen schon, kannst du beide Reihen zusammenlegen.</li><li><b>Anzahl der Bände stimmt nicht:</b> Buch antippen, „Bearbeiten“, dann „Bände insgesamt“ eintragen.</li><li><b>Neue Bände:</b> Die App sieht etwa einmal pro Woche selbst nach und öffnet ein Fenster, wenn es zu einer Reihe einen neuen oder angekündigten Band gibt. Das Herz setzt ihn auf die Wunschliste. Einen Monat vor dem Erscheinen erinnert dich die App noch einmal, auch bei Bänden, die schon angekündigt in deinem Regal stehen. Sofort nachsehen: ⋮, dann „Mehr“ und „Nach neuen Bänden suchen“.</li></ul>`],
  ['Deko', `<p>Auf freien Plätzen stehen Pflanzen, Lampen und mehr. Zu manchen Reihen gibt es passende Stücke, zum Beispiel einen goldenen Babydrachen. Tippe die Deko an, um sie auszutauschen.</p>`],
  ['Teilen und sichern', `<p>Unter ⋮, dann „Teilen“ stehen alle, die in der App ihren Namen eingetragen haben. Tippe einen Namen an und wähle:</p><ul><li><b>Ansehen:</b> Die Person sieht deine Bücher, Bewertungen, Notizen und was du gerade liest. Ändern kann sie nichts.</li><li><b>Zusammen bearbeiten:</b> Ihr habt ein Regal und könnt beide alles ändern. Die Person bekommt dafür eine Einladung.</li></ul><p>Teilt jemand mit dir, wechselst du oben zwischen den Regalen.</p><p><b>Nur die App:</b> „Nur die App teilen“ verschickt die App ohne deine Bücher. Die andere Person hat dann ihr eigenes, leeres Regal.</p>
  <p>„Sicherung speichern“ legt dein Regal als Datei ab. „Sicherung laden“ holt es zurück und ersetzt dabei das aktuelle Regal.</p>`],
];
$('suche').oninput = zeichnen;
$('filtern').onclick = filterBlatt;
document.body.inert = true;   // bis das Regal da ist
lagerLesen().then(() => {
document.body.inert = false;
navigator.storage?.persist?.().catch(() => {});
zeichnen();
// Einmalig: früher falsch getrennte Reihen zusammenführen. Spätere Änderungen von Hand bleiben unangetastet.
if (!st.stand) {
  st.stand = 2;
  const neu = L.aufraeumen(st);
  speichern();
  (async () => { for (const k of neu) { const b = st.books.find(x => L.norm(x.series) === k); if (b) await reiheLaden(b.series, b.author); } })();
}
linkOeffnen(location.hash).then(() => { if (conf && !quelle) { if (!location.hash) adresszeile(); hoeren(); } });
vonSelbst();
addEventListener('hashchange', () => location.reload());   // Link geöffnet, während die App schon läuft
addEventListener('resize', () => { deko(); document.querySelectorAll('img.schnitt').forEach(schneiden); });
const allesLaden = () => personenLaden().catch(() => {});
allesLaden();
addEventListener('online', () => { senden(); allesLaden(); });
// Nach einem Update einmal zeigen, was neu ist. Wer die App zum ersten Mal öffnet, bekommt es nicht.
if (!$('d').open && (!location.hash || location.hash === '#' + conf)) {
  const bekannt = localStorage.getItem(KEY + '-neues');
  localStorage.setItem(KEY + '-neues', NEUES[0][0]);
  if (bekannt || ich || st.books.length || st.wunsch?.length || conf) neuesZeigen(bekannt);
}
// Einmal nach dem Namen fragen, auf dem iPhone nur in der App und nicht im Safari-Tab
if (!ich && navigator.standalone !== false && !$('d').open && (!location.hash || location.hash === '#' + conf)) {
  localStorage.setItem(KEY + '-ich', JSON.stringify(ich = 'spaeter'));
  blatt('Wie heißt du?', '<p id="meldung" role="status"></p>' + nameFormular() + '<button class="knopf" data-tu="zu">Später</button>');
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) allesLaden(); if (conf && !document.hidden) { if (quelle?.readyState === 2) hoeren(); senden(); } if (gastQuelle?.readyState === 2 && !document.hidden) regalZeigen(gast); });
if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});
}).catch(f => setTimeout(() => { throw f; }));   // zeigt index.html an
