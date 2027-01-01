// Reine Funktionen ohne Browser, geprüft in test.js
const L = {
  esc: s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';'),

  // Gibt eine gültige ISBN-13 zurück oder ''. Nimmt auch ISBN-10 und Schreibweisen mit Strichen.
  isbn(s) {
    s = String(s ?? '').toUpperCase().replace(/[^0-9X]/g, '');
    const ende = z => (10 - [...z].reduce((a, c, i) => a + c * (i % 2 ? 3 : 1), 0) % 10) % 10;
    if (/^\d{9}[\dX]$/.test(s)) {
      if ([...s].reduce((a, c, i) => a + (c === 'X' ? 10 : +c) * (10 - i), 0) % 11) return '';
      s = '978' + s.slice(0, 9);
      return s + ende(s);
    }
    return /^97[89]\d{10}$/.test(s) && ende(s.slice(0, 12)) === +s[12] ? s : '';
  },

  // "Bd. 3", "Band 12", "3" -> 3
  band(s) { const m = String(s ?? '').match(/\d+(?:[.,]5)?/); const n = m ? +m[0].replace(',', '.') : 0; return n > 0 && n <= 300 ? n : 0; },

  norm: s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, ' ').trim(),

  nachname: a => { a = String(a ?? '').split(/[;&]/)[0].trim(); return a.includes(',') ? a.split(',')[0] : a.split(' ').pop(); },

  // Gleicht gespeicherte Bücher ab: "Reihe / Autor" wird "Reihe", ein Buch mit dem Namen der Reihe wird Band 1. Gibt geänderte Reihen zurück.
  aufraeumen(st) {
    const neu = new Set();
    for (const b of st.books) { const r = L.reihe(b.series || ''); if (r !== (b.series || '')) { b.series = r; neu.add(L.norm(r)); } }
    for (const b of st.books) if (!b.series) {
      const r = st.books.find(x => x.series && L.norm(x.series) === L.norm(b.title) && L.norm(L.nachname(x.author)) === L.norm(L.nachname(b.author)));
      if (r && !st.books.some(x => x.vol === 1 && L.norm(x.series) === L.norm(r.series))) { b.series = r.series; b.vol = 1; neu.add(L.norm(r.series)); }
    }
    // Eine Reihe hat ein Genre: das häufigste
    for (const k of neu) {
      const da = st.books.filter(b => L.norm(b.series) === k), g = da.map(b => b.genre).filter(Boolean).sort((x, y) => da.filter(b => b.genre === y).length - da.filter(b => b.genre === x).length)[0] || '';
      for (const b of da) { b.genre = g; b.series = da[0].series; }
    }
    return [...neu];
  },

  // Unter welchem Namen steht diese Reihe im Regal? Umbenannte Reihen merken sich ihre Katalognamen (alias).
  regalname(st, s) {
    const k = L.norm(s), da = st.books.find(b => k && L.norm(b.series) === k);
    if (da) return da.series;
    const ziel = Object.keys(st.series).find(x => (st.series[x].alias || []).some(a => L.norm(a) === k));
    return k && ziel && st.books.find(b => L.norm(b.series) === ziel)?.series || s;
  },

  // Benennt eine Reihe um. Gibt es den neuen Namen schon, werden beide Reihen zusammengelegt.
  umbenennen(st, alt, neu) {
    const a = L.norm(alt), n = L.norm(neu), ziel = a !== n && st.books.find(b => L.norm(b.series) === n), i = st.series[a] || {}, j = ziel && st.series[n] || {};
    for (const b of st.books) if ([a, n].includes(L.norm(b.series))) { b.series = neu; if (ziel) b.genre = ziel.genre; }
    if (a === n) return;
    for (const p of ['1s ', '2s ']) if (st.deko?.[p + a]) { st.deko[p + n] ||= st.deko[p + a]; delete st.deko[p + a]; }
    const alias = [...(ziel ? j.alias || [ziel.series] : []), ...(i.alias || [alt])];
    delete st.series[a];
    st.series[n] = { ...i, ...j, total: ziel ? Math.max(i.total || 0, j.total || 0) : i.total, vols: { ...i.vols, ...j.vols }, ab: { ...i.ab, ...j.ab }, alias: alias.filter((x, p) => alias.findIndex(y => L.norm(y) === L.norm(x)) === p) };
  },

  // Stellt Bücher und Wünsche in ein Genre, Reihen immer vollständig. Gibt es das Genre schon in anderer Schreibweise, gilt die vorhandene.
  genreSetzen(st, ids, name) {
    name = name.trim();
    const alle = [...st.books, ...(st.wunsch || [])], g = alle.find(b => b.genre && b.genre.toLowerCase() === name.toLowerCase())?.genre || name;
    const reihen = new Set(alle.filter(b => ids.includes(b.id) && b.series).map(b => L.norm(b.series)));
    for (const b of alle) if (ids.includes(b.id) || reihen.has(L.norm(b.series))) b.genre = g;
    return g;
  },

  // Deko passend zur Reihe: erst bekannte Reihen, dann Drache oder Ork nach Stichwörtern. Bei anderen Fantasy-Reihen 'fantasy', dort wechselt die Anzeige ab.
  wesen(buecher) {
    const r = buecher.find(b => b.series);
    if (!r) return '';
    const t = L.norm(buecher.map(b => [b.series, b.title].join(' ')).join(' '));
    for (const [n, r] of [
      ['Golddrache', /flammengekusst|fourth wing|iron flame|onyx storm|empyrean/], ['Eule', /harry potter/], ['Ring', /herr der ringe|lord of the rings|mittelerde|silmarillion/],
      ['Thron', /lied von eis und feuer|game of thrones|song of ice and fire/], ['Bogen', /tribute von panem|hunger games/], ['Rose', /reich der sieben hofe|court of thorns/],
      ['Apfel', /\bbis ?s (zum|zur)\b|\bbella und edward\b|\btwilight\b/], ['Katze', /dungeon crawler carl/],
    ]) if (r.test(t)) return n;
    if (/drache|dragon|eragon|\bwyrm/.test(t)) return 'Drache';
    if (/\b(orks?|orcs?|goblins?|trolle?|hobbit|zwerge?|warcraft)\b/.test(t)) return 'Ork';
    return buecher.some(b => b.genre === 'Fantasy') ? 'fantasy' : '';
  },

  // Alle Plätze einer Reihe: vorhandene Bücher und dazwischen/danach die fehlenden Bände. Gewünschte Bände (wunsch) sind Lücken mit den Angaben vom Wunsch.
  plaetze(name, buecher, info = {}, wunsch = []) {
    wunsch = wunsch.filter(w => L.norm(w.series) === L.norm(name));
    const da = buecher.filter(b => L.norm(b.series) === L.norm(name)), baende = info.vols || {};
    const ende = Math.min(300, Math.floor(info.total || Math.max(0, ...[...da, ...wunsch].map(b => b.vol || 0), ...Object.keys(baende).map(Number))));
    const fehlt = [];
    for (let n = 1; n <= ende; n++) if (!da.some(b => b.vol === n)) {
      const w = wunsch.find(x => x.vol === n), k = baende[n] || {}, vorn = da[0] || wunsch[0];
      fehlt.push({ fehlt: true, series: name, vol: n, author: vorn?.author || '', ...(da[0] ? {} : { genre: vorn?.genre || '' }), title: '', isbn: '', ...k, ...(w ? { title: w.title, isbn: w.isbn || k.isbn || '', blurb: w.blurb, blurbUrl: w.blurbUrl || k.blurbUrl || '', cover: k.cover || w.cover, schnitt: k.schnitt || w.schnitt } : {}) });
    }
    return [...da, ...fehlt].sort((a, b) => (a.vol || 999) - (b.vol || 999) || a.title.localeCompare(b.title, 'de'));
  },

  // Gewünschte Bücher (st.wunsch) stehen dabei wie fehlende Bände, ihre Reihe mit allen Lücken. Einzelne und solche ohne Bandnummer tragen wunsch: true.
  // Regalbretter: [{name, plaetze}], sortiert nach Genre oder Reihe, darin erst Reihen, dann Einzelbände, jeweils nach Autor
  // nach: '' = Autor, 'titel', oder Funktion Buch -> Zahl (größte zuerst). Reihen bleiben zusammen, es zählt ihr größter Wert.
  regale(st, art = 'genre', suche = '', passt = null, nach = '') {
    const gruppen = new Map(), wunsch = (st.wunsch || []).filter(w => !st.books.some(b => L.gleich(b, w))).map(w => ({ ...w, fehlt: true, wunsch: true }));
    for (const b of [...st.books, ...wunsch]) {
      const k = b.series ? 'r:' + L.norm(b.series) : 'b:' + b.id;
      if (!gruppen.has(k)) gruppen.set(k, b);
    }
    const q = L.norm(suche), bretter = new Map();
    const wert = new Map();
    if (typeof nach === 'function') for (const b of [...st.books, ...wunsch]) { const g = gruppen.get(b.series ? 'r:' + L.norm(b.series) : 'b:' + b.id); wert.set(g, Math.max(wert.get(g) || 0, nach(b))); }
    const sortiert = [...gruppen.values()].sort((a, b) =>
      !a.series - !b.series || (wert.get(b) || 0) - (wert.get(a) || 0) || (nach === 'titel' ? 0 : L.nachname(a.author).localeCompare(L.nachname(b.author), 'de')) || (a.series || a.title).localeCompare(b.series || b.title, 'de'));
    for (const b of sortiert) {
      let p = [b];
      if (b.series) {
        p = L.plaetze(b.series, st.books, st.series[L.norm(b.series)], wunsch);
        p = [...p, ...wunsch.filter(w => L.norm(w.series) === L.norm(b.series) && !p.some(x => L.gleich(x, w)))].sort((x, y) => (x.vol || 999) - (y.vol || 999));
      }
      if (q) p = p.filter(x => L.norm([x.title, x.author, x.series, x.isbn, x.an].join(' ')).includes(q));
      if (passt) p = p.filter(passt);
      if (!p.length) continue;
      const brett = art === 'reihe' ? b.series || 'Einzelbände' : b.genre || 'Ohne Genre';
      bretter.set(brett, [...(bretter.get(brett) || []), ...p]);
    }
    const hinten = n => n === 'Einzelbände' || n === 'Ohne Genre';
    return [...bretter].map(([name, plaetze]) => ({ name, plaetze }))
      .sort((a, b) => hinten(a.name) - hinten(b.name) || (art === 'reihe' && wert.size ? 0 : a.name.localeCompare(b.name, 'de')));
  },
  // Wann ein Buch dazukam, steckt in seiner Id (Zeit zur Basis 36). 0 = unbekannt
  seit(id) { const z = parseInt((String(id).match(/^w?([0-9a-z]{8})[0-9a-z]{1,4}$/) || [])[1], 36); return z > 1577836800000 && z < 4102444800000 ? z : 0; },
  // Reihen, von denen mindestens ein Buch da ist und genau ein Band fehlt: die fehlenden Bände
  fastKomplett: st => [...new Map(st.books.filter(b => b.series).map(b => [L.norm(b.series), b])).entries()]
    .map(([k, b]) => L.plaetze(b.series, st.books, st.series[k], st.wunsch || []).filter(x => x.fehlt))
    .filter(f => f.length === 1).map(f => f[0]).sort((a, b) => a.series.localeCompare(b.series, 'de')),

  // Zehnstellige ISBN, bei Amazon zugleich die Artikelnummer. Gibt es nur zu 978.
  isbn10(s) {
    const z = L.isbn(s); if (!z.startsWith('978')) return '';
    const r = (11 - [...z.slice(3, 12)].reduce((a, c, i) => a + c * (10 - i), 0) % 11) % 11;
    return z.slice(3, 12) + (r === 10 ? 'X' : r);
  },
  kaufen(b, shop = 'thalia') {
    if (shop === 'amazon' && L.isbn10(b.isbn)) return 'https://www.amazon.de/dp/' + L.isbn10(b.isbn);
    const q = encodeURIComponent(L.isbn(b.isbn) || [b.title || [b.series, b.vol && 'Band ' + b.vol].filter(Boolean).join(' '), L.nachname(b.author)].filter(Boolean).join(' '));
    return { amazon: 'https://www.amazon.de/s?i=stripbooks&k=', hugendubel: 'https://www.hugendubel.de/de/search?q=', thalia: 'https://www.thalia.de/suche?sq=' }[shop] + q;
  },

  // ---- Deutsche Nationalbibliothek (MARC21-XML) ----
  marc(xml) {
    const klar = t => t.replace(/&#(x?)([0-9a-f]+);/gi, (_, x, n) => String.fromCodePoint(parseInt(n, x ? 16 : 10)))
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&').replace(/[\u0080-\u009f]/g, '').normalize('NFC').trim();
    return [...xml.matchAll(/<record [^>]*type="Bibliographic"[^>]*>([\s\S]*?)<\/record>/g)].map(([, r]) =>
      [...r.matchAll(/<datafield tag="(\d+)"[^>]*>([\s\S]*?)<\/datafield>/g)].map(([, tag, f]) => {
        const o = { tag };
        for (const [, c, t] of f.matchAll(/<subfield code="(.)">([^<]*)/g)) o[c] ??= klar(t);
        return o;
      }));
  },

  genre(felder) {
    const w = felder.filter(f => f.tag === '653' || f.tag === '655').map(f => f.a || '');
    const g = (w.find(x => x.startsWith('(VLB-WN)')) || '').slice(9, 12), hat = r => w.some(x => r.test(x));
    const sach = felder.filter(f => f.tag === '082' || f.tag === '084').map(f => f.a || '').join(' ');
    const jugend = g[0] === '2' || (!g && (/\bK\b/.test(sach) || hat(/^(Kinder|Jugend)b/)));
    if (g.startsWith('18') || /741\.5/.test(sach)) return 'Comic & Manga';
    if (jugend) return /^2[6]/.test(g) || (!g && hat(/^Jugendb/)) ? (hat(/fantasy/i) ? 'Fantasy' : 'Jugendbuch') : 'Kinderbuch';
    if (g.startsWith('12')) return hat(/thriller/i) ? 'Thriller' : 'Krimi';
    if (g === '131') return 'Science-Fiction';
    if (g.startsWith('13')) return 'Fantasy';
    if (g === '113') return 'Historischer Roman';
    if (g.startsWith('15')) return 'Lyrik & Drama';
    if (g[0] === '1') return 'Roman';
    if (g[0] === '3') return 'Reise';
    if (/^45/.test(g)) return 'Kochen';
    if (g[0] === '4') return 'Ratgeber';
    if (g) return 'Sachbuch';
    if (hat(/thriller/i)) return 'Thriller';
    if (hat(/krimi/i)) return 'Krimi';
    if (hat(/fantasy/i)) return 'Fantasy';
    return /\bB\b|\b59\b/.test(sach) || hat(/^(Fiktionale Darstellung|Roman)/) ? 'Roman' : sach ? 'Sachbuch' : '';
  },

  // "Die Harry-Potter-Serie" -> "Harry Potter"
  reihe(s) { s = s.replace(/\s+\/\s.*$/, ''); const m = s.trim().match(/^(?:(?:Die|Der|Das)\s+)?(.+?)[- ](?:Serie|Reihe|Saga)$/i); return (m ? m[1].replace(/-/g, ' ') : s).replace(/[\s:;,.–-]+$/, '').trim(); },

  // Ein Datensatz -> Buch. Reihe steht mal im Reihenfeld, mal nur im Titel: "Seawalkers (2). Rettung für Shari"
  buch(felder) {
    const f = t => felder.find(x => x.tag === t) || {}, alle = t => felder.filter(x => x.tag === t), t = f('245');
    const isbn = alle('020').map(x => L.isbn(x.a)).find(Boolean) || '', verlag = L.norm(f('264').b);
    let title = t.a || '', series = '', vol = 0, m;
    if ((m = title.match(/^(.*?)\s*\(([^()]*[^()\d\s])\s+(?:Bd\.?|Band)?\s*(\d{1,3})\)$/)) && m[1]) { title = m[1]; series = m[2]; vol = L.band(m[3]); }
    else if (t.p) { series = title; vol = L.band(t.n); title = t.p; }
    else if ((m = title.match(/^(.+?)\s*\((?:Bd\.?|Band)?\s*(\d{1,3})\)\s*[.:–-]?\s*(.*)$/)) || (m = title.match(/^(.+?),?\s+(?:Bd\.?|Band)\s*(\d{1,3})\s*[.:–-]?\s*(.*)$/))) { series = m[1]; vol = L.band(m[2]); title = m[3] || `${m[1]} ${m[2]}`; }
    else {
      const r = [...alle('490'), ...alle('800'), ...alle('830')].map(x => ({ n: (x.tag === '800' ? x.t : x.a) || '', v: L.band(x.v) }))
        .filter(x => x.n && !/taschenb|b[üu]cherei|bibliothek|edition|schullekt/i.test(x.n) && !(verlag && (verlag.includes(L.norm(x.n)) || L.norm(x.n).includes(verlag))));
      const b = r.find(x => x.v);
      if (b) { series = b.n; vol = b.v; }
      else if ((m = (t.b || '').match(/\b(?:Band|Bd\.) (\d{1,3})\b/)) && r[0]) { series = r[0].n; vol = L.band(m[1]); }
    }
    const a = (f('100').a || f('700').a || '').replace(/,+\s*$/, '').split(',').map(x => x.trim());
    const author = (a.length > 1 ? `${a[1]} ${a[0]}` : a[0]) || '';
    if (author && series.startsWith(author)) series = series.slice(author.length).replace(/^[\s,.:–-]+/, '');
    series = L.reihe(series);
    return {
      isbn, isbns: alle('020').map(x => L.isbn(x.a)).filter(Boolean),
      preise: Object.fromEntries(alle('020').map(x => [L.isbn(x.a), Math.round(100 * (String(x.c || '').match(/EUR (\d+\.\d\d) \(DE\)/)?.[1] || 0))]).filter(([i, p]) => i && p)), title: title.replace(/\s+\/\s.*$/, '').replace(/\s*[/:]\s*$/, ''), author, genre: L.genre(felder), series, vol,
      blurb: '', blurbUrl: alle('856').map(x => x.u || '').find(u => /^https:\/\/services\.dnb\.de\/plus\/idn\/\w+\/blurb\/$/.test(u)) || '',
      cover: '', jahr: (f('264').c || '').match(/\d{4}/)?.[0] || '', ab: (f('263').a || '').replace(/^(20\d\d)(0[1-9]|1[0-2])$|^.*$/, (_, j, m) => j ? `${j}-${m}` : ''), verlag: f('264').b || '',
      deutsch: f('041').a ? f('041').a === 'ger' : true,
      einzeln: !felder.some(x => x.tag === '336' && x.b === 'spw' || x.tag === '653' && /^\(Produktform\).*audio/i.test(x.a || '')) && !felder.some(x => x.tag === '653' && /^\(Produktform\)(Multiple|Other|Calendar|Game|Jigsaw)/.test(x.a || '')) && !/schuber|gesamtausgabe|\bbox\b|umschl[äa]ge|postkarten|poster|kalender|malbuch/i.test((t.a || '') + (t.b || '') + (t.p || '')),
    };
  },

  // Neue Bände der Reihen in keys. gesehen = {Reihe: [Bände]}, was dieses Gerät schon kennt, monat = JJJJ-MM.
  // Bei einer noch unbekannten Reihe zählen nur angekündigte Bände, sonst auch jeder unbekannte nach dem letzten. Lücken davor sind Nachträge im Katalog.
  // Bände mit eigenem Cover kennt man schon, sie werden nicht gemeldet.
  neuheiten(st, keys, gesehen, monat) {
    const neu = [], jetzt = { ...gesehen };
    for (const k of keys) {
      const da = st.books.filter(b => L.norm(b.series) === k), i = st.series[k] || {}, kennt = gesehen[k], hoch = Math.max(0, ...(kennt || []), ...da.map(b => b.vol || 0));
      if (!da.length) continue;
      for (const p of L.plaetze(da[0].series, da, i))
        if (p.fehlt && p.title && !kennt?.includes(p.vol) && (i.ab?.[p.vol] >= monat || kennt && p.vol > hoch) && !i.vols[p.vol].cover && !i.vols[p.vol].schnitt && !i.vols[p.vol].hand && ![...st.books, ...(st.wunsch || [])].some(w => L.gleich(w, p))) neu.push(p);
      jetzt[k] = [...new Set([...(kennt || []), ...Object.keys(i.vols || {}).filter(n => i.vols[n].title).map(Number)])];
    }
    return { neu, gesehen: jetzt };
  },
  // Bände, die diesen oder nächsten Monat erscheinen: fehlende und schon eingetragene, außer gelesenen. Der Katalog nennt nur den Monat.
  // erinnert = ["Reihe|Band|Termin"]. Der Termin gehört dazu: Wird verschoben, kommt die Erinnerung zum neuen Termin noch einmal.
  baldig(st, erinnert, monat) {
    const [j, m] = monat.split('-').map(Number), bis = m === 12 ? `${j + 1}-01` : `${j}-${String(m + 1).padStart(2, '0')}`;
    return Object.entries(st.series).filter(([, i]) => i.ab).flatMap(([k, i]) => {
      const da = st.books.filter(b => L.norm(b.series) === k), wunsch = (st.wunsch || []).filter(w => L.norm(w.series) === k), vorn = da[0] || wunsch[0];
      // Aus einer Reihe, die nur gewünscht ist, zählen nur die gewünschten Bände
      return vorn ? L.plaetze(vorn.series, da, i, wunsch).filter(b => da.length || wunsch.some(w => L.gleich(w, b))).map(b => ({ b, ab: i.ab[b.vol], key: `${k}|${b.vol}|${i.ab[b.vol]}` })) : [];
    }).filter(x => x.ab >= monat && x.ab <= bis && !x.b.gelesen && !x.b.liest && !erinnert.includes(x.key)).sort((x, y) => x.ab.localeCompare(y.ab));
  },

  // Aus Treffern die Bände einer Reihe: neueste deutsche Ausgabe je Band
  baende(name, buecher) {
    const o = {}, sonder = b => /sonder|edition|sammel|ausgabe/i.test(b.title), k = L.norm(name), comic = b => b.genre === 'Comic & Manga';
    // Band 1 heißt oft wie die Reihe und hat dann keine Reihenangabe
    const alle = buecher.filter(b => b.isbn && b.deutsch && b.einzeln).map(b => !b.series && L.norm(b.title) === k ? { ...b, series: name, vol: 1, vermutet: true } : b).filter(b => b.vol && L.norm(b.series) === k);
    const echt = alle.filter(b => !b.vermutet), mehrComics = echt.filter(comic).length * 2 > echt.length, fremd = b => comic(b) !== mehrComics;   // Comicfassung einer Romanreihe hintanstellen
    for (const b of alle.sort((x, y) => fremd(x) - fremd(y) || !!x.vermutet - !!y.vermutet || sonder(x) - sonder(y) || y.jahr - x.jahr))
      if (!o[b.vol]) o[b.vol] = { title: b.title, isbn: b.isbn, blurbUrl: b.blurbUrl, alt: [], ab: b.ab || '' };
      else {
        if ((b.ab || '') < o[b.vol].ab) o[b.vol].ab = b.ab || '';   // eine angekündigte Neuausgabe macht einen alten Band nicht neu
        if (o[b.vol].alt.length < 2) o[b.vol].alt.push(b.isbn);   // andere Ausgaben, falls es zur neuesten kein Cover gibt
        o[b.vol].blurbUrl ||= b.blurbUrl;
      }
    return o;
  },

  // Reihen, von denen der Katalog nicht alle Bände kennt: {Reihe: {Band: [Titel, ISBN]}}. Der Katalog geht vor.
  NACHTRAG: {
    'kampfmagischer farmer': { 1: ['Domestizierung', '9783819416439'], 2: ['Keimung', '9798359265423'], 3: ['Anbau', '9798372435209'], 4: ['Fermentierung', '9798372435094'], 5: ['Transformation', '9798394774256'], 6: ['Erhaltung', '9798851053191'], 7: ['Trennung', '9798867098186'], 8: ['Bewahrung', '9798876666826'], 9: ['Vollendung', '9798883788559'] },
  },
  nachtrag: name => Object.fromEntries(Object.entries(L.NACHTRAG[L.norm(name)] || {}).map(([n, [title, isbn]]) => [n, { title, isbn, blurbUrl: '', alt: [] }])),

  // Mögliche Coveradressen, beste zuerst
  // Fehlt der eigenen Ausgabe ein Cover, hilft das einer anderen Ausgabe desselben Bands (info = Eintrag der Reihe)
  cover(b, info) {
    const netz = i => [`https://books.google.com/books/content?vid=ISBN${i}&printsec=frontcover&img=1&zoom=1`, `https://covers.openlibrary.org/b/isbn/${i}-M.jpg?default=false`];
    const band = b.vol && info?.vols?.[b.vol] || {}, andere = new Set([...(b.alt || []), band.isbn, ...(band.alt || [])]);
    return [b.cover, ...(b.isbn ? netz(b.isbn) : []), b.foto, ...[...andere].filter(i => i && i !== b.isbn).flatMap(netz)].filter(Boolean);
  },

  // Kurzer Name einer Quellenliste zum Merken: ISBNs, bei Fotos Länge und Ende der Daten
  coverName: q => [...new Set(q.map(u => u.startsWith('data:') ? 'f' + u.length + u.slice(-12) : u.match(/\d{13}/)?.[0] || u))].join(' '),

  // ---- Zuschnitt: p = Ecken im Bild als Anteile 0..1, im Uhrzeigersinn ab links oben [x, y, x, y, …] ----
  bildname: u => u.startsWith('data:') ? L.coverName([u]) : u,

  // Ecken brauchbar? Im Bild, nach außen gewölbt und nicht zu schmal
  schnittGut: p => Array.isArray(p) && p.length === 8 && p.every(x => Number.isFinite(x) && x >= 0 && x <= 1) &&
    [0, 2, 4, 6].every(i => { const [ax, ay, bx, by, cx, cy] = [0, 1, 2, 3, 4, 5].map(j => p[(i + j) % 8]); return (bx - ax) * (cy - by) - (by - ay) * (cx - bx) > .01; }),

  // Breite/Höhe des gerade gezogenen Ausschnitts, seiten = Breite/Höhe des Originalbilds
  schnittSeiten([x0, y0, x1, y1, x2, y2, x3, y3], seiten) {
    const lang = (a, b, c, d) => Math.hypot((c - a) * seiten, d - b);
    return (lang(x0, y0, x1, y1) + lang(x3, y3, x2, y2)) / (lang(x0, y0, x3, y3) + lang(x1, y1, x2, y2));
  },

  // CSS-matrix3d, die das Viereck p eines auf W x H gestreckten Bilds gerade zieht und W x H damit füllt. seiten = Breite/Höhe des Originalbilds
  schnittMatrix(p, W, H, seiten) {
    const [x0, y0, x1, y1, x2, y2, x3, y3] = p, r = L.schnittSeiten(p, seiten);
    const w = Math.max(W, H * r), h = Math.max(H, W / r);   // wie object-fit: cover
    // Einheitsquadrat -> Viereck (Heckbert), davon die Umkehrung
    const dx1 = x1 - x2, dx2 = x3 - x2, sx = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, sy = y0 - y1 + y2 - y3, n = dx1 * dy2 - dx2 * dy1;
    const g = (sx * dy2 - dx2 * sy) / n, k = (dx1 * sy - sx * dy1) / n;
    const a = x1 - x0 + g * x1, b = x3 - x0 + k * x3, c = x0, d = y1 - y0 + g * y1, e = y3 - y0 + k * y3, f = y0;
    const u = [[e - f * k, c * k - b, b * f - c * e], [f * g - d, a - c * g, c * d - a * f], [d * k - e * g, b * g - a * k, a * e - b * d]];
    const X = u[0].map((v, i) => v * w + u[2][i] * (W - w) / 2), Y = u[1].map((v, i) => v * h + u[2][i] * (H - h) / 2), Z = u[2], t = Z[2];
    return [X[0] / W, Y[0] / W, 0, Z[0] / W, X[1] / H, Y[1] / H, 0, Z[1] / H, 0, 0, t, 0, X[2], Y[2], 0, t].map(v => +(v / t).toFixed(9));
  },

  // Suchwörter ohne Füllwörter und Verlagsnamen
  woerter(text) {
    const alle = [...new Set(String(text).toLowerCase().match(/[\p{L}\p{N}]+/gu) || [])], leer = /^(der|die|das|den|dem|des|ein|eine|einer|und|oder|für|von|vom|mit|im|in|zu|zum|zur|auf|the|of|and|roman|band|bestseller|spiegel|autor|autorin|verlag|carlsen|dtv|arena|heyne|goldmann|rowohlt|thienemann|ullstein|piper|knaur|loewe|cbj|cbt|manga)$/;
    const gut = alle.filter(w => !leer.test(w) && (w.length > 2 || /^\d+$/.test(w)));
    return (gut.length ? gut : alle).slice(0, 6);
  },

  // Alle Auswahlen von k Wörtern, Reihenfolge der Wichtigkeit bleibt
  auswahl(w, k) { return k === 0 ? [[]] : w.flatMap((x, i) => L.auswahl(w.slice(i + 1), k - 1).map(r => [x, ...r])); },

  // ---- Bewertung: wertung = {k: {Kriterium: 1..10}, note: 1..10 nur wenn von Hand gesetzt, text}. Was fehlt, ist nicht bewertet. ----
  KRITERIEN: { stil: 'Schreibstil', lesbar: 'Lesbarkeit', figuren: 'Charaktere', handlung: 'Handlung', spannung: 'Spannung', welt: 'Worldbuilding', humor: 'Humor', tempo: 'Tempo', gefuehl: 'Emotionalität', spice: 'Spice', romantik: 'Romantik' },
  EIGENSCHAFTEN: ['spice', 'romantik'],   // beschreiben nur, zählen nicht zur Note

  // „12,99“, „12.99 €“ oder „12“ -> Cent, sonst null
  preis(text) { const m = String(text).replace(/[€\s]/g, '').match(/^(\d{1,4})(?:[.,](\d{1,2}))?$/); return m ? m[1] * 100 + +(m[2] || '').padEnd(2, '0') : null; },
  // Kostentracker: st.kosten = {Buch-id: {p: Cent, m: 'JJJJ-MM' oder ''}}. Bleibt wie die Wunschliste auf dem Gerät.
  kosten(st, jahr) {
    const alle = st.books.filter(b => st.kosten?.[b.id]).map(b => ({ b, ...st.kosten[b.id] })), mit = alle.filter(x => x.m), monate = Array.from({ length: 12 }, () => []);
    for (const x of mit) if (x.m.startsWith(jahr + '-')) monate[x.m.slice(5) - 1].push(x);
    const summe = l => l.reduce((s, x) => s + x.p, 0), imJahr = monate.flat();
    return { monate: monate.map(l => ({ l, p: summe(l) })), summe: summe(imJahr), zahl: imJahr.length, gesamt: summe(alle), erfasst: alle.length, ohneMonat: alle.length - mit.length, ohne: st.books.filter(b => !st.kosten?.[b.id]), erstes: Math.min(jahr, ...mit.map(x => +x.m.slice(0, 4))) };
  },
  // Lesestatistik eines Jahres. am = Lesedatum, bei früher abgehakten Büchern fehlt es
  statistik(books, jahr) {
    const g = books.filter(b => b.gelesen), mit = g.filter(b => b.am?.startsWith(jahr + '-')), monate = Array.from({ length: 12 }, () => []);
    for (const b of mit) monate[+b.am.slice(5, 7) - 1]?.push(b);
    const noten = mit.filter(b => L.note(b)).sort((a, b) => L.note(b) - L.note(a) || a.title.localeCompare(b.title, 'de'));
    return { gesamt: g.length, ohne: g.filter(b => !b.am), erstes: Math.min(jahr, ...g.filter(b => b.am).map(b => +b.am.slice(0, 4))), zahl: mit.length, monate, schnitt: noten.length ? noten.reduce((s, b) => s + L.note(b), 0) / noten.length : 0, beste: noten.slice(0, 3) };
  },
  // Vorschlag für die Gesamtnote: gerundeter Durchschnitt der bewerteten Kriterien, 0 = nichts bewertet
  vorschlag(k = {}) {
    const w = Object.keys(k).filter(n => !L.EIGENSCHAFTEN.includes(n)).map(n => k[n]);
    return w.length ? Math.round(w.reduce((a, b) => a + b) / w.length) : 0;
  },
  // Bewertung prüfen, undefined wenn nichts drinsteht
  wertung(w) {
    if (!w || typeof w !== 'object') return;
    const ok = n => Number.isInteger(n) && n >= 1 && n <= 10, k = {};
    for (const n in L.KRITERIEN) if (ok(w.k?.[n])) k[n] = w.k[n];
    const text = typeof w.text === 'string' ? w.text.trim().slice(0, 2000) : '';
    return ok(w.note) || Object.keys(k).length || text ? { k, ...(ok(w.note) ? { note: w.note } : {}), ...(text ? { text } : {}) } : undefined;
  },
  bewertet: b => !!(b.gelesen && b.wertung && (b.wertung.note || Object.keys(b.wertung.k).length)),   // eine Notiz allein zählt nicht
  note: b => b.gelesen && b.wertung ? b.wertung.note || L.vorschlag(b.wertung.k) : 0,

  // Alle Autoren eines Buchs, „J.K. Rowling“ und „J. K. Rowling“ zählen als dieselbe Person
  autoren: b => String(b.author || '').split(/[;&]/).map(a => a.trim()).filter(Boolean),
  autorKey: a => L.norm(a).replace(/ /g, '') || a.toLowerCase(),   // andere Schriften bleiben unterscheidbar
  // Auswahl für den Filter: {autoren, genres}, nach Nachname und nach Alphabet
  filterListen(books) {
    const autoren = new Map(), genres = new Map();
    for (const b of books) {
      for (const a of L.autoren(b)) if (!autoren.has(L.autorKey(a))) autoren.set(L.autorKey(a), a);
      const g = b.genre || 'Ohne Genre'; if (!genres.has(L.norm(g))) genres.set(L.norm(g), g);
    }
    return { autoren: [...autoren.values()].sort((a, b) => L.nachname(a).localeCompare(L.nachname(b), 'de') || a.localeCompare(b, 'de')), genres: [...genres.values()].sort((a, b) => (a === 'Ohne Genre') - (b === 'Ohne Genre') || a.localeCompare(b, 'de')) };
  },
  // Filter f = {autor: Name, genre: Name, liest: true, note: Mindestnote, <Kriterium>: Mindestwert}. Alles Gesetzte muss zutreffen, nur gelesene Bücher haben Werte.
  passt: (b, f) => !b.fehlt && Object.entries(f).every(([n, min]) => n === 'autor' ? L.autoren(b).some(a => L.autorKey(a) === L.autorKey(min)) : n === 'genre' ? L.norm(b.genre || 'Ohne Genre') === L.norm(min) : n === 'liest' ? b.liest : (n === 'note' ? L.note(b) : b.gelesen && b.wertung?.k[n] || 0) >= min),

  // ---- Gemeinsames Regal: flache Einträge {'b/<id>': JSON, 's/<Reihe>': JSON, 'd/<Dekoplatz>': JSON} ----
  // Das geht in die Datenbank. Bücher mit privat und Reihen, in denen nur solche oder nur Wünsche stehen, bleiben auf dem Gerät
  flach: st => Object.fromEntries([...st.books.filter(b => !b.privat).map(b => ['b/' + b.id, JSON.stringify(b)]), ...Object.entries(st.series).filter(([k]) => k && !(b => b.length ? b.every(x => x.privat) : (st.wunsch || []).some(w => L.norm(w.series) === k))(st.books.filter(b => L.norm(b.series) === k))).map(([k, i]) => ['s/' + k, JSON.stringify(i)]), ...Object.entries(st.deko || {}).map(([k, n]) => ['d/' + k, JSON.stringify(n)])]),

  // Kommt ein Regal aus der Datenbank, das Private dieses Geräts wieder dazustellen: Bücher mit Schloss, Wunschliste, Leseziele, Kaufpreise
  behalten(neu, alt) {
    const p = alt.books.filter(b => b.privat), da = new Set(p.map(b => b.id));
    // Fällt ein eigenes Buch beim Beitritt als doppelt weg, wandert sein Kaufpreis zum gleichen Buch
    const kosten = alt.kosten && { ...alt.kosten };
    for (const id in kosten) if (!neu.books.some(b => b.id === id)) {
      const b = alt.books.find(x => x.id === id), g = b && !b.privat && neu.books.find(x => L.gleich(x, b));
      if (g && !kosten[g.id]) { kosten[g.id] = kosten[id]; delete kosten[id]; }
    }
    return { ...neu, ...(kosten ? { kosten } : {}), ...(alt.wunsch ? { wunsch: alt.wunsch } : {}), ...(alt.ziel ? { ziel: alt.ziel } : {}), books: [...neu.books.filter(b => !da.has(b.id)), ...p], series: { ...Object.fromEntries([...p, ...(alt.wunsch || [])].map(b => L.norm(b.series)).filter(k => k && alt.series[k]).map(k => [k, alt.series[k]])), ...neu.series } };
  },

  // Meldung der Datenbank (Pfad und neuer Inhalt) in die flachen Einträge f übernehmen
  einspielen(f, pfad, daten) {
    const [g, k] = pfad.split('/').filter(Boolean), setze = (k, v) => { if (typeof v === 'string') f[k] = v; else delete f[k]; };
    if (k) return setze(g + '/' + k, daten);
    for (const x of g ? [g] : ['b', 's', 'd']) {
      for (const y in f) if (y.startsWith(x + '/')) delete f[y];
      for (const [y, v] of Object.entries((g ? daten : daten?.[x]) || {})) setze(x + '/' + y, v);
    }
  },

  // Flache Einträge -> geprüftes Regal. Unlesbares wird übergangen.
  ausFlach(f) {
    const d = { books: [], series: {}, deko: {} };
    for (const [k, v] of Object.entries(f)) try { const o = JSON.parse(v); if (k[0] === 'b') d.books.push({ ...o, id: k.slice(2) }); else d[k[0] === 's' ? 'series' : 'deko'][k.slice(2)] = o; } catch {}
    return L.pruefen(d);
  },

  // conf = "Datenbank~geheimer Schlüssel"
  CONF: /^[a-z0-9-]+(\.[a-z0-9-]+)*\.(firebaseio\.com|firebasedatabase\.app)~[A-Za-z0-9_-]{20,64}$/,
  // Personenverzeichnis aus der Datenbank, Unlesbares wird übergangen:
  //   p/<id> = JSON {name, key: öffentlicher Schlüssel}
  //   z/<an>_<von> = "a:…" (ansehen) oder "g:…" (gemeinsam führen), dahinter das Regal, verschlüsselt für den Empfänger
  personen(d) {
    const p = d?.p && typeof d.p === 'object' ? d.p : {}, z = d?.z && typeof d.z === 'object' ? d.z : {}, id = /^[a-z0-9]{16}$/;
    return {
      leute: Object.entries(p).flatMap(([k, v]) => { try { const { name, key } = JSON.parse(v); return id.test(k) && typeof name === 'string' && name.trim() && /^[A-Za-z0-9+/=]{300,500}$/.test(key) ? [{ id: k, name: name.trim().slice(0, 30), key }] : []; } catch { return []; } }).sort((a, b) => a.name.localeCompare(b.name, 'de')),
      geteilt: Object.entries(z).flatMap(([k, v]) => { const [an, von, mehr] = k.split('_'), m = typeof v === 'string' && v.match(/^([ag]):([A-Za-z0-9+/=]{300,500})$/); return !mehr && id.test(an) && id.test(von) && m ? [{ an, von, art: m[1], daten: m[2] }] : []; }),
    };
  },
  // Link zu einem Regal in der Adresse: "#ansehen~Name~Regal" (art, name) oder "#Regal"
  link(text) {
    const m = text.replace(/%7E/gi, '~').match(/^#(?:(ansehen)~([^~]*)~)?(.+)$/);
    if (!m || !L.CONF.test(m[3])) return null;
    let name = m[2] || ''; try { name = decodeURIComponent(name); } catch {}
    return { art: m[1] || '', name: name.trim().slice(0, 30), conf: m[3] };
  },

  // Dasselbe Buch, auch in anderer Ausgabe
  gleich: (a, b) => !!(a.isbn && a.isbn === b.isbn || L.norm(a.title) && L.norm(a.title + ' ' + a.author) === L.norm(b.title + ' ' + b.author) || a.series && a.vol && a.vol === b.vol && L.norm(a.series) === L.norm(b.series)),

  // Hat man ein gefundenes Buch schon? da = das Buch im Regal
  habIch(st, b) {
    const da = st.books.find(x => x.isbn && x.isbn === b.isbn) || st.books.find(x => L.gleich(x, b));
    if (!da) return { text: (st.wunsch || []).some(w => L.gleich(w, b)) ? 'Hast du noch nicht. Es steht auf deiner Wunschliste.' : 'Hast du noch nicht.' };
    return { da, text: !b.isbn || da.isbn === b.isbn ? 'Hast du schon.' : `Hast du schon, als „${da.title}“${da.series && da.vol ? ` (${da.series}, Band ${da.vol})` : ''}${da.isbn ? ' in einer anderen Ausgabe' : ''}.` };
  },

  // Eigenes Regal beim Beitritt dazustellen, ohne doppelte Bücher
  dazu(fern, mein) {
    const n = b => L.norm(b.title + ' ' + b.author);
    const neu = mein.books.filter(b => !fern.books.some(x => x.id === b.id || (b.isbn && x.isbn ? b.isbn === x.isbn : n(b) === n(x))));
    return { books: [...fern.books, ...neu.map(b => ({ ...b, series: L.regalname(fern, b.series) }))], series: { ...mein.series, ...fern.series }, deko: { ...mein.deko, ...fern.deko } };
  },

  // Gesicherte oder geteilte Daten prüfen, bevor sie übernommen werden
  pruefen(d) {
    if (!d || !Array.isArray(d.books)) throw Error('Das ist keine Bücherregal-Sicherung.');
    const schnitt = s => s && typeof s === 'object' && typeof s.q === 'string' && s.q.length < 500 && L.schnittGut(s.p) ? { schnitt: { q: s.q, p: s.p } } : {};
    const t = v => typeof v === 'string' ? v : '', dnb = v => /^https:\/\/services\.dnb\.de\//.test(t(v)) ? v : '', liste = v => Array.isArray(v) ? v : [], paare = o => Object.entries(o && typeof o === 'object' ? o : {});
    const buecher = l => liste(l).filter(b => b && t(b.title)).map((b, i) => ({ id: /^[\w-]+$/.test(t(b.id)) ? b.id : 'i' + i + Date.now(), isbn: L.isbn(b.isbn), title: b.title, author: t(b.author), genre: t(b.genre),
        series: t(b.series), vol: L.band(b.vol), blurb: t(b.blurb), foto: /^data:image\/jpeg;base64,/.test(t(b.foto)) ? b.foto : '', blurbUrl: dnb(b.blurbUrl), cover: /^(https:\/\/|data:image\/jpeg;base64,)/.test(t(b.cover)) ? b.cover : '', ...schnitt(b.schnitt), ...(b.gelesen === true ? { gelesen: true } : {}), ...(b.liest === true ? { liest: true } : {}), ...(b.privat === true ? { privat: true } : {}), ...(/^\d{4}-\d\d-\d\d$/.test(t(b.am)) ? { am: b.am } : {}), ...(L.wertung(b.wertung) ? { wertung: L.wertung(b.wertung) } : {}), ...(t(b.an) ? { an: b.an.slice(0, 30), seit: /^\d{4}-\d\d-\d\d$/.test(t(b.seit)) ? b.seit : '' } : {}) }));
    // korb: 1 = im Warenkorb, 2 = beim Shop schon geöffnet
    const imKorb = new Map(liste(d.wunsch).map(w => [w?.id, w?.korb]));
    const wunsch = buecher(d.wunsch).map(w => [1, 2].includes(imKorb.get(w.id)) ? { ...w, korb: imKorb.get(w.id) } : w), ziel = paare(d.ziel).filter(([j, n]) => /^\d{4}$/.test(j) && Number.isInteger(n) && n > 0 && n < 1000);
    const kosten = paare(d.kosten).filter(([id, k]) => /^[\w-]+$/.test(id) && k && Number.isInteger(k.p) && k.p >= 0 && k.p < 1e6).map(([id, k]) => [id, { p: k.p, m: /^\d{4}-(0[1-9]|1[0-2])$/.test(t(k.m)) ? k.m : '' }]);
    return {
      books: buecher(d.books),
      series: Object.fromEntries(paare(d.series).filter(([k, i]) => k && k === L.norm(k) && i && typeof i === 'object').map(([k, i]) => [k, {
        total: Math.max(0, Math.min(300, Math.floor(+i.total) || 0)),
        vols: Object.fromEntries(paare(i.vols).filter(([n, v]) => String(L.band(n)) === n && v && typeof v === 'object').map(([n, v]) => [n, { ...(v.hand ? { hand: true } : {}), title: t(v.title), isbn: L.isbn(v.isbn), blurbUrl: dnb(v.blurbUrl), alt: liste(v.alt).map(L.isbn).filter(Boolean), ...(/^data:image\/jpeg;base64,/.test(t(v.cover)) ? { cover: v.cover } : {}), ...schnitt(v.schnitt) }])),
        ...(o => Object.keys(o).length ? { ab: o } : {})(Object.fromEntries(paare(i.ab).filter(([n, v]) => String(L.band(n)) === n && /^20\d\d-(0[1-9]|1[0-2])$/.test(t(v))))),
        ...(+i.stand ? { stand: +i.stand } : {}), ...(liste(i.alias).length ? { alias: liste(i.alias).map(t).filter(Boolean) } : {}),
      }])),
      deko: Object.fromEntries(paare(d.deko).filter(([k, n]) => /^[12][se] [a-z0-9 ]+$/.test(k) && /^[A-Z][a-z]+$/.test(t(n)))),
      ...(wunsch.length ? { wunsch } : {}), ...(ziel.length ? { ziel: Object.fromEntries(ziel) } : {}), ...(kosten.length ? { kosten: Object.fromEntries(kosten) } : {}),
      ...(+d.stand ? { stand: +d.stand } : {}),
    };
  },
};
if (typeof module !== 'undefined') module.exports = L;
