export { SANDBOX_DEFAULTS, resolveSandboxConfig } from './sandbox.constants.js';
export { SandboxError, toSandboxError } from './sandbox.errors.js';
export { isJsonCompatible, serializeJson } from './sandbox.serializer.js';
export { validateScript } from './sandbox.validation.js';
export { createSandboxManager, createSandboxService } from './sandbox.manager.js';
export { default as defaultCreateSandboxManager } from './sandbox.manager.js';

export function createSandbox(options = {}) {
  return createSandboxManager(options);
}

export function runSandbox(script, input = null, options = {}) {
  const manager = createSandboxManager(options);
  return manager.run(script, input, options);
}