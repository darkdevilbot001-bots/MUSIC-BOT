// One GuildPlayer per Discord server: queue, voice connection and playback.
const {
  joinVoiceChannel, createAudioPlayer, createAudioResource, entersState,
  AudioPlayerStatus, VoiceConnectionStatus, StreamType, NoSubscriberBehavior
} = require('@discordjs/voice');
const media = require('./media');

const VOICE_TIMEOUT_MS = Math.max(10_000, Number(process.env.VOICE_TIMEOUT_MS) || 30_000);
const VOICE_DEBUG = String(process.env.VOICE_DEBUG).toLowerCase() === 'true';

class GuildPlayer {
  constructor(guildId, { onUpdate = () => {}, onError = () => {}, canAutoplay = () => true } = {}) {
    this.guildId = guildId;
    this.onUpdate = onUpdate;
    this.onError = onError;
    this.queue = [];
    this.current = null;
    this.connection = null;
    this.stream = null;
    this.resource = null;
    this.abort = null;
    this.loop = false;
    this.volume = 100;          // 100% = 0 dB (original level)
    this.generation = 0;        // changes whenever the current song is replaced
    this.failed = false;
    this.textChannel = null;
    this.panel = null;
    this.autoplay = true;
    this.canAutoplay = canAutoplay;
    this.history = [];          // recent songs, so autoplay does not repeat them
    this.autoFails = 0;
    this.ahead = null;          // next autoplay song, found early
    this.aheadTimer = null;
    this.prepared = null;       // the one song being downloaded in advance
    this.switchAt = null;       // when the last song ended, for the timing log

    // maxMissedFrames: the default (5 = 0.1s) ends a song on the smallest network stall.
    this.player = createAudioPlayer({
      behaviors: { noSubscriber: NoSubscriberBehavior.Pause, maxMissedFrames: 500 }
    });
    this.player.on('stateChange', (oldState, newState) => {
      if (oldState.status !== newState.status) console.log(`[audio:${guildId}] ${oldState.status} -> ${newState.status}`);
      if (newState.status === AudioPlayerStatus.Idle && oldState.status !== AudioPlayerStatus.Idle) {
        this.onTrackEnd(oldState.resource);
      }
    });
    this.player.on('error', err => {
      this.failed = true;
      console.error('[audio] Player error:', err.stack || err.message);
    });
  }

  async connect(channel) {
    const existing = this.connection;
    if (existing && existing.state.status !== VoiceConnectionStatus.Destroyed && existing.joinConfig.channelId === channel.id) {
      return this.waitUntilReady(existing);
    }
    this.connection = null;     // cleared first, so the old connection's events are ignored
    if (existing && existing.state.status !== VoiceConnectionStatus.Destroyed) existing.destroy();

    const connection = joinVoiceChannel({
      channelId: channel.id,
      guildId: this.guildId,
      adapterCreator: channel.guild.voiceAdapterCreator,
      selfDeaf: true,
      debug: VOICE_DEBUG
    });
    this.connection = connection;
    this.bitrate = channel.bitrate;

    connection.on('stateChange', (oldState, newState) => {
      console.log(`[voice:${this.guildId}] ${oldState.status} -> ${newState.status}${newState.closeCode ? ` (code ${newState.closeCode})` : ''}`);
    });
    if (VOICE_DEBUG) connection.on('debug', message => console.log(`[voice-debug] ${message}`));
    connection.on('error', err => console.error('[voice] Connection error:', err.message));
    connection.on(VoiceConnectionStatus.Disconnected, async () => {
      try {
        // Moving between channels recovers by itself; a kick does not.
        await Promise.race([
          entersState(connection, VoiceConnectionStatus.Signalling, 5_000),
          entersState(connection, VoiceConnectionStatus.Connecting, 5_000)
        ]);
      } catch {
        if (connection.state.status !== VoiceConnectionStatus.Destroyed) connection.destroy();
      }
    });
    connection.on(VoiceConnectionStatus.Destroyed, () => {
      if (this.connection !== connection) return;
      this.connection = null;
      this.stop();
      this.onUpdate(this);
    });
    connection.subscribe(this.player);
    await this.waitUntilReady(connection);
  }

  async waitUntilReady(connection) {
    try {
      await entersState(connection, VoiceConnectionStatus.Ready, VOICE_TIMEOUT_MS);
    } catch {
      if (this.connection === connection) this.connection = null;
      if (connection.state.status !== VoiceConnectionStatus.Destroyed) connection.destroy();
      throw new Error("Could not connect to the voice channel. Check the bot's Connect and Speak permissions, and that your host allows outgoing UDP.");
    }
  }

  enqueue(track) {
    this.queue.push(track);
    if (!track.seed && !this.current) this.switchAt = null;
    if (this.current && this.queue.length === 1) this.preload(track);
    return this.advance();
  }

