import { copyFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const dest = fileURLToPath(new URL('../dist/vendor/', import.meta.url));
mkdirSync(dest, { recursive: true });
for (const name of ['three.module.js', 'three.core.js']) {
  copyFileSync(fileURLToPath(new URL(`../node_modules/three/build/${name}`, import.meta.url)), dest + name);
}
copyFileSync(fileURLToPath(new URL('../node_modules/three/LICENSE', import.meta.url)), dest + 'THREE-LICENSE.txt');
console.log('Three.js modules copied locally. Game has no CDN dependency.');
