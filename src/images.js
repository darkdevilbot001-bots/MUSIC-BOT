// Player GIFs, image uploads and the per-server bot profile.
const fs = require('node:fs');
const path = require('node:path');
const { Routes } = require('discord.js');
const { DATA_DIR } = require('./store');

const ROOT = path.join(__dirname, '..');
const BUILTIN = path.join(ROOT, 'assets', 'gifs');
const custom = guildId => path.join(DATA_DIR, 'gifs', guildId);
const list = dir => {
  try { return fs.readdirSync(dir).filter(f => f.toLowerCase().endsWith('.gif')).map(f => path.join(dir, f)); }
  catch { return []; }
};

// Server GIFs replace the built-in ones. Never picks the same GIF twice in a row.
function pickGif(guildId, previous) {
  let files = list(custom(guildId));
  if (!files.length) files = list(BUILTIN);
  const others = files.filter(f => f !== previous);
  const pool = others.length ? others : files;
  return pool[Math.floor(Math.random() * pool.length)] || null;
}

// Downloads an uploaded Discord attachment after checking its type and size.
async function fetchImage(attachment, types) {
  if (!attachment) throw new Error('Attach an image.');
  if (attachment.size > 8 * 1024 * 1024) throw new Error('The image must be 8 MB or smaller.');
  const type = attachment.contentType?.split(';')[0];
  if (!types.includes(type)) throw new Error(`Allowed types: ${types.map(t => t.split('/')[1].toUpperCase()).join(', ')}.`);
  const res = await fetch(attachment.url, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error('Could not download the image.');
  return { type, buffer: Buffer.from(await res.arrayBuffer()) };
}

async function addGif(guildId, attachment) {
  const { buffer } = await fetchImage(attachment, ['image/gif']);
  if (list(custom(guildId)).length >= 20) throw new Error('Limit is 20 GIFs. Use clear GIFs first.');
  fs.mkdirSync(custom(guildId), { recursive: true });
  fs.writeFileSync(path.join(custom(guildId), `${Date.now()}.gif`), buffer);
  return list(custom(guildId)).length;
}
const clearGifs = guildId => fs.rmSync(custom(guildId), { recursive: true, force: true });

// Changes the bot's avatar/banner in ONE server only. The main profile is never touched.
async function setServerImage(client, guildId, field, attachment) {
  let value = null;   // null = go back to the main avatar/banner
  if (attachment) {
    const { type, buffer } = await fetchImage(attachment, ['image/png', 'image/jpeg', 'image/gif', 'image/webp']);
    value = `data:${type};base64,${buffer.toString('base64')}`;
  }
  await client.rest.patch(Routes.guildMember(guildId, '@me'), { body: { [field]: value } });
}

module.exports = { pickGif, addGif, clearGifs, setServerImage };
