// Finds FFmpeg and downloads/updates yt-dlp (the program that fetches the audio).
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const BIN_DIR = path.join(ROOT, 'bin');
// The yt-dlp binary unpacks itself into TMPDIR. Pterodactyl's /tmp is often too small.
const TMP_DIR = path.join(BIN_DIR, 'tmp');
const RELEASE_URL = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download';

function works(command, arg) {
  const result = spawnSync(command, [arg], {
    stdio: 'ignore', timeout: 60_000, env: { ...process.env, TMPDIR: TMP_DIR }
  });
  return result.status === 0;
}

function resolveFfmpeg() {
  const candidates = [process.env.FFMPEG_PATH, 'ffmpeg'];
  try { candidates.push(require('ffmpeg-static')); } catch {}
  const found = candidates.filter(Boolean).find(c => works(c, '-version'));
  if (!found) {
    throw new Error('FFmpeg not found. Run "npm install" again, or set FFMPEG_PATH to the full path of ffmpeg.');
  }
  return found;
}

function assetName() {
  if (process.platform === 'win32') return 'yt-dlp.exe';
  if (process.platform === 'darwin') return 'yt-dlp_macos';
  const musl = !process.report.getReport().header.glibcVersionRuntime;
  if (!['x64', 'arm64'].includes(process.arch)) {
    throw new Error(`No automatic yt-dlp download for CPU "${process.arch}". Set YTDLP_PATH.`);
  }
  const base = musl ? 'yt-dlp_musllinux' : 'yt-dlp_linux';
  return process.arch === 'arm64' ? `${base}_aarch64` : base;
}

async function download(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(180_000) });
  if (!res.ok) throw new Error(`Download failed (HTTP ${res.status}): ${url}`);
  return Buffer.from(await res.arrayBuffer());
}

async function installYtDlp(target) {
  const name = assetName();
  const [binary, sums] = await Promise.all([
    download(`${RELEASE_URL}/${name}`),
    download(`${RELEASE_URL}/SHA2-256SUMS`)
  ]);
  const line = sums.toString().split('\n').find(l => l.trim().split(/\s+/)[1] === name);
  const actual = crypto.createHash('sha256').update(binary).digest('hex');
  if (!line || line.split(/\s+/)[0] !== actual) throw new Error('yt-dlp checksum mismatch; download rejected.');
  const partial = `${target}.download`;
  fs.writeFileSync(partial, binary, { mode: 0o755 });
  if (!works(partial, '--version')) {
    fs.rmSync(partial, { force: true });
    throw new Error('The downloaded yt-dlp does not run on this server.');
  }
  fs.renameSync(partial, target);
}

// Returns the yt-dlp path. Re-downloads when it is older than YTDLP_UPDATE_DAYS,
// because YouTube changes often and an old copy stops working.
async function ensureYtDlp() {
  fs.mkdirSync(TMP_DIR, { recursive: true });
  if (process.env.YTDLP_PATH) {
    if (!works(process.env.YTDLP_PATH, '--version')) throw new Error('YTDLP_PATH does not point to a working yt-dlp.');
    return process.env.YTDLP_PATH;
  }
  const target = path.join(BIN_DIR, process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp');
  const maxAge = Number(process.env.YTDLP_UPDATE_DAYS || 3) * 86_400_000;
  const exists = fs.existsSync(target);
  if (exists && Date.now() - fs.statSync(target).mtimeMs < maxAge) return target;
  try {
    console.log(`[setup] ${exists ? 'Updating' : 'Downloading'} yt-dlp...`);
    await installYtDlp(target);
    console.log('[setup] yt-dlp is ready.');
  } catch (err) {
    if (!exists) throw new Error(`Could not download yt-dlp: ${err.message}`);
    console.warn(`[setup] yt-dlp update failed, keeping the current copy: ${err.message}`);
  }
  return target;
}

// Removes leftovers from killed yt-dlp processes. Only call at startup.
function clearTmp() {
  fs.rmSync(TMP_DIR, { recursive: true, force: true });
  fs.mkdirSync(TMP_DIR, { recursive: true });
}

module.exports = { ROOT, TMP_DIR, resolveFfmpeg, ensureYtDlp, clearTmp };
