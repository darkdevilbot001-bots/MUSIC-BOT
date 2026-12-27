import {
  Client,
  GatewayIntentBits,
  MessageFlags
} from "discord.js";
import {
  AudioPlayerStatus,
  VoiceConnectionStatus,
  createAudioPlayer,
  createAudioResource,
  joinVoiceChannel,
  entersState,
  StreamType
} from "@discordjs/voice";
import { spawn } from "node:child_process";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import http from "node:http";
import ffmpegPath from "ffmpeg-static";
import path from "node:path";
import fs from "node:fs";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { config, validateConfig } from "./config.js";
import { commands } from "./commands.js";
import { resolveSearchTrack } from "./searchTrack.js";
import { isValidNetscapeCookieFile } from "./youtubeCookies.js";

validateConfig();

// --- YouTube cookie support ---------------------------------------------------
// Accepts either a raw Netscape cookie file (YOUTUBE_COOKIES) or a base64-encoded
// Netscape cookie file (YOUTUBE_COOKIES_B64). Decodes/writes to a temp file so
// yt-dlp can authenticate with YouTube (age-restricted / region-blocked content).
let youtubeCookieFile = null;
let ytCookieContent = config.youtubeCookies;
const youtubeCookiesConfigured = Boolean(ytCookieContent || config.youtubeCookiesB64);
if (!ytCookieContent && config.youtubeCookiesB64) {
  try {
    ytCookieContent = Buffer.from(config.youtubeCookiesB64, "base64").toString("utf8");
  } catch (err) {
    console.warn("Failed to decode YOUTUBE_COOKIES_B64:", err.message);
  }
}
if (ytCookieContent) {
  if (!isValidNetscapeCookieFile(ytCookieContent)) {
    console.warn("YouTube cookies ignored: expected Netscape rows with seven tab-separated fields.");
  } else {
    try {
      youtubeCookieFile = path.join(os.tmpdir(), `youtube-cookies-${process.pid}.txt`);
      fs.writeFileSync(youtubeCookieFile, ytCookieContent, { mode: 0o600 });
      console.log("YouTube cookies configured.");
      process.once("exit", () => fs.rmSync(youtubeCookieFile, { force: true }));
    } catch (err) {
      console.warn("Could not write YouTube cookie file:", err.message);
      youtubeCookieFile = null;
    }
  }
} else {
  console.log("No YouTube cookies configured (YOUTUBE_COOKIES_B64 / YOUTUBE_COOKIES) — YouTube playback may be limited.");
}

const executableName = process.platform === "win32" ? "yt-dlp.exe" : "yt-dlp";
const bundledYtDlpPath = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "bin", executableName);
const YT_DLP_PATH = process.env.YTDLP_PATH ||
  (fs.existsSync(bundledYtDlpPath)
    ? bundledYtDlpPath
    : path.join(os.tmpdir(), "music-bot", executableName));
let ytDlpDownload;

async function ensureYtDlp() {
  if (fs.existsSync(YT_DLP_PATH)) return;
  if (!ytDlpDownload) {
    ytDlpDownload = (async () => {
      const asset = {
        win32: "yt-dlp.exe",
        linux: "yt-dlp",
        darwin: "yt-dlp_macos"
      }[process.platform];
      if (!asset) {
        throw new Error(`Unsupported platform: ${process.platform}`);
      }

      fs.mkdirSync(path.dirname(YT_DLP_PATH), { recursive: true });
      const temporaryPath = `${YT_DLP_PATH}.${process.pid}.download`;
      const response = await fetch(
        `https://github.com/yt-dlp/yt-dlp/releases/latest/download/${asset}`,
        { signal: AbortSignal.timeout(120_000), headers: { "User-Agent": "music-bot" } }
      );
      if (!response.ok) {
        throw new Error(`GitHub returned HTTP ${response.status} ${response.statusText}`);
      }
      if (!response.body) {
        throw new Error("GitHub returned an empty yt-dlp download");
      }
      try {
        await pipeline(Readable.fromWeb(response.body), fs.createWriteStream(temporaryPath, { mode: 0o755 }));
        if (process.platform !== "win32") fs.chmodSync(temporaryPath, 0o755);
        fs.renameSync(temporaryPath, YT_DLP_PATH);
      } catch (error) {
        fs.rmSync(temporaryPath, { force: true });
        throw error;
      }
      console.log(`Downloaded yt-dlp for ${process.platform}.`);
    })().catch((error) => {
      ytDlpDownload = null;
      throw new Error(`Could not download yt-dlp for ${process.platform}: ${error.message || String(error)}`);
    });
  }
  await ytDlpDownload;
}

