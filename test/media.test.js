const test = require('node:test');
const assert = require('node:assert/strict');
const media = require('../src/media');

// Retries exist for a cold node in production; tests do not need the production wait.
media.setWakeRetryDelay(0);

const track = title => ({
  info: {
    title,
    uri: `https://soundcloud.com/test/${encodeURIComponent(title)}`,
    duration: 180_000
  },
  userData: {}
});

test('text searches prefer SoundCloud for tracks and fall back to YouTube when empty', async () => {
  const calls = [];
  const player = {
    async search(query) {
      calls.push(query.source);
      if (query.source === 'scsearch') return { tracks: [] };
      return { tracks: [track('YouTube result')] };
    }
  };

  const result = await media.getTrack('unique fallback query 2026', { username: 'tester' }, player);

  assert.deepEqual(calls, ['scsearch', 'ytsearch']);
  assert.equal(result.info.title, 'YouTube result');
  assert.equal(result.userData.requesterName, 'tester');
});

test('text searches use SoundCloud without requesting YouTube when it has a result', async () => {
  const calls = [];
  const player = {
    async search(query) {
      calls.push(query.source);
      return { tracks: query.source === 'scsearch' ? [track('SoundCloud result')] : [] };
    }
  };

  const result = await media.getTrack('unique soundcloud query 2026', { username: 'tester' }, player);

  assert.deepEqual(calls, ['scsearch']);
  assert.equal(result.info.title, 'SoundCloud result');
});

test('autoplay searches SoundCloud first and excludes previously played tracks', async () => {
  const calls = [];
  const player = {
    async search(query) {
      calls.push(query.source);
      return {
        tracks: query.source === 'scsearch'
          ? [track('Already played'), track('New related track')]
          : []
      };
    }
  };

  const next = await media.getRelated(
    { info: { title: 'Seed song', author: 'Artist' } },
    [{ title: 'Already played' }],
    player
  );

  assert.deepEqual(calls, ['scsearch']);
  assert.equal(next.info.title, 'New related track');
});

test('YouTube playback fallback searches SoundCloud and preserves requester attribution', async () => {
  const calls = [];
  const player = {
    async search(query, requester) {
      calls.push({ query, requester });
      return { tracks: [track('SoundCloud alternative')] };
    }
  };
  const failedTrack = {
    info: { title: 'Song title', author: 'Artist', sourceName: 'youtube' },
    userData: { requesterName: 'Music fan' }
  };

  const fallback = await media.getSoundCloudFallback(failedTrack, player);

  assert.equal(calls[0].query.source, 'scsearch');
  assert.match(calls[0].query.query, /Song title Artist/);
  assert.equal(fallback.info.title, 'SoundCloud alternative');
  assert.equal(fallback.userData.requesterName, 'Music fan');
});

test('node timeouts are retried and then reported as availability errors instead of missing songs', async () => {
  const calls = [];
  const player = {
    node: { connected: true },
    async search(query) {
      calls.push(query.source);
      if (query.source === 'scsearch') return { tracks: [] };
      const err = new Error('The operation was aborted due to timeout');
      err.name = 'TimeoutError';
      throw err;
    }
  };

  await assert.rejects(
    media.getTrack('unique timeout query 2026', { username: 'tester' }, player),
    /Lavalink search timed out/
  );
  // Every attempt asks both sources before the error is surfaced.
  assert.deepEqual(calls, ['scsearch', 'ytsearch', 'scsearch', 'ytsearch', 'scsearch', 'ytsearch']);
});

test('search does not query a disconnected Lavalink node', async () => {
  let searched = false;
  const player = {
    node: { connected: false },
    async search() { searched = true; return { tracks: [] }; }
  };

  await assert.rejects(
    media.getTrack('unique offline query 2026', { username: 'tester' }, player),
    /Lavalink node is disconnected/
  );
  assert.equal(searched, false);
});
