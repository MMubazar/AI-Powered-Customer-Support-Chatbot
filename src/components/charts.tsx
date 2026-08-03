'use client';

import { useId, useMemo, useRef, useState } from 'react';
import { gsap, useGSAP } from '@/lib/gsap';
import { DUR, GSAP_EASE, STAGGER } from '@/lib/motion';
import { useReducedMotion } from './motion';
import { cn, count as fmtCount, dayLabel, percent } from '@/lib/format';

/*
  Charts, hand-drawn in SVG.

  A charting library would bring its own visual opinions — rounded bars, drop
  shadows, its own type scale — and undo the discipline of the rest of the
  console. These are small enough to write, and they inherit the palette and the
  hairline vocabulary exactly.

  Every series colour is semantic: aqua is the assistant, indigo is people. No
  chart introduces a colour that does not already mean something.

  ── On the motion ──────────────────────────────────────────────────────────────

  Each chart is drawn along its own axis, once, on arrival. A line is drawn as a
  stroke from its first point to its last; columns grow up from the baseline they
  are measured against; horizontal bars extend rightward from the zero they start
  at; a proportional band is wiped left to right like the custody rail it shares a
  shape with. In every case the animation runs along the axis the reader's eye
  travels, so it teaches the chart's geometry instead of decorating it.

  Nothing re-animates on data change — the existing width transitions handle that.
  A chart that replayed itself on every poll would be unusable.
*/

const AI = 'var(--color-ai)';
const HUMAN = 'var(--color-human)';

// ─── Sparkline ──────────────────────────────────────────────────────────────

export function Sparkline({
  values,
  width = 96,
  height = 22,
  color = AI,
  className,
  fill = true,
  delay = 0,
}: {
  values: number[];
  width?: number;
  height?: number;
  color?: string;
  className?: string;
  fill?: boolean;
  delay?: number;
}) {
  const gradientId = useId();
  const svgRef = useRef<SVGSVGElement>(null);
  const reduced = useReducedMotion();

  const path = useMemo(() => {
    if (values.length < 2) return null;
    const max = Math.max(...values, 1);
    const min = Math.min(...values, 0);
    const range = max - min || 1;
    // 1px inset top and bottom so a peak is not clipped by the viewBox.
    const points = values.map((v, i) => {
      const x = (i / (values.length - 1)) * width;
      const y = height - 1 - ((v - min) / range) * (height - 2);
      return [x, y] as const;
    });
    const line = points.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
    const area = `${line} L${width} ${height} L0 ${height} Z`;
    return { line, area, last: points[points.length - 1] };
  }, [values, width, height]);

  useGSAP(
    () => {
      const svg = svgRef.current;
      if (!svg || reduced || !path) return;

      const stroke = svg.querySelector<SVGPathElement>('[data-line]');
      const area = svg.querySelector<SVGPathElement>('[data-area]');
      const marker = svg.querySelector<SVGRectElement>('[data-marker]');
      if (!stroke) return;

      const length = stroke.getTotalLength();
      const timeline = gsap.timeline({ delay });

      // Drawn as a stroke rather than faded in: the line is a sequence of
      // readings in time order, and drawing it left to right is that order.
      timeline.fromTo(
        stroke,
        { strokeDasharray: length, strokeDashoffset: length },
        {
          strokeDashoffset: 0,
          duration: DUR.draw,
          ease: GSAP_EASE.outCubic,
          // Left in place a dasharray of exactly the path length is harmless,
          // but clearing it keeps the DOM honest about what is styling and what
          // is animation residue.
          onComplete: () => {
            stroke.style.strokeDasharray = '';
            stroke.style.strokeDashoffset = '';
          },
        },
      );

      if (area) timeline.from(area, { opacity: 0, duration: DUR.slow, ease: GSAP_EASE.outCubic }, 0.1);
      // The marker is the latest reading, so it lands when the line reaches it.
      if (marker) {
        timeline.from(marker, { scale: 0, transformOrigin: 'center', duration: DUR.fast }, DUR.draw * 0.82);
      }

      return () => timeline.kill();
    },
    { dependencies: [reduced, delay, path?.line] },
  );

  if (!path) return <div style={{ width, height }} className={className} aria-hidden />;

  return (
    <svg
      ref={svgRef}
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className={cn('shrink-0', className)}
      aria-hidden
    >
      {fill ? (
        <>
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity="0.22" />
              <stop offset="100%" stopColor={color} stopOpacity="0" />
            </linearGradient>
          </defs>
          <path data-area d={path.area} fill={`url(#${gradientId})`} />
        </>
      ) : null}
      <path
        data-line
        d={path.line}
        fill="none"
        stroke={color}
        strokeWidth="1.25"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      {/* The latest value gets a marker — on a live dashboard that is the point. */}
      <rect data-marker x={path.last[0] - 1.5} y={path.last[1] - 1.5} width="3" height="3" fill={color} />
    </svg>
  );
}

