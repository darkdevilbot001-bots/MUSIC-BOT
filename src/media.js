// Song lookup (yt-dlp) and audio decoding (FFmpeg).
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { PassThrough } = require('node:stream');
const { ROOT, TMP_DIR } = require('./tools');
const { createWritableCookieCopy } = require('./cookieFile');

const tools = { ffmpeg: 'ffmpeg', ytdlp: 'yt-dlp' };
const START_TIMEOUT_MS = 60_000;
const FORMAT = 'bestaudio[acodec=opus]/bestaudio/best';
const REUSE_MS = 60 * 60_000;     // YouTube audio addresses expire after some hours
const cache = new Map();          // recent lookups, so repeated requests answer at once

function ytdlpArgs() {
  const args = [
    '--ignore-config',
    '--js-runtimes', `node:${process.execPath}`,   // needed by YouTube
    '--use-extractors', 'default,-generic',        // only known music/video sites
    '--socket-timeout', '15',
    '--cache-dir', path.join(ROOT, 'bin', 'cache')   // keeps YouTube's player data between songs
  ];
  if (tools.ffmpeg !== 'ffmpeg') args.push('--ffmpeg-location', tools.ffmpeg);   // for live streams
  const cookies = process.env.YTDLP_COOKIES || path.join(ROOT, 'cookies.txt');
  if (fs.existsSync(cookies)) args.push('--cookies', cookies);
  return args;
}

function spawnTool(command, args) {
  let cookieCopy;
  const cookieIndex = command === tools.ytdlp ? args.indexOf('--cookies') : -1;
  if (cookieIndex !== -1) {
    cookieCopy = createWritableCookieCopy(args[cookieIndex + 1], TMP_DIR);
    args = args.slice();
    args[cookieIndex + 1] = cookieCopy.path;
  }

  let child;
  try {
    child = spawn(command, args, { stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, TMPDIR: TMP_DIR } });
  } catch (err) {
    cookieCopy?.cleanup();
    throw err;
  }
  if (cookieCopy) {
    child.once('error', cookieCopy.cleanup);
    child.once('close', cookieCopy.cleanup);
  }
  return child;
}

// Keeps the last part of a process's error output.
function collectErrors(child) {
  let text = '';
  child.stderr.on('data', chunk => { text = (text + chunk).slice(-4000); });
  return () => text.trim();
}

function explain(stderr, fallback) {
  if (/sign in to confirm|not a bot/i.test(stderr)) {
    return 'YouTube is blocking this server. Add a cookies.txt file (see README).';
  }
  if (/unsupported url|no suitable extractor/i.test(stderr)) return 'That link is not supported.';
  const line = stderr.split('\n').find(l => l.startsWith('ERROR:'));
  return line ? line.replace(/^ERROR:\s*/, '').slice(0, 300) : fallback;
}

// Spotify audio cannot be streamed, so find the same song on YouTube by its name and artist.
async function spotifySearch(link) {
  if (!/\/track\//.test(link)) throw new Error('Only single Spotify song links work, not albums or playlists.');
  const get = url => fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; Discordbot/2.0)' }, signal: AbortSignal.timeout(15_000) });
  const decode = t => t.replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&');
  const page = await get(link);
  const html = page.ok ? await page.text() : '';
  const meta = name => html.match(new RegExp(`property="og:${name}" content="([^"]*)"`))?.[1];
  let title = meta('title'), artist = meta('description')?.split(' · ')[0];
  if (!title) {
    const res = await get(`https://open.spotify.com/oembed?url=${encodeURIComponent(link)}`);
    if (!res.ok) throw new Error('Could not read that Spotify link.');
    ({ title } = await res.json());
    artist = '';
  }
  if (!title) throw new Error('Could not read that Spotify link.');
  return decode(`${title} ${artist || ''}`).trim();
}

const youtubeId = url => String(url).match(/(?:[?&]v=|youtu\.be\/|\/shorts\/|\/live\/)([\w-]{11})/)?.[1];
// Same song, different upload: compare titles without brackets, punctuation or case.
const songKey = title => String(title).toLowerCase()
  .replace(/\([^)]*\)|\[[^\]]*\]/g, '').replace(/[^\p{L}\p{M}\p{N}]/gu, '');

function ytJson(args) {
  return new Promise((resolve, reject) => {
    const child = spawnTool(tools.ytdlp, [...ytdlpArgs(), '--dump-single-json', '--flat-playlist', ...args]);
    const errors = collectErrors(child);
    let out = '';
    const timer = setTimeout(() => child.kill('SIGKILL'), START_TIMEOUT_MS);
    child.stdout.on('data', chunk => { out += chunk; });
    child.on('error', err => { clearTimeout(timer); reject(err); });
    child.on('close', code => {
      clearTimeout(timer);
      if (code !== 0) {
        console.error('[search] yt-dlp failed:', errors() || `exit code ${code}`);
        return reject(new Error(explain(errors(), 'Song lookup failed or timed out.')));
      }
      try { resolve(JSON.parse(out)); } catch { reject(new Error('Could not read the song information.')); }
    });
  });
}

