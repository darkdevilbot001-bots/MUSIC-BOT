const { createServer } = require('node:http');

function createHealthServer(isReady) {
  return createServer((request, response) => {
    if (request.method !== 'GET' || request.url !== '/healthz') {
      response.writeHead(404);
      response.end();
      return;
    }

    const ready = isReady();
    response.writeHead(ready ? 200 : 503, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({ status: ready ? 'ok' : 'starting' }));
  });
}

module.exports = { createHealthServer };
