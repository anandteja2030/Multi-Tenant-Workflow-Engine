const errorResponse = (description, code) => ({
  description,
  content: {
    'application/json': {
      schema: { $ref: '#/components/schemas/ErrorResponse' },
      example: {
        error: {
          code,
          message: description,
        },
      },
    },
  },
});

const listQueryParameters = [
  {
    name: 'limit',
    in: 'query',
    schema: { type: 'integer', minimum: 1, maximum: 100, default: 50 },
    description: 'Maximum number of records to return.',
  },
  {
    name: 'skip',
    in: 'query',
    schema: { type: 'integer', minimum: 0, default: 0 },
    description: 'Number of records to skip for pagination.',
  },
];

const jsonBody = (schema) => ({
  required: true,
  content: {
    'application/json': {
      schema,
    },
  },
});

const jsonResponse = (description, schema, example) => ({
  description,
  content: {
    'application/json': {
      schema,
      ...(example === undefined ? {} : { example }),
    },
  },
});

const protectedResponses = {
  401: { $ref: '#/components/responses/Unauthenticated' },
  403: { $ref: '#/components/responses/Forbidden' },
  429: { $ref: '#/components/responses/RateLimited' },
};

const errorResponses = {
  400: errorResponse('Malformed JSON request body.', 'INVALID_REQUEST'),
  413: errorResponse('Request body exceeds the 256 KB limit.', 'PAYLOAD_TOO_LARGE'),
  422: {
    description: 'Request validation failed. Error details identify the field or graph issue.',
    content: {
      'application/json': {
        schema: { $ref: '#/components/schemas/ErrorResponse' },
      },
    },
  },
};

