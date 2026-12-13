const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { build } = require('../scripts/build-standalone.js');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

test('el HTML descargable incluye estilos, scripts, icono y fuente', () => {
  assert.match(html, /<style>/);
  assert.match(html, /data:font\/woff2;base64,/);
  assert.match(html, /data:image\/svg\+xml;base64,/);
  assert.match(html, /OscilaPhysics/);
  assert.match(html, /OscilaFilters/);
  assert.match(html, /Filtros activos y pasivos/);
  assert.match(html, /const \$\$ =/);
  const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  assert.doesNotThrow(() => new (require('node:vm').Script)(script));
  assert.match(html, /Empujar masa/);
  assert.doesNotMatch(html, /(?:src|href)="(?:\.\.\/)?(?:styles\.css|filters\.css|physics\.js|filters\.js|filters-app\.js|app\.js|assets\/)/);
});

test('el HTML está sincronizado con las fuentes editables', () => {
  assert.equal(html, build());
});
