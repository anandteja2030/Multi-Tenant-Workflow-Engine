import 'dotenv/config';
import { z } from 'zod';

const mongoUriSchema = z
  .string()
  .trim()
  .min(1, 'MONGODB_URI cannot be empty.')
  .refine((value) => /^mongodb(?:\+srv)?:\/\//.test(value), {
    message: 'MONGODB_URI must start with mongodb:// or mongodb+srv://.',
  });

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  CLIENT_ORIGIN: z.url().default('http://localhost:5173'),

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

  // Workflow graph limits. Defaults match the approved architecture.
  WORKFLOW_MAX_NODES: z.coerce.number().int().min(1).max(500).default(100),
  WORKFLOW_MAX_EDGES: z.coerce.number().int().min(1).max(1000).default(250),
});

const result = envSchema.safeParse(process.env);

if (!result.success) {
  console.error('Invalid environment configuration.');
  console.error(result.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = Object.freeze(result.data);
