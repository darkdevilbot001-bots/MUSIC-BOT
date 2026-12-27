const http = require('node:http');

function createHealthServer() {
  return http.createServer((req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' }).end();
      return;
    }

    const pathname = new URL(req.url || '/', 'http://localhost').pathname;
    if (pathname !== '/' && pathname !== '/health') {
      res.writeHead(404).end();
      return;
    }

    res.writeHead(200, {
      'cache-control': 'no-store',
      'content-type': 'application/json; charset=utf-8'
    });
    res.end(req.method === 'HEAD' ? undefined : JSON.stringify({ status: 'ok' }));
  });
}

module.exports = { createHealthServer };
