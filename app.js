const $ = id => document.getElementById(id), e = L.esc;
const KEY = 'buecherregal';
// Eine alte Kopie von index.html kennt neuere Teile nicht: ergänzen, statt beim Start abzubrechen. Seit bauen.py kommen beide zusammen.
for (const id of ['wessen', 'genreNeu']) if (!$(id)) { const x = document.createElement('div'); x.id = id; x.hidden = true; $('regale').after(x); }
let st = { books: [], series: {}, deko: {} };
try { st = { ...st, ...JSON.parse(localStorage.getItem(KEY)) }; } catch {}
let art = localStorage.getItem(KEY + '-art') || 'genre', zeige = [], offen = new Set(), stopp = null, lauf = 0;

// Gemeinsames Regal: conf = "Datenbank~geheimer Schlüssel", gemerkt = zuletzt gemerkte Einträge, ungesendet = eigene Änderungen, die noch nicht in der Datenbank sind
const CONF = /^[a-z0-9-]+(\.[a-z0-9-]+)*\.(firebaseio\.com|firebasedatabase\.app)~[A-Za-z0-9_-]{20,64}$/;
let conf = localStorage.getItem(KEY + '-teilen') || '', gemerkt = L.flach(st), ungesendet = new Set(), fern = null, quelle = null, sendet = false;
if (!CONF.test(conf)) conf = '';
try { ungesendet = new Set(JSON.parse(localStorage.getItem(KEY + '-ungesendet'))); } catch {}

// Regale von anderen, nur zum Ansehen: fremde = [{name, conf}], gast = das gerade gezeigte samt Inhalt (st, null solange es lädt). null = eigenes Regal
let fremde = [], gast = null, gastQuelle = null;
try { fremde = JSON.parse(localStorage.getItem(KEY + '-fremde')).filter(f => typeof f.name === 'string' && CONF.test(f.conf)); } catch {}
const sicht = () => gast ? gast.st || { books: [], series: {}, deko: {} } : st;

