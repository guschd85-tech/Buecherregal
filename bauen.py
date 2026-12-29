# Baut _site. Die Programmteile kommen mit in index.html: So passen Seite und Programm immer zusammen, auch wenn ein Teil aus der Kopie käme.
import re, shutil, pathlib
ziel = pathlib.Path('_site')
shutil.copytree('lib', ziel / 'lib', dirs_exist_ok=True)
for f in ('app.js', 'logik.js', 'sw.js', 'manifest.json', 'icon.png'):   # app.js und logik.js nur noch für alte Kopien von index.html
    shutil.copy(f, ziel)
(ziel / 'deko').mkdir(exist_ok=True)
for f in pathlib.Path('deko').glob('*.webp'):
    shutil.copy(f, ziel / 'deko')
def rein(m):
    js = open(m[1]).read()
    assert '</script' not in js.lower() and '<!--' not in js, m[1]
    return f'<script>\n{js}</script>'
html, n = re.subn(r'<script src="(\w+\.js)"></script>', rein, open('index.html').read())
assert n == 2
(ziel / 'index.html').write_text(html)
