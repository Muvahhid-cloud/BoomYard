// Makes one self-contained page: dist/index.html
import fs from 'node:fs'; import { build } from 'esbuild'; import { GUNS } from '../packages/core/src/index.ts';
const r = await build({ entryPoints: ['src/main.js'], bundle: true, minify: true, write: false, format: 'iife', target: 'es2022' });
const guns = Object.entries(GUNS).map(([id, g]) => `<li><canvas data-gun="${id}" role="img" aria-label="${g.name} launcher"></canvas><h3>${g.name}</h3><p>${g.text}</p></li>`).join('');
const f = (n) => fs.readFileSync(`src/${n}.woff2`).toString('base64'), put = { __F1__: f('PressStart2P'), __F2__: f('Jersey10'), __GUNS__: guns, __JS__: r.outputFiles[0].text.replaceAll('</script', '<\\/script') };
let h = fs.readFileSync('src/page.html', 'utf8'); for (const k in put) h = h.replace(k, () => put[k]); fs.mkdirSync('dist', { recursive: true }); fs.writeFileSync('dist/index.html', h); console.log('dist/index.html', (h.length / 1024) | 0, 'KB', (guns.match(/<li>/g) ?? []).length, 'guns');
