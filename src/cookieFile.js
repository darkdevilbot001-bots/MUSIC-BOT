const fs = require('node:fs');
const path = require('node:path');

function prepareCookieFile(sourcePaths, destination, environmentContents) {
  const source = sourcePaths.find((sourcePath) => fs.existsSync(sourcePath));
  const contents = source ? fs.readFileSync(source) : environmentContents?.trim();
  if (!contents || (Buffer.isBuffer(contents) && contents.length === 0)) return null;

  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.writeFileSync(destination, contents, { mode: 0o600 });
  return destination;
}

module.exports = prepareCookieFile;