function merken() {
  try { localStorage.setItem(KEY + '-ungesendet', JSON.stringify([...ungesendet])); localStorage.setItem(KEY, JSON.stringify(st)); } catch { melden('Speicher voll: Änderung nicht gesichert.'); }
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
const HAKEN = '<svg class="haken" viewBox="0 0 20 20" aria-hidden="true"><path fill="#2f8a52" d="M0 0h20v20z"/><path fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" d="M10.6 5.6l2.2 2.2 4-4.6"/></svg>';
const deckel = (b, haken) => `<span class="deckel" style="--c:${farbe(b)}"><b lang="de">${e(name(b))}</b>${bild(b)}${b.an ? `<span class="leih">bei ${e(b.an)}</span>` : ''}${haken ? HAKEN : ''}${b.vol ? `<span class="nr">${b.vol}</span>` : ''}</span>`;

// Deko für freie Plätze, gezeichnet auf 72 x 110, Standfläche unten
const DEKO = {
  Pflanze: '<g fill="#5f9a63"><path d="M35 78C20 70 12 54 14 38c14 6 22 20 21 40z"/><path d="M37 78c-1-22 8-38 24-44 2 18-6 36-24 44z" fill="#78b07a"/><path d="M36 76C26 56 27 34 37 18c10 16 10 38-1 58z" fill="#4c8353"/></g><path d="M18 76h36l-4 34H22z" fill="#c8754c"/><path d="M15 72h42v9H15z" fill="#dd8a5e"/>',
  Kaktus: '<path d="M36 28c7 0 11 5 11 12v42H25V40c0-7 4-12 11-12z" fill="#5c9466"/><path d="M47 66h6c3 0 4-2 4-5v-9c0-6 8-6 8 0v11c0 7-5 11-11 11h-7zM25 60h-5c-3 0-4-2-4-5v-6c0-6-8-6-8 0v8c0 7 5 11 11 11h6z" fill="#5c9466"/><path d="M31 38v40M36 34v44M41 38v40" stroke="#8fc096" stroke-width="1.500" stroke-dasharray="2 5"/><circle cx="36" cy="26" r="6" fill="#e58a8a"/><circle cx="36" cy="26" r="2.500" fill="#ffd9a8"/><path d="M20 82h32l-4 28H24z" fill="#e8dcc3"/><path d="M21.500 92h29l-1 7h-27z" fill="#c8754c"/>',
  Lampe: '<path d="M20 50h32l16 60H4z" fill="#ffd98a" opacity=".16"/><path d="M34 48h4v52h-4z" fill="#c7955b"/><path d="M22 14h28l12 36H10z" fill="#f2d79b"/><path d="M22 14h9l-7 36H10z" fill="#fff" opacity=".28"/><path d="M12 45h48l2 5H10z" fill="#c98f52"/><path d="M52 50v13" stroke="#e8dcc3" stroke-width="1.5"/><circle cx="52" cy="65" r="2.5" fill="#e8dcc3"/><path d="M20 104c0-6 8-9 16-9s16 3 16 9v6H20z" fill="#8f6233"/>',
  Vase: '<g fill="none" stroke="#b79a6c" stroke-width="2" stroke-linecap="round"><path d="M36 66C35 48 28 30 18 18M36 66c0-20 2-38 6-56M36 66c3-16 10-28 20-36"/></g><g fill="#e6cfa3"><circle cx="18" cy="17" r="5"/><circle cx="25" cy="31" r="4"/><circle cx="42" cy="10" r="5"/><circle cx="39" cy="28" r="4"/><circle cx="57" cy="29" r="5"/><circle cx="47" cy="43" r="4"/></g><path d="M30 62h12c0 10 12 16 12 29 0 11-7 19-18 19s-18-8-18-19c0-13 12-19 12-29z" fill="#d9d3c3"/><path d="M19 86h34q1 3 1 6H18q0-3 1-6z" fill="#8fa9a3"/>',
  Booknook: '<path d="M8 4h56v106H8z" fill="#8f6233"/><path d="M13 9h46v96H13z" fill="#1b2747"/><circle cx="37" cy="21" r="5" fill="#fdf0c0"/><g fill="#fdf0c0"><circle cx="30" cy="30" r=".9"/><circle cx="43" cy="33" r=".9"/><circle cx="35" cy="37" r=".9"/></g><path d="M31 105V56l5-7 5 7v49z" fill="#33406b"/><path d="M34 60h4v6h-4z" fill="#ffcf70"/><path d="M13 24l12 14v67H13z" fill="#a5583f"/><path d="M25 38l7 13v54h-7z" fill="#7d4030"/><path d="M59 18L47 35v70h12z" fill="#5d7f74"/><path d="M47 35l-7 15v55h7z" fill="#45625a"/><path d="M13 20l14 17-2 3-12-14zM59 14L45 34l2 3 12-17z" fill="#4a3320"/><g fill="#ffcf70"><path d="M15 40l6 5v9l-6-3zM15 61l6 3v9l-6-2zM57 34l-6 7v9l6-4zM57 56l-6 4v9l6-2zM27 56l3 3v7l-3-2zM45 54l-3 3v7l3-2z"/></g><path d="M15 82l7 1v18l-7 3zM57 80l-7 2v18l7 4z" fill="#4a3320"/><path d="M27 88h18l14 17H13z" fill="#b9a789"/><path d="M29 93h14M24 99h24" stroke="#8d7c62"/><path d="M38 74v22" stroke="#15151f" stroke-width="1.8"/><circle cx="38" cy="72" r="7" fill="#ffcf70" opacity=".35"/><circle cx="38" cy="72" r="3.2" fill="#fff0b8"/><path d="M8 4h56v106H8zM13 9v96h46V9z" fill="#b5803e" fill-rule="evenodd"/>',
  // Von selbst nur bei passenden Reihen, siehe L.wesen
  Drache: '<path d="M44 100c14 4 24-4 20-15-2-5-8-4-7 1 1 6-6 7-13 4z" fill="#4f9a78"/><path d="M66 78l4 8-9-1z" fill="#e9b44c"/><path d="M42 62C46 42 58 34 70 34c-3 6-3 10-1 15-6-1-9 1-10 6-5-2-9 1-10 8z" fill="#c9573f"/><path d="M42 62c6-14 15-22 28-28M45 62c4-6 8-8 14-7" fill="none" stroke="#8f3527" stroke-width="1.5"/><path d="M30 52c14-2 24 14 23 34-1 14-6 24-14 24H24c-8 0-9-12-6-24 3-13 5-32 12-34z" fill="#4f9a78"/><path d="M26 62c8 0 12 12 11 26-1 12-5 20-10 20s-9-8-8-20 3-26 7-26z" fill="#f0dca0"/><path d="M21 74h15M19 84h18M19 94h17" stroke="#d3b26a" stroke-width="1.6"/><path d="M33 22l3-13 6 14zM43 25l9-9-1 14z" fill="#e9b44c"/><path d="M12 40c0-11 12-20 24-20s18 9 17 19-10 17-20 17c-4 0-8-2-12-3-6-1-9-6-9-13z" fill="#5cab86"/><path d="M52 32l8 1-6 6 6 5-8 2z" fill="#c9573f"/><circle cx="33" cy="34" r="5" fill="#fff"/><circle cx="32" cy="35" r="2.6" fill="#22302a"/><circle cx="16" cy="41" r="1.5" fill="#2c5c47"/><path d="M15 48c5 3 11 3 16-1" fill="none" stroke="#2c5c47" stroke-width="1.8" stroke-linecap="round"/><path d="M20 50l2 4 2-3z" fill="#fff"/><path d="M14 110c0-6 14-6 14 0zM34 110c0-7 16-7 16 0z" fill="#3f8265"/>',
  Ork: '<path d="M60 34v76" stroke="#8f6233" stroke-width="4" stroke-linecap="round"/><path d="M59 36c-10-2-13 4-13 10s4 11 13 9zM61 36c8-2 10 4 10 10s-3 11-10 9z" fill="#b9c2c4"/><path d="M18 110V98h14v12zM36 110V98h14v12z" fill="#4a3320"/><path d="M14 74c0-10 10-14 20-14s20 4 20 14l-3 28H17z" fill="#7b5a3a"/><path d="M15 90h38l-1 7H16z" fill="#3a2a1c"/><path d="M30 89h8v9h-8z" fill="#e9b44c"/><path d="M14 72c-8 2-9 14-6 22 2 5 9 3 8-2zM52 72c8 0 12 6 11 13-1 5-8 5-9 0z" fill="#6f9a48"/><path d="M12 66c5-6 13-6 17-3l-3 9H11zM56 66c-5-6-13-6-17-3l3 9h15z" fill="#8a9396"/><path d="M12 40L1 33l5 15 9 3zM56 40l10-8-4 16-9 3z" fill="#7dac52"/><path d="M34 18c14 0 22 10 22 23 0 14-9 23-22 23s-22-9-22-23c0-13 8-23 22-23z" fill="#7dac52"/><path d="M34 16c13 0 20 8 21 18H13c1-10 8-18 21-18z" fill="#8a9396"/><path d="M31 14h6v20h-6zM12 32h44v5H12z" fill="#666f73"/><path d="M14 28L6 14c8 0 13 4 15 9zM54 28l8-14c-8 0-13 4-15 9z" fill="#f1e8d3"/><path d="M19 39l11 4M49 39l-11 4" stroke="#3f5f28" stroke-width="2.6" stroke-linecap="round"/><circle cx="26" cy="45" r="2.6" fill="#22261a"/><circle cx="42" cy="45" r="2.6" fill="#22261a"/><path d="M30 49q4-3 8 0-4 3-8 0z" fill="#5f8a3b"/><path d="M23 56q11 5 22 0" fill="none" stroke="#3f5f28" stroke-width="2.4" stroke-linecap="round"/><path d="M24 58l2-9 4 9zM44 58l-2-9-4 9z" fill="#fff8e6"/>',
};
const REIHUM = Object.keys(DEKO).slice(0, 5);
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
        const k = nummer + platz, n = Object.hasOwn(DEKO, wahl[k]) ? wahl[k] : von;
        return `<button class="deko" data-deko="${e(k)}" ${gast ? 'disabled aria-hidden="true"' : `aria-label="Deko ${n}, ändern"`} style="grid-column-start:${i}"><svg viewBox="0 0 72 110" aria-hidden="true">${DEKO[n]}</svg></button>`;
      };
      if (frei) g.at(-1).insertAdjacentHTML('afterend', (frei > 4 ? stueck(spalten - Math.floor(frei / 2), 2, REIHUM[(nr + 1) % 5]) : '') + stueck(spalten, 1, wesen || REIHUM[nr % 5]));
      nr += 2;
    }
  }
}

