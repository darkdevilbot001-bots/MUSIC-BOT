const {
  AudioPlayerStatus,
  NoSubscriberBehavior,
  VoiceConnectionStatus,
  createAudioPlayer,
  createAudioResource,
  demuxProbe,
  entersState,
  joinVoiceChannel
} = require('@discordjs/voice');
const https = require('node:https');

const queues = new Map();
const observedConnections = new WeakSet();

async function searchArchive(query, limit = 5) {
  const { searchInternetArchive } = await import('./internetArchive.js');
  return searchInternetArchive(query, limit);
}

function requestAudioResponse(url, redirects = 3) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return Promise.reject(new Error('Internet Archive returned an invalid audio URL'));
  }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
    return Promise.reject(new Error('Internet Archive returned an unsupported audio URL'));
  }

  return new Promise((resolve, reject) => {
    const request = https.get(parsed, { headers: { 'User-Agent': 'music-bot' } }, (response) => {
      const status = response.statusCode || 0;
      if (status >= 300 && status < 400 && response.headers.location) {
        response.resume();
        if (redirects <= 0) {
          reject(new Error('Audio URL redirected too many times'));
          return;
        }
        requestAudioResponse(new URL(response.headers.location, parsed).href, redirects - 1).then(resolve, reject);
        return;
      }
      if (status < 200 || status >= 400) {
        response.resume();
        reject(new Error(`Internet Archive audio returned HTTP ${status}`));
        return;
      }
      resolve(response);
    });
    request.setTimeout(15_000, () => request.destroy(new Error('Internet Archive audio request timed out')));
    request.on('error', reject);
  });
}

function getQueue(guildId) {
  if (!queues.has(guildId)) {
    const player = createAudioPlayer({ behaviors: { noSubscriber: NoSubscriberBehavior.Play } });
    const queue = {
      connection: null,
      player,
      tracks: [],
      current: null,
      playing: false,
      loading: false,
      generation: 0,
      loop: false,
      volume: 1,
      lastError: null,
      autoplay: process.env.AUTOPLAY === 'true'
    };
    player.on(AudioPlayerStatus.Idle, async () => {
      await onTrackEnd(guildId);
      await playNext(guildId);
    });
    player.on(AudioPlayerStatus.Playing, () => console.log(`[music:${guildId}] AudioPlayer is PLAYING audio.`));
    player.on('error', (error) => console.error(`[music:${guildId}] player error: ${error.message}`));
    queues.set(guildId, queue);
  }
  return queues.get(guildId);
}

function observeConnection(connection, guildId) {
  if (observedConnections.has(connection)) return;
  observedConnections.add(connection);
  connection.on('stateChange', (oldState, newState) => {
    console.log(`[voice:${guildId}] ${oldState.status} -> ${newState.status}`);
  });
  connection.on('error', (error) => {
    if (error.code !== 'ABORT_ERR') {
      console.error(`[voice:${guildId}] connection error: ${error.message}`);
    }
  });
}

async function ensureConnection(context) {
  const guild = context.guild;
  const voiceChannel = context.member?.voice?.channel;
  if (!voiceChannel) throw new Error('Join a voice channel first.');

  const queue = getQueue(guild.id);
  if (queue.connection?.joinConfig.channelId &&
      queue.connection.joinConfig.channelId !== voiceChannel.id &&
      queue.connection.state.status !== VoiceConnectionStatus.Destroyed) {
    throw new Error('I am already connected to a different voice channel.');
  }

  if (!queue.connection || queue.connection.state.status === VoiceConnectionStatus.Destroyed) {
    queue.connection = joinVoiceChannel({
      channelId: voiceChannel.id,
      guildId: guild.id,
      adapterCreator: voiceChannel.guild.voiceAdapterCreator,
      selfDeaf: true,
      selfMute: false
    });
    observeConnection(queue.connection, guild.id);
  }

  try {
    await entersState(queue.connection, VoiceConnectionStatus.Ready, 30_000);
  } catch {
    queue.connection.destroy();
    queue.connection = null;
    throw new Error('Discord voice connection failed. Check Connect, Speak, and Use Voice Activity permissions.');
  }
  queue.connection.subscribe(queue.player);
  return { queue, voiceChannel };
}

async function playNext(guildId) {
  const queue = queues.get(guildId);
  if (!queue || queue.loading || queue.playing) return;

  queue.loading = true;
  queue.playing = false;
  try {
    while (queue.tracks.length) {
      const track = queue.tracks.shift();
      const generation = queue.generation;
      queue.current = track;
      let response;
      try {
        response = await requestAudioResponse(track.streamUrl);
        if (queues.get(guildId) !== queue) {
          response.destroy();
          return;
        }
        if (generation !== queue.generation) {
          response.destroy();
          if (queue.current === track) queue.current = null;
          continue;
        }

        const probe = await demuxProbe(response);
        if (queues.get(guildId) !== queue) {
          probe.stream.destroy();
          return;
        }
        if (generation !== queue.generation) {
          probe.stream.destroy();
          if (queue.current === track) queue.current = null;
          continue;
        }

        const resource = createAudioResource(probe.stream, {
          inputType: probe.type,
          inlineVolume: true
        });
        resource.volume.setVolume(queue.volume);
        queue.player.play(resource);
        queue.playing = true;
        queue.lastError = null;
        console.log(`[music:${guildId}] Playing Internet Archive: ${track.title}`);
        return;
      } catch (error) {
        response?.destroy();
        if (queues.get(guildId) !== queue) return;
        if (generation !== queue.generation) {
          if (queue.current === track) queue.current = null;
          continue;
        }
        queue.lastError = error.message || String(error);
        if (queue.current === track) queue.current = null;
        console.error(`[music:${guildId}] Internet Archive playback failed: ${queue.lastError}`);
      }
    }
    queue.current = null;
  } finally {
    queue.loading = false;
  }
}

