const fs = require('node:fs');
const path = require('node:path');

function createWritableCookieCopy(source, tempDir) {
  const dir = fs.mkdtempSync(path.join(tempDir, 'cookies-'));
  const file = path.join(dir, 'cookies.txt');

  try {
    fs.writeFileSync(file, fs.readFileSync(source), { mode: 0o600 });
  } catch (err) {
    fs.rmSync(dir, { recursive: true, force: true });
    throw err;
  }

  return {
    path: file,
    cleanup: () => fs.rmSync(dir, { recursive: true, force: true })
  };
}

module.exports = { createWritableCookieCopy };
