import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { NodeExecutionError } from '../../src/modules/execution/execution.errors.js';
import { performHttpRequest, parseHttpRequestConfig } from '../../src/modules/execution/http-task.js';
import {
  isBlockedIpAddress,
  validateHttpUrl,
} from '../../src/modules/execution/safe-config.js';

function assertBlockedUrl(url, allowPrivateNetwork = false) {
  assert.throws(
    () => validateHttpUrl(url, { allowPrivateNetwork }),
    (error) => error instanceof NodeExecutionError && error.code === 'INVALID_TASK_CONFIG',
    url,
  );
}

describe('outbound HTTP destination protection', () => {
  it('classifies loopback, private, link-local, reserved, and mapped addresses as blocked', () => {
    for (const address of [
      '127.0.0.1',
      '10.1.2.3',
      '172.16.0.1',
      '192.168.1.10',
      '169.254.169.254',
      '100.64.0.1',
      '0.0.0.0',
      '::1',
      '::',
      'fc00::1',
      'fe80::1',
      '::ffff:127.0.0.1',
      '::ffff:7f00:1',
      '::7f00:1',
    ]) {
      assert.equal(isBlockedIpAddress(address), true, address);
    }

    for (const address of ['93.184.216.34', '1.1.1.1', '2606:2800:220:1:248:1893:25c8:1946']) {
      assert.equal(isBlockedIpAddress(address), false, address);
    }
  });

  it('rejects private and metadata URLs when private-network egress is disabled', () => {
    for (const url of [
      'http://127.0.0.1:8080/hook',
      'http://localhost:8080/hook',
      'http://service.internal/hook',
      'http://10.0.0.5/hook',
      'http://[::1]:8080/hook',
      'http://[::ffff:127.0.0.1]/hook',
      'http://169.254.169.254/latest/meta-data',
      'http://metadata.google.internal/computeMetadata/v1/',
    ]) {
      assertBlockedUrl(url);
    }

    assert.equal(
      validateHttpUrl('https://example.com/hook', { allowPrivateNetwork: false }),
      'https://example.com/hook',
    );
    assert.equal(
      validateHttpUrl('http://127.0.0.1:8100/hook', { allowPrivateNetwork: true }),
      'http://127.0.0.1:8100/hook',
    );
  });

  it('still blocks cloud metadata hosts when private-network egress is allowed', () => {
    assertBlockedUrl('http://169.254.169.254/latest/meta-data', true);
    assertBlockedUrl('http://metadata.google.internal/computeMetadata/v1/', true);
  });

  it('blocks DNS names that resolve to private addresses before fetching', async () => {
    let fetchCalled = false;
    const config = parseHttpRequestConfig(
      { url: 'https://internal.example.com/hook', method: 'POST' },
      { allowPrivateNetwork: false },
    );

    await assert.rejects(
      () =>
        performHttpRequest(config, {
          allowPrivateNetwork: false,
          lookupImpl: async () => [{ address: '10.0.0.8', family: 4 }],
          fetchImpl: async () => {
            fetchCalled = true;
            return new Response(null, { status: 204 });
          },
        }),
      (error) => error instanceof NodeExecutionError && error.code === 'HTTP_TASK_BLOCKED',
    );
    assert.equal(fetchCalled, false);
  });

  it('blocks literal private IP destinations before fetching', async () => {
    let fetchCalled = false;
    const config = parseHttpRequestConfig(
      { url: 'http://10.0.0.8/hook', method: 'POST' },
      { allowPrivateNetwork: true },
    );

    await assert.rejects(
      () =>
        performHttpRequest(config, {
          allowPrivateNetwork: false,
          lookupImpl: async () => {
            throw new Error('Literal addresses must not use DNS.');
          },
          fetchImpl: async () => {
            fetchCalled = true;
            return new Response(null, { status: 204 });
          },
        }),
      (error) => error instanceof NodeExecutionError && error.code === 'HTTP_TASK_BLOCKED',
    );
    assert.equal(fetchCalled, false);
  });

  it('allows a permitted local mock target when private-network egress is enabled', async () => {
    let fetchUrl = null;
    const config = parseHttpRequestConfig(
      { url: 'http://127.0.0.1:8200/hook', method: 'POST' },
      { allowPrivateNetwork: true },
    );

    const result = await performHttpRequest(config, {
      allowPrivateNetwork: true,
      lookupImpl: async () => {
        throw new Error('Lookup must not run when private egress is allowed.');
      },
      fetchImpl: async (url) => {
        fetchUrl = url;
        return new Response(null, { status: 204 });
      },
    });

    assert.equal(fetchUrl, 'http://127.0.0.1:8200/hook');
    assert.equal(result.statusCode, 204);
  });
});
