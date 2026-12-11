// Bundles the Worker for Sites: worker/src -> worker/dist/worker.js, plus the deploy manifest.
// Manifest paths are relative to this file's folder (worker/); `entrypoint` is the module name.
import { build } from 'esbuild';
import { mkdirSync, writeFileSync } from 'node:fs';

mkdirSync('worker/dist', { recursive: true });

await build({
  entryPoints: ['worker/src/index.ts'],
  bundle: true,
  format: 'esm',
  target: 'es2022',
  platform: 'neutral',
  outfile: 'worker/dist/worker.js',
  sourcemap: false,
  minify: true,
  define: { 'process.env.NODE_ENV': '"production"' },
});

const manifest = {
  entrypoint: 'worker.js',
  compatibilityDate: '2026-11-01',
  modules: [{ name: 'worker.js', type: 'esm', path: 'dist/worker.js' }],
  assetsDirectory: '../dist',
  spa: true,
};

writeFileSync('worker/manifest.json', `${JSON.stringify(manifest, null, 2)}\n`);
console.log('worker/dist/worker.js and worker/manifest.json written');
