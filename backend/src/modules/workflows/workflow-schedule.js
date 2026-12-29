const SCHEDULE_PATTERN = /^every\s+(\d{1,4})\s*(s|m|h)$/i;
const UNIT_MS = Object.freeze({ s: 1_000, m: 60_000, h: 3_600_000 });

export const MIN_SCHEDULE_INTERVAL_MS = 10_000;
export const MAX_SCHEDULE_INTERVAL_MS = 86_400_000;
export const SCHEDULE_CONFIG_MESSAGE =
  "Schedule configuration must look like 'every 30s', 'every 5m', or 'every 1h', with an interval from 10 seconds to 24 hours.";

/**
 * Parses a schedule trigger configuration such as "every 5m". Only fixed
 * intervals are supported. Returns a normalized form for storage and display.
 */
export function parseScheduleConfig(config) {
  if (typeof config !== 'string') {
    return { valid: false, intervalMs: null, normalized: null, message: SCHEDULE_CONFIG_MESSAGE };
  }

  const match = SCHEDULE_PATTERN.exec(config.trim());

  if (!match) {
    return { valid: false, intervalMs: null, normalized: null, message: SCHEDULE_CONFIG_MESSAGE };
  }

  const amount = Number(match[1]);
  const unit = match[2].toLowerCase();
  const intervalMs = amount * UNIT_MS[unit];

  if (
    !Number.isInteger(amount) ||
    amount < 1 ||
    intervalMs < MIN_SCHEDULE_INTERVAL_MS ||
    intervalMs > MAX_SCHEDULE_INTERVAL_MS
  ) {
    return { valid: false, intervalMs: null, normalized: null, message: SCHEDULE_CONFIG_MESSAGE };
  }

  return {
    valid: true,
    intervalMs,
    normalized: `every ${amount}${unit}`,
    message: null,
  };
}
