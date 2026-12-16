import { parentPort, workerData } from 'node:worker_threads';
import vm from 'node:vm';
import { isJsonCompatible } from './sandbox.serializer.js';

function postError(code, message) {
  parentPort?.postMessage({
    type: 'error',
    error: {
      code,
      message: String(message ?? 'The sandbox execution failed.').slice(0, 500),
    },
  });
}

async function main() {
  parentPort?.postMessage({ type: 'ready' });

  const { script, input, limits } = workerData ?? {};
  const context = vm.createContext(
    {
      Math,
      JSON,
      Number,
      String,
      Boolean,
      Array,
      Object,
      Map,
      Set,
      RegExp,
      Date,
    },
    { codeGeneration: { strings: false, wasm: false } },
  );
  context.input = input;

  const wrapped = `"use strict";\nfunction __transform(input) {\n${script}\n}\n__transform(input);`;

  let result;
  try {
    const compiled = new vm.Script(wrapped, { filename: 'sandbox-transform.js' });
    result = compiled.runInContext(context, {
      timeout: limits.maxExecutionTimeMs,
      breakOnSigint: true,
    });
  } catch (error) {
    const timedOut = /timed out|interrupted/i.test(String(error?.message ?? ''));
    postError(
      timedOut ? 'SANDBOX_TIMEOUT' : 'SANDBOX_SCRIPT_ERROR',
      timedOut ? 'The sandbox script timed out.' : error?.message ?? 'The sandbox script failed.',
    );
    return;
  }

  if (!isJsonCompatible(result, limits)) {
    postError('SANDBOX_INVALID_OUTPUT', 'The sandbox script returned a non-JSON-compatible value.');
    return;
  }

  let text;
  try {
    text = JSON.stringify(result);
  } catch {
    postError('SANDBOX_INVALID_OUTPUT', 'The sandbox script returned a non-JSON-compatible value.');
    return;
  }

  const bytes = Buffer.byteLength(text, 'utf8');
  if (bytes > limits.maxOutputBytes) {
    postError('SANDBOX_OUTPUT_TOO_LARGE', `The sandbox output exceeds the ${limits.maxOutputBytes}-byte limit.`);
    return;
  }

  parentPort?.postMessage({ type: 'result', output: JSON.parse(text) });
}

main().catch((error) => {
  postError('SANDBOX_WORKER_ERROR', error?.message ?? 'The sandbox worker failed.');
});