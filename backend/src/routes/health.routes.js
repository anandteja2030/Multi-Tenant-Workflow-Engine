import { isDatabaseConnected, getDatabase } from '../db/connection.js';

const SERVICE_NAME = 'workflow-engine-api';

export function livenessHandler(_request, response) {
  response.status(200).json({
    status: 'ok',
    service: SERVICE_NAME,
    timestamp: new Date().toISOString(),
  });
}

/**
 * Readiness pings MongoDB. It returns 503 until the shared database connection
 * is ready, so a load balancer or evaluator can tell liveness from readiness.
 */
export async function readinessHandler(_request, response) {
  const timestamp = new Date().toISOString();

  if (!isDatabaseConnected()) {
    response.status(503).json({
      status: 'not_ready',
      service: SERVICE_NAME,
      database: 'disconnected',
      timestamp,
    });
    return;
  }

  try {
    const { connection } = getDatabase();
    await connection.db.admin().command({ ping: 1 });
    response.status(200).json({
      status: 'ready',
      service: SERVICE_NAME,
      database: 'connected',
      timestamp,
    });
  } catch {
    response.status(503).json({
      status: 'not_ready',
      service: SERVICE_NAME,
      database: 'unavailable',
      timestamp,
    });
  }
}
