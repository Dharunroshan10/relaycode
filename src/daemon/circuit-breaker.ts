import { isRateLimitText } from './reset-parser.js';

export type CircuitBreakerTripKind =
  | 'rate_limit_requeue'
  | 'max_requeues_exceeded'
  | 'max_runtime_exceeded'
  | 'max_turns_exceeded'
  | 'repeated_error';

export interface CircuitBreakerTrip {
  kind: CircuitBreakerTripKind;
  reason: string;
  shouldRequeue: boolean;
  detail?: string;
}

export interface CircuitBreakerOptions {
  maxRuntimeMs: number;
  maxTurns: number;
  maxConsecutiveErrors: number;
  maxRequeues: number;
  requeueCount: number;
  startedAtMs?: number;
}

export function normalizeErrorSignature(rawError: string): string {
  return rawError
    .trim()
    .toLowerCase()
    // Strip ISO timestamps
    .replace(/\d{4}-\d{2}-\d{2}[t\s]\d{2}:\d{2}:\d{2}(?:\.\d+)?z?/gi, '<ts>')
    // Strip HH:MM:SS timestamps
    .replace(/\b\d{1,2}:\d{2}:\d{2}(?:\.\d+)?\b/g, '<time>')
    // Strip hex addresses / hashes
    .replace(/\b0x[0-9a-f]+\b/gi, '<hex>')
    .replace(/\b[0-9a-f]{12,64}\b/gi, '<hash>')
    // Strip PIDs / line:col numbers
    .replace(/\bpid[:=\s]+\d+\b/gi, 'pid:<n>')
    .replace(/:\d+:\d+\b/g, ':<l>:<c>')
    // Collapse whitespace
    .replace(/\s+/g, ' ')
    .slice(0, 240);
}

export class CircuitBreaker {
  private readonly maxRuntimeMs: number;
  private readonly maxTurns: number;
  private readonly maxConsecutiveErrors: number;
  private readonly maxRequeues: number;
  private readonly requeueCount: number;
  private readonly startedAtMs: number;

  private turns = 0;
  private lastErrorSignature: string | null = null;
  private consecutiveErrorCount = 0;
  private trip: CircuitBreakerTrip | null = null;

  constructor(opts: CircuitBreakerOptions) {
    this.maxRuntimeMs = opts.maxRuntimeMs;
    this.maxTurns = opts.maxTurns;
    this.maxConsecutiveErrors = opts.maxConsecutiveErrors;
    this.maxRequeues = opts.maxRequeues;
    this.requeueCount = opts.requeueCount;
    this.startedAtMs = opts.startedAtMs ?? Date.now();
  }

  getTurns(): number {
    return this.turns;
  }

  getConsecutiveErrorCount(): number {
    return this.consecutiveErrorCount;
  }

  getTripReason(): CircuitBreakerTrip | null {
    return this.trip;
  }

  private setTrip(trip: CircuitBreakerTrip): CircuitBreakerTrip {
    if (!this.trip) {
      this.trip = trip;
    }
    return this.trip;
  }

  checkElapsed(nowMs: number = Date.now()): CircuitBreakerTrip | null {
    if (this.trip) return this.trip;
    if (nowMs - this.startedAtMs >= this.maxRuntimeMs) {
      const mins = Math.round(this.maxRuntimeMs / 60_000);
      return this.setTrip({
        kind: 'max_runtime_exceeded',
        reason: `Exceeded max wall-clock runtime (${mins} min)`,
        shouldRequeue: false,
      });
    }
    return null;
  }

  recordTurn(count = 1): CircuitBreakerTrip | null {
    if (this.trip) return this.trip;
    this.turns += count;
    if (this.turns > this.maxTurns) {
      return this.setTrip({
        kind: 'max_turns_exceeded',
        reason: `Exceeded max turns/steps (${this.maxTurns})`,
        shouldRequeue: false,
      });
    }
    return null;
  }

  recordSuccess(): void {
    this.lastErrorSignature = null;
    this.consecutiveErrorCount = 0;
  }

  recordRateLimit(detail?: string): CircuitBreakerTrip {
    if (this.requeueCount < this.maxRequeues) {
      return this.setTrip({
        kind: 'rate_limit_requeue',
        reason: `Rate limit encountered again (requeue ${this.requeueCount + 1}/${this.maxRequeues})`,
        shouldRequeue: true,
        detail,
      });
    }
    return this.setTrip({
      kind: 'max_requeues_exceeded',
      reason: `Rate limit repeated and exceeded max requeues (${this.maxRequeues})`,
      shouldRequeue: false,
      detail,
    });
  }

  recordError(rawError: string): CircuitBreakerTrip | null {
    if (this.trip) return this.trip;
    const trimmed = rawError.trim();
    if (!trimmed) return null;

    if (isRateLimitText(trimmed)) {
      return this.recordRateLimit(trimmed);
    }

    const sig = normalizeErrorSignature(trimmed);
    if (sig === this.lastErrorSignature) {
      this.consecutiveErrorCount += 1;
    } else {
      this.lastErrorSignature = sig;
      this.consecutiveErrorCount = 1;
    }

    if (this.consecutiveErrorCount >= this.maxConsecutiveErrors) {
      return this.setTrip({
        kind: 'repeated_error',
        reason: `Identical error repeated ${this.consecutiveErrorCount} consecutive times`,
        shouldRequeue: false,
        detail: trimmed.slice(0, 500),
      });
    }
    return null;
  }

  recordLine(line: string, nowMs: number = Date.now()): CircuitBreakerTrip | null {
    if (this.trip) return this.trip;
    const elapsedTrip = this.checkElapsed(nowMs);
    if (elapsedTrip) return elapsedTrip;

    if (isRateLimitText(line)) {
      return this.recordRateLimit(line.trim());
    }
    return null;
  }
}
