const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeYouTubeUrl } = require('../src/musicPlayer');
const searchMusic = require('../src/musicSearch');

test('normalizes standard, short, and Shorts YouTube links for playback', () => {
  assert.equal(
    normalizeYouTubeUrl('https://www.youtube.com/watch?v=abcdefghijk&list=playlist'),
    'https://www.youtube.com/watch?v=abcdefghijk',
  );
  assert.equal(
    normalizeYouTubeUrl('https://youtu.be/abcdefghijk?t=10'),
    'https://www.youtube.com/watch?v=abcdefghijk',
  );
  assert.equal(
    normalizeYouTubeUrl('https://www.youtube.com/shorts/abcdefghijk'),
    'https://www.youtube.com/watch?v=abcdefghijk',
  );
});

test('rejects non-YouTube URLs and malformed video IDs', () => {
  assert.equal(normalizeYouTubeUrl('https://example.com/abcdefghijk'), null);
  assert.equal(normalizeYouTubeUrl('https://youtube.com/watch?v=short'), null);
  assert.equal(normalizeYouTubeUrl('not a URL'), null);
});

test('music search prefers YouTube results', async () => {
  const searchCalls = [];
  const results = await searchMusic(
    'kalyani',
    async () => {
      searchCalls.push('youtube');
      return [{ title: 'YouTube result', id: 'abcdefghijk' }];
    },
    async () => {
      searchCalls.push('soundcloud');
      return [{ title: 'SoundCloud result', permalink: 'https://soundcloud.com/artist/track' }];
    },
  );
  assert.deepEqual(searchCalls, ['youtube']);
  assert.equal(results[0].title, 'YouTube result');
  assert.equal(results[0].url, 'https://www.youtube.com/watch?v=abcdefghijk');
});

test('music search falls back to SoundCloud when YouTube search fails', async () => {
  const searchCalls = [];
  const results = await searchMusic(
    'kalyani',
    async () => {
      searchCalls.push('youtube');
      throw new Error('YouTube search unavailable');
    },
    async () => {
      searchCalls.push('soundcloud');
      return [{ name: 'SoundCloud result', permalink: 'https://soundcloud.com/artist/track' }];
    },
  );
  assert.deepEqual(searchCalls, ['youtube', 'soundcloud']);
  assert.equal(results[0].title, 'SoundCloud result');
});
