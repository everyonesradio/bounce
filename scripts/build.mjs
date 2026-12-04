// Bundle the game for a static host (playmcp): three, motion and the playmcp runtime stay external, loaded by the page.
import { build } from 'esbuild';
await build({
  entryPoints: ['src/game/boot.js'], bundle: true, format: 'esm', outfile: 'site/game.js',
  external: ['three', 'three/addons/*', 'motion', '/lib/*'], target: 'es2022', minify: false, legalComments: 'none',
});
console.log('built site/game.js');
