import { sleep } from './runtime.mjs';

function authHeaders(apiKey, withJson = false) {
  return {
    Authorization: `Bearer ${apiKey}`,
    ...(withJson ? { 'Content-Type': 'application/json' } : {}),
  };
}

async function fetchJson(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    signal: AbortSignal.timeout(5000),
  });
  let json = null;
  try {
    json = await response.json();
  } catch {
    json = null;
  }
  return { status: response.status, json };
}

/**
 * Recovers after a forced API process crash:
 * 1. A 5-second delay execution is running.
 * 2. A transient HTTP execution waits on a durable retry.
 * 3. The API process is killed with SIGKILL, then restarted.
 * 4. Startup recovery must mark the interrupted delay execution FAILED
 *    (EXECUTION_INTERRUPTED), and the retry scheduler must finish the waiting
 *    retry execution.
 */
export async function runRecoveryScenario({
  manifest,
  apiBase,
  killServer,
  startServer,
}) {
  const longWorkflow = manifest.workflows.find((item) => item.kind === 'recovery_long');
  const retryWorkflow = manifest.workflows.find((item) => item.kind === 'recovery_retry');
  if (!longWorkflow || !retryWorkflow) {
    throw new Error('Recovery scenario needs recovery_long and recovery_retry workflows.');
  }
  const apiKey = manifest.tenantKeys[longWorkflow.tenantSlug];
  const startedAtMs = Date.now();

  const fireExecution = (workflowId) =>
    fetchJson(`${apiBase}/executions`, {
      method: 'POST',
      headers: authHeaders(apiKey, true),
      body: JSON.stringify({ workflowId, input: { amount: 75, value: 1 } }),
    });

  async function listLatest(workflowId) {
    try {
      const result = await fetchJson(
        `${apiBase}/executions?workflowId=${workflowId}&limit=3`,
        { headers: authHeaders(apiKey) },
      );
      const items = result.json?.data ?? [];
      return items.find((item) => item.workflowId === workflowId) ?? null;
    } catch {
      return null;
    }
  }

  async function getExecution(executionId) {
    try {
      const result = await fetchJson(`${apiBase}/executions/${executionId}`, {
        headers: authHeaders(apiKey),
      });
      return result.status === 200 ? result.json?.data ?? null : null;
    } catch {
      return null;
    }
  }

  const longPostPromise = fireExecution(longWorkflow.workflowId).catch((error) => ({
    networkError: error?.message ?? 'network error',
  }));
  const retryPostPromise = fireExecution(retryWorkflow.workflowId).catch((error) => ({
    networkError: error?.message ?? 'network error',
  }));

  let longBeforeKill = null;
  let retryBeforeKill = null;
  const waitDeadline = Date.now() + 5000;
  while (Date.now() < waitDeadline) {
    if (!longBeforeKill) {
      const row = await listLatest(longWorkflow.workflowId);
      if (row?.executionId && row.status === 'RUNNING') longBeforeKill = row;
    }
    if (!retryBeforeKill) {
      const row = await listLatest(retryWorkflow.workflowId);
      if (row?.executionId && row.status === 'WAITING') retryBeforeKill = row;
    }
    if (longBeforeKill && retryBeforeKill) break;
    await sleep(40);
  }

  if (!longBeforeKill || !retryBeforeKill) {
    throw new Error(
      `Recovery precondition failed: long=${longBeforeKill?.status ?? 'missing'}, retry=${retryBeforeKill?.status ?? 'missing'}.`,
    );
  }

  const killedAtMs = Date.now();
  await killServer();
  const crashResults = await Promise.race([
    Promise.all([longPostPromise, retryPostPromise]),
    sleep(2000).then(() => [null, null]),
  ]);
  await sleep(250);

  const restartedAtMs = Date.now();
  await startServer();
  const readyMs = Date.now() - restartedAtMs;

  let longFinal = null;
  let retryFinal = null;
  const finalDeadline = Date.now() + 12_000;
  while (Date.now() < finalDeadline) {
    if (!longFinal || ['RUNNING', 'PENDING', 'WAITING', 'COMPENSATING'].includes(longFinal.status)) {
      const row = await getExecution(longBeforeKill.executionId);
      if (row) longFinal = row;
    }
    if (!retryFinal || ['RUNNING', 'PENDING', 'WAITING', 'COMPENSATING'].includes(retryFinal.status)) {
      const row = await getExecution(retryBeforeKill.executionId);
      if (row) retryFinal = row;
    }
    const longDone =
      longFinal && !['RUNNING', 'PENDING', 'WAITING', 'COMPENSATING'].includes(longFinal.status);
    const retryDone =
      retryFinal && !['RUNNING', 'PENDING', 'WAITING', 'COMPENSATING'].includes(retryFinal.status);
    if (longDone && retryDone) break;
    await sleep(80);
  }

  const observedEndMs = Date.now();

  return {
    startedAt: new Date(startedAtMs).toISOString(),
    killedAt: new Date(killedAtMs).toISOString(),
    restartedAt: new Date(restartedAtMs).toISOString(),
    observedEnd: new Date(observedEndMs).toISOString(),
    startedAtMs,
    observedEndMs,
    killAtMs: killedAtMs,
    restartAtMs: restartedAtMs,
    restartReadyMs: readyMs,
    crashHttpResults: crashResults.map((result) =>
      result === null
        ? { pendingAfterKill: true }
        : result.networkError
          ? { networkError: result.networkError }
          : { status: result.status, executionStatus: result.json?.data?.status ?? null },
    ),
    longDelayExecution: {
      workflowId: longWorkflow.workflowId,
      executionId: longBeforeKill.executionId,
      statusBeforeKill: longBeforeKill.status,
      finalStatus: longFinal?.status ?? null,
      errorCode: longFinal?.error?.code ?? null,
      completedAt: longFinal?.completedAt ?? null,
      interruptedRecoveryWorked:
        longFinal?.status === 'FAILED' && longFinal?.error?.code === 'EXECUTION_INTERRUPTED',
    },
    waitingRetryExecution: {
      workflowId: retryWorkflow.workflowId,
      executionId: retryBeforeKill.executionId,
      statusBeforeKill: retryBeforeKill.status,
      finalStatus: retryFinal?.status ?? null,
      errorCode: retryFinal?.error?.code ?? null,
      completedAt: retryFinal?.completedAt ?? null,
      completionMsAfterRestart: retryFinal?.completedAt
        ? new Date(retryFinal.completedAt).getTime() - restartedAtMs
        : null,
      schedulerResumeWorked: retryFinal?.status === 'COMPLETED',
    },
  };
}