// A full lookup is kept (without its bulky parts) so playback does not repeat it.
function reusable(v) {
  if (!v.formats) return {};
  const { automatic_captions, subtitles, heatmap, ...info } = v;
  return { info, infoAt: Date.now() };
}
const fresh = track => Boolean(track.info) && Date.now() - track.infoAt < REUSE_MS;

// Looks up a song's audio ahead of time, so it starts quickly when its turn comes.
function prefetch(track) {
  if (!track || fresh(track) || track.prefetching) return track?.prefetching;
  track.prefetching = ytJson(['--no-playlist', '-f', FORMAT, '--', track.url])
    .then(v => Object.assign(track, reusable(v)))
    .catch(() => {})              // playback does a normal lookup instead
    .finally(() => { delete track.prefetching; });
  return track.prefetching;
}

// Downloads the next song's audio while the current one plays, so it can start at once.
function removeFiles(file) {
  for (const name of [file, `${file}.part`]) {
    try { fs.rmSync(name, { force: true }); } catch {}   // still in use; cleared at next start
  }
}

function preload(track) {
  if (!track || track.download) return;
  if (String(process.env.PRELOAD).toLowerCase() === 'false') return void prefetch(track);
  const file = path.join(TMP_DIR, `next-${crypto.randomUUID()}.audio`);
  const job = { file, ready: false, cancelled: false, child: null };
  track.download = job;
  (async () => {
    await prefetch(track);
    const duration = track.duration || track.info?.duration;
    // Live streams and very long videos are streamed as before.
    if (job.cancelled || track.info?.is_live || !(duration > 0 && duration <= 900)) return;
    const infoFile = `${file}.json`;
    let source = ['--', track.url];
    if (fresh(track)) {
      fs.writeFileSync(infoFile, JSON.stringify(track.info));
      source = ['--load-info-json', infoFile];
    }
    job.child = spawnTool(tools.ytdlp, [
      ...ytdlpArgs(), '-f', FORMAT, '--no-playlist', '--quiet', '--no-progress',
      '--max-filesize', '60M', '-o', file, ...source
    ]);
    job.child.stdin.end();
    job.child.stdout.resume();
    job.child.stderr.resume();
    const code = await new Promise(resolve => {
      job.child.on('error', () => resolve(1));
      job.child.on('close', resolve);
    });
    fs.rmSync(infoFile, { force: true });
    job.ready = !job.cancelled && code === 0 && fs.existsSync(file);
    if (!job.ready) removeFiles(file);
  })().catch(() => removeFiles(file));
}

function discard(track) {
  const job = track?.download;
  if (!job) return;
  delete track.download;
  job.cancelled = true;
  job.child?.kill('SIGKILL');
  removeFiles(job.file);
}

// The finished download, or null. An unfinished one is cancelled and the song is streamed.
function takeFile(track) {
  const job = track.download;
  if (job?.ready && fs.existsSync(job.file)) {
    delete track.download;
    return job.file;
  }
  discard(track);
  return null;
}

function toTrack(v, requester) {
  const url = v?.webpage_url || v?.url;
  if (!url) return null;
  return {
    title: v.title || 'Unknown title',
    url,
    duration: v.duration,
    thumbnail: v.thumbnail || v.thumbnails?.at(-1)?.url,
    artist: v.channel || v.uploader,
    requester,
    ...reusable(v)
  };
}

// Picks the next autoplay song from YouTube's "Mix" list for the last song.
async function getRelated(seed, history) {
  let id = youtubeId(seed.url);
  if (!id) id = youtubeId((await getTrack(`${seed.title} ${seed.artist || ''}`, seed.requester)).url);
  if (!id) return null;
  const info = await ytJson(['--yes-playlist', '--playlist-end', '25', '--', `https://www.youtube.com/watch?v=${id}&list=RD${id}`]);
  const played = new Set(history.flatMap(t => [youtubeId(t.url) || t.url, songKey(t.title)]));
  const next = (info.entries || []).find(v => v?.id && v.id !== id
    && !played.has(v.id) && !played.has(songKey(v.title))
    && (!v.duration || (v.duration >= 60 && v.duration <= 600)));   // skips shorts and hour-long mixes
  return next ? toTrack(next, 'Autoplay') : null;
}

async function getTrack(query, requester) {
  const key = query.trim();
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < REUSE_MS) return { ...hit.track, requester };
  if (/^https?:\/\/open\.spotify\.com\//i.test(query)) query = await spotifySearch(query);
  const target = /^https?:\/\//i.test(query) ? query : `ytsearch1:${query}`;
  const info = await ytJson(['--no-playlist', '--', target]);
  const track = toTrack(info.entries ? info.entries.find(Boolean) : info, requester);
  if (!track) throw new Error('No matching song found. Try a different title or link.');
  if (cache.size >= 50) cache.delete(cache.keys().next().value);
  cache.set(key, { at: Date.now(), track: { ...track } });
  return track;
}

