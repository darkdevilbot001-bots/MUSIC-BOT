const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { normalizeYouTubeUrl } = require('../src/musicPlayer');
const prepareCookieFile = require('../src/cookieFile');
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

test('copies secret cookies into writable runtime storage', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'music-cookie-test-'));
  const source = path.join(directory, 'secret', 'cookies.txt');
  const destination = path.join(directory, 'runtime', 'cookies.txt');
  fs.mkdirSync(path.dirname(source), { recursive: true });
  fs.writeFileSync(source, 'private-test-cookie');

  try {
    const staged = prepareCookieFile([source], destination);
    assert.equal(staged, destination);
    assert.notEqual(staged, source);
    assert.equal(fs.readFileSync(staged, 'utf8'), 'private-test-cookie');

    fs.writeFileSync(staged, 'yt-dlp-updated-cookie');
    assert.equal(fs.readFileSync(source, 'utf8'), 'private-test-cookie');
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