// Spawn yt-dlp and capture stdout/stderr as text.
async function runYtDlp(args) {
  await ensureYtDlp();
  return new Promise((resolve, reject) => {
    const proc = spawn(YT_DLP_PATH, args, { stdio: ["pipe", "pipe", "pipe"] });
    let out = "", err = "";
    proc.stdout.on("data", (d) => { out += d.toString(); });
    proc.stderr.on("data", (d) => { err += d.toString(); });
    proc.on("close", (code) => {
      if (code === 0) resolve({ stdout: out, stderr: err });
      else reject(new Error(`yt-dlp exited with code ${code}`));
    });
    proc.on("error", reject);
  });
}

process.on("unhandledRejection", (reason) => console.error("Unhandled rejection:", reason));
process.on("uncaughtException", (error) => console.error("Uncaught exception:", error));

// Bind an HTTP health endpoint when PORT is provided (required by Render Web Services).
if (process.env.PORT) {
  http.createServer((_req, res) => {
    res.writeHead(200, { "Content-Type": "text/plain" });
    res.end("KENZO MUSIC OK");
  }).listen(Number(process.env.PORT), "0.0.0.0", () => {
    console.log(`Health server listening on port ${process.env.PORT}`);
  });
}

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates]
});

const players = new Map();
const formatTime = (seconds = 0) => {
  const value = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(value / 3600);
  const minutes = Math.floor((value % 3600) / 60);
  const secs = String(value % 60).padStart(2, "0");
  return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${secs}` : `${minutes}:${secs}`;
};

const appEmojis = new Map();
const resolveEmoji = (key, fallback) => {
  const custom = appEmojis.get(key) || client.emojis.cache.find((e) => e.name.toLowerCase() === key);
  return custom ? { id: custom.id, name: custom.name, animated: Boolean(custom.animated) } : { name: fallback };
};
const headerEmoji = (key, fallback) => {
  const custom = appEmojis.get(key) || client.emojis.cache.find((e) => e.name.toLowerCase() === key);
  return custom ? `<${custom.animated ? "a" : ""}:${custom.name}:${custom.id}>` : fallback;
};

const button = (customId, label, emojiKey, fallbackEmoji, style = 2) => ({
  type: 2,
  custom_id: customId,
  label,
  emoji: resolveEmoji(emojiKey, fallbackEmoji),
  style
});

const getElapsedSeconds = (state) => {
  const total = state?.current?.duration || 0;
  const played = Math.floor((state?.audioPlayer?.state?.resource?.playbackDuration || 0) / 1000);
  const elapsed = Math.max(0, (state?.seekOffset || 0) + played);
  return total ? Math.min(total, elapsed) : elapsed;
};

const progressBar = (state) => {
  const total = state?.current?.duration || 0;
  if (!total) return "";
  const elapsed = getElapsedSeconds(state);
  const size = 14;
  const filled = Math.min(size, Math.max(0, Math.round((elapsed / total) * size)));
  const bar = "▰".repeat(filled) + "▱".repeat(size - filled);
  return `\n\`${formatTime(elapsed)}\` ${bar} \`${formatTime(total)}\``;
};

const controls = (state) => {
  const isPaused = state?.audioPlayer?.state?.status === AudioPlayerStatus.Paused;
  const track = state?.current;
  const header = isPaused
    ? `### ${headerEmoji("paused", "⏸️")} **Paused**`
    : `### ${headerEmoji("playing", "🎵")} **Now Playing**`;
  const nextLine = state?.queue?.length ? `\n-# ✦ **Next Up:** ${state.queue[0].title}` : "";
  const body = track
    ? `${header}\n**[${track.title}](${track.url})**\n-# ✦ **Artist:** ${track.author}\n-# ✦ **Queue:** \`${state.queue.length}\`  •  **Vol:** \`${state.volume}%\`  •  **Loop:** ${state.loop ? "`On`" : "`Off`"}  •  **Auto:** ${state.autoplay ? "`On`" : "`Off`"}  •  **24/7:** ${state.stay247 ? "`On`" : "`Off`"}\n-# ✦ **By:** ${state.requester || "Unknown"}${nextLine}${progressBar(state)}`
    : `### ${headerEmoji("playing", "🎵")} **Now Playing**\n\nNothing is playing right now.`;

  return [
    {
      type: 17,
      accent_color: isPaused ? 0x99AAB5 : 0xF59E0B,
      components: [
        track?.thumbnail
          ? {
              type: 9,
              components: [{ type: 10, content: body }],
              accessory: { type: 11, media: { url: track.thumbnail } }
            }
          : { type: 10, content: body },
        { type: 14, divider: true, spacing: 2 },
        {
          type: 1,
          components: [
            button("open_previous", "Prev", "prev", "⏮️"),
            button("open_back10", "-10s", "back10", "⏪"),
            button("open_pause", isPaused ? "Play" : "Pause", isPaused ? "play" : "pause", isPaused ? "▶️" : "⏸️", isPaused ? 3 : 1),
            button("open_forward10", "+10s", "forward10", "⏩"),
            button("open_next", "Next", "next", "⏭️")
          ]
        },
        {
          type: 1,
          components: [
            button("open_replay", "Replay", "replay", "🔁"),
            button("open_skip", "Skip", "skip", "⏭️"),
            button("open_stop", "Stop", "stop", "⏹️", 4),
            button("open_loop", state?.loop ? "Loop: On" : "Loop", "loop", "🔂", state?.loop ? 3 : 2),
            button("open_queue", "Queue", "queue", "📜")
          ]
        }
      ]
    }
  ];
};

