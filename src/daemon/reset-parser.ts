import type { GlobalConfig } from '../types/checkpoint.js';

export interface ParsedResetTime {
  resumeAt: Date;
  resumeAtUtc: string;
  source: 'iso' | 'epoch' | 'http_date' | 'relative' | 'clock_tz' | 'retry_after';
  matchedText: string;
}

export interface ScheduledResume {
  resumeAtUtc: string;
  source: string;
  waitMs: number;
  usedFallback: boolean;
}

const RATE_LIMIT_PATTERNS: RegExp[] = [
  /\brate[_\s-]?limit(?:ed|s|ing)?\b/i,
  /\brate_limit_error\b/i,
  /\boverloaded(?:_error)?\b/i,
  /\bquota(?:\s+exceeded|\s+exhausted|\s+limit|\s+reached)?\b/i,
  /\bcredit(?:s)?\s+(?:cap|limit|exhausted|depleted)\b/i,
  /\busage\s+limit(?:\s+reached|\s+exceeded)?\b/i,
  /\b5[-\s]?hour\s+(?:limit|quota|cap|window)\b/i,
  /\btoo\s+many\s+requests\b/i,
  /\bHTTP\s*429\b|\bstatus(?:\s*code)?[:\s]+429\b|\berror\s*429\b/i,
  /\bresource[_\s-]?exhausted\b/i,
  /\blimit\s+reached\b/i,
  /\btry\s+again\s+(?:in|at|after)\b/i,
  /\bhit\s+your\s+(?:usage|rate|5-hour|message)\s+limit\b/i,
];

const TIMEZONE_OFFSETS_MINUTES: Record<string, number> = {
  UTC: 0,
  GMT: 0,
  Z: 0,
  EST: -5 * 60,
  EDT: -4 * 60,
  ET: -5 * 60,
  CST: -6 * 60,
  CDT: -5 * 60,
  CT: -6 * 60,
  MST: -7 * 60,
  MDT: -6 * 60,
  MT: -7 * 60,
  PST: -8 * 60,
  PDT: -7 * 60,
  PT: -8 * 60,
  IST: 5 * 60 + 30,
  CET: 60,
  CEST: 2 * 60,
  BST: 60,
  JST: 9 * 60,
  AEST: 10 * 60,
  AEDT: 11 * 60,
  SGT: 8 * 60,
};

function getTimeZoneOffsetMinutes(tz: string, referenceDate: Date): number | null {
  const upper = tz.toUpperCase();
  if (upper in TIMEZONE_OFFSETS_MINUTES) {
    return TIMEZONE_OFFSETS_MINUTES[upper] ?? null;
  }

  // Handle +05:30 / -0700 / +02
  const offsetMatch = /^([+-])(\d{1,2})(?::?(\d{2}))?$/.exec(tz);
  if (offsetMatch) {
    const sign = offsetMatch[1] === '-' ? -1 : 1;
    const hours = Number(offsetMatch[2]);
    const mins = offsetMatch[3] ? Number(offsetMatch[3]) : 0;
    if (hours <= 14 && mins < 60) {
      return sign * (hours * 60 + mins);
    }
  }

  // Handle IANA timezones via Intl.DateTimeFormat (e.g. America/New_York)
  try {
    const dtf = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
    const parts = dtf.formatToParts(referenceDate);
    const map: Record<string, number> = {};
    for (const part of parts) {
      if (part.type !== 'literal') {
        map[part.type] = Number(part.value);
      }
    }
    const asUtc = Date.UTC(
      map.year ?? referenceDate.getUTCFullYear(),
      (map.month ?? 1) - 1,
      map.day ?? 1,
      (map.hour ?? 0) === 24 ? 0 : (map.hour ?? 0),
      map.minute ?? 0,
      map.second ?? 0,
    );
    return Math.round((asUtc - referenceDate.getTime()) / 60_000);
  } catch {
    return null;
  }
}

export function isRateLimitText(text: string): boolean {
  if (!text) return false;
  return RATE_LIMIT_PATTERNS.some((re) => re.test(text));
}