// Loud and clear, always on: removes rumble, lifts voice detail, evens out quiet songs
// and limits peaks so it does not crackle.
const FILTER = 'highpass=f=30,equalizer=f=3000:t=q:w=1:g=2,treble=g=1.5,'
  + 'loudnorm=I=-9:TP=-1.5:LRA=11,alimiter=limit=0.89:level=false';

async function createStream(track, { signal } = {}) {
  if (track.prefetching) await track.prefetching;
  const saved = takeFile(track);
  if (saved) {
    try {
      return await startStream(null, signal, saved);
    } catch (err) {
      removeFiles(saved);
      if (signal?.aborted) throw err;
      console.warn('[stream] Downloaded song did not play, streaming it instead.');
    }
  }
  if (fresh(track)) {
    const file = path.join(TMP_DIR, `info-${crypto.randomUUID()}.json`);
    try {
      fs.writeFileSync(file, JSON.stringify(track.info));
      return await startStream(['--load-info-json', file], signal);
    } catch (err) {
      if (signal?.aborted) throw err;
      console.warn('[stream] Saved song info did not work, looking it up again.');
      delete track.info;
    } finally {
      fs.rmSync(file, { force: true });
    }
  }
  return startStream(['--', track.url], signal);
}

// Resolves once real audio is flowing, so failures are reported instead of playing silence.
function startStream(source, signal, savedFile) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new Error('Cancelled'));
    const ytdlp = savedFile ? null : spawnTool(tools.ytdlp, [
      ...ytdlpArgs(), '-f', FORMAT, '--no-playlist', '--quiet', '--no-progress',
      '--retries', '10', '--fragment-retries', '10', '-o', '-', ...source
    ]);
    const ffmpeg = spawnTool(tools.ffmpeg, [
      '-hide_banner', '-loglevel', 'warning', '-i', savedFile || 'pipe:0',
      '-vn', '-sn', '-dn', '-af', FILTER,
      '-ac', '2', '-ar', '48000', '-f', 's16le', 'pipe:1'
    ]);
    // About 20 seconds of buffered audio, to ride out network hiccups.
    const output = new PassThrough({ highWaterMark: 4 * 1024 * 1024 });
    const ytdlpErrors = ytdlp ? collectErrors(ytdlp) : () => '';
    if (savedFile) ffmpeg.once('close', () => removeFiles(savedFile));
    const ffmpegErrors = collectErrors(ffmpeg);
    let started = false, destroyed = false;

    const destroy = () => {
      if (destroyed) return;
      destroyed = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      for (const child of [ytdlp, ffmpeg].filter(Boolean)) {
        if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
      }
      output.destroy();
    };
    const fail = message => {
      if (destroyed || started) return;
      destroy();
      reject(new Error(message));
    };
    const onAbort = () => fail('Cancelled');
    const timer = setTimeout(() => {
      console.error('[stream] Timed out.', ytdlpErrors(), ffmpegErrors());
      fail('Timed out waiting for audio.');
    }, START_TIMEOUT_MS);
    signal?.addEventListener('abort', onAbort, { once: true });

    // Broken pipes are normal when a song is skipped.
    ffmpeg.stdin.on('error', () => {});
    if (ytdlp) {
      ytdlp.stdin.end();
      ytdlp.stdout.on('error', () => {});
      ytdlp.stdout.pipe(ffmpeg.stdin);
      ytdlp.on('error', err => fail(`Could not start yt-dlp: ${err.message}`));
      ytdlp.on('close', code => {
        if (code && !destroyed) console.error(`[stream] yt-dlp exited with code ${code}: ${ytdlpErrors()}`);
      });
    }
    ffmpeg.on('error', err => fail(`Could not start FFmpeg: ${err.message}`));

    ffmpeg.stdout.once('data', chunk => {
      if (destroyed) return;
      started = true;
      clearTimeout(timer);
      output.write(chunk);
      ffmpeg.stdout.pipe(output);
      resolve({ output, destroy });
    });

    ffmpeg.on('close', code => {
      if (destroyed) return;
      // If yt-dlp failed, FFmpeg only got empty input; yt-dlp's message is the useful one.
      if (code && (started || !ytdlp || ytdlp.exitCode === 0)) console.error(`[ffmpeg] exited with code ${code}: ${ffmpegErrors()}`);
      if (!started) {
        // Give yt-dlp a moment to finish writing its error message.
        const report = () => fail(explain(ytdlpErrors(), 'No audio was received from the site.'));
        if (ytdlp && ytdlp.exitCode === null && ytdlp.signalCode === null) {
          ytdlp.once('close', report);
          setTimeout(report, 3000).unref();
        } else report();
      }
    });
  });
}

module.exports = { tools, FILTER, getTrack, getRelated, prefetch, preload, discard, createStream };
