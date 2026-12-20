/**
 * cPanel / Passenger entry point.
 *
 * cPanel's Node.js Selector starts this file and provides PORT. In production
 * it expects a pre-built Next.js app (`npm run build`). Local development
 * should continue to use `npm run dev`.
 */
const { createServer } = require('http');
const { parse } = require('url');
const next = require('next');

const dev = process.env.NODE_ENV === 'development';
const hostname = process.env.HOSTNAME || '0.0.0.0';
const port = Number(process.env.PORT || 3000);

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

app.prepare().then(() => {
  const server = createServer((req, res) => {
    const parsedUrl = parse(req.url || '/', true);
    handle(req, res, parsedUrl).catch((error) => {
      console.error('[server] request failed', error);
      if (!res.headersSent) res.statusCode = 500;
      res.end('Internal Server Error');
    });
  });

  server.listen(port, hostname, () => {
    console.log(`[server] TekB ready on http://${hostname}:${port}`);
  });

  const shutdown = (signal) => {
    console.log(`[server] ${signal} received, shutting down`);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}).catch((error) => {
  console.error('[server] failed to start Next.js', error);
  process.exit(1);
});