export const openApiDocument = {
  openapi: '3.0.3',
  info: {
    title: 'Multi-Tenant Workflow Engine API',
    version: '0.4.0',
    description:
      'API for the multi-tenant workflow platform. It covers workflow drafts, publishing, versions, and webhook and schedule triggers, state-machine executions with Saga compensation, live execution tracing over WebSocket, durable retries, and a tenant-scoped dead-letter queue. Role-based administration and tenant-scoped analytics cover quotas, failure heatmaps, and execution-processing latency. Tenant identity comes only from a verified Bearer API key. X-Tenant-Id and client tenantId values never select a tenant. Admin roles are server-derived and cannot be set through the public API-key endpoints.',
  },
  servers: [{ url: '/api/v1', description: 'Same-origin API base path' }],
  tags: [
    { name: 'Health', description: 'Liveness and readiness checks' },
    { name: 'Workflows', description: 'Tenant-scoped workflow drafts' },
    { name: 'API keys', description: 'Tenant-scoped API key lifecycle' },
    {
      name: 'Executions',
      description: 'State-machine workflow executions, node details, history, and Saga state',
    },
    {
      name: 'Dead letters',
      description: 'Tenant-scoped dead-letter inspection, replay, and resolution',
    },
    {
      name: 'Admin analytics',
      description:
        'Role-based administration: tenant-scoped quotas, failures, latency, and platform-wide metrics for platform administrators',
    },
  ],
  paths: {
    '/health': {
      get: {
        tags: ['Health'],
        summary: 'Liveness check',
        description: 'Shallow process check. Does not query MongoDB.',
        responses: {
          200: jsonResponse('API process is alive.', {
            type: 'object',
            properties: {
              status: { type: 'string', example: 'ok' },
              service: { type: 'string' },
              timestamp: { type: 'string', format: 'date-time' },
            },
          }),
        },
      },
    },
    '/ready': {
      get: {
        tags: ['Health'],
        summary: 'Readiness check',
        description: 'Pings MongoDB. Returns 503 until the shared database is ready.',
        responses: {
          200: jsonResponse('API and MongoDB are ready.', {
            type: 'object',
            properties: {
              status: { type: 'string', example: 'ready' },
              service: { type: 'string' },
              database: { type: 'string', example: 'connected' },
              timestamp: { type: 'string', format: 'date-time' },
            },
          }),
          503: jsonResponse('MongoDB is disconnected or unavailable.', {
            type: 'object',
            properties: {
              status: { type: 'string', example: 'not_ready' },
              service: { type: 'string' },
              database: { type: 'string' },
              timestamp: { type: 'string', format: 'date-time' },
            },
          }),
        },
      },
    },
    '/workflows': {
      get: {
        tags: ['Workflows'],
        summary: 'List workflows for the verified tenant',
        security: [{ bearerAuth: [] }],
        parameters: [
          ...listQueryParameters,
          {
            name: 'sort',
            in: 'query',
            schema: {
              type: 'string',
              enum: ['name', '-name', 'createdAt', '-createdAt', 'updatedAt', '-updatedAt'],
              default: '-updatedAt',
            },
          },
          {
            name: 'q',
            in: 'query',
            description: 'Case-insensitive text filter on workflow name and slug.',
            schema: { type: 'string', minLength: 1, maxLength: 80 },
          },
        ],
        responses: {
          200: jsonResponse('Tenant workflow page.', {
            type: 'object',
            properties: {
              data: { type: 'array', items: { $ref: '#/components/schemas/Workflow' } },
              pagination: { $ref: '#/components/schemas/Pagination' },
            },
          }),
          ...protectedResponses,
          422: errorResponses[422],
        },
      },
      post: {
        tags: ['Workflows'],
        summary: 'Create a workflow with an optional validated draft',
        security: [{ bearerAuth: [] }],
        requestBody: jsonBody({ $ref: '#/components/schemas/CreateWorkflowRequest' }),
        responses: {
          201: jsonResponse('Workflow created with draftRevision 0.', {
            type: 'object',
            properties: { data: { $ref: '#/components/schemas/Workflow' } },
          }),
          ...protectedResponses,
          ...errorResponses,
        },
      },
    },
    '/workflows/{workflowId}': {
      get: {
        tags: ['Workflows'],
        summary: 'Get one workflow draft for the verified tenant',
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            name: 'workflowId',
            in: 'path',
            required: true,
            schema: { type: 'string', pattern: '^[a-fA-F0-9]{24}$' },
          },
        ],
        responses: {
          200: jsonResponse('Workflow draft.', {
            type: 'object',
            properties: { data: { $ref: '#/components/schemas/Workflow' } },
          }),
          404: errorResponse('Workflow not found for the verified tenant.', 'NOT_FOUND'),
          ...protectedResponses,
          422: errorResponses[422],
        },
      },
    },
    '/workflows/{workflowId}/draft': {
      put: {
        tags: ['Workflows'],
        summary: 'Validate and save a workflow draft with revision protection',
        description:
          'The draftRevision must match the stored revision. A stale revision returns 409 instead of overwriting newer work.',
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            name: 'workflowId',
            in: 'path',
            required: true,
            schema: { type: 'string', pattern: '^[a-fA-F0-9]{24}$' },
          },
        ],
        requestBody: jsonBody({ $ref: '#/components/schemas/SaveDraftRequest' }),
        responses: {
          200: jsonResponse('Draft saved and validation result.', {
            type: 'object',
            properties: {
              data: { $ref: '#/components/schemas/Workflow' },
              validation: {
                type: 'object',
                properties: {
                  valid: { type: 'boolean', example: true },
                  issues: { type: 'array', items: { $ref: '#/components/schemas/GraphIssue' } },
                },
              },
            },
          }),
          404: errorResponse('Workflow not found for the verified tenant.', 'NOT_FOUND'),
          409: errorResponse('Draft revision conflict.', 'CONFLICT'),
          ...protectedResponses,
          ...errorResponses,
        },
      },
    },
    '/api-keys': {
      get: {
        tags: ['API keys'],
        summary: 'List API key metadata for the verified tenant',
        security: [{ bearerAuth: [] }],
        parameters: listQueryParameters,
        responses: {
          200: jsonResponse('API key metadata page. Never includes raw keys or hashes.', {
            type: 'object',
            properties: {
              data: { type: 'array', items: { $ref: '#/components/schemas/ApiKey' } },
              pagination: { $ref: '#/components/schemas/Pagination' },
            },
          }),
          ...protectedResponses,
          422: errorResponses[422],
        },
      },
      post: {
        tags: ['API keys'],
        summary: 'Create an API key; raw key is shown once',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: false,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/CreateApiKeyRequest' },
            },
          },
        },
        responses: {
          201: jsonResponse('API key created. Save apiKey now; it cannot be recovered.', {
            type: 'object',
            properties: { data: { $ref: '#/components/schemas/ApiKeyWithSecret' } },
          }),
          ...protectedResponses,
          ...errorResponses,
        },
      },
    },
    '/api-keys/{keyId}': {
      get: {
        tags: ['API keys'],
        summary: 'Identify an API key for the verified tenant',
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            name: 'keyId',
            in: 'path',
            required: true,
            schema: { type: 'string', pattern: '^[a-f0-9]{16,64}$' },
          },
        ],
        responses: {
          200: jsonResponse('API key metadata and status.', {
            type: 'object',
            properties: { data: { $ref: '#/components/schemas/ApiKey' } },
          }),
          404: errorResponse('API key not found for the verified tenant.', 'NOT_FOUND'),
          ...protectedResponses,
          422: errorResponses[422],
        },
      },
    },
    '/api-keys/{keyId}/rotate': {
      post: {
        tags: ['API keys'],
        summary: 'Create a replacement key and revoke the old key',
        description:
          'Creates a new key with the same scopes, then revokes the old key immediately. The new raw key is shown once.',
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            name: 'keyId',
            in: 'path',
            required: true,
            schema: { type: 'string', pattern: '^[a-f0-9]{16,64}$' },
          },
        ],
        requestBody: {
          required: false,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/RotateApiKeyRequest' },
            },
          },
        },
        responses: {
          201: jsonResponse('Replacement key created and old key revoked.', {
            type: 'object',
            properties: {
              data: {
                allOf: [
                  { $ref: '#/components/schemas/ApiKeyWithSecret' },
                  {
                    type: 'object',
                    properties: {
                      replacedKey: { $ref: '#/components/schemas/ApiKey' },
                    },
                  },
                ],
              },
            },
          }),
          404: errorResponse('API key not found for the verified tenant.', 'NOT_FOUND'),
          409: errorResponse('Only an active API key can be rotated.', 'CONFLICT'),
          ...protectedResponses,
          ...errorResponses,
        },
      },
    },
    '/api-keys/{keyId}/revoke': {
      post: {
        tags: ['API keys'],
        summary: 'Revoke an API key immediately',
        description: 'Repeat calls are idempotent and keep the first revocation time.',
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            name: 'keyId',
            in: 'path',
            required: true,
            schema: { type: 'string', pattern: '^[a-f0-9]{16,64}$' },
          },
        ],
        responses: {
          200: jsonResponse('API key revoked.', {
            type: 'object',
            properties: { data: { $ref: '#/components/schemas/ApiKey' } },
          }),
          404: errorResponse('API key not found for the verified tenant.', 'NOT_FOUND'),
          ...protectedResponses,
          422: errorResponses[422],
        },
      },
    },
    '/executions': {
      get: {
        tags: ['Executions'],
        summary: 'List workflow executions for the verified tenant',
        description:
          'Requires executions:read. Supports pagination, sorting, workflowId filtering, and status filtering. All filters are tenant-scoped.',
        security: [{ bearerAuth: [] }],
        parameters: [
          ...listQueryParameters,
          {
            name: 'sort',
            in: 'query',
            schema: {
              type: 'string',
              enum: ['createdAt', '-createdAt', 'updatedAt', '-updatedAt'],
            },
            description: 'Sort executions by creation or update time.',
          },
          {
            name: 'workflowId',
            in: 'query',
            schema: { type: 'string', pattern: '^[a-fA-F0-9]{24}$' },
            description: 'Filter by workflow ID inside the verified tenant.',
          },
          {
            name: 'status',
            in: 'query',
            schema: {
              type: 'string',
              enum: [
                'PENDING',
                'RUNNING',
                'WAITING',
                'COMPLETED',
                'FAILED',
                'COMPENSATING',
                'COMPENSATED',
                'CANCELLED',
              ],
            },
          },
        ],
        responses: {
          200: jsonResponse('Tenant execution page.', {
            type: 'object',
            properties: {
              data: { type: 'array', items: { $ref: '#/components/schemas/Execution' } },
              pagination: { $ref: '#/components/schemas/Pagination' },
            },
          }),
          ...protectedResponses,
          422: errorResponses[422],
        },
      },
      post: {
        tags: ['Executions'],
        summary: 'Start a workflow execution from the current saved draft',
        description:
          'Requires executions:write. Validates the saved draft graph and task/compensation configuration, stores an immutable snapshot of the graph, then runs the DAG. A same-tenant idempotencyKey replays the stored execution with 200 and Idempotency-Replayed: true. A different active execution of the same workflow returns 409 ACTIVE_EXECUTION_EXISTS. Execution is synchronous in this phase; no exactly-once guarantee is made for external side effects.',
        security: [{ bearerAuth: [] }],
        requestBody: jsonBody({ $ref: '#/components/schemas/StartExecutionRequest' }),
        responses: {
          201: jsonResponse('Execution finished or created and run.', {
            type: 'object',
            properties: { data: { $ref: '#/components/schemas/Execution' } },
          }),
          200: jsonResponse('Idempotent replay of an existing execution.', {
            type: 'object',
            properties: { data: { $ref: '#/components/schemas/Execution' } },
          }),
          404: errorResponse('Workflow not found for the verified tenant.', 'NOT_FOUND'),
          409: errorResponse(
            'An active execution already exists, or the idempotency key conflicts with another request.',
            'ACTIVE_EXECUTION_EXISTS',
          ),
          ...protectedResponses,
          ...errorResponses,
        },
      },
    },
    '/executions/{executionId}': {
      get: {
        tags: ['Executions'],
        summary: 'Get one execution by execution ID',
        description: 'Requires executions:read. Cross-tenant IDs return 404.',
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            name: 'executionId',
            in: 'path',
            required: true,
            schema: { type: 'string', maxLength: 128 },
          },
        ],
        responses: {
          200: jsonResponse('Execution details without workflow config secrets.', {
            type: 'object',
            properties: { data: { $ref: '#/components/schemas/Execution' } },
          }),
          404: errorResponse('Execution not found for the verified tenant.', 'NOT_FOUND'),
          ...protectedResponses,
          422: errorResponses[422],
        },
      },
    },
    '/executions/{executionId}/nodes': {
      get: {
        tags: ['Executions'],
        summary: 'Get node-level execution details',
        description: 'Requires executions:read. Includes completed, failed, running, pending, and skipped nodes.',
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            name: 'executionId',
            in: 'path',
            required: true,
            schema: { type: 'string', maxLength: 128 },
          },
        ],
        responses: {
          200: jsonResponse('Node execution records for the verified tenant.', {
            type: 'object',
            properties: {
              data: { type: 'array', items: { $ref: '#/components/schemas/NodeExecution' } },
            },
          }),
          404: errorResponse('Execution not found for the verified tenant.', 'NOT_FOUND'),
          ...protectedResponses,
          422: errorResponses[422],
        },
      },
    },
    '/executions/{executionId}/history': {
      get: {
        tags: ['Executions'],
        summary: 'Get execution state transition history',
        description: 'Requires executions:read. Events are ordered from oldest to newest.',
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            name: 'executionId',
            in: 'path',
            required: true,
            schema: { type: 'string', maxLength: 128 },
          },
        ],
        responses: {
          200: jsonResponse('Execution state history for the verified tenant.', {
            type: 'object',
            properties: {
              data: { type: 'array', items: { $ref: '#/components/schemas/ExecutionEvent' } },
            },
          }),
          404: errorResponse('Execution not found for the verified tenant.', 'NOT_FOUND'),
          ...protectedResponses,
          422: errorResponses[422],
        },
      },
    },
    '/executions/{executionId}/saga': {
      get: {
        tags: ['Executions'],
        summary: 'Get Saga status, forward steps, and compensation steps',
        description:
          'Requires executions:read. Shows forward task steps, compensation progress and attempts, failure reason, and compensation summary. Cross-tenant IDs return 404.',
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            name: 'executionId',
            in: 'path',
            required: true,
            schema: { type: 'string', maxLength: 128 },
          },
        ],
        responses: {
          200: jsonResponse('Saga orchestration state for the verified tenant.', {
            type: 'object',
            properties: { data: { $ref: '#/components/schemas/Saga' } },
          }),
          404: errorResponse('Execution or Saga not found for the verified tenant.', 'NOT_FOUND'),
          ...protectedResponses,
          422: errorResponses[422],
        },
      },
    },
    '/executions/{executionId}/trace-ticket': {
      post: {
        tags: ['Executions'],
        summary: 'Issue a short-lived single-use WebSocket trace ticket',
        description:
          'Requires executions:read. Verifies that the execution belongs to the verified tenant, then issues a short-lived, single-use ticket bound to the tenant and API key. Use it in the Sec-WebSocket-Protocol header as wf-ticket.<ticket> together with wf-trace.v1 when opening /api/v1/ws/executions. Never send raw API keys in the WebSocket URL. See docs/websocket-protocol.md.',
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            name: 'executionId',
            in: 'path',
            required: true,
            schema: { type: 'string', maxLength: 128 },
          },
        ],
        responses: {
          201: jsonResponse('Short-lived trace connection ticket.', {
            type: 'object',
            properties: { data: { $ref: '#/components/schemas/TraceTicket' } },
          }),
          404: errorResponse('Execution not found for the verified tenant.', 'NOT_FOUND'),
          ...protectedResponses,
          422: errorResponses[422],
        },
      },
    },
    '/executions/{executionId}/cancel': {
      post: {
        tags: ['Executions'],
        summary: 'Cancel an execution when cancellation is safe',
        description:
          'Requires executions:write. Cancellation is allowed only from PENDING or WAITING. Other states return 409 INVALID_STATE_TRANSITION. Running work cannot be cancelled by this synchronous API phase.',
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            name: 'executionId',
            in: 'path',
            required: true,
            schema: { type: 'string', maxLength: 128 },
          },
        ],
        responses: {
          200: jsonResponse('Execution cancelled.', {
            type: 'object',
            properties: { data: { $ref: '#/components/schemas/Execution' } },
          }),
          404: errorResponse('Execution not found for the verified tenant.', 'NOT_FOUND'),
          409: errorResponse(
            'The execution state does not allow cancellation.',
            'INVALID_STATE_TRANSITION',
          ),
          ...protectedResponses,
          422: errorResponses[422],
        },
      },
    },
    '/dlq': {
      get: {
        tags: ['Dead letters'],
        summary: 'List dead-letter records for the verified tenant',
        description:
          'Requires dlq:read. Supports pagination, sorting, status filtering, executionId filtering, and failureCategory filtering. All records are tenant-scoped.',
        security: [{ bearerAuth: [] }],
        parameters: [
          ...listQueryParameters,
          {
            name: 'sort',
            in: 'query',
            schema: { type: 'string', enum: ['createdAt', '-createdAt', 'updatedAt', '-updatedAt'] },
          },
          {
            name: 'status',
            in: 'query',
            schema: { type: 'string', enum: ['OPEN', 'REPLAYING', 'RESOLVED'] },
          },
          { name: 'executionId', in: 'query', schema: { type: 'string', maxLength: 128 } },
          {
            name: 'failureCategory',
            in: 'query',
            schema: {
              type: 'string',
              enum: [
                'TRANSIENT_NETWORK',
                'CONNECTION_TIMEOUT',
                'RATE_LIMITED',
                'RETRYABLE_HTTP_STATUS',
                'PERMANENT_CLIENT_ERROR',
                'INVALID_TASK_CONFIG',
                'AUTH_FAILURE',
                'SANDBOX_FAILURE',
                'COMPENSATION_FAILURE',
                'UNKNOWN',
              ],
            },
          },
        ],
        responses: {
          200: jsonResponse('Dead-letter records for the verified tenant.', {
            type: 'object',
            properties: {
              data: { type: 'array', items: { $ref: '#/components/schemas/DeadLetter' } },
              pagination: { $ref: '#/components/schemas/Pagination' },
            },
          }),
          ...protectedResponses,
          422: errorResponses[422],
        },
      },
    },
    '/dlq/{dlqId}': {
      get: {
        tags: ['Dead letters'],
        summary: 'Get one dead-letter record',
        description: 'Requires dlq:read. Cross-tenant IDs return 404.',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'dlqId', in: 'path', required: true, schema: { type: 'string', maxLength: 128 } },
        ],
        responses: {
          200: jsonResponse('Dead-letter record.', {
            type: 'object',
            properties: { data: { $ref: '#/components/schemas/DeadLetter' } },
          }),
          404: errorResponse('Dead-letter record not found for the verified tenant.', 'NOT_FOUND'),
          ...protectedResponses,
          422: errorResponses[422],
        },
      },
    },
    '/dlq/{dlqId}/attempts': {
      get: {
        tags: ['Dead letters'],
        summary: 'Inspect dead-letter attempt history',
        description:
          'Requires dlq:read. Returns sanitized attempt history and the original retry policy snapshot. Cross-tenant IDs return 404.',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'dlqId', in: 'path', required: true, schema: { type: 'string', maxLength: 128 } },
        ],
        responses: {
          200: jsonResponse('Attempt history and retry policy snapshot.', {
            type: 'object',
            properties: {
              data: {
                type: 'object',
                properties: {
                  dlqId: { type: 'string' },
                  attempts: { type: 'array', items: { type: 'object', additionalProperties: true } },
                  retryPolicy: { type: 'object', additionalProperties: true },
                },
              },
            },
          }),
          404: errorResponse('Dead-letter record not found for the verified tenant.', 'NOT_FOUND'),
          ...protectedResponses,
          422: errorResponses[422],
        },
      },
    },
    '/dlq/{dlqId}/replay': {
      post: {
        tags: ['Dead letters'],
        summary: 'Replay an eligible dead-letter record',
        description:
          'Requires dlq:write. Re-validates the saved workflow draft and original snapshot, then starts a new execution with the normal execution idempotency key dlq:<dlqId> and normal Saga behavior. HTTP task Idempotency-Key values reuse the original execution scope. Replaying an UNCERTAIN outcome requires confirmUncertain: true. A repeated replay returns 200 with Idempotency-Replayed: true.',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'dlqId', in: 'path', required: true, schema: { type: 'string', maxLength: 128 } },
        ],
        requestBody: {
          required: false,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: { confirmUncertain: { type: 'boolean' } },
                additionalProperties: false,
              },
            },
          },
        },
        responses: {
          200: jsonResponse('Replay execution was already created; idempotent result.', {
            type: 'object',
            properties: {
              data: { type: 'object', additionalProperties: true },
            },
          }),
          201: jsonResponse('Replay execution created.', {
            type: 'object',
            properties: {
              data: { type: 'object', additionalProperties: true },
            },
          }),
          404: errorResponse('Dead-letter record not found for the verified tenant.', 'NOT_FOUND'),
          409: errorResponse('Dead-letter record is not eligible for replay.', 'CONFLICT'),
          ...protectedResponses,
          422: errorResponses[422],
        },
      },
    },
    '/dlq/{dlqId}/resolve': {
      post: {
        tags: ['Dead letters'],
        summary: 'Mark an open dead-letter record resolved',
        description:
          'Requires dlq:write. Marks an OPEN record RESOLVED with manual resolution metadata. Replaying a manually resolved record is rejected.',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'dlqId', in: 'path', required: true, schema: { type: 'string', maxLength: 128 } },
        ],
        requestBody: {
          required: false,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: { note: { type: 'string', maxLength: 500 } },
                additionalProperties: false,
              },
            },
          },
        },
        responses: {
          200: jsonResponse('Dead-letter record resolved.', {
            type: 'object',
            properties: { data: { $ref: '#/components/schemas/DeadLetter' } },
          }),
          404: errorResponse('Dead-letter record not found for the verified tenant.', 'NOT_FOUND'),
          409: errorResponse('Dead-letter record is not open for resolution.', 'CONFLICT'),
          ...protectedResponses,
          422: errorResponses[422],
        },
      },
    },
    '/admin/me': {
      get: {
        tags: ['Admin analytics'],
        summary: 'Resolve verified administrator role, permissions, and tenant context',
        description:
          'Role and permissions are derived on the server from the verified API key. The public API-key API cannot create privileged roles; only internal provisioning can assign tenant_admin or platform_admin.',
        security: [{ bearerAuth: [] }],
        responses: {
          200: jsonResponse('Verified administrator context.', {
            type: 'object',
            properties: {
              data: {
                type: 'object',
                properties: {
                  role: { type: 'string', enum: ['tenant_user', 'tenant_admin', 'platform_admin'] },
                  permissions: { type: 'array', items: { type: 'string' } },
                  tenant: { type: 'object', nullable: true, additionalProperties: true },
                  canAccess: {
                    type: 'object',
                    properties: {
                      tenantDashboard: { type: 'boolean' },
                      platformDashboard: { type: 'boolean' },
                    },
                  },
                },
              },
            },
          }),
          ...protectedResponses,
        },
      },
    },
    '/admin/dashboard/overview': {
      get: {
        tags: ['Admin analytics'],
        summary: 'Tenant administrator dashboard overview',
        description:
          'Requires analytics:tenant:read. Returns quotas, usage, failure aggregates, bounded UTC time series, exact median and p95 latency summaries, and recent sanitized failures and DLQ items for the verified tenant only. Date ranges are limited to 31 days; hourly buckets are limited to 7 days.',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'from', in: 'query', schema: { type: 'string', format: 'date-time' } },
          { name: 'to', in: 'query', schema: { type: 'string', format: 'date-time' } },
          { name: 'bucket', in: 'query', schema: { type: 'string', enum: ['hour', 'day'] } },
        ],
        responses: {
          200: jsonResponse('Tenant-scoped dashboard analytics.', {
            type: 'object',
            additionalProperties: true,
          }),
          ...protectedResponses,
          422: errorResponses[422],
        },
      },
    },
    '/admin/dashboard/failures': {
      get: {
        tags: ['Admin analytics'],
        summary: 'Paginated recent failures for the verified tenant',
        description:
          'Requires analytics:tenant:read. Returns sanitized failed-execution rows for the verified tenant within a bounded UTC date range. Supports limit up to 25 and skip pagination.',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'from', in: 'query', schema: { type: 'string', format: 'date-time' } },
          { name: 'to', in: 'query', schema: { type: 'string', format: 'date-time' } },
          { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 25 } },
          { name: 'skip', in: 'query', schema: { type: 'integer', minimum: 0 } },
        ],
        responses: {
          200: jsonResponse('Paginated sanitized failure rows.', {
            type: 'object',
            properties: {
              data: { type: 'array', items: { type: 'object', additionalProperties: true } },
              pagination: { $ref: '#/components/schemas/Pagination' },
              range: { type: 'object', additionalProperties: true },
              timeZone: { type: 'string', example: 'UTC' },
            },
          }),
          ...protectedResponses,
          422: errorResponses[422],
        },
      },
    },
    '/admin/platform/overview': {
      get: {
        tags: ['Admin analytics'],
        summary: 'Platform administrator analytics overview',
        description:
          'Requires platform_admin role and analytics:platform:read. Returns platform-wide aggregates, failure heatmap buckets, latency summaries, and recent failures and DLQ items with tenant slugs. Platform-wide workflow totals are intentionally not scanned unbounded; use the tenants endpoint for per-tenant workflow counts.',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'from', in: 'query', schema: { type: 'string', format: 'date-time' } },
          { name: 'to', in: 'query', schema: { type: 'string', format: 'date-time' } },
          { name: 'bucket', in: 'query', schema: { type: 'string', enum: ['hour', 'day'] } },
        ],
        responses: {
          200: jsonResponse('Platform-wide dashboard analytics.', {
            type: 'object',
            additionalProperties: true,
          }),
          ...protectedResponses,
          422: errorResponses[422],
        },
      },
    },
    '/admin/platform/tenants': {
      get: {
        tags: ['Admin analytics'],
        summary: 'Paginated tenant quota and usage rows for platform administrators',
        description:
          'Requires platform_admin role and analytics:platform:read. Lists tenants with configured quotas and UTC usage counters. Supports limit up to 25 and skip pagination.',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'from', in: 'query', schema: { type: 'string', format: 'date-time' } },
          { name: 'to', in: 'query', schema: { type: 'string', format: 'date-time' } },
          { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 25 } },
          { name: 'skip', in: 'query', schema: { type: 'integer', minimum: 0 } },
        ],
        responses: {
          200: jsonResponse('Paginated tenant quota and usage rows.', {
            type: 'object',
            properties: {
              data: { type: 'array', items: { type: 'object', additionalProperties: true } },
              pagination: { $ref: '#/components/schemas/Pagination' },
              range: { type: 'object', additionalProperties: true },
              timeZone: { type: 'string', example: 'UTC' },
            },
          }),
          ...protectedResponses,
          422: errorResponses[422],
        },
      },
    },
  },
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'wfk_<keyId>_<secret>',
        description: 'Raw API key in Authorization: Bearer. Never send keys in a URL query.',
      },
    },
    schemas: {
      ErrorResponse: {
        type: 'object',
        required: ['error'],
        properties: {
          error: {
            type: 'object',
            required: ['code', 'message'],
            properties: {
              code: { type: 'string', example: 'VALIDATION_ERROR' },
              message: { type: 'string' },
              details: {
                type: 'array',
                items: { type: 'object', additionalProperties: true },
              },
            },
          },
        },
      },
      Pagination: {
        type: 'object',
        properties: {
          limit: { type: 'integer' },
          skip: { type: 'integer' },
          total: { type: 'integer' },
        },
      },
      Position: {
        type: 'object',
        required: ['x', 'y'],
        properties: { x: { type: 'number' }, y: { type: 'number' } },
        additionalProperties: false,
      },
      Node: {
        type: 'object',
        required: ['id', 'type', 'position', 'data'],
        properties: {
          id: { type: 'string', maxLength: 100 },
          type: { type: 'string', enum: ['trigger', 'task', 'condition', 'end'] },
          position: { $ref: '#/components/schemas/Position' },
          data: {
            type: 'object',
            description:
              'Typed node settings: trigger {label, triggerType, config}; task {label, action, config}; condition {label, expression}; end {label, summary}.',
          },
        },
        additionalProperties: false,
      },
      Edge: {
        type: 'object',
        required: ['id', 'source', 'target'],
        properties: {
          id: { type: 'string', maxLength: 100 },
          source: { type: 'string' },
          target: { type: 'string' },
          sourceHandle: { type: 'string', nullable: true, enum: ['true', 'false', null] },
          targetHandle: { type: 'string', nullable: true },
          label: { type: 'string', nullable: true, maxLength: 120 },
        },
        additionalProperties: false,
      },
      Draft: {
        type: 'object',
        required: ['nodes', 'edges'],
        properties: {
          nodes: { type: 'array', maxItems: 100, items: { $ref: '#/components/schemas/Node' } },
          edges: { type: 'array', maxItems: 250, items: { $ref: '#/components/schemas/Edge' } },
          viewport: {
            type: 'object',
            nullable: true,
            required: ['x', 'y', 'zoom'],
            properties: {
              x: { type: 'number' },
              y: { type: 'number' },
              zoom: { type: 'number', exclusiveMinimum: 0 },
            },
            additionalProperties: false,
          },
        },
        additionalProperties: false,
      },
      GraphIssue: {
        type: 'object',
        properties: {
          code: { type: 'string', example: 'CYCLE_DETECTED' },
          message: { type: 'string' },
          field: { type: 'string' },
          nodeIds: { type: 'array', items: { type: 'string' } },
          edgeIds: { type: 'array', items: { type: 'string' } },
        },
      },
      Workflow: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          name: { type: 'string' },
          slug: { type: 'string' },
          draft: { $ref: '#/components/schemas/Draft' },
          draftRevision: { type: 'integer' },
          nextVersion: { type: 'integer' },
          latestVersion: { type: 'integer', nullable: true },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      },
      CreateWorkflowRequest: {
        type: 'object',
        required: ['name', 'slug'],
        properties: {
          name: { type: 'string', minLength: 1, maxLength: 120 },
          slug: { type: 'string', pattern: '^[a-z0-9]+(?:-[a-z0-9]+)*$' },
          draft: { $ref: '#/components/schemas/Draft' },
        },
        additionalProperties: false,
      },
      SaveDraftRequest: {
        type: 'object',
        required: ['draftRevision', 'draft'],
        properties: {
          draftRevision: { type: 'integer', minimum: 0 },
          draft: { $ref: '#/components/schemas/Draft' },
        },
        additionalProperties: false,
      },
      ApiKey: {
        type: 'object',
        properties: {
          keyId: { type: 'string' },
          prefix: { type: 'string', example: 'wfk_ab12' },
          scopes: {
            type: 'array',
            items: {
              type: 'string',
              enum: [
                'workflows:read',
                'workflows:write',
                'keys:read',
                'keys:write',
                'executions:read',
                'executions:write',
                'dlq:read',
                'dlq:write',
              ],
            },
          },
          role: {
            type: 'string',
            enum: ['tenant_user', 'tenant_admin', 'platform_admin'],
            description:
              'Server-derived administrative role. Keys without a stored role resolve as tenant_user. The public API-key API rejects role input; privileged roles require internal provisioning.',
          },
          status: { type: 'string', enum: ['active', 'expired', 'revoked'] },
          expiresAt: { type: 'string', format: 'date-time', nullable: true },
          revokedAt: { type: 'string', format: 'date-time', nullable: true },
          lastUsedAt: { type: 'string', format: 'date-time', nullable: true },
          pepperVersion: { type: 'integer' },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      },
      ApiKeyWithSecret: {
        allOf: [
          { $ref: '#/components/schemas/ApiKey' },
          {
            type: 'object',
            required: ['apiKey'],
            properties: {
              apiKey: {
                type: 'string',
                description: 'Raw key shown once. Never stored or logged by the API.',
                example: 'wfk_ab12cd34ef56ab78cd90ef12_<secret>',
              },
            },
          },
        ],
      },
      CreateApiKeyRequest: {
        type: 'object',
        properties: {
          scopes: {
            type: 'array',
            minItems: 1,
            maxItems: 8,
            items: {
              type: 'string',
              enum: [
                'workflows:read',
                'workflows:write',
                'keys:read',
                'keys:write',
                'executions:read',
                'executions:write',
                'dlq:read',
                'dlq:write',
              ],
            },
          },
          expiresAt: { type: 'string', format: 'date-time', nullable: true },
        },
        additionalProperties: false,
      },
      RotateApiKeyRequest: {
        type: 'object',
        properties: {
          expiresAt: { type: 'string', format: 'date-time', nullable: true },
        },
        additionalProperties: false,
      },
      Execution: {
        type: 'object',
        properties: {
          executionId: { type: 'string' },
          workflowId: { type: 'string' },
          workflowRevision: { type: 'integer', minimum: 0 },
          workflowVersion: { type: 'string', example: 'draft:1' },
          workflowSnapshotHash: { type: 'string' },
          status: {
            type: 'string',
            enum: [
              'PENDING',
              'RUNNING',
              'WAITING',
              'COMPLETED',
              'FAILED',
              'COMPENSATING',
              'COMPENSATED',
              'CANCELLED',
            ],
          },
          currentNodeId: { type: 'string', nullable: true },
          idempotencyKey: { type: 'string', nullable: true },
          input: { type: 'object', nullable: true, additionalProperties: true },
          output: { type: 'object', nullable: true, additionalProperties: true },
          error: { type: 'object', nullable: true, additionalProperties: true },
          progress: {
            type: 'object',
            properties: {
              totalNodes: { type: 'integer' },
              completedNodes: { type: 'integer' },
              skippedNodes: { type: 'integer' },
              failedNodes: { type: 'integer' },
              percent: { type: 'integer', minimum: 0, maximum: 100 },
            },
          },
          retry: {
            type: 'object',
            properties: { totalRetries: { type: 'integer', minimum: 0 } },
          },
          startedAt: { type: 'string', format: 'date-time', nullable: true },
          completedAt: { type: 'string', format: 'date-time', nullable: true },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      },
      StartExecutionRequest: {
        type: 'object',
        required: ['workflowId'],
        properties: {
          workflowId: { type: 'string', pattern: '^[a-fA-F0-9]{24}$' },
          idempotencyKey: {
            type: 'string',
            minLength: 8,
            maxLength: 128,
            pattern: '^[A-Za-z0-9._:-]+$',
          },
          input: {
            type: 'object',
            description: 'Small JSON input metadata, at most 8192 bytes. Never used for tenant selection.',
            additionalProperties: true,
          },
        },
        additionalProperties: false,
      },
      NodeExecution: {
        type: 'object',
        properties: {
          executionId: { type: 'string' },
          workflowId: { type: 'string' },
          nodeId: { type: 'string' },
          nodeType: { type: 'string', enum: ['trigger', 'task', 'condition', 'end'] },
          action: { type: 'string', nullable: true },
          label: { type: 'string' },
          status: {
            type: 'string',
            enum: ['PENDING', 'RUNNING', 'COMPLETED', 'FAILED', 'SKIPPED'],
          },
          output: { type: 'object', nullable: true, additionalProperties: true },
          error: { type: 'object', nullable: true, additionalProperties: true },
          retryCount: { type: 'integer', minimum: 0 },
          skipReason: { type: 'string', nullable: true },
          startedAt: { type: 'string', format: 'date-time', nullable: true },
          completedAt: { type: 'string', format: 'date-time', nullable: true },
        },
      },
      ExecutionEvent: {
        type: 'object',
        properties: {
          eventType: { type: 'string', example: 'STATE_TRANSITION' },
          fromState: { type: 'string', nullable: true },
          toState: { type: 'string' },
          nodeId: { type: 'string', nullable: true },
          reason: { type: 'string', nullable: true },
          metadata: { type: 'object', additionalProperties: true },
          createdAt: { type: 'string', format: 'date-time' },
        },
      },
      TraceTicket: {
        type: 'object',
        properties: {
          ticket: { type: 'string', description: 'Single-use opaque connection ticket.' },
          expiresAt: { type: 'string', format: 'date-time' },
          expiresInMs: { type: 'integer', minimum: 1 },
          protocolVersion: { type: 'string', example: 'v1' },
        },
      },
      SagaCompensation: {
        type: 'object',
        properties: {
          handler: { type: 'string', nullable: true },
          status: {
            type: 'string',
            enum: ['NOT_REQUIRED', 'PENDING', 'RUNNING', 'COMPLETED', 'FAILED'],
          },
          attempts: { type: 'integer', minimum: 0 },
          attemptHistory: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                attempt: { type: 'integer', minimum: 1 },
                status: { type: 'string', enum: ['SUCCEEDED', 'FAILED'] },
                startedAt: { type: 'string', format: 'date-time' },
                completedAt: { type: 'string', format: 'date-time' },
                durationMs: { type: 'number', minimum: 0 },
                error: { type: 'object', nullable: true, additionalProperties: true },
              },
            },
          },
          lastError: { type: 'object', nullable: true, additionalProperties: true },
          startedAt: { type: 'string', format: 'date-time', nullable: true },
          compensatedAt: { type: 'string', format: 'date-time', nullable: true },
        },
      },
      SagaStep: {
        type: 'object',
        properties: {
          stepId: { type: 'string' },
          action: { type: 'string' },
          label: { type: 'string' },
          status: { type: 'string', enum: ['PENDING', 'RUNNING', 'COMPLETED', 'FAILED'] },
          compensatable: { type: 'boolean' },
          forwardResult: { type: 'object', nullable: true, additionalProperties: true },
          retryCount: { type: 'integer', minimum: 0 },
          error: { type: 'object', nullable: true, additionalProperties: true },
          compensation: { $ref: '#/components/schemas/SagaCompensation' },
          startedAt: { type: 'string', format: 'date-time', nullable: true },
          completedAt: { type: 'string', format: 'date-time', nullable: true },
        },
      },
      Saga: {
        type: 'object',
        properties: {
          sagaId: { type: 'string' },
          executionId: { type: 'string' },
          workflowId: { type: 'string' },
          status: {
            type: 'string',
            enum: [
              'RUNNING',
              'COMPLETED',
              'FAILED',
              'COMPENSATING',
              'COMPENSATED',
              'PARTIALLY_COMPENSATED',
              'CANCELLED',
            ],
          },
          failureReason: { type: 'object', nullable: true, additionalProperties: true },
          compensationSummary: {
            type: 'object',
            properties: {
              requiredSteps: { type: 'integer' },
              completedSteps: { type: 'integer' },
              failedSteps: { type: 'integer' },
              pendingSteps: { type: 'integer' },
            },
          },
          steps: { type: 'array', items: { $ref: '#/components/schemas/SagaStep' } },
          startedAt: { type: 'string', format: 'date-time' },
          completedAt: { type: 'string', format: 'date-time', nullable: true },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      },
      DeadLetter: {
        type: 'object',
        properties: {
          dlqId: { type: 'string' },
          executionId: { type: 'string' },
          workflowId: { type: 'string' },
          nodeId: { type: 'string' },
          failureCategory: { type: 'string' },
          error: {
            type: 'object',
            properties: {
              code: { type: 'string' },
              message: { type: 'string' },
              statusCode: { type: 'integer', nullable: true },
            },
          },
          attemptHistory: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                attempt: { type: 'integer', minimum: 1 },
                status: { type: 'string', enum: ['FAILED', 'SUCCEEDED', 'UNCERTAIN'] },
                failureCategory: { type: 'string', nullable: true },
                error: { type: 'object', nullable: true, additionalProperties: true },
                retryAfterMs: { type: 'integer', nullable: true },
                startedAt: { type: 'string', format: 'date-time' },
                completedAt: { type: 'string', format: 'date-time' },
                durationMs: { type: 'number', minimum: 0 },
              },
            },
          },
          retryPolicy: { type: 'object', additionalProperties: true },
          status: { type: 'string', enum: ['OPEN', 'REPLAYING', 'RESOLVED'] },
          lastAttemptAt: { type: 'string', format: 'date-time' },
          resolution: { type: 'object', nullable: true, additionalProperties: true },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      },
      Pagination: {
        type: 'object',
        properties: {
          limit: { type: 'integer' },
          skip: { type: 'integer' },
          total: { type: 'integer' },
        },
      },
    },
    responses: {
      Unauthenticated: errorResponse(
        'Missing, malformed, invalid, expired, revoked, or suspended-tenant API key.',
        'UNAUTHENTICATED',
      ),
      Forbidden: errorResponse(
        'The API key lacks the required scope or conflicts with the verified tenant.',
        'FORBIDDEN',
      ),
      RateLimited: {
        description: 'IP or tenant/key rate limit exceeded. Retry-After is set in seconds.',
        headers: {
          'Retry-After': { schema: { type: 'integer', minimum: 1 } },
        },
        content: {
          'application/json': {
            schema: { $ref: '#/components/schemas/ErrorResponse' },
            example: {
              error: {
                code: 'RATE_LIMITED',
                message: 'Too many requests. Try again later.',
              },
            },
          },
        },
      },
    },
  },
};
