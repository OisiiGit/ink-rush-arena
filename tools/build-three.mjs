import { build } from 'esbuild';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const bundle = await build({
  entryPoints: [fileURLToPath(new URL('./three-entry.mjs', import.meta.url))],
  bundle: true,
  minify: true,
  format: 'esm',
  target: 'es2020',
  write: false,
});

// Some embedded GLSL directives have trailing spaces in the upstream source.
const source = bundle.outputFiles[0].text.replace(/[ \t]+$/gm, '');
await writeFile(new URL('../public/vendor/three.module.js', import.meta.url), source);
