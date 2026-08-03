'use client';

import type { ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { cn } from '@/lib/format';
import { DUR, EASE, STAGGER } from '@/lib/motion';
import { Cluster, Counter } from './motion';
import { Sparkline } from './charts';
import { Skeleton } from './ui';

/*
  The metric tile.

  Layout is fixed for every metric so a row of them reads as one instrument
  cluster: eyebrow label at the top, oversized mono readout, unit beside it in
  small caps, delta and sparkline on the baseline. Nothing floats or centres —
  everything hangs off the same left edge and the same baseline.

  ── On the motion ──────────────────────────────────────────────────────────────

  Two stages, and the order matters. First the tile's contents rise into place,
  driven by the row's `Cluster` timeline — that is the instrument coming up. Then,
  once the request lands, the readouts count to their values in the same
  left-to-right order — that is the instrument taking a reading. Separating them is
  honest about what the interface knows when: at first paint it has a layout, not a
  number.

  The tile itself — the panel — never moves. It is what covers the cluster's rule
  colour and keeps the gutters 1px wide; see the note in `Cluster` for why animating
  it would break the layout it sits in.

  A readout only counts when the caller supplies `to` and `format`. A metric whose
  value is a rating out of five or a bare em dash has nothing to count through,
  and animating it would invent precision that is not there.
*/

export interface MetricProps {
  label: string;
  /** The rendered readout. Used when the value is not a countable number. */
  value?: ReactNode;
  /**
   * The raw number behind the readout. Supply this with `format` and the tile
   * counts to it instead of cutting. `format` must be a stable function — one of
   * the formatters from `lib/format`, not an inline arrow, or the tween restarts
   * on every parent render.
   */
  to?: number | null;
  format?: (value: number) => string;
  /** Small suffix beside the value: `s`, `%`, `USD`. Keeps the readout clean. */
  unit?: string;
  /** Percentage change against the preceding window. */
  change?: number | null;
  /** Set false for metrics where a rise is bad (spend, escalations). */
  higherIsBetter?: boolean;
  detail?: ReactNode;
  series?: number[];
  seriesColor?: string;
  /** Position in the row. Orders both the tile's arrival and its count-up. */
  index?: number;
  loading?: boolean;
  className?: string;
}

export function Metric({
  label,
  value,
  to,
  format,
  unit,
  change,
  higherIsBetter = true,
  detail,
  series,
  seriesColor,
  index = 0,
  loading,
  className,
}: MetricProps) {
  const hasChange = change !== null && change !== undefined && Number.isFinite(change);
  const improving = hasChange ? (higherIsBetter ? change > 0 : change < 0) : false;
  const flat = hasChange && Math.abs(change) < 0.05;

  // The readout waits for the tile it sits in to finish arriving. Any earlier and
  // the figures count while the panel is still moving, which reads as two
  // unrelated animations rather than one instrument coming up.
  const countDelay = 0.18 + index * STAGGER.tile;

  return (
    /*
      Three nested elements, each with one job.

      The panel is opaque and never animates — it is what covers the cluster's rule
      colour so the gutters stay 1px wide; see the note in `Cluster`.

      The wrapper carries `data-seq` and is what the row's arrival tween moves. It
      is deliberately stable across the loading swap, because replacing the tween's
      target mid-flight strands the animation on a detached node.

      The inner element owns the loading crossfade. Keeping that on its own node
      means GSAP's arrival opacity and Framer's crossfade opacity never write to the
      same element and fight over it.
    */
    <div className={cn('panel flex flex-col p-3.5', className)}>
      <div data-seq className="flex min-h-0 flex-1 flex-col">
        <AnimatePresence initial={false} mode="wait">
          {loading ? (
            <motion.div
              key="loading"
              className="flex flex-1 flex-col justify-between gap-3"
              exit={{ opacity: 0 }}
              transition={{ duration: DUR.fast }}
            >
              <Skeleton className="h-2 w-20" />
              <Skeleton className="h-7 w-24" />
              <Skeleton className="h-2 w-16" />
            </motion.div>
          ) : (
            <motion.div
              key="value"
              className="flex flex-1 flex-col justify-between gap-3"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: DUR.base, ease: EASE.outQuint }}
            >
              <p className="eyebrow">{label}</p>

              <p className="flex items-baseline gap-1.5 leading-none">
                <span className="numeric text-text-hi text-[1.75rem] leading-none">
                  {format && to !== null && to !== undefined ? (
                    <Counter to={to} format={format} delay={countDelay} />
                  ) : (
                    value
                  )}
                </span>
                {unit ? <span className="mono-label text-text-lo">{unit}</span> : null}
              </p>

              <div className="flex items-end justify-between gap-3">
                <div className="min-w-0">
                  {hasChange ? (
                    <span
                      className={cn(
                        'numeric text-[0.6875rem]',
                        flat ? 'text-text-dim' : improving ? 'text-ok' : 'text-warn',
                      )}
                    >
                      {/* The arrow states direction and the colour states whether that
                          direction is good, so the number carries no sign — "▼ +100%"
                          reads as a contradiction. */}
                      {flat ? '–' : change > 0 ? '▲' : '▼'} {Math.abs(Math.round(change * 10) / 10)}%
                      <span className="text-text-dim ml-1">vs prior</span>
                    </span>
                  ) : detail ? (
                    <span className="text-text-dim block truncate text-[0.6875rem]">{detail}</span>
                  ) : null}
                  {hasChange && detail ? (
                    <span className="text-text-dim mt-0.5 block truncate text-[0.6875rem]">{detail}</span>
                  ) : null}
                </div>

                {series && series.length > 1 ? (
                  <Sparkline values={series} color={seriesColor} width={72} height={20} delay={countDelay} />
                ) : null}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

/**
 * A row of metric tiles on hairline gutters. The count is capped at what stays
 * legible: past six, a readout becomes a number nobody reads.
 *
 * This is the screen's opening cluster, so it runs the gutter sweep. Clusters
 * further down the page pass `sweep={false}` — one light per screen, or it stops
 * being an event.
 */
export function MetricRow({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <Cluster className={cn('grid-cols-2 sm:grid-cols-3 lg:grid-cols-6', className)} stagger={STAGGER.tile}>
      {children}
    </Cluster>
  );
}
