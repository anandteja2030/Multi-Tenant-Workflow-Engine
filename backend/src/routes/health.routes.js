import { Router } from 'express';

const router = Router();

// Liveness check only. Database readiness is added with tenant database support.
router.get('/', (_request, response) => {
  response.status(200).json({
    status: 'ok',
    service: 'workflow-engine-api',
    timestamp: new Date().toISOString(),
  });
});

export default router;
