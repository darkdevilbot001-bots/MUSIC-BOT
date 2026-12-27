// Per-server settings, saved in data/settings.json so they survive restarts.
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');

const DATA_DIR = path.join(ROOT, 'data');
const FILE = path.join(DATA_DIR, 'settings.json');
let data = {};
try { data = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch (err) {
  if (err.code !== 'ENOENT') {
    console.warn('[settings] settings.json is damaged; starting fresh (copy kept as settings.json.bad).');
    fs.renameSync(FILE, `${FILE}.bad`);
  }
}

const get = guildId => data[guildId] || {};
function set(guildId, values) {
  data[guildId] = { ...get(guildId), ...values };
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(`${FILE}.tmp`, JSON.stringify(data, null, 2));
  fs.renameSync(`${FILE}.tmp`, FILE);
}

module.exports = { DATA_DIR, get, set, ids: () => Object.keys(data) };
