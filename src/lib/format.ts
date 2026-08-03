/** Formatters. All numbers in the console are rendered through these so units,
 *  precision and rounding stay consistent everywhere. */

export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

/**
 * Durations for a support console: sub-second in ms, then seconds with one
 * decimal, then minutes and hours. Response times cluster around 1–5s, so that
 * band gets the decimal and nothing else does.
 */
export function duration(ms: number | null | undefined): string {
  if (!ms || ms <= 0) return '—';
  if (ms < 1000) return `${Math.round(ms)}ms`;
  if (ms < 10_000) return `${(ms / 1000).toFixed(1)}s`;
  if (ms < 60_000) return `${Math.round(ms / 1000)}s`;
  if (ms < 3_600_000) {
    const m = Math.floor(ms / 60_000);
    const s = Math.round((ms % 60_000) / 1000);
    return s ? `${m}m ${s}s` : `${m}m`;
  }
  if (ms < 86_400_000) {
    const h = Math.floor(ms / 3_600_000);
    const m = Math.round((ms % 3_600_000) / 60_000);
    return m ? `${h}h ${m}m` : `${h}h`;
  }
  const d = Math.floor(ms / 86_400_000);
  const h = Math.round((ms % 86_400_000) / 3_600_000);
  return h ? `${d}d ${h}h` : `${d}d`;
}

/** Compact duration for tight columns: no second unit. */
export function durationShort(ms: number | null | undefined): string {
  if (!ms || ms <= 0) return '—';
  if (ms < 1000) return `${Math.round(ms)}ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(ms < 10_000 ? 1 : 0)}s`;
  if (ms < 3_600_000) return `${Math.round(ms / 60_000)}m`;
  if (ms < 86_400_000) return `${Math.round(ms / 3_600_000)}h`;
  return `${Math.round(ms / 86_400_000)}d`;
}

export function relativeTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '—';
  const diff = Date.now() - then;

  if (diff < 0) return 'in ' + durationShort(-diff);
  if (diff < 45_000) return 'just now';
  if (diff < 3_600_000) return `${Math.round(diff / 60_000)}m ago`;
  if (diff < 86_400_000) return `${Math.round(diff / 3_600_000)}h ago`;
  if (diff < 604_800_000) return `${Math.round(diff / 86_400_000)}d ago`;

  // Past a week, show the date. Include the year once it is a different one —
  // "Aug 3" for a date ten months ago reads as this year and misleads.
  const date = new Date(iso);
  const sameYear = date.getFullYear() === new Date().getFullYear();
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
}

export function clockTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12: false });
}

export function dateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export function dayLabel(key: string): string {
  // Series keys are `YYYY-MM-DD` or `YYYY-MM-DDTHH:00`.
  const [date, time] = key.split('T');
  const d = new Date(`${date}T${time ?? '00:00'}:00Z`);
  if (Number.isNaN(d.getTime())) return key;
  return time
    ? d.toLocaleTimeString(undefined, { hour: '2-digit', hour12: false })
    : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

/** Thousands separators for counts; k/M above four digits. */
export function count(n: number | null | undefined): string {
  const v = n ?? 0;
  if (Math.abs(v) < 10_000) return v.toLocaleString();
  if (Math.abs(v) < 1_000_000) return `${(v / 1000).toFixed(v < 100_000 ? 1 : 0)}k`;
  return `${(v / 1_000_000).toFixed(1)}M`;
}

/**
 * Money, with enough precision to be useful at both ends: a single mini-model
 * call lands near $0.0002, a month of traffic in the tens of dollars.
 */
export function usd(amount: number | null | undefined): string {
  const v = amount ?? 0;
  if (v === 0) return '$0.00';
  if (Math.abs(v) < 0.01) return `$${v.toFixed(4)}`;
  if (Math.abs(v) < 1000) return `$${v.toFixed(2)}`;
  return `$${(v / 1000).toFixed(1)}k`;
}

export function tokens(n: number | null | undefined): string {
  const v = n ?? 0;
  if (v < 1000) return String(v);
  if (v < 1_000_000) return `${(v / 1000).toFixed(v < 10_000 ? 1 : 0)}k`;
  return `${(v / 1_000_000).toFixed(2)}M`;
}

export function percent(value: number | null | undefined, digits = 0): string {
  if (value === null || value === undefined) return '—';
  return `${value.toFixed(digits)}%`;
}

/** Signed change, for the delta under a metric. */
export function signed(value: number | null | undefined, suffix = '%'): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const rounded = Math.round(value * 10) / 10;
  if (rounded === 0) return `0${suffix}`;
  return `${rounded > 0 ? '+' : ''}${rounded}${suffix}`;
}

export function bytes(n: number | null | undefined): string {
  const v = n ?? 0;
  if (v < 1024) return `${v} B`;
  if (v < 1_048_576) return `${(v / 1024).toFixed(0)} KB`;
  return `${(v / 1_048_576).toFixed(1)} MB`;
}

export function initials(name: string | null | undefined): string {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/).slice(0, 2);
  return parts.map((p) => p[0]?.toUpperCase() ?? '').join('') || '?';
}

export function titleCase(value: string | null | undefined): string {
  if (!value) return '';
  return value.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Human-readable labels for values that are stored as slugs. */
export const STATUS_LABEL: Record<string, string> = {
  ai_handling: 'Assistant',
  open: 'With agent',
  pending: 'Awaiting customer',
  escalated: 'Unclaimed',
  resolved: 'Resolved',
  closed: 'Closed',
  in_progress: 'In progress',
  waiting: 'Waiting',
};

export const HANDOFF_LABEL: Record<string, string> = {
  start: 'Opened',
  keyword: 'Customer asked for a person',
  low_confidence: 'Knowledge base did not cover it',
  sentiment: 'Customer was frustrated',
  manual: 'Moved by hand',
  assign: 'Assigned',
  return_to_ai: 'Returned to the assistant',
  timeout: 'No reply in time',
};

export const FAILURE_LABEL: Record<string, string> = {
  wrong_facts: 'Wrong facts',
  off_topic: 'Off topic',
  incomplete: 'Incomplete',
  tone: 'Wrong tone',
  should_have_escalated: 'Should have escalated',
  other: 'Other',
  unspecified: 'Unspecified',
};

/** A number formatted to a fixed width, so a live-updating value does not
 *  reflow the row around it. */
export function pad(value: string, width: number): string {
  return value.padStart(width, ' ');
}