async function onTrackEnd(guildId) {
  const queue = queues.get(guildId);
  if (!queue || !queue.current) return;

  const finishedTrack = queue.current;
  queue.current = null;
  queue.playing = false;
  if (queue.loop) {
    queue.tracks.unshift(finishedTrack);
  } else if (queue.tracks.length === 0 && queue.autoplay) {
    try {
      const relatedTracks = await searchArchive(finishedTrack.title, 5);
      const nextTrack = relatedTracks.find((track) => track.url !== finishedTrack.url);
      if (nextTrack && !queue.current && !queue.playing && queue.tracks.length === 0 && queue.autoplay) {
        queue.tracks.push(nextTrack);
      }
    } catch (error) {
      console.error(`[music:${guildId}] Internet Archive autoplay search failed: ${error.message}`);
    }
  }
}

async function addTrack(context, query) {
  if (!context.member?.voice?.channel) return 'Join a voice channel first.';

  const searchQuery = String(query || '').trim();
  if (!searchQuery) return 'Enter a song or artist to search.';

  let track;
  try {
    [track] = await searchArchive(searchQuery, 1);
  } catch (error) {
    console.error(`[music] Internet Archive search failed: ${error.message}`);
    return 'Internet Archive search failed. Try again in a moment.';
  }
  if (!track) {
    return `No licensed Internet Archive audio matched: **${searchQuery}**.`;
  }

  let queue;
  try {
    ({ queue } = await ensureConnection(context));
  } catch (error) {
    return error.message;
  }

  queue.tracks.push(track);
  if (!queue.playing) {
    await playNext(context.guild.id);
    if (!queue.playing) {
      return `Could not play that archive track. ${queue.lastError || 'Try another search.'}`;
    }
  }
  return `Queued: **${track.title}**`;
}

async function connect(context) {
  try {
    const { voiceChannel } = await ensureConnection(context);
    return `Connected to **${voiceChannel.name}**. Use \`/play\` to search Internet Archive.`;
  } catch (error) {
    return error.message;
  }
}

function skip(guildId) {
  const queue = queues.get(guildId);
  if (!queue || (!queue.current && queue.tracks.length === 0)) return false;
  queue.generation++;
  queue.current = null;
  queue.playing = false;
  const wasPlaying = queue.player.state.status !== AudioPlayerStatus.Idle;
  queue.player.stop();
  if (!wasPlaying) void playNext(guildId);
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
  queue.loop = Boolean(enabled);
  return queue.loop;
}

function setVolume(guildId, value) {
  const queue = getQueue(guildId);
  queue.volume = Math.max(0, Math.min(1, value / 100));
  return Math.round(queue.volume * 100);
}

function status(guildId) {
  const queue = queues.get(guildId);
  return queue ? {
    current: queue.current,
    tracks: queue.tracks,
    loop: queue.loop,
    autoplay: queue.autoplay,
    volume: Math.round(queue.volume * 100),
    playing: queue.playing,
    paused: queue.player.state.status === AudioPlayerStatus.Paused
  } : null;
}

function stop(guildId) {
  const queue = queues.get(guildId);
  if (!queue) return false;
  queue.generation++;
  queue.tracks = [];
  queue.current = null;
  queue.playing = false;
  queue.player.stop();
  return true;
}

function leave(guildId) {
  const queue = queues.get(guildId);
  if (!queue) return false;
  queue.generation++;
  queue.player.stop();
  queue.connection?.destroy();
  queue.current = null;
  queue.tracks = [];
  queue.playing = false;
  queues.delete(guildId);
  return true;
}

function setAutoplay(guildId, enabled) {
  const queue = getQueue(guildId);
  queue.autoplay = Boolean(enabled);
  return queue.autoplay;
}

function shuffle(guildId) {
  const tracks = queues.get(guildId)?.tracks;
  if (!tracks || tracks.length < 2) return 0;
  for (let index = tracks.length - 1; index > 0; index--) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [tracks[index], tracks[swapIndex]] = [tracks[swapIndex], tracks[index]];
  }
  return tracks.length;
}

module.exports = {
  addTrack,
  connect,
  skip,
  pause,
  resume,
  setLoop,
  setVolume,
  status,
  stop,
  leave,
  setAutoplay,
  shuffle
};