const trackCache = new Map();
let scClientId = null;

async function getSoundCloudClientId(forceRefresh = false) {
  if (scClientId && !forceRefresh) return scClientId;
  const html = await fetch("https://soundcloud.com/").then((r) => r.text());
  const scripts = [...html.matchAll(/src="(https:\/\/a-v2\.sndcdn\.com\/assets\/[^"]+\.js)"/g)].map((m) => m[1]);
  for (const scriptUrl of scripts.slice(-4)) {
    const js = await fetch(scriptUrl).then((r) => r.text());
    const match = js.match(/client_id:"([a-zA-Z0-9]{20,40})"/);
    if (match) {
      scClientId = match[1];
      return scClientId;
    }
  }
  throw new Error("Could not resolve SoundCloud client_id");
}

// Fast SoundCloud API v2 search (<1s) returning metadata and a direct ffmpeg-playable stream URL.
async function resolveSoundCloud(query) {
  let cid = await getSoundCloudClientId();
  let res = await fetch(`https://api-v2.soundcloud.com/search/tracks?q=${encodeURIComponent(query)}&limit=5&client_id=${cid}`);
  if (res.status === 401 || res.status === 403) {
    cid = await getSoundCloudClientId(true);
    res = await fetch(`https://api-v2.soundcloud.com/search/tracks?q=${encodeURIComponent(query)}&limit=5&client_id=${cid}`);
  }
  if (!res.ok) throw new Error(`SoundCloud search HTTP ${res.status}`);
  const data = await res.json();
  const candidates = (data.collection || []).filter((t) => t?.media?.transcodings?.length && !t.snipped);
  const track = candidates[0] || (data.collection || []).find((t) => t?.media?.transcodings?.length);
  if (!track) throw new Error("No track found on SoundCloud");

  const usable = (track.media?.transcodings || []).filter(
    (x) => x?.url && !String(x.format?.protocol || "").includes("encrypted")
  );
  const transcoding =
    usable.find((x) => x.format?.protocol === "progressive") ||
    usable.find((x) => x.format?.protocol === "hls") ||
    usable[0];
  let streamUrl = null;
  if (transcoding?.url) {
    const streamRes = await fetch(`${transcoding.url}?client_id=${cid}`);
    if (streamRes.ok) {
      const streamData = await streamRes.json();
      streamUrl = streamData?.url || null;
    }
  }

  return {
    title: track.title || "Unknown title",
    author: track.user?.username || "Unknown",
    url: track.permalink_url,
    streamUrl,
    duration: Math.round((track.duration || 0) / 1000),
    thumbnail: track.artwork_url ? track.artwork_url.replace("-large.", "-t500x500.") : null
  };
}

const YOUTUBE_URL_RE = /(?:youtube\.com\/(?:watch\?.*v=|playlist\?|shorts\/|embed\/)|youtu\.be\/|youtube-nocookie\.com)/i;

// Resolve YouTube metadata + a direct audio stream URL using yt-dlp with cookies (if configured).
async function resolveYouTube(query) {
  const args = [
    "--no-warnings",
    "--no-check-certificates",
    "--no-playlist",
    "--dump-single-json",
    "-f", "bestaudio[ext=m4a]/bestaudio/best"
  ];
  if (youtubeCookieFile) {
    args.push("--cookies", youtubeCookieFile);
  }
  args.push(query);

  const { stdout } = await runYtDlp(args);
  let info;
  try {
    info = JSON.parse(stdout.trim().split("\n")[0]);
  } catch (err) {
    throw new Error(`yt-dlp returned invalid JSON: ${err.message}`);
  }
  if (!info.url) {
    throw new Error("yt-dlp did not return a playable audio URL");
  }

  return {
    title: info.title || "Unknown title",
    author: info.uploader || info.artist || info.channel || "Unknown",
    url: info.webpage_url || query,
    streamUrl: info.url || null,
    duration: info.duration ? Math.round(info.duration) : 0,
    thumbnail: info.thumbnail || null,
    source: "youtube",
    youtubeUrl: info.webpage_url || query
  };
}

