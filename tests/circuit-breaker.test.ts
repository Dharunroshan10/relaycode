import { describe, expect, it } from 'vitest';
import { CircuitBreaker, normalizeErrorSignature } from '../src/daemon/circuit-breaker.js';

describe('CircuitBreaker', () => {
  it('normalizes timestamps, PIDs, hashes, and line numbers when comparing errors', () => {
    const a = normalizeErrorSignature('2026-12-29T12:00:01Z Error at foo.ts:12:4 PID: 1234 hash 0xdeadbeef');
    const b = normalizeErrorSignature('2026-12-29T12:05:59Z Error at foo.ts:98:2 PID: 9876 hash 0xcafebabe');
    expect(a).toBe(b);
  });

  it('trips on 3 consecutive identical errors and resets count on success or different error', () => {
    const cb = new CircuitBreaker({
      maxRuntimeMs: 60_000,
      maxTurns: 10,
      maxConsecutiveErrors: 3,
      maxRequeues: 2,
      requeueCount: 0,
    });

    expect(cb.recordError('TypeError: foo is undefined at 12:01:02')).toBeNull();
    expect(cb.recordError('TypeError: foo is undefined at 12:01:05')).toBeNull();
    cb.recordSuccess();
    expect(cb.recordError('TypeError: foo is undefined at 12:01:09')).toBeNull();
    expect(cb.recordError('ReferenceError: bar is missing')).toBeNull();
    expect(cb.recordError('ReferenceError: bar is missing')).toBeNull();
    const trip = cb.recordError('ReferenceError: bar is missing');
    expect(trip?.kind).toBe('repeated_error');
    expect(trip?.shouldRequeue).toBe(false);
  });

  it('trips on max turns and max wall-clock runtime', () => {
    const start = 1_000_000;
    const cb = new CircuitBreaker({
      maxRuntimeMs: 5_000,
      maxTurns: 2,
      maxConsecutiveErrors: 3,
      maxRequeues: 2,
      requeueCount: 0,
      startedAtMs: start,
    });
    expect(cb.recordTurn()).toBeNull();
    expect(cb.recordTurn()).toBeNull();
    expect(cb.recordTurn()?.kind).toBe('max_turns_exceeded');

    const cb2 = new CircuitBreaker({
      maxRuntimeMs: 5_000,
      maxTurns: 10,
      maxConsecutiveErrors: 3,
      maxRequeues: 2,
      requeueCount: 0,
      startedAtMs: start,
    });
    expect(cb2.checkElapsed(start + 4_999)).toBeNull();
    expect(cb2.checkElapsed(start + 5_000)?.kind).toBe('max_runtime_exceeded');
  });

  it('requeues on rate limit up to maxRequeues then trips max_requeues_exceeded', () => {
    const cb1 = new CircuitBreaker({
      maxRuntimeMs: 60_000,
      maxTurns: 10,
      maxConsecutiveErrors: 3,
      maxRequeues: 2,
      requeueCount: 1,
    });
    const t1 = cb1.recordRateLimit('HTTP 429 Too Many Requests');
    expect(t1.kind).toBe('rate_limit_requeue');
    expect(t1.shouldRequeue).toBe(true);

    const cb2 = new CircuitBreaker({
      maxRuntimeMs: 60_000,
      maxTurns: 10,
      maxConsecutiveErrors: 3,
      maxRequeues: 2,
      requeueCount: 2,
    });
    const t2 = cb2.recordRateLimit('HTTP 429 Too Many Requests');
    expect(t2.kind).toBe('max_requeues_exceeded');
    expect(t2.shouldRequeue).toBe(false);
  });
});