  async advance() {
    if (this.current || !this.queue.length) return;
    const track = this.queue.shift();
    const generation = ++this.generation;
    this.current = track;
    this.history = [...this.history.slice(-49), { title: track.title, url: track.url }];
    this.failed = false;
    this.abort = new AbortController();
    try {
      console.log(`[stream] Loading: ${track.title}`);
      const startedAt = this.switchAt || Date.now();
      this.switchAt = null;
      if (this.prepared === track) this.prepared = null;
      const stream = await media.createStream(track, { signal: this.abort.signal });
      if (generation !== this.generation) return stream.destroy();
      this.stream = stream;
      stream.output.on('error', err => console.error('[stream]', err.message));
      this.resource = createAudioResource(stream.output, { inputType: StreamType.Raw, inlineVolume: true });
      this.resource.volume.setVolume(this.volume / 100);
      this.tuneEncoder(this.resource.encoder);
      this.player.play(this.resource);
      this.autoFails = 0;
      console.log(`[timing] Next audio ready in ${((Date.now() - startedAt) / 1000).toFixed(1)}s`);
      this.prepareNext();
      this.onUpdate(this);
    } catch (err) {
      if (generation !== this.generation) return;   // skipped or stopped while loading
      console.error(`[stream] Could not play "${track.title}": ${err.message}`);
      this.release();
      this.current = null;
      this.onError(this, track, err);
      setImmediate(() => this.advance());
      if (!this.queue.length) {
        // An autoplay pick that fails gets replaced, up to 3 times in a row.
        if (track.seed && this.autoplay && ++this.autoFails < 3) this.playRelated(track.seed);
        else this.onUpdate(this);
      }
    }
  }

  preload(track) {
    if (this.prepared !== track) media.discard(this.prepared);
    this.prepared = track;
    media.preload(track);
  }

  // Removes an advance download that is no longer wanted (queued songs are kept).
  dropPrepared() {
    if (this.queue.includes(this.prepared)) return;
    media.discard(this.prepared);
    this.prepared = null;
  }

  // As soon as a song is playing, gets the next one ready.
  prepareNext() {
    clearTimeout(this.aheadTimer);
    const seed = this.current;
    this.aheadTimer = setTimeout(() => {
      if (this.current !== seed || this.loop) return;
      if (this.queue.length) return this.preload(this.queue[0]);
      if (!this.autoplay || !this.canAutoplay(this)) return;
      const track = media.getRelated(seed, this.history)
        .then(next => {
          if (next && this.current === seed && !this.queue.length && this.autoplay) this.preload(next);
          return next;
        })
        .catch(() => null);
      this.ahead = { url: seed.url, track };
    }, 500);
    this.aheadTimer.unref?.();
  }

  // Plays the next queued song, or a related one when the queue is empty.
  continueAfter(last) {
    this.switchAt = Date.now();
    this.advance();
    if (this.current) return;
    if (this.autoplay && last) this.playRelated(last);
    else this.onUpdate(this);
  }

  async playRelated(seed) {
    const generation = this.generation;   // /stop, /leave or a new song cancels this lookup
    try {
      if (!this.canAutoplay(this)) {
        this.dropPrepared();
        return this.onUpdate(this);
      }
      const early = this.ahead?.url === seed.url ? await this.ahead.track : null;
      this.ahead = null;
      const next = early || await media.getRelated(seed, this.history);
      if (generation !== this.generation || this.current || this.queue.length) return;
      if (!next || !this.autoplay || !this.canAutoplay(this)) return this.onUpdate(this);
      next.seed = { title: next.title, url: next.url, artist: next.artist, requester: next.requester };
      this.enqueue(next);
    } catch (err) {
      if (generation !== this.generation) return;
      console.warn('[autoplay]', err.message);
      this.onUpdate(this);
    }
  }

  tuneEncoder(encoder) {
    if (!encoder) return;
    try {
      // At least 96 kbps even in a 64 kbps channel. Loss repair (FEC) is off: it costs music quality.
      encoder.setBitrate(Math.max(96_000, Math.min(this.bitrate || 96_000, 128_000)));
      encoder.setFEC(false);
      encoder.setPLP(0);
    } catch (err) {
      console.warn('[audio] Could not tune the Opus encoder:', err.message);
    }
  }

  release() {
    this.abort?.abort();
    this.stream?.destroy();
    this.abort = this.stream = this.resource = null;
  }

  // The current song finished on its own.
  onTrackEnd(resource) {
    const track = this.current;
    if (!track) return;           // skip/stop already handled it
    const playedSomething = (resource?.playbackDuration || 0) >= 1000;
    this.release();
    this.current = null;
    // Never loop a broken song, or it would retry forever.
    if (this.loop && playedSomething && !this.failed) this.queue.unshift(track);
    this.continueAfter(playedSomething && !this.failed ? track : null);
  }

  // Drops the current song without triggering onTrackEnd.
  discardCurrent() {
    this.generation++;
    this.current = null;
    this.release();
    this.player.stop(true);
  }

  skip() {
    const track = this.current;
    if (!track) return false;
    this.discardCurrent();
    this.continueAfter(track);
    return true;
  }

  stop() {
    this.queue = [];
    this.loop = false;
    clearTimeout(this.aheadTimer);
    this.ahead = this.switchAt = null;
    this.dropPrepared();
    this.discardCurrent();
  }

  pause() { return this.player.pause(); }
  resume() { return this.player.unpause(); }

  setVolume(percent) {
    this.volume = Math.max(0, Math.min(100, percent));   // above 100% would distort
    this.resource?.volume.setVolume(this.volume / 100);
    return this.volume;
  }
}

module.exports = { GuildPlayer };
