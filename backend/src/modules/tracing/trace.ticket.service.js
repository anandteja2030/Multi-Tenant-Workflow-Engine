import { createHash, randomBytes } from 'node:crypto';

const TICKET_PATTERN = /^[A-Za-z0-9_-]{32,128}$/;

function hashTicket(ticket) {
  return createHash('sha256').update(ticket).digest('hex');
}

/**
 * Short-lived, single-use WebSocket connection tickets. Only a SHA-256 hash of
 * the ticket is kept in memory. Tickets are bound to a verified tenant and key.
 */
export function createTraceTicketService({
  ttlMs = 30_000,
  now = () => Date.now(),
  maxTickets = 10_000,
} = {}) {
  const tickets = new Map();

  function purgeExpired(currentTime) {
    for (const [hash, record] of tickets) {
      if (record.expiresAtMs <= currentTime) {
        tickets.delete(hash);
      }
    }
  }

  return Object.freeze({
    issue({ tenantId, keyId, scopes }) {
      if (typeof tenantId !== 'string' || tenantId.length === 0) {
        throw new TypeError('A verified tenant ID is required.');
      }
      if (typeof keyId !== 'string' || keyId.length === 0) {
        throw new TypeError('A verified key ID is required.');
      }

      const currentTime = now();
      purgeExpired(currentTime);

      while (tickets.size >= maxTickets) {
        const oldest = tickets.keys().next().value;
        if (oldest === undefined) break;
        tickets.delete(oldest);
      }

      const ticket = randomBytes(32).toString('base64url');
      const expiresAtMs = currentTime + ttlMs;
      tickets.set(hashTicket(ticket), {
        tenantId,
        keyId,
        scopes: Object.freeze(Array.isArray(scopes) ? [...scopes] : []),
        expiresAtMs,
      });

      return Object.freeze({
        ticket,
        expiresAt: new Date(expiresAtMs).toISOString(),
        expiresInMs: ttlMs,
      });
    },

    consume(ticket) {
      if (typeof ticket !== 'string' || !TICKET_PATTERN.test(ticket)) {
        return null;
      }

      const hash = hashTicket(ticket);
      const record = tickets.get(hash);
      if (!record) {
        return null;
      }

      tickets.delete(hash);
      if (record.expiresAtMs <= now()) {
        return null;
      }

      return Object.freeze({
        tenantId: record.tenantId,
        keyId: record.keyId,
        scopes: record.scopes,
      });
    },
  });
}
