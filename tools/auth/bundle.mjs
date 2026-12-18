import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
const notices = ['@supabase/auth-js/LICENSE', 'tslib/LICENSE.txt', '@noble/ciphers/LICENSE']
  .map(name => readFileSync('node_modules/' + name, 'utf8').replaceAll('\r','')).join('\n');
await build({
  stdin: { contents: `export { AuthClient } from '@supabase/auth-js';
    export { xchacha20poly1305 } from '@noble/ciphers/chacha.js';`, resolveDir: process.cwd() },
  bundle: true, platform: 'browser', format: 'iife', globalName: 'VocaAuthSDK',
  target: 'es2020', minify: true, banner: { js: `/*! @supabase/auth-js 2.120.1\n${notices}*/` },
  outfile: '../../src/auth-sdk.js'
});
