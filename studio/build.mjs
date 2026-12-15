import { build } from 'esbuild';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('.', import.meta.url));
const out = new URL('../plugins/forgerail/assets/studio/', import.meta.url);
const check = process.argv.includes('--check');
const licenses = new Map();
for (const name of ['react', 'react-dom', 'scheduler']) {
  const license = await readFile(new URL('node_modules/' + name + '/LICENSE', import.meta.url), 'utf8');
  licenses.set(license, [...(licenses.get(license) ?? []), name]);
}
const banner = [...licenses].map(([license, names]) => '/*! ' + names.join(', ') + '\n' + license + ' */').join('\n');
const bundle = await build({ absWorkingDir: root, entryPoints: ['src/editor.tsx'], bundle: true,
  banner: { js: banner }, minify: true, legalComments: 'inline', write: false, charset: 'utf8' });
if (!check) await mkdir(out, { recursive: true });
const assets = ['editor.js', 'index.html', 'studio.css'];
if (check && JSON.stringify((await readdir(out)).sort()) !== JSON.stringify(assets)) throw new Error('Unexpected Studio asset set');
for (const file of assets) {
  const bytes = file === 'editor.js' ? Buffer.from(bundle.outputFiles[0].contents) : await readFile(new URL(file, import.meta.url));
  const target = new URL(file, out);
  if (check) {
    if (!bytes.equals(await readFile(target))) throw new Error('Rebuild Studio asset: ' + file);
  } else await writeFile(target, bytes);
}
