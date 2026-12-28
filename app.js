const $ = id => document.getElementById(id), e = L.esc;
const KEY = 'buecherregal';
let st = { books: [], series: {} };
try { st = { ...st, ...JSON.parse(localStorage.getItem(KEY)) }; } catch {}
let art = localStorage.getItem(KEY + '-art') || 'genre', zeige = [], offen = new Set(), stopp = null, lauf = 0;

function speichern() {
  try { localStorage.setItem(KEY, JSON.stringify(st)); } catch { melden('Speicher voll: Änderung nicht gesichert.'); }
  zeichnen();
}
let toastZeit;
function melden(t) { $('toast').textContent = t; $('toast').hidden = false; clearTimeout(toastZeit); toastZeit = setTimeout(() => $('toast').hidden = true, 3500); }

// ---- Regal ----
const FARBEN = ['#7a2f2a', '#2f4f73', '#7b5a1e', '#4d3a63', '#34603f', '#8a4a2b', '#285e66', '#6b2f4f'];
const farbe = b => FARBEN[[...L.norm(b.series || b.title)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % FARBEN.length];
const name = b => b.title || `Band ${b.vol}`;
// Findet sich kein Cover, bleibt der gestaltete Einband mit Titel sichtbar
const gut = new Map();   // Quellenliste -> gefundene Adresse, damit beim Neuzeichnen nichts flackert
const bild = b => { const q = L.cover(b, st.series[L.norm(b.series)]), k = q.join(' '); return !q.length || gut.get(k) === '' ? '' : `<img src="${e(gut.get(k) || q[0])}" data-q="${e(k)}" data-i="0" alt="" loading="lazy"${gut.has(k) ? ' class="da"' : ''}>`; };
function naechstes(img) {
  const q = img.dataset.q.split(' '), i = ++img.dataset.i;
  if (q[i]) img.src = q[i]; else { if (navigator.onLine) gut.set(img.dataset.q, ''); img.remove(); }
}
document.addEventListener('error', ev => { if (ev.target.dataset?.q) naechstes(ev.target); }, true);
document.addEventListener('load', ev => {
  const m = ev.target; if (!m.dataset?.q) return;
  if (m.src.includes('books.google') && m.naturalWidth === 128 && [170, 184].includes(m.naturalHeight)) return naechstes(m);   // Googles zwei Platzhalterbilder
  gut.set(m.dataset.q, m.src); m.classList.add('da');
}, true);
const deckel = b => `<span class="deckel" style="--c:${farbe(b)}"><b lang="de">${e(name(b))}</b>${bild(b)}${b.vol ? `<span class="nr">${b.vol}</span>` : ''}</span>`;

function zeichnen() {
  const regale = L.regale(st, art, $('suche').value);
  zeige = [];
  const kachel = b => { zeige.push(b); return `<button class="buch${b.fehlt ? ' fehlt' : ''}" data-b="${zeige.length - 1}" aria-label="${e(name(b) + (b.vol ? `, ${b.series} Band ${b.vol}` : '') + (b.fehlt ? ', fehlt' : ''))}">${deckel(b)}</button>`; };
  $('regale').innerHTML = regale.map(r => {
    // Fehlen mehrere Bände einer Reihe, steht am Ende der Reihe ein leeres Buch mit der Anzahl. Tippen klappt sie auf und zu.
    const html = r.plaetze.map((b, i) => {
      const k = L.norm(b.series), n = k ? r.plaetze.filter(x => x.fehlt && L.norm(x.series) === k).length : 0, auf = offen.has(k);
      const ende = n > 1 && L.norm(r.plaetze[i + 1]?.series) !== k;
      return (b.fehlt && n > 1 && !auf ? '' : kachel(b)) + (ende ? `<button class="buch fehlt mehr" data-mehr="${e(k)}" aria-expanded="${auf}" aria-label="${e(b.series)}: ${n} fehlende Bände ${auf ? 'zuklappen' : 'zeigen'}"><span class="deckel">${auf ? '<span>wieder<br>schließen</span>' : `<span><strong>${n}</strong>fehlen</span>`}</span></button>` : '');
    }).join('');
    const da = r.plaetze.filter(b => !b.fehlt).length, fehlt = r.plaetze.length - da;
    const stift = art === 'reihe' && r.plaetze[0].series ? `<button class="stift" data-name="${e(r.name)}" aria-label="${e(r.name)} umbenennen"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M4 20l1-5L16.5 3.5l4 4L9 19z"/></svg></button>` : '';
    return `<section><h2><span>${e(r.name)}${stift}</span><small>${da} da${fehlt ? `, ${fehlt} fehlen` : ''}</small></h2><div class="regal">${html}</div></section>`;
  }).join('') || (st.books.length ? '<p class="leer">Nichts gefunden.</p>' : '<div class="leer"><h2>Dein Regal ist noch leer</h2><p>Scanne den Strichcode auf der Rückseite eines Buchs. Titel, Cover, Genre und Reihe kommen von selbst dazu.</p></div>');
  const fehlt = L.regale(st).flatMap(r => r.plaetze).filter(b => b.fehlt).length;
  $('zahl').textContent = st.books.length ? `${st.books.length} ${st.books.length === 1 ? 'Buch' : 'Bücher'}${fehlt ? `, ${fehlt} fehlen in deinen Reihen` : ''}` : '';
  document.querySelectorAll('[data-art]').forEach(b => b.setAttribute('aria-pressed', b.dataset.art === art));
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
  : `<p class="leise">${b.blurbUrl ? 'Zum Laden brauchst du Internet.' : 'Kein Klappentext gefunden.' + (b.fehlt ? '' : ' Unter „Bearbeiten“ kannst du ihn eintragen oder abfotografieren.')}</p>`;
function detail(b) {
  jetzt = b;
  blatt(name(b), `<div class="kopf">${deckel(b)}<div><p>${e(b.author)}</p>${b.series ? `<p>${e(b.series)}${b.vol ? `, Band ${b.vol}` : ''}</p>` : ''}${b.genre ? `<p>${e(b.genre)}</p>` : ''}${b.isbn ? `<p class="leise">ISBN ${b.isbn}</p>` : ''}${b.fehlt ? '<p><b>Fehlt in deinem Regal</b></p>' : ''}</div></div>
  ${b.fehlt ? `<a class="knopf voll" target="_blank" rel="noopener" href="${e(L.kaufen(b))}">Bei Thalia ansehen</a><a class="knopf" target="_blank" rel="noopener" href="${e(L.kaufen(b, 'amazon'))}">Bei Amazon ansehen</a><button class="knopf" data-tu="habich">Habe ich schon</button>${st.books.length ? '<button class="knopf" data-tu="einsetzen">Buch aus dem Regal einsetzen</button>' : ''}` : ''}
  <h3>Klappentext</h3>${klappentext(b)}
  ${b.fehlt ? '' : `<button class="knopf" data-tu="zuordnen">${b.series ? 'Reihe oder Band ändern' : 'Zu einer Reihe hinzufügen'}</button>${b.series ? '<button class="knopf" data-tu="umbenennen">Reihe umbenennen</button>' : ''}`}
  ${b.fehlt ? '' : '<div class="zwei"><button class="knopf" data-tu="bearbeiten">Bearbeiten</button><button class="knopf weg" data-tu="loeschen">Entfernen</button></div>'}`);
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

function formular(b) {
  b = { ...b, series: L.regalname(st, b.series || '') };
  jetzt = b;
  const schon = !b.id && st.books.find(x => x.isbn && x.isbn === b.isbn), genres = [...new Set([...st.books.map(x => x.genre), 'Biografie', 'Comic & Manga', 'Fantasy', 'Historischer Roman', 'Horror', 'Jugendbuch', 'Kinderbuch', 'Kochen', 'Krimi', 'Liebesroman', 'Ratgeber', 'Reise', 'Roman', 'Sachbuch', 'Science-Fiction', 'Thriller'])].filter(Boolean).sort((x, y) => x.localeCompare(y, 'de'));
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
  if (b.id) st.books = st.books.map(x => x.id === b.id ? b : x);
  else st.books.push(b = { ...b, id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6) });
  // Eine Reihe steht immer zusammen: gleiches Genre für alle Bände
  if (b.series) for (const x of st.books) if (L.norm(x.series) === L.norm(b.series)) { x.genre = b.genre; x.series = b.series; }
  speichern();
  if (b.series && !st.series[L.norm(b.series)]?.stand) reiheLaden(b.series, b.author);
  navigator.storage?.persist?.();
}
const rein = ({ id, isbn, title, author, genre, series, vol, blurb, blurbUrl, cover, foto }) => ({ id, isbn, title, author, genre, series, vol, blurb: blurb || '', blurbUrl: blurbUrl || '', cover: cover || '', foto: foto || '' });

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
  coverfoto: () => fotoWaehlen(async f => {
    try { document.querySelector('[data-form=buch]').dataset.cover = (await skaliert(f, 260)).toDataURL('image/jpeg', .75); sag('Cover übernommen. Speichere jetzt das Buch.'); }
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
        if (st.books.length && !confirm(`Dein Regal mit ${st.books.length} Büchern durch die Sicherung mit ${neu.books.length} Büchern ersetzen?`)) return;
        st = neu; speichern(); $('d').close(); melden('Sicherung geladen.');
      } catch { melden('Diese Datei ist keine Bücherregal-Sicherung.'); }
    });
  },
  async reihen() {
    $('d').close(); melden('Reihen werden aktualisiert …');
    for (const [, b] of new Map(st.books.filter(b => b.series).map(b => [L.norm(b.series), b]))) await reiheLaden(b.series, b.author);
    melden('Reihen sind aktuell.');
  },
};
document.addEventListener('click', ev => {
  const b = ev.target.closest('button'); if (!b) return;
  const d = b.dataset;
  if (d.tu) TU[d.tu]();
  else if (d.b) detail(zeige[d.b]);
  else if (d.band) document.querySelector('[name=vol]').value = d.band;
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
$('menue').onclick = () => blatt('Einstellungen', `<p class="leise">Deine Bücher liegen nur auf diesem Gerät. Sichere sie ab und zu als Datei.</p>
  <button class="knopf" data-tu="sicherung">Sicherung speichern</button><button class="knopf" data-tu="laden">Sicherung laden</button><button class="knopf" data-tu="reihen">Nach neuen Bänden suchen</button>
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
if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});
