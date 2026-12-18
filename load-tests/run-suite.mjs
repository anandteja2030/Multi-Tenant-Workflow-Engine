import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { REPO_ROOT } from './lib/runtime.mjs';

const DEFAULT_PROFILES = [
  'baseline',
  'ramp',
  'p100',
  'p500',
  'p1000',
  'sustained',
  'burst',
  'failure_heavy',
  'scheduler',
  'sandbox',
  'sandbox_w8',
  'sandbox_overload',
  'websocket',
  'recovery',
];

const requested = process.argv.slice(2).filter((arg) => !arg.startsWith('--'));
const profiles = requested.length > 0 ? requested : DEFAULT_PROFILES;
const runner = resolve(REPO_ROOT, 'load-tests/run-profile.mjs');

for (const profile of profiles) {
  process.stdout.write(`\n=== Running load profile: ${profile} ===\n`);
  const result = spawnSync(process.execPath, [runner, '--profile', profile], {
    cwd: REPO_ROOT,
    env: process.env,
    stdio: 'inherit',
  });
  if (result.error) {
    console.error(result.error.message);
    process.exit(1);
  }
  if (result.status !== 0) {
    console.error(`Profile ${profile} failed with exit code ${result.status}.`);
    process.exit(result.status ?? 1);
  }
}

process.stdout.write(`\nCompleted ${profiles.length} load profile(s).\n`);