// ─── Stacked columns ────────────────────────────────────────────────────────

export interface ColumnPoint {
  key: string;
  ai: number;
  agent: number;
}

/**
 * Conversation volume over time, split by who handled it. Stacked rather than
 * grouped because the total is the primary reading and the split is secondary.
 *
 * Columns grow from the baseline, left to right in time order. The stack is scaled
 * as one unit rather than animating the two bars independently, so the aqua/indigo
 * boundary never drifts away from its true proportion mid-flight.
 */
export function ColumnChart({
  data,
  height = 132,
  className,
  emptyLabel = 'No conversations in this window',
  delay = 0,
}: {
  data: ColumnPoint[];
  height?: number;
  className?: string;
  emptyLabel?: string;
  delay?: number;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const plotRef = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const max = Math.max(...data.map((d) => d.ai + d.agent), 1);

  useGSAP(
    () => {
      const el = plotRef.current;
      if (!el || reduced || !data.length) return;

      const columns = gsap.utils.toArray<HTMLElement>('[data-column]', el);
      if (!columns.length) return;

      const tween = gsap.from(columns, {
        scaleY: 0,
        transformOrigin: 'bottom center',
        duration: DUR.draw,
        // Spread across a fixed total rather than a fixed per-item offset: a
        // 30-day series and a 24-hour series should take the same time to draw.
        stagger: { each: 0.5 / Math.max(columns.length, 1), from: 'start' },
        delay,
        ease: GSAP_EASE.outQuint,
        clearProps: 'transform',
      });

      return () => tween.kill();
    },
    { scope: plotRef, dependencies: [reduced, delay, data.length] },
  );

  if (!data.length) {
    return (
      <div className={cn('text-text-dim flex items-center justify-center text-[0.75rem]', className)} style={{ height }}>
        {emptyLabel}
      </div>
    );
  }

  const active = hover !== null ? data[hover] : null;

  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <div className="flex items-end justify-between gap-2">
        <div className="flex items-baseline gap-2">
          <span className="numeric display text-text-hi text-[1.25rem] leading-none">
            {fmtCount(active ? active.ai + active.agent : data.reduce((s, d) => s + d.ai + d.agent, 0))}
          </span>
          <span className="eyebrow">{active ? dayLabel(active.key) : 'total'}</span>
        </div>
        {active ? (
          <div className="flex items-center gap-2.5">
            <span className="mono-label text-ai">assistant {active.ai}</span>
            <span className="mono-label text-human">agent {active.agent}</span>
          </div>
        ) : (
          <div className="flex items-center gap-2.5">
            <span className="mono-label text-ai flex items-center gap-1">
              <span className="bg-ai inline-block size-1.5 rounded-[1px]" />
              assistant
            </span>
            <span className="mono-label text-human flex items-center gap-1">
              <span className="bg-human inline-block size-1.5 rounded-[1px]" />
              agent
            </span>
          </div>
        )}
      </div>

      <div
        ref={plotRef}
        className="border-line relative flex items-end gap-px border-b"
        style={{ height }}
        onMouseLeave={() => setHover(null)}
      >
        {/* Midline, so a column's height is readable without an axis. */}
        <span className="bg-line/60 pointer-events-none absolute inset-x-0 top-1/2 h-px" aria-hidden />

        {data.map((point, i) => {
          const total = point.ai + point.agent;
          const totalH = (total / max) * height;
          const aiH = total ? (point.ai / total) * totalH : 0;
          const isHover = hover === i;

          return (
            <button
              key={point.key}
              className="group relative flex h-full flex-1 cursor-default flex-col justify-end"
              onMouseEnter={() => setHover(i)}
              onFocus={() => setHover(i)}
              aria-label={`${dayLabel(point.key)}: ${point.ai} handled by the assistant, ${point.agent} by an agent`}
            >
              <span data-column className="flex w-full flex-col justify-end">
                <span
                  className={cn('bg-human w-full transition-opacity', isHover ? 'opacity-100' : 'opacity-75')}
                  style={{ height: Math.max(0, totalH - aiH) }}
                />
                <span
                  className={cn('bg-ai w-full transition-opacity', isHover ? 'opacity-100' : 'opacity-75')}
                  style={{ height: aiH }}
                />
                {total === 0 ? <span className="bg-line h-px w-full" /> : null}
              </span>
            </button>
          );
        })}
      </div>

      {/* Only the ends are labelled: a dense axis would fight the columns. */}
      <div className="flex justify-between">
        <span className="mono-label text-text-dim">{dayLabel(data[0].key)}</span>
        <span className="mono-label text-text-dim">{dayLabel(data[data.length - 1].key)}</span>
      </div>
    </div>
  );
}

