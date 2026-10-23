/** Bundle the existing game into one offline HTML file without changing gameplay. */
import { readFile, writeFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const project = new URL('../', import.meta.url);
const dist = new URL('../dist/', import.meta.url);
const read = name => readFile(new URL(name, dist), 'utf8');
const [index, css, mainSource, audio, level, seam, threeSource, threeCore, icon, license] = await Promise.all([
  read('index.html'), read('style.css'), read('main.js'), read('audio.js'), read('level.js'), read('seam.js'),
  read('vendor/three.module.js'), read('vendor/three.core.js'), read('icon.svg'), read('vendor/THREE-LICENSE.txt'),
]);

function replaceRequired(source, before, after, label) {
  if (!source.includes(before)) throw new Error(`Missing expected ${label}; standalone build stopped.`);
  return source.replaceAll(before, after);
}

const three = replaceRequired(threeSource, "'./three.core.js'", "'cloud-three-core'", 'Three.js core import');
let main = replaceRequired(mainSource, "'./vendor/three.module.js'", "'cloud-three'", 'game Three.js import');
main = replaceRequired(main, "'./level.js'", "'cloud-level'", 'game level import');
main = replaceRequired(main, "'./audio.js'", "'cloud-audio'", 'game audio import');
main = replaceRequired(main, "'./seam.js'", "'cloud-seam'", 'game seam import');

const moduleURL = source => `data:text/javascript;base64,${Buffer.from(source, 'utf8').toString('base64')}`;
const imports = {
  'cloud-three-core': moduleURL(threeCore),
  'cloud-three': moduleURL(three),
  'cloud-level': moduleURL(level),
  'cloud-audio': moduleURL(audio),
  'cloud-seam': moduleURL(seam),
};
const iconURL = `data:image/svg+xml;base64,${Buffer.from(icon, 'utf8').toString('base64')}`;
// Keep HTML parsers from treating an accidental closing tag in a future source
// comment/string as the end of its inline element.
const safeMain = main.replace(/<\/script/gi, '<\\/script');
const safeCSS = css.replace(/<\/style/gi, '<\\/style');
const safeLicense = license.replaceAll('--', '- -');
const scripts = `<script type="importmap">${JSON.stringify({ imports })}</script>\n  <script type="module">\n${safeMain}\n  </script>`;

let html = replaceRequired(index, '<link rel="stylesheet" href="./style.css">', `<style>\n${safeCSS}\n  </style>`, 'stylesheet');
html = replaceRequired(html, 'href="./icon.svg"', `href="${iconURL}"`, 'favicon');
html = replaceRequired(html, '<script type="module" src="./main.js"></script>', scripts, 'main module');
html = replaceRequired(html, '<a class="brand" href="./"', '<a class="brand" href="#"', 'standalone home link');
html = replaceRequired(html, '</head>', `<!-- Offline bundle. Third-party notice: Three.js\n${safeLicense}\n-->\n</head>`, 'license notice');

const output = new URL('云阶.html', project);
await writeFile(output, html, 'utf8');
const { size } = await stat(output);
console.log(`Standalone HTML generated: ${fileURLToPath(output)}`);
console.log(`Size: ${size} bytes (${(size / 1024 / 1024).toFixed(2)} MiB). All game modules, styles and icon are embedded.`);