// Resolve track metadata; use fast SoundCloud API (<1s) when YouTube cookies aren't set on cloud hosts.
async function resolveTrack(query) {
  const cacheKey = query.trim().toLowerCase();
  const cached = trackCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return { ...cached.track };
  }
  const isUrl = /^https?:\/\//i.test(query);
  const isYouTubeUrl = isUrl && YOUTUBE_URL_RE.test(query);


  // YouTube URLs go straight to yt-dlp (authenticated with cookies when provided).
  if (isYouTubeUrl) {
    try {
      const resolved = await resolveYouTube(query);
      trackCache.set(cacheKey, { track: resolved, expiresAt: Date.now() + 5 * 60_000 });
      return { ...resolved };
    } catch (err) {
      throw new Error(`YouTube resolve failed: ${err.message}`);
    }
  }

  try {
    const resolveSoundCloudWithFallback = async (searchQuery) => {
      try {
        return await resolveSoundCloud(searchQuery);
      } catch (err) {
        console.warn("SoundCloud fast lookup missed:", err.message);
        throw err;
      }
    };
    const resolved = isUrl
      ? await resolveSoundCloudWithFallback(query)
      : await resolveSearchTrack(
        query,
        youtubeCookiesConfigured,
        resolveYouTube,
        resolveSoundCloudWithFallback
      );
    trackCache.set(cacheKey, { track: resolved, expiresAt: Date.now() + 5 * 60_000 });
    return { ...resolved };
  } catch (err) {
    throw new Error(`No track found on SoundCloud or YouTube: ${err.message}`);
  }
}

function stopProgressTimer(state) {
  if (state.progressTimer) {
    clearInterval(state.progressTimer);
    state.progressTimer = null;
  }
}

function startProgressTimer(state) {
  stopProgressTimer(state);
  state.progressTimer = setInterval(() => {
    if (!state.current || !state.panelMessage) return;
    if (state.audioPlayer.state.status !== AudioPlayerStatus.Playing) return;
    state.tick = (state.tick || 0) + 1;
    state.panelMessage.edit({
      components: controls(state),
      flags: MessageFlags.IsComponentsV2
    }).catch(() => {});
  }, 5_000);
}

// Extract up to 50 tracks from a SoundCloud playlist URL for fast loading.
async function resolvePlaylist(url) {
  const cid = await getSoundCloudClientId();
  let res = await fetch(`https://api-v2.soundcloud.com/playlists/${new URL(url).path.replace('/', '')}?client_id=${cid}&limit=50`);
  if (res.status === 401 || res.status === 403) {
    cid = await getSoundCloudClientId(true);
    res = await fetch(`https://api-v2.soundcloud.com/playlists/${new URL(url).path.replace('/', '')}?client_id=${cid}&limit=50`);
  }
  if (!res.ok) throw new Error(`SoundCloud playlist HTTP ${res.status}`);
  const data = await res.json();
  const tracks = (data.tracks || []).filter((t) => t?.media?.transcodings?.length && !t.snipped);
  if (!tracks.length) throw new Error("No tracks found in SoundCloud playlist");
  return tracks.map(async (track) => {
    const usable = (track.media?.transcodings || []).filter(
      (x) => x?.url && !String(x.format?.protocol || "").includes("encrypted")
    );
    const transcoding =
      usable.find((x) => x.format?.protocol === "progressive") ||
      usable.find((x) => x.format?.protocol === "hls") ||
      usable[0];
    let streamUrl = null;
    if (transcoding?.url) {
      const streamRes = await fetch(`${transcoding.url}?client_id=${cid}`);
      if (streamRes.ok) {
        const streamData = await streamRes.json();
        streamUrl = streamData?.url || null;
      }
    }
    return {
      title: track.title || "Unknown title",
      author: track.user?.username || "Unknown",
      url: track.permalink_url,
      streamUrl,
      duration: Math.round((track.duration || 0) / 1000),
      thumbnail: track.artwork_url ? track.artwork_url.replace("-large.", "-t500x500.") : null
    };
  });
}

