import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, normalizePath } from 'vite';
import { checkNotes, targetVersion } from './scripts/gate-release-notes.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  plugins: [{
    name: 'ember-quay-lobby-notes',
    enforce: 'pre',
    load(id) {
      if (id !== normalizePath(resolve(__dirname, 'src/release-notes.js'))) return;
      const version = targetVersion(this.environment.config.mode);
      const notes = checkNotes(version);
      return `export const version = ${JSON.stringify(version)}; export const releaseNotes = ${JSON.stringify(notes)};`;
    },
  }, {
    name: 'ember-quay-release-notices',
    apply: 'build',
    generateBundle() {
      for (const fileName of ['LICENSE', 'NOTICE']) {
        this.emitFile({ type: 'asset', fileName, source: readFileSync(resolve(__dirname, fileName)) });
      }
    },
  }],
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        armory: resolve(__dirname, 'armory.html'),
        killDemo: resolve(__dirname, 'kill-demo.html'),
        vesperaShowcase: resolve(__dirname, 'vespera-showcase.html'),
      },
    },
  },
});
