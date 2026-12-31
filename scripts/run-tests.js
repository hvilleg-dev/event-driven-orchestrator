'use strict';
// Runs the compiled tests in build-test/tests with Node's built-in test runner.
// Files are passed one by one so this works the same on Node 20, 22 and 24.
const { readdirSync } = require('node:fs');
const { join } = require('node:path');
const { spawnSync } = require('node:child_process');

const dir = join(__dirname, '..', 'build-test', 'tests');
const files = readdirSync(dir).filter((f) => f.endsWith('.test.js')).map((f) => join(dir, f));
if (files.length === 0) {
  console.error('No compiled tests found. Run "npm test".');
  process.exit(1);
}
const res = spawnSync(process.execPath, ['--test', ...files], { stdio: 'inherit' });
process.exit(res.status ?? 1);
