// Dev-only reverse proxy for the Expo web preview.
//
// `npx expo start` serves the app HTML through a fetch handler that does not
// apply Metro's `server.enhanceMiddleware`, so the document never receives the
// COOP/COEP headers. Without them the page is not cross-origin isolated, so
// SharedArrayBuffer is unavailable and expo-sqlite's synchronous web driver
// fails ("SharedArrayBuffer is not defined").
//
// This proxy listens on PORT (default 8082) and forwards to the Expo dev server
// on TARGET_PORT (default 8081), adding the required headers to every response.
//
// Usage:
//   1) npx expo start            (in one terminal)
//   2) node scripts/web-headers-proxy.js   (in another)
//   3) open http://localhost:8082
const http = require('http');
const net = require('net');

const TARGET_HOST = process.env.TARGET_HOST || '127.0.0.1';
const TARGET_PORT = Number(process.env.TARGET_PORT || 8081);
const LISTEN_PORT = Number(process.env.PORT || 8082);

const server = http.createServer((req, res) => {
  const headers = { ...req.headers, host: `${TARGET_HOST}:${TARGET_PORT}` };
  const proxyReq = http.request(
    { host: TARGET_HOST, port: TARGET_PORT, path: req.url, method: req.method, headers },
    (proxyRes) => {
      const outHeaders = { ...proxyRes.headers };
      outHeaders['cross-origin-embedder-policy'] = 'credentialless';
      outHeaders['cross-origin-opener-policy'] = 'same-origin';
      res.writeHead(proxyRes.statusCode || 502, outHeaders);
      proxyRes.pipe(res);
    },
  );
  proxyReq.on('error', (err) => {
    res.writeHead(502, { 'content-type': 'text/plain' });
    res.end('proxy error: ' + err.message);
  });
  req.pipe(proxyReq);
});

server.on('upgrade', (req, socket, head) => {
  const target = net.connect(TARGET_PORT, TARGET_HOST, () => {
    let handshake = `${req.method} ${req.url} HTTP/${req.httpVersion}\r\n`;
    for (let i = 0; i < req.rawHeaders.length; i += 2) {
      handshake += `${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}\r\n`;
    }
    handshake += '\r\n';
    target.write(handshake);
    if (head && head.length) target.write(head);
    socket.pipe(target);
    target.pipe(socket);
  });
  target.on('error', () => socket.destroy());
  socket.on('error', () => target.destroy());
});

server.listen(LISTEN_PORT, () => {
  console.log(`COOP/COEP proxy: http://localhost:${LISTEN_PORT} -> ${TARGET_HOST}:${TARGET_PORT}`);
});
