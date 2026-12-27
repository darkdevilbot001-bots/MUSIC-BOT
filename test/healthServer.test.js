const test = require('node:test');
const assert = require('node:assert/strict');
const { createHealthServer } = require('../src/healthServer');

test('health endpoint reports readiness and rejects unrelated routes', async () => {
  const server = createHealthServer(() => true);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

  try {
    const { port } = server.address();
    const health = await fetch(`http://127.0.0.1:${port}/healthz`);
    assert.equal(health.status, 200);
    assert.deepEqual(await health.json(), { status: 'ok' });

    const root = await fetch(`http://127.0.0.1:${port}/`);
    assert.equal(root.status, 404);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
});

test('health endpoint reports startup while Discord is not ready', async () => {
  const server = createHealthServer(() => false);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

  try {
    const { port } = server.address();
    const response = await fetch(`http://127.0.0.1:${port}/healthz`);
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { status: 'starting' });
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
});