export function parseResetTime(
  input: string | number | null | undefined,
  now: Date = new Date(),
  defaultTimezone?: string,
): ParsedResetTime | null {
  if (input === null || input === undefined) {
    return null;
  }

  // Numeric epoch timestamp (seconds or milliseconds)
  if (typeof input === 'number' && Number.isFinite(input) && input > 0) {
    const ms = input > 1e12 ? input : input > 1e9 ? input * 1000 : now.getTime() + input * 1000;
    const d = new Date(ms);
    if (!Number.isNaN(d.getTime())) {
      return {
        resumeAt: d,
        resumeAtUtc: d.toISOString(),
        source: input > 1e9 ? 'epoch' : 'retry_after',
        matchedText: String(input),
      };
    }
    return null;
  }

  const text = String(input).trim();
  if (!text) return null;

  // 1. Explicit ISO-8601 timestamp
  const isoMatch = /\b(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2}))\b/i.exec(
    text,
  );
  if (isoMatch?.[1]) {
    const d = new Date(isoMatch[1]);
    if (!Number.isNaN(d.getTime())) {
      return {
        resumeAt: d,
        resumeAtUtc: d.toISOString(),
        source: 'iso',
        matchedText: isoMatch[1],
      };
    }
  }

  // 2. Retry-After header (seconds or HTTP date, e.g. "Tue, 29 Dec 2026 15:00:00 GMT")
  const retryAfterMatch = /retry[-_\s]?after\s*[:=]\s*([^\r\n;]+)/i.exec(text);
  if (retryAfterMatch?.[1]) {
    const raw = retryAfterMatch[1].trim();
    if (/^\d+(?:\.\d+)?$/.test(raw)) {
      const secs = Number(raw);
      const d = new Date(now.getTime() + secs * 1000);
      return {
        resumeAt: d,
        resumeAtUtc: d.toISOString(),
        source: 'retry_after',
        matchedText: retryAfterMatch[0],
      };
    }
    const httpDate = new Date(raw);
    if (!Number.isNaN(httpDate.getTime())) {
      return {
        resumeAt: httpDate,
        resumeAtUtc: httpDate.toISOString(),
        source: 'http_date',
        matchedText: retryAfterMatch[0],
      };
    }
  }

  // Pure numeric string representing retry-after seconds or epoch
  if (/^\d+(?:\.\d+)?$/.test(text)) {
    return parseResetTime(Number(text), now, defaultTimezone);
  }

  // 3. Relative durations: "in 4h 23m", "resets in 47 minutes", "wait 2 hours and 15 mins", "1d 2h", "90s"
  const relativeAnchor =
    /(?:resets?\s+in|try\s+again\s+in|available\s+in|wait(?:\s+for)?|retry\s+in|in)\s+((?:\d+(?:\.\d+)?\s*(?:days?|d|hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s)\b(?:\s*,?\s*(?:and\s+)?\d+(?:\.\d+)?\s*(?:days?|d|hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s)\b)*))/i.exec(
      text,
    );
  const candidateRelative =
    relativeAnchor?.[1] ??
    (/^\s*\d+(?:\.\d+)?\s*(?:days?|d|hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s)\b/i.test(text)
      ? text
      : null);

  if (candidateRelative) {
    let totalMs = 0;
    let matchedAny = false;
    const unitRe = /(\d+(?:\.\d+)?)\s*(days?|d|hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s)\b/gi;
    let m: RegExpExecArray | null;
    while ((m = unitRe.exec(candidateRelative)) !== null) {
      const value = Number(m[1]);
      const unit = (m[2] ?? '').toLowerCase();
      if (!Number.isFinite(value)) continue;
      matchedAny = true;
      if (unit.startsWith('d')) totalMs += value * 86_400_000;
      else if (unit.startsWith('h')) totalMs += value * 3_600_000;
      else if (unit.startsWith('m')) totalMs += value * 60_000;
      else if (unit.startsWith('s')) totalMs += value * 1000;
    }
    if (matchedAny && totalMs > 0) {
      const d = new Date(now.getTime() + Math.round(totalMs));
      return {
        resumeAt: d,
        resumeAtUtc: d.toISOString(),
        source: 'relative',
        matchedText: relativeAnchor?.[0] ?? candidateRelative.trim(),
      };
    }
  }

  // 4. Clock time + optional timezone: "resets at 5:00 PM UTC", "until 18:00 IST", "3:30pm (America/New_York)"
  const clockMatch =
    /(?:resets?\s+(?:at\s+)?|until\s+|try\s+again\s+at\s+|at\s+)?\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*(?:\(([A-Za-z_/+:-]+)\)|([A-Z]{2,5}|[+-]\d{2}:?\d{2}|[A-Za-z]+\/[A-Za-z_]+))?/i.exec(
      text,
    );
  if (clockMatch) {
    const rawHour = Number(clockMatch[1]);
    const rawMin = clockMatch[2] ? Number(clockMatch[2]) : 0;
    const ampm = clockMatch[3]?.toLowerCase();
    const tzToken = clockMatch[4] ?? clockMatch[5] ?? defaultTimezone;
    const hasTimeSignal = Boolean(clockMatch[2] || ampm || clockMatch[4] || clockMatch[5]);

    if (
      hasTimeSignal &&
      tzToken &&
      rawMin >= 0 &&
      rawMin < 60 &&
      ((ampm && rawHour >= 1 && rawHour <= 12) || (!ampm && rawHour >= 0 && rawHour <= 23))
    ) {
      let hour24 = rawHour;
      if (ampm === 'pm' && hour24 < 12) hour24 += 12;
      if (ampm === 'am' && hour24 === 12) hour24 = 0;

      const offsetMinutes = getTimeZoneOffsetMinutes(tzToken, now);
      if (offsetMinutes !== null) {
        // Compute current local calendar date in target timezone
        const shiftedNow = new Date(now.getTime() + offsetMinutes * 60_000);
        const year = shiftedNow.getUTCFullYear();
        const month = shiftedNow.getUTCMonth();
        const day = shiftedNow.getUTCDate();

        let targetUtcMs =
          Date.UTC(year, month, day, hour24, rawMin, 0, 0) - offsetMinutes * 60_000;
        if (targetUtcMs <= now.getTime()) {
          targetUtcMs += 86_400_000;
        }
        const d = new Date(targetUtcMs);
        return {
          resumeAt: d,
          resumeAtUtc: d.toISOString(),
          source: 'clock_tz',
          matchedText: clockMatch[0].trim(),
        };
      }
    }
  }

  return null;
}

