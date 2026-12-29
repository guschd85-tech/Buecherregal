const A = require('assert'), L = require('./logik.js');
A.equal(L.isbn('978-3-551-55167-2'), '9783551551672');
A.equal(L.isbn('3-551-55167-7'), '9783551551672');
A.equal(L.isbn('9783551551673'), '');
A.equal(L.isbn('4006381333931'), '');           // normaler Artikel, kein Buch
A.equal(L.band('Bd. 12'), 12); A.equal(L.band('Band 2.5'), 2.5); A.equal(L.band('2019'), 0); A.equal(L.band(''), 0);
const b = (id, title, author, genre, series = '', vol = 0) => ({ id, title, author, genre, series, vol });
const st = { books: [b('1', 'C', 'Joanne K. Rowling', 'Fantasy', 'Harry Potter', 3), b('2', 'A', 'Joanne K. Rowling', 'Fantasy', 'harry potter', 1), b('3', 'Es', 'Stephen King', 'Horror'), b('4', 'Momo', 'Michael Ende', 'Fantasy')],
  series: { 'harry potter': { vols: { 2: { title: 'Kammer', isbn: '9783551551689' }, 4: { title: 'Feuerkelch' } } } } };
const r = L.regale(st);
A.deepEqual(r.map(x => x.name), ['Fantasy', 'Horror']);
A.deepEqual(r[0].plaetze.map(p => (p.fehlt ? '-' : '') + p.title), ['Momo', 'A', '-Kammer', 'C', '-Feuerkelch']);
A.deepEqual(L.regale(st, 'reihe').map(x => x.name), ['Harry Potter', 'Einzelbände']);
A.deepEqual(L.regale(st, 'genre', 'momo').map(x => x.plaetze.length), [1]);
A.equal(L.plaetze('Harry Potter', st.books, { total: 7 }).length, 7);
A.equal(L.plaetze('Harry Potter', st.books).length, 3);
A.equal(L.kaufen({ isbn: '9783551551689' }), 'https://www.thalia.de/suche?sq=9783551551689');
A.equal(L.kaufen({ series: 'Harry Potter', vol: 5, author: 'Joanne K. Rowling' }), 'https://www.thalia.de/suche?sq=Harry%20Potter%20Band%205%20Rowling');
A.equal(L.kaufen({ isbn: '9783551551689' }, 'hugendubel'), 'https://www.hugendubel.de/de/search?q=9783551551689');
A.throws(() => L.pruefen({}));
A.equal(L.pruefen({ books: [{ title: 'x', cover: 'javascript:1' }] }).books[0].cover, '');
const x = (tag, o) => `<datafield tag="${tag}" ind1=" " ind2=" ">${Object.entries(o).map(([c, v]) => `<subfield code="${c}">${v}</subfield>`).join('')}</datafield>`;
const marc = (...f) => L.buch(L.marc(`<record xmlns="m" type="Bibliographic">${f.join('')}</record>`)[0]);
let m = marc(x('020', { a: '9783551551689' }), x('100', { a: 'Rowling, J. K.' }), x('245', { a: 'Harry Potter und die Kammer des Schreckens (Harry Potter 2)' }), x('653', { a: '(VLB-WN)1250: Hardcover / Kinderbücher' }));
A.deepEqual([m.title, m.series, m.vol, m.author, m.genre], ['Harry Potter und die Kammer des Schreckens', 'Harry Potter', 2, 'J. K. Rowling', 'Kinderbuch']);
m = marc(x('245', { a: 'Seawalkers (2). Rettung f&#252;r Shari' }));
A.deepEqual([m.title, m.series, m.vol], ['Rettung für Shari', 'Seawalkers', 2]);
m = marc(x('245', { a: 'Kriegerin im Schatten' }), x('264', { b: 'dtv' }), x('490', { a: 'dtv', v: '71' }), x('490', { a: 'Throne of glass', v: 'Band 2' }), x('653', { a: '(VLB-WN)2260: Jugend' }), x('653', { a: 'High Fantasy' }));
A.deepEqual([m.series, m.vol, m.genre], ['Throne of glass', 2, 'Fantasy']);
m = marc(x('245', { a: 'Buch' }), x('490', { a: 'Die Harry-Potter-Serie', v: '4' }));
A.equal(m.series, 'Harry Potter');
m = marc(x('245', { a: '1984' }));
A.deepEqual([m.title, m.series], ['1984', '']);
m = marc(x('245', { a: 'Harry Potter', n: '8', p: '7 Bilder : die 7 Buchumschläge / Sabine Wilharm' }));
A.deepEqual([m.title, m.einzeln], ['7 Bilder : die 7 Buchumschläge', false]);
const reihe = { vols: { 2: { isbn: '9783551551689', alt: ['9783551354020'] } } };
A.equal(L.cover({ isbn: '9783551551689', vol: 2 }, reihe).length, 4);        // „Habe ich schon“ behält die Coverquellen
A.equal(L.cover({ isbn: '9783551551689', vol: 2, foto: 'F' }, reihe)[2], 'F'); // eigenes Foto vor fremder Ausgabe
A.equal(L.coverName(L.cover({ isbn: '9783551551689', vol: 2, foto: 'data:image/jpeg;base64,AAAA' }, reihe)), '9783551551689 f27;base64,AAAA 9783551354020');
A.deepEqual(L.woerter('Königin der Finsternis dtv'), ['königin', 'finsternis']);
A.equal(L.auswahl(['a', 'b', 'c'], 2).length, 3);
A.equal(L.reihe('Dungeon Crawler Carl / Matt Dinniman'), 'Dungeon Crawler Carl');
const dcc = (id, title, series, vol, genre = 'Fantasy') => ({ id, title, series, vol, genre, author: 'Matt Dinniman' });
const alt = { series: {}, books: [dcc('1', 'Dungeon Crawler Carl', '', 0), dcc('2', "Carl's Doomsday Scenario", 'Dungeon Crawler Carl / Matt Dinniman', 2), dcc('3', 'The dungeon anarchist', 'Dungeon Crawler Carl', 3), dcc('4', 'Operation Bounce House', '', 0)] };
A.deepEqual(L.aufraeumen(alt), ['dungeon crawler carl']);
A.deepEqual(alt.books.map(b => b.vol), [1, 2, 3, 0]);
A.deepEqual(L.regale(alt, 'reihe').map(r => r.plaetze.length), [3, 1]);
const n = (title, series, vol, genre, isbn) => ({ title, series, vol, genre, isbn, deutsch: true, einzeln: true, jahr: 2026 });
A.equal(L.baende('DCC', [n('DCC 01', 'DCC', 1, 'Comic & Manga', 'c'), n('DCC', '', 0, 'Fantasy', 'r'), n('B', 'DCC', 2, 'Fantasy', 'b'), n('C', 'DCC', 3, 'Fantasy', 'd')])[1].isbn, 'r');
const u = { books: [b('1', 'A', 'X Y', 'Fantasy', 'Alt', 1), b('2', 'B', 'X Y', 'Krimi', 'Ziel', 2)], series: { alt: { total: 0, vols: { 3: { title: 'C' } } }, ziel: { vols: { 4: { title: 'D' } } } } };
L.umbenennen(u, 'Alt', 'Neu');
A.deepEqual([u.books[0].series, u.series.neu.alias, u.series.alt, L.regalname(u, 'alt'), L.regalname(u, 'Fremd')], ['Neu', ['Alt'], undefined, 'Neu', 'Fremd']);
A.equal(L.regale(u, 'reihe').find(r => r.name === 'Neu').plaetze.length, 3);
L.umbenennen(u, 'Neu', 'NEU'); A.equal(u.books[0].series, 'NEU'); A.deepEqual(u.series.neu.alias, ['Alt']);
L.umbenennen(u, 'NEU', 'Ziel');
A.deepEqual([u.books.map(x => x.series + x.genre), u.series.ziel.alias, Object.keys(u.series.ziel.vols)], [['ZielKrimi', 'ZielKrimi'], ['Ziel', 'Alt'], ['3', '4']]);
// Gemeinsames Regal
const g = L.pruefen({ books: [{ id: 'a', title: 'A', author: 'X', isbn: '9783551551672', series: 'Neu', vol: 1 }], series: { neu: { total: 3, vols: { 2: { title: 'B', isbn: '9783551551689', alt: [] } }, stand: 5, alias: ['Alt'] } } });
const f = {};
L.einspielen(f, '/', { seit: 1, b: { a: L.flach(g)['b/a'] }, s: { neu: L.flach(g)['s/neu'] } });
A.deepEqual(L.ausFlach(f), g);
L.einspielen(f, '/b/z', JSON.stringify({ title: 'Z' })); L.einspielen(f, '/b/kaputt', '{'); L.einspielen(f, '/seit', 2);
A.deepEqual(L.ausFlach(f).books.map(b => b.id), ['a', 'z']);
L.einspielen(f, '/b/a', null); L.einspielen(f, '/s', null);
A.deepEqual(Object.keys(f), ['b/z', 'b/kaputt']);
const zu = L.dazu(g, { books: [{ id: 'q', title: 'anders', author: '', isbn: '9783551551672' }, { id: 'r', title: 'C', author: 'X', isbn: '', series: 'Alt', vol: 3 }], series: {} });
A.deepEqual(zu.books.map(b => b.id + b.series), ['aNeu', 'rNeu']);   // doppeltes Buch entfällt, umbenannte Reihe wird erkannt
A.deepEqual(L.pruefen({ books: [], series: { x: { total: '9', vols: { 1: { isbn: '<img>', vol: '"' }, '1x': {} } }, '<b>': {} } }).series, { x: { total: 9, vols: { 1: { title: '', isbn: '', blurbUrl: '', alt: [] } } } });
console.log('Logik in Ordnung');
