// Prettier for Probe's own browser-side scripts (probes/*.js), with the website's Prettier. From
// the repository root (./check.sh web runs it):
//
//   web/node_modules/.bin/prettier --check "probes/**/*.js" "probes/*.mjs" "!probes/vendor/**"
//
// web/.prettierrc.json's settings, except quotes: the probes were written with single quotes,
// and turning every one into a double quote would bury their history in a diff that changes
// nothing. Prettier finds this file itself, as the nearest config above each probe.
export default {
  printWidth: 120,
  tabWidth: 2,
  useTabs: false,
  semi: true,
  singleQuote: true,
  trailingComma: 'all',
  arrowParens: 'always',
  endOfLine: 'auto',
};
