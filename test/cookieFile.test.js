const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createWritableCookieCopy } = require('../src/cookieFile');

test('creates a writable cookie copy without modifying the source', t => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'music-bot-cookie-test-'));
  const source = path.join(tempDir, 'source.txt');
  fs.writeFileSync(source, 'cookie data');
  t.after(() => fs.rmSync(tempDir, { recursive: true, force: true }));

  const copy = createWritableCookieCopy(source, tempDir);
  t.after(copy.cleanup);

  assert.notEqual(copy.path, source);
  assert.equal(fs.readFileSync(copy.path, 'utf8'), 'cookie data');
  fs.writeFileSync(copy.path, 'updated cookie data');
  assert.equal(fs.readFileSync(source, 'utf8'), 'cookie data');

  copy.cleanup();
  assert.equal(fs.existsSync(copy.path), false);
});