// ─── Horizontal bars ────────────────────────────────────────────────────────

/**
 * Ranked breakdown — categories, handoff reasons, failure reasons. Bars are
 * hairline-thin because the label is the content and the bar is the comparison.
 *
 * Bars extend rightward from zero in rank order, so the ranking is legible as it
 * builds. `scaleX` rather than `width`, so a panel of six breakdowns does not
 * trigger six reflows a frame.
 */
export function BarList({
  data,
  color = AI,
  className,
  labelFor,
  max: explicitMax,
  emptyLabel = 'Nothing recorded yet',
  limit = 8,
  delay = 0,
}: {
  data: Array<{ key: string; count: number }>;
  color?: string;
  className?: string;
  labelFor?: (key: string) => string;
  max?: number;
  emptyLabel?: string;
  limit?: number;
  delay?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();

  const rows = data.slice(0, limit);
  const max = explicitMax ?? Math.max(...rows.map((r) => r.count), 1);
  const total = data.reduce((sum, r) => sum + r.count, 0);

  useGSAP(
    () => {
      const el = ref.current;
      if (!el || reduced || !rows.length) return;
      const bars = gsap.utils.toArray<HTMLElement>('[data-bar]', el);
      if (!bars.length) return;

      const tween = gsap.from(bars, {
        scaleX: 0,
        transformOrigin: 'left center',
        duration: DUR.draw,
        stagger: STAGGER.row * 1.6,
        delay,
        ease: GSAP_EASE.outQuint,
        clearProps: 'transform',
      });

      return () => tween.kill();
    },
    { scope: ref, dependencies: [reduced, delay, rows.length] },
  );

  if (!rows.length) return <p className="text-text-dim py-2 text-[0.75rem]">{emptyLabel}</p>;

  return (
    <div ref={ref} className={cn('flex flex-col gap-2', className)}>
      {rows.map((row) => (
        <div key={row.key} className="flex flex-col gap-1">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-text-mid truncate text-[0.8125rem]">{labelFor?.(row.key) ?? row.key}</span>
            <span className="numeric text-text-hi shrink-0 text-[0.8125rem]">
              {row.count}
              <span className="text-text-dim ml-1.5 text-[0.6875rem]">
                {percent(total ? (row.count / total) * 100 : 0)}
              </span>
            </span>
          </div>
          <div className="bg-ink-050 h-[3px] w-full">
            <div
              data-bar
              className="h-full transition-[width] duration-500"
              style={{ width: `${(row.count / max) * 100}%`, background: color }}
            />
          </div>
        </div>
      ))}
      {data.length > limit ? <p className="mono-label text-text-dim pt-0.5">+ {data.length - limit} more not shown</p> : null}
    </div>
  );
}

/** Single-value meter, used for capacity and budget. */
export function Meter({
  value,
  max,
  label,
  format = (v) => String(v),
  tone = 'ai',
  className,
  delay = 0,
}: {
  value: number;
  max: number;
  label?: string;
  format?: (value: number) => string;
  tone?: 'ai' | 'human' | 'warn' | 'crit';
  className?: string;
  delay?: number;
}) {
  const barRef = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();

  const share = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  // Escalate the colour as the meter fills — a full capacity bar should look
  // different from a quarter-full one without needing to read the number.
  const autoTone = share >= 95 ? 'crit' : share >= 80 ? 'warn' : tone;
  const bg = { ai: 'bg-ai', human: 'bg-human', warn: 'bg-warn', crit: 'bg-crit' }[autoTone];

  useGSAP(
    () => {
      const el = barRef.current;
      if (!el || reduced || share <= 0) return;
      const tween = gsap.from(el, {
        scaleX: 0,
        transformOrigin: 'left center',
        duration: DUR.draw,
        delay,
        ease: GSAP_EASE.outQuint,
        clearProps: 'transform',
      });
      return () => tween.kill();
    },
    { dependencies: [reduced, delay] },
  );

  return (
    <div className={cn('flex flex-col gap-1', className)}>
      {label ? (
        <div className="flex items-baseline justify-between gap-2">
          <span className="eyebrow">{label}</span>
          <span className="numeric text-text-hi text-[0.75rem]">
            {format(value)}
            <span className="text-text-dim"> / {format(max)}</span>
          </span>
        </div>
      ) : null}
      <div className="bg-ink-050 h-[3px] w-full" role="meter" aria-valuenow={value} aria-valuemax={max} aria-label={label}>
        <div ref={barRef} className={cn('h-full transition-[width] duration-500', bg)} style={{ width: `${share}%` }} />
      </div>
    </div>
  );
}

// ─── Distribution ───────────────────────────────────────────────────────────

/**
 * CSAT distribution as five stacked segments. Reads as one bar so the shape of
 * satisfaction is immediate, with the counts available on hover.
 *
 * Wiped left to right, the same gesture as the custody rail — both are one bar
 * divided into proportional segments, and using two different reveals for the
 * same shape would imply they should be read differently.
 */
export function Distribution({
  distribution,
  className,
  delay = 0,
}: {
  distribution: Record<string, number>;
  className?: string;
  delay?: number;
}) {
  const barRef = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();

  const entries = [1, 2, 3, 4, 5].map((n) => ({ rating: n, count: distribution[String(n)] ?? 0 }));
  const total = entries.reduce((sum, e) => sum + e.count, 0);

  useGSAP(
    () => {
      const el = barRef.current;
      if (!el || reduced || !total) return;

      const wipe = { remaining: 100 };
      el.style.clipPath = 'inset(0 100% 0 0)';

      const tween = gsap.to(wipe, {
        remaining: 0,
        duration: DUR.draw,
        delay,
        ease: GSAP_EASE.outCubic,
        onUpdate: () => {
          el.style.clipPath = `inset(0 ${wipe.remaining}% 0 0)`;
        },
        onComplete: () => {
          el.style.clipPath = '';
        },
      });

      return () => {
        tween.kill();
        el.style.clipPath = '';
      };
    },
    { dependencies: [reduced, delay, total] },
  );

  if (!total) return <p className="text-text-dim py-2 text-[0.75rem]">No ratings in this window</p>;

  const tone = (rating: number) =>
    rating >= 4 ? 'bg-ok' : rating === 3 ? 'bg-text-dim' : rating === 2 ? 'bg-warn' : 'bg-crit';

  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <div ref={barRef} className="bg-ink-050 flex h-2 w-full overflow-hidden">
        {entries.map((entry) =>
          entry.count ? (
            <div
              key={entry.rating}
              className={cn(tone(entry.rating), 'border-ink-100 border-l first:border-l-0')}
              style={{ width: `${(entry.count / total) * 100}%` }}
              title={`${entry.count} rated ${entry.rating} of 5`}
            />
          ) : null,
        )}
      </div>
      <div className="flex justify-between">
        {entries.map((entry) => (
          <span key={entry.rating} className="mono-label text-text-dim flex flex-col items-center gap-0.5">
            <span className={cn('text-text-lo', entry.count === 0 && 'opacity-40')}>{entry.rating}</span>
            <span className="numeric text-[0.625rem]">{entry.count}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

export { AI as AI_COLOR, HUMAN as HUMAN_COLOR };
