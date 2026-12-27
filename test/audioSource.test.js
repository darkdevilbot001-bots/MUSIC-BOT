const test = require('node:test');
const assert = require('node:assert/strict');
const { validateAudioUrl } = require('../src/musicPlayer');

test('accepts a direct HTTPS audio URL on an allowlisted host', () => {
  process.env.AUDIO_ALLOWED_HOSTS = 'media.example.com';
  const url = validateAudioUrl('https://media.example.com/music/song.mp3');
  assert.equal(url.hostname, 'media.example.com');
});

test('rejects URLs that are not HTTPS or are not allowlisted', () => {
  process.env.AUDIO_ALLOWED_HOSTS = 'media.example.com';
  assert.throws(() => validateAudioUrl('http://media.example.com/song.mp3'), /not allowed/);
  assert.throws(() => validateAudioUrl('https://other.example/song.mp3'), /not allowed/);
  assert.throws(() => validateAudioUrl('https://127.0.0.1/song.mp3'), /not allowed/);
});

test('rejects IP literal hosts even if listed in the allowlist', () => {
  process.env.AUDIO_ALLOWED_HOSTS = '127.0.0.1,::1';
  assert.throws(() => validateAudioUrl('https://127.0.0.1/song.mp3'), /not allowed/);
  assert.throws(() => validateAudioUrl('https://[::1]/song.mp3'), /not allowed/);
});

test('rejects URLs when no audio hosts are configured', () => {
  delete process.env.AUDIO_ALLOWED_HOSTS;
  assert.throws(() => validateAudioUrl('https://media.example.com/song.mp3'), /not allowed/);
});