export function parseRateLimitText(
  text: string,
  now: Date = new Date(),
  defaultTimezone?: string,
): { isRateLimit: boolean; parsedReset: ParsedResetTime | null } {
  const isRateLimit = isRateLimitText(text);
  const parsedReset = isRateLimit ? parseResetTime(text, now, defaultTimezone) : null;
  return { isRateLimit, parsedReset };
}

export function computeScheduledResume(
  parsed: ParsedResetTime | null,
  requeueCount: number,
  config: Pick<GlobalConfig, 'safetyBufferSeconds' | 'fallbackBackoffMinutes'>,
  now: Date = new Date(),
): ScheduledResume {
  if (parsed) {
    const bufferMs = config.safetyBufferSeconds * 1000;
    const targetMs = Math.max(now.getTime() + bufferMs, parsed.resumeAt.getTime() + bufferMs);
    return {
      resumeAtUtc: new Date(targetMs).toISOString(),
      source: parsed.source,
      waitMs: Math.max(0, targetMs - now.getTime()),
      usedFallback: false,
    };
  }

  const schedule = config.fallbackBackoffMinutes;
  const idx = Math.min(Math.max(0, requeueCount), schedule.length - 1);
  const minutes = schedule[idx] ?? 30;
  const waitMs = minutes * 60_000;
  return {
    resumeAtUtc: new Date(now.getTime() + waitMs).toISOString(),
    source: `fallback_backoff_${minutes}m`,
    waitMs,
    usedFallback: true,
  };
}
