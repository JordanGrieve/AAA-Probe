// ESLint for Probe's own browser-side scripts (probes/*.js; not probes/vendor/, which is byte
// for byte as published). probes/ has no package.json: ESLint and its packages are the website's,
// so `npm ci` in web/ first. From the repository root (./check.sh web runs it):
//
//   web/node_modules/.bin/eslint -c probes/eslint.config.mjs probes
//
// Each probe is one function expression that ProbeScripts runs in Probe's own world in a page:
// a classic script (not a module), with the browser's globals and nothing else.
import { createRequire } from 'node:module';

// Resolved from web/, where npm ci installed them: probes/ has no node_modules of its own.
const fromWeb = createRequire(new URL('../web/package.json', import.meta.url));
const js = fromWeb('@eslint/js');
const globals = fromWeb('globals');

export default [
  // Relative to the base path, which is the directory ESLint runs in: so any vendor/ folder.
  { ignores: ['**/vendor/**'] },
  {
    files: ['**/*.js'],
    rules: {
      ...js.configs.recommended.rules,
      // A probe's helpers live inside its function: nothing may leak onto the page's window.
      'no-implicit-globals': 'error',
      eqeqeq: 'error',
      'no-var': 'error',
      'prefer-const': 'error',
    },
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'script',
      globals: { ...globals.browser },
    },
    linterOptions: { reportUnusedDisableDirectives: 'error' },
  },
  {
    files: ['**/*.mjs'],
    rules: js.configs.recommended.rules,
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: { ...globals.node },
    },
  },
];