function getState(guildId) {
  let state = players.get(guildId);
  if (!state) {
    state = {
      queue: [],
      current: null,
      connection: null,
      audioPlayer: createAudioPlayer(),
      textId: null,
      voiceChannelId: null,
      loop: false,
      autoplay: false,
      stay247: false,
      volume: 100,
      history: [],
      requester: null,
      seekOffset: 0,
      progressTimer: null,
      suppressHistory: false,
      currentResource: null
    };
    state.audioPlayer.on(AudioPlayerStatus.Idle, async () => {
      stopProgressTimer(state);
      if (state.suppressHistory) {
        state.suppressHistory = false;
        return;
      }
      const finished = state.current;
      if (finished) {
        if (state.loop) {
          state.queue.unshift(finished);
        } else {
          state.history.push(finished);
          if (state.history.length > 25) state.history.shift();
        }
      }
      // If autoplay is enabled and queue is empty, queue a related track by the same artist/title.
      if (!state.queue.length && state.autoplay && finished) {
        try {
          const next = await resolveTrack(`${finished.author} ${finished.title} audio`);
          if (next && next.url !== finished.url) state.queue.push(next);
        } catch (err) {
          console.warn("Autoplay lookup failed:", err.message);
        }
      }
      await playNext(guildId);
      state.panelMessage?.edit({
        components: controls(state),
        flags: MessageFlags.IsComponentsV2
      }).catch(() => {});
    });
    state.audioPlayer.on("stateChange", (oldState, newState) => {
      if (oldState.status !== newState.status) {
        console.log(`AudioPlayer [${guildId}]: ${oldState.status} -> ${newState.status}`);
      }
    });
    state.audioPlayer.on("error", (error) => console.error("Audio player error:", error));
    players.set(guildId, state);
  }
  return state;
}

// Stream directly via ffmpeg from a direct stream URL (SoundCloud free sources or YouTube
// audio extracted with yt-dlp + cookies). Throws if no stream URL is available.
async function createResource(track, seekSeconds = 0, volume = 100) {
  const seekArgs = seekSeconds > 0 ? ["-ss", String(seekSeconds)] : [];
  let ffmpeg;

  if (!track.streamUrl) {
    throw new Error("No stream URL available - only SoundCloud free sources and YouTube (with cookies) are supported");
  }

  ffmpeg = spawn(ffmpegPath, [
    "-reconnect", "1",
    "-reconnect_streamed", "1",
    "-reconnect_delay_max", "5",
    "-user_agent", "Mozilla/5.0",
    ...seekArgs,
    "-i", track.streamUrl,
    "-loglevel", "error",
    "-f", "s16le",
    "-ar", "48000",
    "-ac", "2",
    "pipe:1"
  ]);

  ffmpeg.stdout.on("error", () => {});
  ffmpeg.stderr.on("data", (chunk) => {
    const msg = chunk.toString().trim();
    if (msg) console.error("ffmpeg error:", msg);
  });
  ffmpeg.on("error", (error) => {
    console.error("ffmpeg process error:", error.message);
  });
  ffmpeg.stdout.on("close", () => {
    // cleanup
  });

  const resource = createAudioResource(ffmpeg.stdout, { inputType: StreamType.Raw, inlineVolume: true });
  resource.volume?.setVolume(volume / 100);
  return resource;
}

async function ensureVoiceConnection(guild, voiceChannel, state) {
  state.voiceChannelId = voiceChannel.id;
  const needsJoin =
    !state.connection ||
    state.connection.state.status === VoiceConnectionStatus.Destroyed ||
    state.connection.state.status === VoiceConnectionStatus.Disconnected ||
    state.connection.joinConfig.channelId !== voiceChannel.id;

  if (needsJoin) {
    if (state.connection && state.connection.state.status !== VoiceConnectionStatus.Destroyed) {
      state.connection.destroy();
    }
    state.connection = joinVoiceChannel({
      channelId: voiceChannel.id,
      guildId: guild.id,
      adapterCreator: guild.voiceAdapterCreator,
      selfDeaf: true,
      selfMute: false
    });
    state.connection.on("error", (error) => console.error("Voice connection error:", error.message));
    state.connection.on(VoiceConnectionStatus.Disconnected, async () => {
      try {
        await Promise.race([
          entersState(state.connection, VoiceConnectionStatus.Signalling, 5_000),
          entersState(state.connection, VoiceConnectionStatus.Connecting, 5_000)
        ]);
      } catch {
        if (state.stay247 && state.voiceChannelId) {
          const channel = guild.channels.cache.get(state.voiceChannelId);
          if (channel) {
            state.connection?.destroy();
            state.connection = null;
            await ensureVoiceConnection(guild, channel, state).catch(() => {});
            return;
          }
        }
        stopProgressTimer(state);
        state.queue.length = 0;
        state.current = null;
        state.currentResource = null;
        state.suppressHistory = true;
        state.audioPlayer.stop(true);
        if (state.connection?.state.status !== VoiceConnectionStatus.Destroyed) {
          state.connection?.destroy();
        }
        state.connection = null;
      }
    });
    await entersState(state.connection, VoiceConnectionStatus.Ready, 20_000);
  }
  state.connection.subscribe(state.audioPlayer);
}

