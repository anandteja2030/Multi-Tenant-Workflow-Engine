import 'dotenv/config';
import { z } from 'zod';

const mongoUriSchema = z
  .string()
  .trim()
  .min(1, 'MONGODB_URI cannot be empty.')
  .refine((value) => /^mongodb(?:\+srv)?:\/\//.test(value), {
    message: 'MONGODB_URI must start with mongodb:// or mongodb+srv://.',
  });

// Render sets RENDER_EXTERNAL_URL (https://<service>.onrender.com) for every
// web service. Use it as the default browser origin so a Render deployment
// works without a manual CLIENT_ORIGIN value.
const renderExternalUrl =
  typeof process.env.RENDER_EXTERNAL_URL === 'string'
    ? process.env.RENDER_EXTERNAL_URL.trim()
    : '';
const defaultClientOrigin = renderExternalUrl || 'http://localhost:5173';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  CLIENT_ORIGIN: z.url().default(defaultClientOrigin),

  // Process role for container and worker-group deployments.
  // all: existing single process (API + WebSocket + recovery + retry scheduler).
  // api: API + WebSocket + startup recovery, no retry scheduler (keep 1 replica).
  // worker: durable retry/DLQ scheduler group only (no HTTP API or WebSocket).
  PROCESS_ROLE: z.enum(['all', 'api', 'worker']).default('all'),
  WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(20).default(1),
  WORKER_HEALTH_PORT: z.coerce.number().int().min(1024).max(65535).default(5100),
  WORKER_HEALTH_HOST: z.string().trim().min(1).max(255).default('127.0.0.1'),

  // Optional here so the health app and unit tests can load without a database.
  // connectDatabase() requires MONGODB_URI before the API starts listening.
  MONGODB_URI: mongoUriSchema.optional(),
  MONGODB_DB_NAME: z
    .string()
    .trim()
    .regex(
      /^[A-Za-z0-9_-]{1,63}$/,
      'MONGODB_DB_NAME may contain only letters, numbers, underscores, and hyphens.',
    )
    .default('workflow_engine'),
  // Connection pool size for the single API process. Defaults to 10.
  MONGODB_MAX_POOL_SIZE: z.coerce.number().int().min(1).max(100).default(10),
  // Optional load-test-only metrics sink. No HTTP endpoint is exposed.
  LOAD_TEST_METRICS_FILE: z.string().trim().min(1).max(500).optional(),

  // Workflow graph limits. Defaults match the approved architecture.
  WORKFLOW_MAX_NODES: z.coerce.number().int().min(1).max(500).default(100),
  WORKFLOW_MAX_EDGES: z.coerce.number().int().min(1).max(1000).default(250),

  // Week 2 execution engine bounds. These are hard caps; individual HTTP tasks
  // can request smaller values in their validated node configuration.
  EXECUTION_TIMEOUT_MS: z.coerce.number().int().min(100).max(300_000).default(30_000),
  // Default true keeps the synchronous API behavior. Load tests can set false
  // to exercise durable waiting executions through the retry scheduler.
  EXECUTION_AUTO_DRIVE_RETRIES: z
    .enum(['true', 'false'])
    .default('true')
    .transform((value) => value === 'true'),
  HTTP_TASK_TIMEOUT_MS: z.coerce.number().int().min(100).max(60_000).default(5_000),
  HTTP_TASK_MAX_RETRIES: z.coerce.number().int().min(0).max(3).default(0),
  HTTP_TASK_RETRY_BACKOFF_MS: z.coerce.number().int().min(0).max(5_000).default(50),
  // How long a startup recovery claim stays owned before a later start can
  // take it over after the process stopped during recovery.
  RECOVERY_CLAIM_TTL_MS: z.coerce.number().int().min(1_000).max(600_000).default(120_000),

  // Bounded MongoDB-backed retry scheduler for the single API instance.
  RETRY_CLAIM_TTL_MS: z.coerce.number().int().min(1_000).max(600_000).default(60_000),
  RETRY_SCHEDULER_POLL_INTERVAL_MS: z.coerce
    .number()
    .int()
    .min(100)
    .max(60_000)
    .default(1_000),
  RETRY_SCHEDULER_BATCH_SIZE: z.coerce.number().int().min(1).max(100).default(20),

  // Bounded MongoDB-backed runner for published schedule triggers.
  SCHEDULE_SCHEDULER_POLL_INTERVAL_MS: z.coerce
    .number()
    .int()
    .min(100)
    .max(60_000)
    .default(5_000),

  // Week 3 isolated transformation sandbox limits. These are hard caps
  // for the in-process Worker Thread execution environment. They are not a
  // security boundary against hostile code by themselves.
  SANDBOX_MAX_EXECUTION_TIME_MS: z.coerce
    .number()
    .int()
    .min(10)
    .max(60_000)
    .default(1_000),
  SANDBOX_MAX_SCRIPT_BYTES: z.coerce
    .number()
    .int()
    .min(16)
    .max(100_000)
    .default(10_000),
  SANDBOX_MAX_INPUT_BYTES: z.coerce
    .number()
    .int()
    .min(1)
    .max(262_144)
    .default(65_536),
  SANDBOX_MAX_OUTPUT_BYTES: z.coerce
    .number()
    .int()
    .min(1)
    .max(262_144)
    .default(65_536),
  SANDBOX_MAX_WORKER_MEMORY_MB: z.coerce
    .number()
    .int()
    .min(16)
    .max(512)
    .default(64),
  SANDBOX_MAX_CONCURRENT_WORKERS: z.coerce
    .number()
    .int()
    .min(1)
    .max(64)
    .default(2),
  SANDBOX_WORKER_STARTUP_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .min(10)
    .max(30_000)
    .default(2_000),
  SANDBOX_WORKER_SHUTDOWN_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .min(10)
    .max(30_000)
    .default(2_000),

  // Week 3 live WebSocket execution tracing limits.
  WS_TRACE_TICKET_TTL_MS: z.coerce
    .number()
    .int()
    .min(1_000)
    .max(300_000)
    .default(30_000),
  WS_TRACE_MAX_CONNECTIONS_PER_TENANT: z.coerce
    .number()
    .int()
    .min(1)
    .max(10_000)
    .default(20),
  WS_TRACE_MAX_SUBSCRIPTIONS_PER_CONNECTION: z.coerce
    .number()
    .int()
    .min(1)
    .max(1_000)
    .default(20),
  WS_TRACE_MAX_SUBSCRIPTIONS_PER_TENANT: z.coerce
    .number()
    .int()
    .min(1)
    .max(10_000)
    .default(100),
  WS_TRACE_HEARTBEAT_INTERVAL_MS: z.coerce
    .number()
    .int()
    .min(1_000)
    .max(300_000)
    .default(30_000),
  WS_TRACE_MESSAGE_RATE_WINDOW_MS: z.coerce
    .number()
    .int()
    .min(1_000)
    .max(300_000)
    .default(10_000),
  WS_TRACE_MESSAGE_RATE_MAX: z.coerce
    .number()
    .int()
    .min(1)
    .max(10_000)
    .default(30),
  WS_TRACE_MAX_BUFFERED_BYTES: z.coerce
    .number()
    .int()
    .min(1_024)
    .max(10_485_760)
    .default(65_536),
  WS_TRACE_MAX_PAYLOAD_BYTES: z.coerce
    .number()
    .int()
    .min(256)
    .max(1_048_576)
    .default(4_096),

  // API key authentication. API_KEY_PEPPER is required by the API server and
  // by the provisioning script, but optional here so health and unit tests can
  // load without secrets. API-key operations fail safely when it is missing.
  API_KEY_PEPPER: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z.string().min(32, 'API_KEY_PEPPER must be at least 32 characters.').optional(),
  ),
  API_KEY_PEPPER_VERSION: z.coerce.number().int().min(1).max(1000).default(1),

  // In-memory rate limits for the single API instance.
  RATE_LIMIT_IP_WINDOW_MS: z.coerce.number().int().min(1000).max(3_600_000).default(60_000),
  RATE_LIMIT_IP_MAX: z.coerce.number().int().min(1).max(100_000).default(100),
  RATE_LIMIT_TENANT_WINDOW_MS: z.coerce
    .number()
    .int()
    .min(1000)
    .max(3_600_000)
    .default(60_000),
  RATE_LIMIT_TENANT_MAX: z.coerce.number().int().min(1).max(100_000).default(60),

  // Trust only the Render proxy hop in production. Keep 0 locally and in tests.
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),

  // Public OpenAPI and Swagger UI routes. Enabled outside production and
  // disabled in production unless explicitly set to true.
  API_DOCS_ENABLED: z
    .enum(['true', 'false'])
    .optional()
    .transform((value) => (value === undefined ? undefined : value === 'true')),

  // Outbound HTTP task destination policy. In production, loopback, private,
  // link-local, reserved, and cloud metadata destinations are blocked by
  // default. Set true only for trusted local test or staging targets.
  HTTP_TASK_ALLOW_PRIVATE_NETWORK: z
    .enum(['true', 'false'])
    .optional()
    .transform((value) => (value === undefined ? undefined : value === 'true')),
});

const result = envSchema.safeParse(process.env);

if (!result.success) {
  console.error('Invalid environment configuration.');
  console.error(result.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = Object.freeze(result.data);
