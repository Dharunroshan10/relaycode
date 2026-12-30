import { describe, expect, it } from 'vitest';
import {
  computeScheduledResume,
  isRateLimitText,
  parseRateLimitText,
  parseResetTime,
} from '../src/daemon/reset-parser.js';

describe('reset-parser', () => {
  const fixedNow = new Date('2026-12-29T12:00:00.000Z');

  it('detects common rate limit and quota exhaustion messages', () => {
    expect(isRateLimitText('Error: rate_limit_error — please wait')).toBe(true);
    expect(isRateLimitText('You have hit your 5-hour limit. Resets at 5:00 PM UTC')).toBe(true);
    expect(isRateLimitText('HTTP 429 Too Many Requests')).toBe(true);
    expect(isRateLimitText('overloaded_error')).toBe(true);
    expect(isRateLimitText('All unit tests passed successfully')).toBe(false);
  });

  it('parses ISO-8601 timestamps', () => {
    const res = parseResetTime('Rate limit exceeded. Try again after 2026-12-29T17:15:00Z', fixedNow);
    expect(res).not.toBeNull();
    expect(res?.source).toBe('iso');
    expect(res?.resumeAtUtc).toBe('2026-12-29T17:15:00.000Z');
  });

  it('parses relative durations in multiple formats', () => {
    const r1 = parseResetTime('Please try again in 4h 23m', fixedNow);
    expect(r1?.source).toBe('relative');
    expect(r1?.resumeAtUtc).toBe('2026-12-29T16:23:00.000Z');

    const r2 = parseResetTime('Resets in 47 minutes', fixedNow);
    expect(r2?.resumeAtUtc).toBe('2026-12-29T12:47:00.000Z');

    const r3 = parseResetTime('wait 2 hours and 15 mins', fixedNow);
    expect(r3?.resumeAtUtc).toBe('2026-12-29T14:15:00.000Z');

    const r4 = parseResetTime('in 90s', fixedNow);
    expect(r4?.resumeAtUtc).toBe('2026-12-29T12:01:30.000Z');
  });

  it('parses Retry-After header seconds and HTTP dates', () => {
    const secs = parseResetTime('Retry-After: 3600', fixedNow);
    expect(secs?.source).toBe('retry_after');
    expect(secs?.resumeAtUtc).toBe('2026-12-29T13:00:00.000Z');

    const httpDate = parseResetTime('Retry-After: Tue, 29 Dec 2026 15:00:00 GMT', fixedNow);
    expect(httpDate?.source).toBe('http_date');
    expect(httpDate?.resumeAtUtc).toBe('2026-12-29T15:00:00.000Z');
  });

  it('parses clock times with timezones and rolls over past times to next day', () => {
    const sameDay = parseResetTime('Resets at 5:00 PM UTC', fixedNow);
    expect(sameDay?.source).toBe('clock_tz');
    expect(sameDay?.resumeAtUtc).toBe('2026-12-29T17:00:00.000Z');

    const nextDay = parseResetTime('Resets at 10:00 AM UTC', fixedNow);
    expect(nextDay?.source).toBe('clock_tz');
    expect(nextDay?.resumeAtUtc).toBe('2026-12-30T10:00:00.000Z');

    const ist = parseResetTime('Until 18:00 IST', fixedNow);
    expect(ist?.resumeAtUtc).toBe('2026-12-29T12:30:00.000Z');

    const pt = parseResetTime('Try again at 3:30pm PT', fixedNow);
    expect(pt?.resumeAtUtc).toBe('2026-12-29T23:30:00.000Z');
  });

  it('applies safety buffer for known reset and progressive backoff for unknown reset', () => {
    const cfg = { safetyBufferSeconds: 60, fallbackBackoffMinutes: [30, 60, 120] };
    const parsed = parseRateLimitText('Rate limit hit. Resets in 10 minutes', fixedNow);
    expect(parsed.isRateLimit).toBe(true);

    const scheduled = computeScheduledResume(parsed.parsedReset, 0, cfg, fixedNow);
    expect(scheduled.usedFallback).toBe(false);
    expect(scheduled.resumeAtUtc).toBe('2026-12-29T12:11:00.000Z');

    const f0 = computeScheduledResume(null, 0, cfg, fixedNow);
    const f1 = computeScheduledResume(null, 1, cfg, fixedNow);
    const f2 = computeScheduledResume(null, 2, cfg, fixedNow);
    const f5 = computeScheduledResume(null, 5, cfg, fixedNow);

    expect(f0.usedFallback).toBe(true);
    expect(f0.waitMs).toBe(30 * 60_000);
    expect(f1.waitMs).toBe(60 * 60_000);
    expect(f2.waitMs).toBe(120 * 60_000);
    expect(f5.waitMs).toBe(120 * 60_000);
  });
});