let dekoPlatz = '';
function dekoWaehlen(k) {
  dekoPlatz = k;
  blatt('Deko auswählen', `<div class="dekowahl">${Object.keys(DEKO).map(n => `<button data-stelle="${n}" aria-pressed="${st.deko[k] === n}"><svg viewBox="0 0 72 110" aria-hidden="true">${DEKO[n]}</svg>${n}</button>`).join('')}</div>
  <button class="knopf" data-stelle="auto">Automatisch wählen</button>`);
}

function zeichnen() {
  const st = sicht();
  let regale = L.regale(st, art, $('suche').value);
  // Bei anderen zählt nur, was wirklich da ist
  if (gast) regale = regale.map(r => ({ ...r, plaetze: r.plaetze.filter(b => !b.fehlt) })).filter(r => r.plaetze.length);
  document.querySelector('h1').textContent = gast ? `Bücher von ${gast.name}` : 'Meine Bibliothek';
  $('wessen').hidden = !fremde.length;
  $('wessen').innerHTML = [{ name: 'Mein Regal' }, ...fremde].map((f, i) => `<button data-regal="${i}" aria-pressed="${f.conf === gast?.conf}">${e(f.name)}</button>`).join('');
  $('plus').hidden = !!gast;
  zeige = [];
  const kachel = (b, neu) => { zeige.push(b); return `<button class="buch${b.fehlt ? ' fehlt' : ''}${neu ? ' neu' : ''}" data-b="${zeige.length - 1}" aria-label="${e(name(b) + (b.vol ? `, ${b.series} Band ${b.vol}` : '') + (b.fehlt ? ', fehlt' : '') + (b.fehlt || gast ? '' : b.gelesen ? ', gelesen' : ', ungelesen') + (b.an ? `, verliehen an ${b.an}` : ''))}">${deckel(b, b.gelesen && !gast)}</button>`; };
  $('regale').innerHTML = regale.map(r => {
    // Fehlen mehrere Bände einer Reihe, steht am Ende der Reihe ein leeres Buch mit der Anzahl. Tippen klappt sie auf und zu.
    // Jede Reihe beginnt auf einem eigenen Brett, Einzelbände teilen sich eins (.neu)
    let vor = null;
    const html = r.plaetze.map((b, i) => {
      const k = L.norm(b.series), n = k ? r.plaetze.filter(x => x.fehlt && L.norm(x.series) === k).length : 0, auf = offen.has(k);
      const ende = n > 1 && L.norm(r.plaetze[i + 1]?.series) !== k;
      const zeigen = !(b.fehlt && n > 1 && !auf), neu = zeigen && k !== vor;
      if (zeigen) vor = k;
      return (zeigen ? kachel(b, neu) : '') + (ende ? `<button class="buch fehlt mehr" data-mehr="${e(k)}" aria-expanded="${auf}" aria-label="${e(b.series)}: ${n} fehlende Bände ${auf ? 'zuklappen' : 'zeigen'}"><span class="deckel">${auf ? '<span>wieder<br>schließen</span>' : `<span><strong>${n}</strong>fehlen</span>`}</span></button>` : '');
    }).join('');
    const da = r.plaetze.filter(b => !b.fehlt).length, fehlt = r.plaetze.length - da;
    const stift = !gast && art === 'reihe' && r.plaetze[0].series ? `<button class="stift" data-name="${e(r.name)}" aria-label="${e(r.name)} umbenennen"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M4 20l1-5L16.5 3.5l4 4L9 19z"/></svg></button>` : '';
    return `<section data-brett="${e(r.name)}"><h2><span>${e(r.name)}${stift}</span><small>${da} da${fehlt ? `, ${fehlt} fehlen` : ''}</small></h2><div class="regal">${html}</div></section>`;
  }).join('') || (st.books.length ? '<p class="leer">Nichts gefunden.</p>' : gast ? `<p class="leer">${gast.st ? 'Hier stehen noch keine Bücher.' : gast.fehler || 'Wird geladen …'}</p>` : '<div class="leer"><h2>Dein Regal ist noch leer</h2><p>Scanne den Strichcode auf der Rückseite eines Buchs. Titel, Cover, Genre und Reihe kommen von selbst dazu.</p></div>');
  $('genreNeu').hidden = gast || art !== 'genre' || !st.books.length;
  const fehlt = gast ? 0 : L.regale(st).flatMap(r => r.plaetze).filter(b => b.fehlt).length;
  const leih = st.books.filter(b => b.an).length;
  $('zahl').innerHTML = st.books.length ? `${st.books.length} ${st.books.length === 1 ? 'Buch' : 'Bücher'}${fehlt ? `, ${fehlt} fehlen in deinen Reihen` : ''}${leih ? `, <button data-tu="leihliste">${leih} verliehen</button>` : ''}` : '';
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
async function ergaenzen(b) {
  if (b.series && b.genre && b.blurbUrl || !b.author) return b;
  try {
    const reihen = (await dnb(`tit=${cql(b.title)} and per=${cql(L.nachname(b.author))} and mat=books`, 1, 50)).buecher.filter(x => x.deutsch && x.einzeln);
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
  } catch {}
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
    if (!st.books.some(b => L.norm(b.series) === k)) return;   // inzwischen umbenannt oder entfernt
    for (const [n, v] of Object.entries(st.series[k]?.vols || {})) if (v.cover || v.schnitt) vols[n] = { ...vols[n], cover: v.cover, schnitt: v.schnitt };   // selbst gewählte Cover und Zuschnitte fehlender Bände behalten
    st.series[k] = { ...st.series[k], vols: namen.length > 1 ? { ...st.series[k]?.vols, ...vols } : vols, stand: Date.now() };
    speichern();
  } catch {}
}

// ---- Blätter ----
function blatt(titel, html) {
  stopp?.(); stopp = null; lauf++;
  $('blatt').innerHTML = `<div class="zeile"><h2>${e(titel)}</h2><button class="rund" data-tu="zu" aria-label="Schließen"><svg width="20" height="20" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M5 5l14 14M19 5L5 19"/></svg></button></div>${html}`;
  if (!$('d').open) $('d').showModal();
  $('d').scrollTop = 0;
}
$('d').addEventListener('close', () => { stopp?.(); stopp = null; lauf++; $('blatt').innerHTML = ''; });
$('d').addEventListener('click', ev => { if (ev.target === $('d')) $('d').close(); });