async function playNext(guildId, forcedTrack, seekSeconds = 0) {
  const state = players.get(guildId);
  if (!state) return;
  if (forcedTrack) {
    state.queue.unshift(forcedTrack);
  }
  if (!state.queue.length) {
    state.current = null;
    stopProgressTimer(state);
    return;
  }
  const track = state.queue.shift();
  state.current = track;
  state.seekOffset = seekSeconds;
  try {
    const srcLabel = track.source === "youtube" ? "YouTube" : "SoundCloud";
    console.log(`Playing [${srcLabel}] ${track.title} (seek=${seekSeconds}s)`);
    const resource = await createResource(track, seekSeconds, state.volume);
    state.currentResource = resource;
    state.audioPlayer.play(resource);
    startProgressTimer(state);
  } catch (error) {
    console.error("Playback failed:", error);
    const channel = client.channels.cache.get(state.textId);
    channel?.send({ content: `Could not play **${track.title}**: ${error.message}` }).catch(() => {});
  }
}

client.on("interactionCreate", async (interaction) => {
  if (!interaction.isChatInputCommand() && !interaction.isButton()) return;
  try {
  const guildId = interaction.guildId;
  const state = getState(guildId);

  if (interaction.isButton()) {
    if (interaction.customId === "open_pause") {
      if (state.audioPlayer.state.status === AudioPlayerStatus.Paused) {
        state.audioPlayer.unpause();
      } else {
        state.audioPlayer.pause();
      }
      await interaction.update({ components: controls(state), flags: MessageFlags.IsComponentsV2 });
    } else if (interaction.customId === "open_skip" || interaction.customId === "open_next") {
      if (!state.current) {
        await interaction.reply({ content: "Nothing is playing.", flags: MessageFlags.Ephemeral });
        return;
      }
      state.audioPlayer.stop();
      await interaction.deferUpdate();
    } else if (interaction.customId === "open_previous") {
      const prevTrack = state.history.pop();
      if (!prevTrack) {
        await interaction.reply({ content: "No previous track.", flags: MessageFlags.Ephemeral });
        return;
      }
      if (state.current) state.queue.unshift(state.current);
      state.suppressHistory = true;
      state.audioPlayer.stop(true);
      await playNext(guildId, prevTrack, 0);
      await interaction.update({ components: controls(state), flags: MessageFlags.IsComponentsV2 });
    } else if (interaction.customId === "open_back10" || interaction.customId === "open_forward10") {
      if (!state.current) {
        await interaction.reply({ content: "Nothing is playing.", flags: MessageFlags.Ephemeral });
        return;
      }
      const delta = interaction.customId === "open_back10" ? -10 : 10;
      const total = state.current.duration || 0;
      const nextSeek = Math.max(0, total ? Math.min(total - 1, getElapsedSeconds(state) + delta) : getElapsedSeconds(state) + delta);
      state.suppressHistory = true;
      state.audioPlayer.stop(true);
      await playNext(guildId, state.current, nextSeek);
      await interaction.update({ components: controls(state), flags: MessageFlags.IsComponentsV2 });
    } else if (interaction.customId === "open_stop") {
      // Stop playback and clear the queue, but keep the bot connected to the voice channel.
      state.queue.length = 0;
      state.current = null;
      state.currentResource = null;
      stopProgressTimer(state);
      state.suppressHistory = true;
      state.audioPlayer.stop(true);
      await interaction.update({ components: controls(state), flags: MessageFlags.IsComponentsV2 });
    } else if (interaction.customId === "open_queue") {
      await interaction.reply({
        content: state.queue.length ? state.queue.map((track, i) => `${i + 1}. ${track.title}`).join("\n").slice(0, 2000) : "Queue empty.",
        flags: MessageFlags.Ephemeral
      });
    } else if (interaction.customId === "open_loop") {
      state.loop = !state.loop;
      await interaction.update({ components: controls(state), flags: MessageFlags.IsComponentsV2 });
    } else if (interaction.customId === "open_replay") {
      if (state.current) {
        state.suppressHistory = true;
        state.audioPlayer.stop(true);
        await playNext(guildId, state.current, 0);
        await interaction.update({ components: controls(state), flags: MessageFlags.IsComponentsV2 });
      } else {
        await interaction.reply({ content: "Nothing to replay.", flags: MessageFlags.Ephemeral });
      }
    }
    return;
  }

  const command = interaction.commandName;
  if (command === "join") {
    const voiceChannel = interaction.member?.voice?.channel;
    if (!voiceChannel) return interaction.reply({ content: "Join a voice channel first.", flags: MessageFlags.Ephemeral });
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    try {
      await ensureVoiceConnection(interaction.guild, voiceChannel, state);
      await interaction.editReply(`Joined **${voiceChannel.name}**.`);
    } catch (error) {
      await interaction.editReply(`Could not join voice channel: ${error.message}`);
    }
    return;
  }
  if (command === "leave") {
    state.queue.length = 0;
    state.current = null;
    state.currentResource = null;
    stopProgressTimer(state);
    state.suppressHistory = true;
    state.audioPlayer.stop(true);
    state.connection?.destroy();
    state.connection = null;
    await interaction.reply("Left the voice channel.");
    return;
  }
  if (command === "volume") {
    state.volume = interaction.options.getInteger("level", true);
    state.currentResource?.volume?.setVolume(state.volume / 100);
    state.panelMessage?.edit({ components: controls(state), flags: MessageFlags.IsComponentsV2 }).catch(() => {});
    await interaction.reply({ content: `Volume set to **${state.volume}%**.`, flags: MessageFlags.Ephemeral });
    return;
  }
  if (command === "seek") {
    if (!state.current) return interaction.reply({ content: "Nothing is playing.", flags: MessageFlags.Ephemeral });
    const seconds = interaction.options.getInteger("seconds", true);
    const total = state.current.duration || 0;
    const target = total ? Math.min(total - 1, seconds) : seconds;
    state.suppressHistory = true;
    state.audioPlayer.stop(true);
    await playNext(guildId, state.current, target);
    state.panelMessage?.edit({ components: controls(state), flags: MessageFlags.IsComponentsV2 }).catch(() => {});
    await interaction.reply({ content: `Seeked to **${formatTime(target)}**.`, flags: MessageFlags.Ephemeral });
    return;
  }
  if (command === "loop") {
    state.loop = !state.loop;
    state.panelMessage?.edit({ components: controls(state), flags: MessageFlags.IsComponentsV2 }).catch(() => {});
    await interaction.reply({ content: state.loop ? "Loop enabled." : "Loop disabled.", flags: MessageFlags.Ephemeral });
    return;
  }
  if (command === "shuffle") {
    for (let i = state.queue.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [state.queue[i], state.queue[j]] = [state.queue[j], state.queue[i]];
    }
    await interaction.reply({ content: state.queue.length ? `Shuffled **${state.queue.length}** queued tracks.` : "Queue is empty.", flags: MessageFlags.Ephemeral });
    return;
  }
  if (command === "autoplay") {
    state.autoplay = !state.autoplay;
    state.panelMessage?.edit({ components: controls(state), flags: MessageFlags.IsComponentsV2 }).catch(() => {});
    await interaction.reply({ content: state.autoplay ? "Autoplay **enabled**." : "Autoplay **disabled**.", flags: MessageFlags.Ephemeral });
    return;
  }
  if (command === "247") {
    state.stay247 = !state.stay247;
    if (state.stay247 && interaction.member?.voice?.channel && (!state.connection || state.connection.state.status === VoiceConnectionStatus.Destroyed)) {
      await ensureVoiceConnection(interaction.guild, interaction.member.voice.channel, state).catch(() => {});
    }
    state.panelMessage?.edit({ components: controls(state), flags: MessageFlags.IsComponentsV2 }).catch(() => {});
    await interaction.reply({
      content: state.stay247 ? "24/7 mode **enabled** — bot will stay in the voice channel." : "24/7 mode **disabled**.",
      flags: MessageFlags.Ephemeral
    });
    return;
  }
  if (command === "playlist") {
    const voiceChannel = interaction.member?.voice?.channel;
    if (!voiceChannel) return interaction.reply({ content: "Join a voice channel first.", flags: MessageFlags.Ephemeral });
    await interaction.deferReply();
    try {
      const [tracks] = await Promise.all([
        resolvePlaylist(interaction.options.getString("url", true)),
        ensureVoiceConnection(interaction.guild, voiceChannel, state)
      ]);
      state.queue.push(...tracks);
      state.requester = interaction.user.tag;
      state.textId = interaction.channelId;

      const wasIdle = state.audioPlayer.state.status === AudioPlayerStatus.Idle || !state.current;
      if (wasIdle) {
        await playNext(guildId);
      }
      state.panelMessage = await interaction.editReply({
        components: controls(state),
        flags: MessageFlags.IsComponentsV2
      });
      await interaction.followUp({
        content: `Queued **${tracks.length}** tracks from playlist.`,
        flags: MessageFlags.Ephemeral
      });
    } catch (error) {
      console.error("Playlist failed:", error);
      await interaction.editReply(`Could not load playlist: ${error.message}`).catch(() => {});
    }
    return;
  }
  if (command === "queue") {
    await interaction.reply(state.queue.length ? state.queue.map((t, i) => `${i + 1}. ${t.title}`).join("\n").slice(0, 2000) : "Queue empty.");
    return;
  }
  if (command === "nowplaying") {
    await interaction.reply({ components: controls(state), flags: MessageFlags.IsComponentsV2 });
    return;
  }
  if (command === "stop") {
    state.queue.length = 0;
    state.current = null;
    state.currentResource = null;
    stopProgressTimer(state);
    state.suppressHistory = true;
    state.audioPlayer.stop(true);
    await interaction.reply("Stopped playback.");
    return;
  }
  if (["pause", "resume", "skip"].includes(command)) {
    if (command === "pause") state.audioPlayer.pause();
    if (command === "resume") state.audioPlayer.unpause();
    if (command === "skip") state.audioPlayer.stop();
    await interaction.reply(command === "skip" ? "Skipped." : command === "pause" ? "Paused." : "Resumed.");
    return;
  }
  if (command === "play") {
    const voiceChannel = interaction.member?.voice?.channel;
    if (!voiceChannel) return interaction.reply({ content: "Join a voice channel first.", flags: MessageFlags.Ephemeral });
    await interaction.deferReply();
    try {
      // Resolve track metadata and connect to voice in parallel for faster /play response.
      const [track] = await Promise.all([
        resolveTrack(interaction.options.getString("query", true)),
        ensureVoiceConnection(interaction.guild, voiceChannel, state)
      ]);
      state.queue.push(track);
      state.requester = interaction.user.tag;
      state.textId = interaction.channelId;

      const wasIdle = state.audioPlayer.state.status === AudioPlayerStatus.Idle || !state.current;
      if (wasIdle) {
        await playNext(guildId);
        state.panelMessage = await interaction.editReply({
          components: controls(state),
          flags: MessageFlags.IsComponentsV2
        });
      } else {
        state.panelMessage?.edit({
          components: controls(state),
          flags: MessageFlags.IsComponentsV2
        }).catch(() => {});
        state.panelMessage = await interaction.editReply({
          components: controls(state),
          flags: MessageFlags.IsComponentsV2
        });
        await interaction.followUp({
          content: `Added **${track.title}** to queue (#${state.queue.length}).`,
          flags: MessageFlags.Ephemeral
        });
      }
    } catch (error) {
      console.error("Play failed:", error);
      const shortMsg = String(error.message || "Unknown error").split("\n").find((l) => l.includes("ERROR:")) || String(error.message).slice(0, 220);
      await interaction.editReply(`Could not start playback: ${shortMsg}`).catch(() => {});
    }
  }
  } catch (error) {
    if (error?.code !== 10062) {
      console.error("Interaction handler error:", error);
    }
  }
});

