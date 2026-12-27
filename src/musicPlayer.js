const {
  AudioPlayerStatus,
  NoSubscriberBehavior,
  VoiceConnectionStatus,
  createAudioPlayer,
  createAudioResource,
  demuxProbe,
  entersState,
  joinVoiceChannel,
} = require('@discordjs/voice');
const { isIP } = require('node:net');
const { Readable } = require('node:stream');

const queues = new Map();

function allowedAudioHosts() {
  return new Set(
    (process.env.AUDIO_ALLOWED_HOSTS || '')
      .split(',')
      .map((host) => host.trim().toLowerCase())
      .filter(Boolean),
  );
}

function validateAudioUrl(input) {
  let url;
  try {
    url = new URL(input);
  } catch {
    throw new Error('Provide a valid direct HTTPS audio URL.');
  }

  const host = url.hostname.toLowerCase();
  const unwrappedHost = host.replace(/^\[|\]$/g, '');
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.port ||
    isIP(unwrappedHost) !== 0 ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    !allowedAudioHosts().has(host)
  ) {
    throw new Error('That URL is not allowed. Use HTTPS on a host listed in AUDIO_ALLOWED_HOSTS.');
  }

  return url;
}

function getQueue(guildId) {
  if (!queues.has(guildId)) {
    const player = createAudioPlayer({
      behaviors: { noSubscriber: NoSubscriberBehavior.Play },
    });
    const queue = {
      connection: null,
      player,
      tracks: [],
      current: null,
      playing: false,
      loop: false,
      volume: 1,
      lastError: null,
    };

    player.on(AudioPlayerStatus.Idle, () => {
      if (queue.current && queue.loop) {
        queue.tracks.unshift(queue.current);
      }
      queue.current = null;
      queue.playing = false;
      void playNext(guildId);
    });
    player.on('error', (error) => {
      queue.lastError = error.message;
      console.error(`[music:${guildId}] Audio player error:`, error);
    });
    queues.set(guildId, queue);
  }
  return queues.get(guildId);
}

async function openAudioResource(track) {
  const url = validateAudioUrl(track.url);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(new Error('Audio host did not respond in time.')), 20_000);
  let response;
  try {
    response = await fetch(url, {
      headers: { 'User-Agent': 'MusicOnlyDiscordBot/1.0' },
      redirect: 'error',
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeout);
  }

  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`Audio host returned HTTP ${response.status}.`);
  }

  const contentType = response.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase();
  if (!contentType?.startsWith('audio/')) {
    await response.body?.cancel();
    throw new Error('The URL must return an audio/* Content-Type.');
  }
  if (!response.body) {
    throw new Error('The audio host returned an empty response.');
  }

  const probe = await demuxProbe(Readable.fromWeb(response.body));
  const resource = createAudioResource(probe.stream, {
    inputType: probe.type,
    inlineVolume: true,
  });
  return resource;
}

async function playNext(guildId) {
  const queue = queues.get(guildId);
  if (!queue || queue.tracks.length === 0) {
    if (queue) {
      queue.current = null;
      queue.playing = false;
    }
    return;
  }

  const track = queue.tracks.shift();
  queue.current = track;
  try {
    const resource = await openAudioResource(track);
    resource.volume.setVolume(queue.volume);
    queue.player.play(resource);
    queue.playing = true;
    queue.lastError = null;
  } catch (error) {
    queue.lastError = error.message;
    queue.current = null;
    queue.playing = false;
    console.error(`[music:${guildId}] Could not play ${track.title}:`, error);
    await playNext(guildId);
  }
}

async function connectToVoice(context) {
  const voiceChannel = context.member?.voice?.channel;
  if (!voiceChannel) {
    throw new Error('Join a voice channel first.');
  }

  const queue = getQueue(context.guild.id);
  if (queue.connection && queue.connection.joinConfig.channelId !== voiceChannel.id) {
    if (queue.playing) {
      throw new Error('The bot is already playing in another voice channel.');
    }
    queue.connection.destroy();
    queue.connection = null;
  }

  queue.connection ??= joinVoiceChannel({
    channelId: voiceChannel.id,
    guildId: voiceChannel.guild.id,
    adapterCreator: voiceChannel.guild.voiceAdapterCreator,
    selfDeaf: true,
    selfMute: false,
  });

  try {
    await entersState(queue.connection, VoiceConnectionStatus.Ready, 30_000);
  } catch (error) {
    queue.connection.destroy();
    queue.connection = null;
    throw new Error('Could not connect to voice. Check the bot’s Connect and Speak permissions.', { cause: error });
  }

  queue.connection.subscribe(queue.player);
  return { queue, voiceChannel };
}

async function addTrack(context, input) {
  const url = validateAudioUrl(input);
  const { queue, voiceChannel } = await connectToVoice(context);
  const fileName = url.pathname.split('/').pop() || 'Audio track';
  let title = fileName;
  try {
    title = decodeURIComponent(fileName);
  } catch {
    title = fileName;
  }
  const track = {
    title: title.slice(0, 200),
    url: url.href,
  };
  queue.tracks.push(track);

  if (!queue.playing) {
    await playNext(context.guild.id);
    if (!queue.playing) {
      throw new Error(queue.lastError || 'Unable to start audio playback.');
    }
  }

  return `Queued **${track.title}** in **${voiceChannel.name}**.`;
}

async function connect(context) {
  const { voiceChannel } = await connectToVoice(context);
  return `Connected to **${voiceChannel.name}**.`;
}

function skip(guildId) {
  const queue = queues.get(guildId);
  if (!queue || (!queue.current && queue.tracks.length === 0)) return false;
  queue.current = null;
  queue.player.stop();
  return true;
}

function pause(guildId) {
  return queues.get(guildId)?.player.pause() ?? false;
}

function resume(guildId) {
  return queues.get(guildId)?.player.unpause() ?? false;
}

function setLoop(guildId, enabled) {
  const queue = getQueue(guildId);
  queue.loop = enabled;
  return queue.loop;
}

function setVolume(guildId, value) {
  const queue = getQueue(guildId);
  queue.volume = Math.max(0, Math.min(2, value / 100));
  return Math.round(queue.volume * 100);
}

function status(guildId) {
  const queue = queues.get(guildId);
  return queue
    ? {
        current: queue.current,
        tracks: queue.tracks,
        loop: queue.loop,
        volume: Math.round(queue.volume * 100),
        playing: queue.playing,
        paused: queue.player.state.status === AudioPlayerStatus.Paused,
      }
    : null;
}

function stop(guildId) {
  const queue = queues.get(guildId);
  if (!queue) return false;
  queue.tracks = [];
  queue.current = null;
  queue.playing = false;
  queue.player.stop();
  return true;
}

function leave(guildId) {
  const queue = queues.get(guildId);
  if (!queue) return false;
  queue.player.stop();
  queue.connection?.destroy();
  queue.current = null;
  queue.tracks = [];
  queue.playing = false;
  queues.delete(guildId);
  return true;
}

function list(guildId) {
  return queues.get(guildId)?.tracks ?? [];
}

function removeTrackAt(guildId, index) {
  const queue = queues.get(guildId);
  if (!queue || !Number.isInteger(index) || index < 0 || index >= queue.tracks.length) return null;
  return queue.tracks.splice(index, 1)[0];
}

module.exports = {
  addTrack,
  connect,
  leave,
  list,
  pause,
  removeTrackAt,
  resume,
  setLoop,
  setVolume,
  skip,
  status,
  stop,
  validateAudioUrl,
};
