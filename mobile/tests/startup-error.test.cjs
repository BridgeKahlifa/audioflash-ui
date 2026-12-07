const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const ts = require('typescript');

const filePath = path.join(__dirname, '../lib/startup-error.ts');
const { outputText } = ts.transpileModule(fs.readFileSync(filePath, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
});
const compiled = { exports: {} };
new Function('module', 'exports', outputText)(compiled, compiled.exports);
const { getBlockingStartupError } = compiled.exports;

test('cached data keeps a background refresh error from blocking startup', () => {
  const error = new Error('Network request failed');

  assert.equal(getBlockingStartupError([{ data: { id: 'cached' }, error }]), null);
});

test('an initial request error with no data still blocks startup', () => {
  const error = new Error('Network request failed');

  assert.equal(getBlockingStartupError([{ data: undefined, error }]), error);
});

test('returns the first failed query without data and ignores successful queries', () => {
  const error = new Error('Unavailable');

  assert.equal(
    getBlockingStartupError([
      { data: null, error: null },
      { data: undefined, error },
      { data: undefined, error: null },
    ]),
    error,
  );
});
