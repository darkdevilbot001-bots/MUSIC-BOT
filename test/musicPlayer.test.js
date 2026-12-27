const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeYouTubeUrl } = require('../src/musicPlayer');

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
