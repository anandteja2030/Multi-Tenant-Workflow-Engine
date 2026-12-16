import { Router } from 'express';
import { openApiDocument } from '../docs/openapi.js';
import { swaggerUiHtml } from '../docs/swagger-ui.js';

export function createDocsRouter() {
  const router = Router();

  router.get('/openapi.json', (_request, response) => {
    response.status(200).json(openApiDocument);
  });

  router.get('/docs', (_request, response) => {
    response.status(200).type('html').send(swaggerUiHtml);
  });

  return router;
}
