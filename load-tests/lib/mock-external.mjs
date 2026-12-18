import { createServer } from 'node:http';

/**
 * Safe local mock external service. No third-party network calls are made.
 * /flaky returns HTTP 503 once per Idempotency-Key, then HTTP 200.
 */
export async function startMockExternal() {
  let requestCount = 0;
  const countsByPath = new Map();
  const flakyAttempts = new Map();

  const server = createServer((request, response) => {
    request.resume();
    const path = new URL(request.url, 'http://127.0.0.1').pathname;
    requestCount += 1;
    countsByPath.set(path, (countsByPath.get(path) ?? 0) + 1);

    const send = (status, body) => {
      response.statusCode = status;
      response.setHeader('content-type', 'application/json');
      response.end(JSON.stringify(body));
    };

    if (path === '/flaky') {
      const key = request.headers['idempotency-key'] || `missing-key-${requestCount}`;
      if (flakyAttempts.size > 200_000 && !flakyAttempts.has(key)) {
        flakyAttempts.clear();
      }
      const attempts = flakyAttempts.get(key) ?? 0;
      flakyAttempts.set(key, attempts + 1);
      if (attempts === 0) {
        send(503, { ok: false, error: 'temporary mock failure' });
      } else {
        send(200, { ok: true });
      }
      return;
    }

    if (path === '/always-503') {
      send(503, { ok: false, error: 'permanent mock failure' });
      return;
    }

    if (path === '/ok' || path === '/compensate') {
      send(200, { ok: true });
      return;
    }

    send(404, { ok: false, error: 'mock route not found' });
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();

  return {
    baseUrl: `http://127.0.0.1:${port}`,
    stats() {
      return {
        requestCount,
        countsByPath: Object.fromEntries(countsByPath),
        distinctFlakyKeys: flakyAttempts.size,
      };
    },
    async close() {
      server.closeAllConnections?.();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}
