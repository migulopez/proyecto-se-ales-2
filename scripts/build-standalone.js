const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const data = (file, type) => `data:${type};base64,${fs.readFileSync(path.join(root, file)).toString('base64')}`;

function replaceOnce(source, from, to) {
  if (!source.includes(from)) throw new Error(`No se encontró la referencia ${from} en src/index.html`);
  return source.replace(from, () => to);
}

function build() {
  let html = read('src/index.html');
  const font = data('assets/inter-latin.woff2', 'font/woff2');
  const icon = data('assets/favicon.svg', 'image/svg+xml');
  const css = [read('styles.css').replace("url('assets/inter-latin.woff2')", `url('${font}')`), read('filters.css')].join('\n');
  const scripts = [read('physics.js'), read('filters.js'), read('filters-app.js'), read('app.js')].join('\n;\n').replace(/<\/script/gi, '<\\/script');
  html = replaceOnce(html, 'href="../assets/favicon.svg"', `href="${icon}"`);
  html = replaceOnce(html, '<link rel="stylesheet" href="../styles.css">\n  <link rel="stylesheet" href="../filters.css">', `<style>\n${css}\n  </style>`);
  html = replaceOnce(html, '  <script src="../physics.js" defer></script>\n  <script src="../filters.js" defer></script>\n  <script src="../filters-app.js" defer></script>\n  <script src="../app.js" defer></script>\n', '');
  html = replaceOnce(html, '</body>', `  <script>\n${scripts}\n  </script>\n</body>`);
  return html.replace('<!doctype html>', '<!doctype html>\n<!-- Archivo autónomo: estilos, scripts, iconos y fuente incluidos. Generado con npm run build. -->');
}

if (require.main === module) {
  const output = build();
  fs.writeFileSync(path.join(root, 'index.html'), output);
  console.log(`index.html generado (${Math.round(Buffer.byteLength(output) / 1024)} KiB). Se puede abrir o descargar por separado.`);
}

module.exports = { build };