client.on("guildCreate", async (guild) => {
  try {
    await guild.commands.set(commands);
    console.log(`Synced slash commands to new guild: ${guild.name} (${guild.id})`);
  } catch (error) {
    console.warn(`Could not sync commands to guild ${guild.id}:`, error.message);
  }
});

client.on("error", (error) => console.error("Discord client error:", error));
client.once("clientReady", async () => {
  getSoundCloudClientId().catch((err) => console.warn("SoundCloud client_id prewarm skipped:", err.message));
  try {
    await client.application.fetch();
    const fetched = await client.application.emojis.fetch();
    for (const emoji of fetched.values()) {
      appEmojis.set(emoji.name.toLowerCase(), emoji);
    }
    console.log(`Loaded ${appEmojis.size} application emojis.`);
  } catch (error) {
    console.warn("Could not fetch application emojis:", error.message);
  }
  try {
    await Promise.all(client.guilds.cache.map((guild) => guild.commands.set(commands)));
    await client.application.commands.set([]);
    console.log(`Synced slash commands to ${client.guilds.cache.size} guild(s).`);
  } catch (error) {
    console.warn("Could not sync guild commands:", error.message);
  }
  console.log(`Logged in as ${client.user.tag}`);
});
console.log("Connecting to Discord...");
client.login(config.token).catch((error) => console.error("Discord login failed:", error));
