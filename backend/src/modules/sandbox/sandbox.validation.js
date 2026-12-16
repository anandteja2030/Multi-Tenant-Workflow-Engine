import { SandboxError } from './sandbox.errors.js';

const FORBIDDEN_PATTERNS = [
  /\bprocess\b/,
  /\brequire\b/,
  /\bimport\b/,
  /\beval\b/,
  /\bFunction\b/,
  /\bglobal(?:This)?\b/,
  /\bchild_process\b/,
  /\bfs\b/,
  /\bfetch\b/,
  /\bXMLHttpRequest\b/,
  /\bWebSocket\b/,
  /\b__proto__\b/,
  /\bconstructor\b/,
  /\bprototype\b/,
];

export function validateScript(script, maxScriptBytes) {
  if (typeof script !== 'string') {
    throw new SandboxError('SANDBOX_INVALID_SCRIPT', 'The sandbox script must be a string.');
  }

  const trimmed = script.trim();
  if (trimmed.length === 0) {
    throw new SandboxError('SANDBOX_INVALID_SCRIPT', 'The sandbox script cannot be empty.');
  }

  const bytes = Buffer.byteLength(trimmed, 'utf8');
  if (bytes > maxScriptBytes) {
    throw new SandboxError(
      'SANDBOX_SCRIPT_TOO_LARGE',
      `The sandbox script exceeds the ${maxScriptBytes}-byte limit.`,
    );
  }

  for (const pattern of FORBIDDEN_PATTERNS) {
    if (pattern.test(trimmed)) {
      throw new SandboxError(
        'SANDBOX_INVALID_SCRIPT',
        'The sandbox script uses a forbidden runtime capability.',
      );
    }
  }

  return trimmed;
}