let jetzt = null, treffer = [], eigenesCover = '';
const klappentext = b => b.blurb ? `<p class="text">${e(b.blurb)}</p>`
  : b.blurbUrl && navigator.onLine ? `<iframe src="${e(b.blurbUrl)}" title="Klappentext" sandbox="allow-popups" referrerpolicy="no-referrer"></iframe>`
  : `<p class="leise">${b.blurbUrl ? 'Zum Laden brauchst du Internet.' : 'Kein Klappentext gefunden.' + (b.fehlt || gast ? '' : ' Unter „Bearbeiten“ kannst du ihn eintragen oder abfotografieren.')}</p>`;
const eigen = b => (b.cover || '').startsWith('data:');
const shops = b => `<details class="shops"><summary aria-label="Im Shop suchen"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.500 4H5l2.600 11h10.200L20.500 7.500H6"/><circle cx="9" cy="19.500" r="1.300"/><circle cx="16.500" cy="19.500" r="1.300"/></svg></summary><div>${['Thalia', 'Amazon', 'Hugendubel'].map(s => `<a target="_blank" rel="noopener" href="${e(L.kaufen(b, s.toLowerCase()))}">${s}</a>`).join('')}</div></details>`;
// ---- Cover: eigenes Bild und Zuschnitt ----
function coverSichern(b, felder, zeigen = true) {
  if (b.fehlt) {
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

// ---- Verleihen: an = Name, seit = JJJJ-MM-TT am Buch ----
const datum = b => b.seit ? `<br><span class="leise">seit ${b.seit.split('-').reverse().join('.')}</span>` : '';
function verleihen(b) {
  jetzt = b;
  const namen = [...new Map([...fremde.map(f => f.name), ...st.books.map(x => x.an)].filter(Boolean).map(n => [L.norm(n), n])).values()].sort((x, y) => x.localeCompare(y, 'de'));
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
  blatt(name(b), `<div class="kopf"><div class="links">${deckel(b, b.gelesen && !gast)}<button class="lupe" data-tu="gross" aria-label="Cover groß ansehen"></button>${gast ? '' : `<button class="glas bildwahl${eigen(b) ? ' eigen' : ''}" data-tu="bild">${eigen(b) ? 'Bild ändern' : 'Bild auswählen'}</button><button class="glas zuschnitt" data-tu="zuschneiden" aria-label="Cover zuschneiden"><svg viewBox="0 0 24 24" aria-hidden="true"><g transform="rotate(38 12 12)"><path fill="currentColor" d="M7.1 1.8C6 4.6 6.7 7.6 8.3 10.1L13.6 17.2 15.3 16z"/><circle cx="16.6" cy="19" r="2.7" fill="none" stroke="currentColor" stroke-width="1.6"/><g transform="matrix(-1 0 0 1 24 0)"><path fill="currentColor" d="M7.1 1.8C6 4.6 6.7 7.6 8.3 10.1L13.6 17.2 15.3 16z"/><circle cx="16.6" cy="19" r="2.7" fill="none" stroke="currentColor" stroke-width="1.6"/></g><circle cx="12" cy="12.9" r=".9" fill="#fff"/></g></svg></button>`}</div><div><p>${e(b.author)}</p>${b.series ? `<p>${e(b.series)}${b.vol ? `, Band ${b.vol}` : ''}</p>` : ''}${b.genre ? `<p>${e(b.genre)}</p>` : ''}${b.isbn ? `<p class="leise">ISBN ${b.isbn}</p>` : ''}${b.fehlt ? '<p><b>Fehlt in deinem Regal</b></p>' : gast ? '' : `<button class="textknopf gelesen" data-tu="gelesen" aria-pressed="${!!b.gelesen}">${b.gelesen ? '<span aria-hidden="true">✓</span>Gelesen' : 'Als gelesen abhaken'}</button>`}${b.an ? `<p><b>${gast && L.norm(b.an) === L.norm(localStorage.getItem(KEY + '-name')) ? 'An dich verliehen' : `Verliehen an ${e(b.an)}`}</b>${datum(b)}</p>` : ''}${gast ? `<p class="leise">${b.an ? 'Gehört' : 'Steht bei'} ${e(gast.name)}</p>` : ''}</div>${shops(b)}</div>
  ${b.fehlt ? `<button class="knopf voll" data-tu="habich">Habe ich schon</button>${st.books.length ? '<button class="knopf" data-tu="einsetzen">Buch aus dem Regal einsetzen</button>' : ''}` : ''}
  <h3>Klappentext</h3>${klappentext(b)}
  ${b.fehlt || gast ? '' : `<div class="tun">${b.an ? '<button class="knopf voll" data-tu="zurueck">Ist wieder da</button>' : '<button class="knopf" data-tu="verleihen">Verleihen</button>'}<button class="knopf" data-tu="bearbeiten">Bearbeiten</button><button class="knopf" data-tu="zuordnen">${b.series ? 'Reihe ändern' : 'Reihe zuordnen'}</button>${b.series ? '<button class="knopf" data-tu="umbenennen">Reihe umbenennen</button>' : ''}<button class="knopf" data-tu="genre">Genre ändern</button><button class="knopf weg" data-tu="loeschen">Entfernen</button></div>`}`);
}

function hinzu(text = '', meldung = '') {
  eigenesCover = '';
  blatt('Buch hinzufügen', `<button class="knopf voll" data-tu="scan">Strichcode scannen</button>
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
      const b = await nachIsbn(isbn);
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

const genreListe = () => [...new Set([...st.books.map(x => x.genre), 'Biografie', 'Comic & Manga', 'Fantasy', 'Historischer Roman', 'Horror', 'Jugendbuch', 'Kinderbuch', 'Kochen', 'Krimi', 'Liebesroman', 'Ratgeber', 'Reise', 'Roman', 'Sachbuch', 'Science-Fiction', 'Thriller'])].filter(Boolean).sort((x, y) => x.localeCompare(y, 'de'));
// Ein Buch (samt Reihe) in ein vorhandenes oder neues Genre stellen
function genreAendern(b) {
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
  const schon = !b.id && st.books.find(x => x.isbn && x.isbn === b.isbn), genres = genreListe();
  const reihe = st.books.find(x => b.series && L.norm(x.series) === L.norm(b.series)), i = st.series[L.norm(b.series)] || {};
  const feld = (n, t, w, mehr = '') => `<label>${t}<input name="${n}" value="${e(w || '')}" ${mehr}></label>`;
  blatt(b.id ? 'Buch bearbeiten' : b.title ? 'Buch gefunden' : 'Neues Buch', `<form data-form="buch">
  ${schon ? '<p><b>Dieses Buch steht schon in deinem Regal.</b></p>' : ''}
  ${b.title ? `<div class="kopf">${deckel(b)}<div><p><b>${e(b.title)}</b></p><p>${e(b.author)}</p></div></div>` : ''}
  <button class="knopf voll">${b.id ? 'Speichern' : 'Ins Regal stellen'}</button>
  ${feld('title', 'Titel', b.title, 'required')}${feld('author', 'Autor', b.author)}
  ${feld('genre', 'Genre', reihe?.genre || b.genre, 'list="genres"')}<datalist id="genres">${genres.map(g => `<option value="${e(g)}">`).join('')}</datalist>
  ${feld('series', 'Reihe', reihe?.series || b.series)}
  <div class="zwei">${feld('vol', 'Band', b.vol, 'inputmode="decimal"')}${feld('total', 'Bände insgesamt', i.total, 'inputmode="numeric" placeholder="automatisch"')}</div>
  ${feld('isbn', 'ISBN', b.isbn, 'inputmode="numeric"')}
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

function sichern(b) {
  if (st.books.some(x => x.id === b.id)) st.books = st.books.map(x => x.id === b.id ? b : x);
  else st.books.push(b = { ...b, id: b.id || Date.now().toString(36) + Math.random().toString(36).slice(2, 6) });
  // Eine Reihe steht immer zusammen: gleiches Genre für alle Bände
  if (b.series) for (const x of st.books) if (L.norm(x.series) === L.norm(b.series)) { x.genre = b.genre; x.series = b.series; }
  speichern();
  if (b.series && !st.series[L.norm(b.series)]?.stand) reiheLaden(b.series, b.author);
  navigator.storage?.persist?.();
}
const rein = ({ id, isbn, title, author, genre, series, vol, blurb, blurbUrl, cover, foto, schnitt, gelesen, an, seit }) => ({ id, isbn, title, author, genre, series, vol, blurb: blurb || '', blurbUrl: blurbUrl || '', cover: cover || '', foto: foto || '', ...(schnitt ? { schnitt } : {}), ...(gelesen ? { gelesen } : {}), ...(an ? { an, seit } : {}) });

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
    const neu = L.ausFlach(f), flach = L.flach(neu), namen = Object.keys(flach);
    if (namen.length !== Object.keys(gemerkt).length || namen.some(k => flach[k] !== gemerkt[k])) { st = { ...neu, stand: st.stand }; gemerkt = flach; merken(); zeichnen(); }
    senden();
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
function aufnehmen(name, c) {
  if (c === conf) { adresszeile(); return melden('Das ist dein eigenes Regal.'); }
  const f = { name: name.trim().slice(0, 30) || 'Anderes Regal', conf: c }, i = fremde.findIndex(x => x.conf === c);
  if (i < 0) fremde.push(f); else fremde[i] = f;
  fremdeMerken(); adresszeile(); regalZeigen(f);
  blatt(`Regal von ${f.name}`, `<p>Oben kannst du jetzt jederzeit zwischen „Mein Regal“ und „${e(f.name)}“ wechseln. Die Bücher bleiben getrennt.</p><p>Soll ${e(f.name)} auch deine Bücher sehen? Dann schicke deinen Link zurück.</p>
  <button class="knopf voll" data-tu="teilen">Mein Regal zeigen</button><button class="knopf" data-tu="zu">Später</button>`);
}
// Nimmt beide Arten von Links: "ansehen~Name~Regal" und "Regal" (gemeinsam führen)
async function linkOeffnen(text) {
  const t = text.trim().split('#').pop(), m = t.match(/^ansehen~([^~]*)~(.+)$/);
  if (m && CONF.test(m[2])) { let n = ''; try { n = decodeURIComponent(m[1]); } catch {} aufnehmen(n, m[2]); return true; }
  if (!CONF.test(t)) return false;
  if ($('d').open) $('d').close();
  await beitreten(t);
  return true;
}
// Der Schlüssel bleibt in der Adresse: iOS übernimmt ihn so in das Symbol auf dem Home-Bildschirm
const adresszeile = () => history.replaceState(null, '', location.pathname + (conf && '#' + conf));
function koppeln(c) {
  conf = c; ungesendet.clear();
  if (c) localStorage.setItem(KEY + '-teilen', c); else localStorage.removeItem(KEY + '-teilen');
  merken(); adresszeile();
  if (c) hoeren(); else { quelle?.close(); quelle = null; }
}
async function verbinden(text) {
  const host = text.toLowerCase().match(/[a-z0-9-]+(\.[a-z0-9-]+)*\.(firebaseio\.com|firebasedatabase\.app)/)?.[0];
  if (!host) return sag('Das ist keine Datenbank-Adresse. Sie endet auf firebasedatabase.app oder firebaseio.com.');
  const c = host + '~' + btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24)))).replace(/\+/g, '-').replace(/\//g, '_'), da = L.flach(st), n = lauf;
  sag('Verbinde …');
  try { await schreiben(c, da); } catch { return sag('Keine Verbindung. Prüfe die Adresse, die Regeln der Datenbank und dein Internet.'); }
  if (n !== lauf) return;
  koppeln(c); gemerkt = da; speichern(); teilen('Verbunden. Jetzt kannst du den Link schicken.');
}
async function beitreten(c) {
  if (!CONF.test(c) || c === conf) return;
  if ((conf || st.books.length) && !confirm(conf ? 'Zu diesem anderen gemeinsamen Regal wechseln?' : `Dem gemeinsamen Regal beitreten? Deine ${st.books.length} Bücher kommen mit dazu.`)) return adresszeile();
  try {
    await senden();
    if (ungesendet.size) throw Error('Ungesendete Änderungen');
    const r = await fetch(adresse(c)), daten = await r.json(), f = {};
    if (!r.ok || !daten) throw Error('Kein Regal');
    L.einspielen(f, '/', daten);
    const da = L.ausFlach(f), neu = conf ? da : L.dazu(da, st), flach = L.flach(neu), plus = Object.entries(flach).filter(([k]) => !(k in f));
    if (plus.length) await schreiben(c, Object.fromEntries(plus));
    st = { ...neu, stand: 2 }; gemerkt = flach;
    koppeln(c); zeichnen(); melden('Ihr nutzt jetzt dasselbe Regal.');
  } catch { alert('Beitreten hat nicht geklappt. Prüfe dein Internet und öffne den Link noch einmal.'); }
}
const REGELN = `{
  "rules": {
    "lists": {
      "$id": {
        ".read": "$id.length >= 20",
        ".write": "$id.length >= 20"
      }
    }
  }
}`;
async function verschicken(title, anhang) {
  const url = location.origin + location.pathname + anhang;
  try { if (navigator.share) await navigator.share({ title, url }); else { await navigator.clipboard.writeText(url); sag('Link kopiert.'); } }
  catch (err) { if (err.name !== 'AbortError') sag(url); }
  $('meldung')?.scrollIntoView({ block: 'nearest' });
}
function teilen(meldung = '') {
  // Die Datenbank eines Regals vorschlagen, das man ansieht: Beide können dieselbe benutzen
  const bekannt = (fremde[0]?.conf || '').match(/[a-z0-9.-]+(?=~)/)?.[0];
  blatt('Teilen', (conf ? `<h3>Mein Regal zeigen</h3><p>Zum Beispiel für Nachbarn: Sie können zwischen deinem und ihrem Regal wechseln. Die Bücher bleiben getrennt, ändern können sie in der App nichts.</p>
  <form data-form="zeigen"><label>Dein Name, wie er dort erscheint<input name="name" value="${e(localStorage.getItem(KEY + '-name') || '')}" required maxlength="30" autocomplete="given-name"></label><button class="knopf voll">Link zum Ansehen teilen</button></form>
  <p id="meldung" role="status">${e(meldung || (ungesendet.size ? 'Einige Änderungen sind noch nicht übertragen. Das passiert, sobald du Internet hast.' : ''))}</p>
  <h3>Regal gemeinsam führen</h3><p>Zum Beispiel in der Familie: Alle mit dem Link sehen dasselbe Regal und können Bücher hinzufügen, ändern und entfernen. Schicke ihn nur Leuten, denen du vertraust.</p>
  <button class="knopf" data-tu="link">Link zum gemeinsamen Regal teilen</button>
  <button class="knopf weg" data-tu="loesen">Verbindung auf diesem Gerät lösen</button>`
  : `<h3>Mein Regal teilen</h3><p>Verbinde es einmal, dann kannst du es anderen zeigen oder gemeinsam führen. Dein Regal liegt dann mit allen Büchern und eigenen Fotos in deiner Firebase-Datenbank.</p>
  <form data-form="teilen"><label>Adresse der Datenbank<input name="adresse" value="${e(bekannt ? 'https://' + bekannt : '')}" required inputmode="url" autocapitalize="off" autocomplete="off" spellcheck="false" placeholder="https://….firebasedatabase.app"></label>
  <p id="meldung" role="status"></p><button class="knopf voll">Verbinden</button></form>
  <details><summary>Ich habe noch keine Datenbank</summary><ol>
  <li><a href="https://console.firebase.google.com" target="_blank" rel="noopener">Firebase öffnen</a>, mit Google anmelden und ein Projekt erstellen. Google Analytics ausschalten.</li>
  <li>Im Menü „Realtime Database“ wählen (nicht „Firestore“), dann „Datenbank erstellen“. Standort Belgien, „Gesperrter Modus“.</li>
  <li>Oben auf „Regeln“ tippen, alles löschen, diesen Code einfügen und veröffentlichen:<pre>${REGELN}</pre><button type="button" class="knopf" data-tu="regeln">Code kopieren</button></li>
  <li>Oben auf „Daten“ tippen, die Adresse kopieren und hier eintragen.</li></ol></details>`) + `
  <h3>Regale von anderen</h3>${fremde.map((f, i) => `<div class="zeile fremd"><span>${e(f.name)}</span><button class="knopf weg" data-fremdweg="${i}">Entfernen</button></div>`).join('')}
  <form data-form="fremd"><label>Link von jemandem einfügen<input name="link" required autocapitalize="off" autocomplete="off" spellcheck="false"></label><button class="knopf">Hinzufügen</button></form>
  <h3>Nur die App</h3><p>Die andere Person bekommt die App mit eigenem, leerem Regal. Deine Bücher sieht sie nicht.</p><button class="knopf" data-tu="app">Link zur App teilen</button>`);
}

// ---- Kamera und Foto ----
const nachladen = src => new Promise((ok, nein) => { if (document.querySelector(`script[src="${src}"]`)?.fertig) return ok(); const s = document.createElement('script'); s.src = src; s.onload = () => { s.fertig = true; ok(); }; s.onerror = () => { s.remove(); nein(Error(src)); }; document.head.append(s); });
async function leser() {
  await nachladen('lib/zxing.min.js');
  return new ZXing.BrowserMultiFormatReader(new Map([[ZXing.DecodeHintType.POSSIBLE_FORMATS, [ZXing.BarcodeFormat.EAN_13]], [ZXing.DecodeHintType.TRY_HARDER, true]]), 120);
}
async function scannen() {
  blatt('Strichcode scannen', '<video id="kamera" playsinline muted></video><p id="meldung" role="status">Halte den Strichcode auf der Rückseite vor die Kamera.</p><button class="knopf" data-tu="hinzu">ISBN eintippen</button>');
  const n = lauf;
  try {
    const l = await leser();
    if (n !== lauf) return;
    stopp = () => l.reset();
    await l.decodeFromConstraints({ video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } } }, $('kamera'), r => {
      if (!r || n !== lauf) return;
      const isbn = L.isbn(r.getText());
      if (!isbn) return sag('Das ist kein Buch-Strichcode. Er beginnt mit 978 oder 979.');
      navigator.vibrate?.(60);
      hinzu(isbn); suchen(isbn);
    });
    if (n !== lauf) l.reset();
  } catch (err) {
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
  scan: scannen,
  foto: () => fotoWaehlen(fotoErkennen),
  leer: () => formular({ title: '', author: '', genre: '', series: '', vol: 0, isbn: L.isbn($('frage').value), blurb: '' }),
  bearbeiten: () => formular(jetzt),
  genre: () => genreAendern(jetzt),
  genreNeu,
  gelesen() {   // ohne Angabe gilt ein Buch als ungelesen
    const da = st.books.find(x => x.id === jetzt.id);
    if (!da) { $('d').close(); return melden('Dieses Buch steht nicht mehr im Regal.'); }
    const { gelesen, ...b } = da, neu = gelesen ? b : { ...b, gelesen: true };
    sichern(neu); detail(neu);
    document.querySelector('.gelesen').focus();
  },
  verleihen: () => verleihen(jetzt),
  zurueck: () => leihen(jetzt.id, ''),
  leihliste: leihListe,
  zuordnen: () => zuordnen(jetzt),
  umbenennen: () => umbenennen(jetzt.series),
  einsetzen: () => einsetzen(jetzt),
  ausReihe() { sichern({ ...jetzt, series: '', vol: 0 }); $('d').close(); melden('Das Buch steht jetzt einzeln.'); },
  habich() {
    const b = jetzt, r = st.books.find(x => L.norm(x.series) === L.norm(b.series));
    sichern(rein({ ...b, title: b.title || `${b.series} ${b.vol}`, genre: r?.genre || '', series: r?.series || b.series }));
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
  link: () => verschicken('Unser Bücherregal', '#' + conf),
  app: () => verschicken('Bücherregal', ''),
  async regeln() { try { await navigator.clipboard.writeText(REGELN); melden('Code kopiert.'); } catch { getSelection().selectAllChildren(document.querySelector('#blatt pre')); } },
  loesen() {
    if (!confirm('Verbindung auf diesem Gerät lösen? Eine Kopie des Regals bleibt hier.')) return;
    koppeln(''); $('d').close(); melden('Verbindung gelöst.');
  },
  async reihen() {
    $('d').close(); melden('Reihen werden aktualisiert …');
    for (const [, b] of new Map(st.books.filter(b => b.series).map(b => [L.norm(b.series), b]))) await reiheLaden(b.series, b.author);
    melden('Reihen sind aktuell.');
  },
};
document.addEventListener('click', ev => {
  if (!ev.target.closest('.shops summary')) document.querySelector('.shops[open]')?.removeAttribute('open');
  const b = ev.target.closest('button'); if (!b) return;
  const d = b.dataset;
  if (d.tu) TU[d.tu]();
  else if (d.b) detail(zeige[d.b]);
  else if (d.band) document.querySelector('[name=vol]').value = d.band;
  else if (d.deko) dekoWaehlen(d.deko);
  else if (d.stelle) { if (d.stelle === 'auto') delete st.deko[dekoPlatz]; else st.deko[dekoPlatz] = d.stelle; speichern(); $('d').close(); }
  else if (d.an) leihen(jetzt.id, d.an);
  else if (d.leih) detail(sicht().books.find(b => b.id === d.leih));
  else if (d.regal) regalZeigen(fremde[d.regal - 1]);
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
  if (ev.target.dataset.form === 'leih') {
    const an = new FormData(ev.target).get('an').trim();
    return an ? leihen(jetzt.id, an) : sag('Gib einen Namen ein.');
  }
  if (ev.target.dataset.form === 'zeigen') {
    const name = new FormData(ev.target).get('name').trim();
    if (!name) return sag('Gib deinen Namen ein.');
    localStorage.setItem(KEY + '-name', name);
    return verschicken(`Bücher von ${name}`, `#ansehen~${encodeURIComponent(name).replace(/~/g, '')}~${conf}`);
  }
  if (ev.target.dataset.form === 'fremd') {
    const feld = ev.target.elements.link;
    return linkOeffnen(feld.value).then(ok => {
      if (ok) return;
      feld.setCustomValidity('Das ist kein Link zu einem Regal. Kopiere den ganzen Link aus der Nachricht.'); feld.reportValidity();
      feld.oninput = () => feld.setCustomValidity('');
    });
  }
  if (ev.target.dataset.form === 'teilen') return verbinden(new FormData(ev.target).get('adresse'));
  if (ev.target.dataset.form === 'suche') { document.activeElement?.blur(); return suchen($('frage').value); }
  const f = Object.fromEntries(new FormData(ev.target)), isbn = L.isbn(f.isbn);
  if (f.isbn.trim() && !isbn) return sag('Diese ISBN stimmt nicht. Prüfe die Ziffern oder lass das Feld leer.');
  const neu = !jetzt.id, k = L.norm(f.series);
  const b = { ...rein(jetzt), cover: ev.target.dataset.cover || jetzt.cover || '', title: f.title.trim(), author: f.author.trim(), genre: f.genre.trim(), series: f.series.trim(), vol: L.band(f.vol), isbn, blurb: f.blurb.trim() };
  if (k) st.series[k] = { ...st.series[k], total: Math.min(300, parseInt(f.total) || 0) };
  sichern(b);
  if (neu) hinzu('', `„${b.title}“ steht im Regal. Gleich das nächste?`); else $('d').close();
});
$('plus').onclick = () => hinzu();
// ---- Über die App: Titel und Text. Beim Ändern von Knöpfen und Abläufen hier mitziehen. ----
const UEBER = [
  ['Was die App macht', `<p>Dein Bücherregal von zu Hause, immer dabei. Du siehst, was du hast, welche Bände einer Reihe fehlen, was du gelesen und was du verliehen hast.</p>
  <p>Deine Bücher bleiben auf deinem Gerät, solange du das Regal nicht teilst. Titel, Cover und Klappentexte kommen aus dem Internet.</p>`],
  ['Auf den Home-Bildschirm', `<p><b>iPhone</b></p><ol><li>Diese Seite in <b>Safari</b> öffnen.</li><li>Auf das Teilen-Symbol tippen, manchmal steckt es hinter ⋯.</li><li>„Zum Home-Bildschirm“, dann „Hinzufügen“.</li></ol>
  <p><b>Android</b></p><ol><li>Diese Seite in <b>Chrome</b> öffnen.</li><li>Oben rechts auf ⋮ tippen.</li><li>„Zum Startbildschirm hinzufügen“ oder „App installieren“.</li></ol>
  <p><b>Wichtig beim iPhone:</b> Safari und das Symbol speichern getrennt. Lege das Symbol am besten an, bevor du Bücher einträgst. Hast du schon welche in Safari, nimm sie über „Sicherung speichern“ und „Sicherung laden“ mit.</p>
  <p>Lösche das Symbol nicht ohne Sicherung, sonst können deine Bücher weg sein.</p>`],
  ['Bücher hinzufügen', `<p>Tippe auf „Buch hinzufügen“. Es gibt vier Wege:</p><ul><li>Strichcode auf der Rückseite scannen</li><li>Cover oder Rückseite fotografieren</li><li>ISBN oder Titel eintippen</li><li>von Hand eintragen</li></ul>
  <p>Genre, Reihe und Band füllt die App aus, soweit sie bekannt sind. Prüfe sie kurz, bevor du das Buch ins Regal stellst.</p>`],
  ['Bücher bearbeiten', `<p>Tippe ein Buch im Regal an:</p><ul><li><b>Als gelesen abhaken:</b> Das Cover bekommt eine grüne Ecke. Neue Bücher gelten als ungelesen.</li><li><b>Bearbeiten:</b> Titel, Autor, Band oder Klappentext ändern.</li><li><b>Verleihen:</b> merkt sich, wer das Buch hat und seit wann. „Ist wieder da“ beendet das.</li><li><b>Einkaufswagen:</b> sucht das Buch bei Thalia, Amazon oder Hugendubel.</li><li><b>Entfernen:</b> nimmt es aus dem Regal.</li></ul>`],
  ['Cover ändern und zuschneiden', `<ul><li><b>Groß ansehen:</b> Buch öffnen und auf das Cover tippen. Daneben tippen schließt es.</li><li><b>Zuschneiden:</b> Schere auf dem Cover antippen, dann Ecken und Kanten auf den Rand ziehen, auch schräg. „Ganzes Bild zeigen“ nimmt den Zuschnitt zurück.</li><li><b>Bild auswählen:</b> erscheint unter dem Buch, wenn kein Cover gefunden wurde.</li></ul>`],
  ['Genres', `<p>Oben stellst du mit „Genre“ und „Reihe“ um, wonach das Regal sortiert ist.</p><ul><li><b>Neues Genre:</b> in der Ansicht „Genre“ ganz unten auf „Genre hinzufügen“ tippen, Namen eingeben und die Bücher ankreuzen, die hineingehören.</li><li><b>Einzelnes Buch umstellen:</b> Buch antippen, dann „Genre ändern“.</li><li>Eine Reihe steht immer zusammen. Änderst du das Genre eines Bandes, wandert die ganze Reihe mit.</li><li>Steht kein Buch mehr in einem Genre, verschwindet es aus dem Regal.</li></ul>`],
  ['Reihen und fehlende Bände', `<p>Jede Reihe hat ein eigenes Brett. Blasse Bücher fehlen dir noch. Fehlen mehrere, sind sie zusammengefasst, Antippen klappt sie auf.</p><ul><li><b>Fehlenden Band füllen:</b> antippen, dann „Habe ich schon“ oder „Buch aus dem Regal einsetzen“.</li><li><b>Buch zuordnen:</b> Buch antippen, dann „Reihe zuordnen“ oder „Reihe ändern“. Dort legst du auch neue Reihen an oder nimmst das Buch wieder heraus.</li><li><b>Umbenennen:</b> Buch antippen, dann „Reihe umbenennen“. Gibt es den Namen schon, kannst du beide Reihen zusammenlegen.</li><li><b>Anzahl der Bände stimmt nicht:</b> Buch antippen, „Bearbeiten“, dann „Bände insgesamt“ eintragen.</li><li><b>Neue Bände:</b> Menü ⋮, dann „Nach neuen Bänden suchen“.</li></ul>`],
  ['Deko', `<p>Auf freien Plätzen stehen Pflanzen, Lampen und mehr. Tippe die Deko an, um sie auszutauschen.</p>`],
  ['Teilen und sichern', `<p>Unter Menü ⋮, dann „Teilen“ kannst du anderen dein Regal zeigen, ein Regal gemeinsam führen oder nur die App weitergeben.</p>
  <p>„Sicherung speichern“ legt dein Regal als Datei ab. „Sicherung laden“ holt es zurück und ersetzt dabei das aktuelle Regal.</p>`],
];
$('menue').onclick = () => blatt('Einstellungen', `<p class="leise">${conf ? 'Dieses Regal ist geteilt.' : 'Deine Bücher liegen nur auf diesem Gerät.'} Sichere das Regal ab und zu als Datei.</p>
  <button class="knopf voll" data-tu="teilen">Teilen</button>  <button class="knopf" data-tu="sicherung">Sicherung speichern</button><button class="knopf" data-tu="laden">Sicherung laden</button><button class="knopf" data-tu="reihen">Nach neuen Bänden suchen</button><button class="knopf" data-tu="ueber">Über die App</button>
  <p class="leise">Buchdaten, Cover und Klappentexte: Deutsche Nationalbibliothek, Google Books, Open Library. Fotos werden auf deinem Gerät ausgewertet.</p>`);
$('suche').oninput = zeichnen;
zeichnen();
// Einmalig: früher falsch getrennte Reihen zusammenführen. Spätere Änderungen von Hand bleiben unangetastet.
if (!st.stand) {
  st.stand = 2;
  const neu = L.aufraeumen(st);
  speichern();
  (async () => { for (const k of neu) { const b = st.books.find(x => L.norm(x.series) === k); if (b) await reiheLaden(b.series, b.author); } })();
}
linkOeffnen(location.hash).then(() => { if (conf && !quelle) { if (!location.hash) adresszeile(); hoeren(); } });
addEventListener('hashchange', () => location.reload());   // Link geöffnet, während die App schon läuft
addEventListener('resize', () => { deko(); document.querySelectorAll('img.schnitt').forEach(schneiden); });
addEventListener('online', senden);
document.addEventListener('visibilitychange', () => { if (conf && !document.hidden) { if (quelle?.readyState === 2) hoeren(); senden(); } if (gastQuelle?.readyState === 2 && !document.hidden) regalZeigen(gast); });
if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});
