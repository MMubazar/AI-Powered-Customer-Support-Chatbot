'use client';

import { useRef } from 'react';
import { gsap, useGSAP } from '@/lib/gsap';
import { DUR, GSAP_EASE, STAGGER } from '@/lib/motion';
import { useReducedMotion } from './motion';
import { cn, duration, durationShort, HANDOFF_LABEL, percent } from '@/lib/format';
import type { CustodySegment } from '@/lib/types';

/*
  The custody track.

  The one thing that is actually specific to this product is that a conversation
  is co-handled: the assistant carries part of it and a person carries the rest.
  Every other support console shows a status chip, which flattens that into a
  single word and loses the shape.

  The track draws it literally — a proportional bar of the conversation's elapsed
  time, aqua where the assistant held it, indigo where a person did, with a tick
  at each handoff. Read left to right it tells you, at a glance: did the assistant
  try first, how long did it hold, and how many times did this bounce.

  ── On the motion ──────────────────────────────────────────────────────────────

  The bar is a time axis, so it is revealed by a playhead: a wipe that travels
  left to right at a constant rate, uncovering each segment in the chronological
  order it happened and taking exactly as long over each one as its share of the
  conversation. The handoff ticks land as the playhead crosses them.

  The ease is `none`, and that is the whole point. An eased playhead would
  decelerate into the end of the conversation and imply the last minute took
  longer than the first, which is a claim about the data that is not true. This is
  the only animation in the app that is linear, for that reason.

  Growth *after* arrival stays on the existing CSS width transition: the open
  segment lengthens in real time as the conversation runs, and a socket update
  should nudge the bar, not replay it.

  It appears at four scales:
    - `CustodyTrack`  a 3px rail on every conversation row
    - `CustodyTrack size="lg"` an annotated version in the chat header
    - `CustodyBand`   one aggregate bar for a whole workspace, on the dashboard
    - `CustodyTimeline` the vertical form, in the conversation detail panel
*/

interface CustodyTrackProps {
  segments: CustodySegment[];
  size?: 'sm' | 'lg';
  /** Show the handoff ticks and a legend. Only sensible at `lg`. */
  annotated?: boolean;
  /** Offset the draw, so a row of tracks does not all play in unison. */
  delay?: number;
  className?: string;
}

/**
 * Runs the playhead over a bar element once on mount.
 *
 * Shared by the per-conversation track and the aggregate band so both read as the
 * same gesture — an operator should recognise the dashboard's band as the same
 * instrument as the row rail, at a different scale.
 */
function usePlayhead({
  enabled,
  delay,
  seconds,
  marker,
}: {
  enabled: boolean;
  delay: number;
  seconds: number;
  marker: boolean;
}) {
  const barRef = useRef<HTMLDivElement>(null);
  const markerRef = useRef<HTMLSpanElement>(null);
  const reduced = useReducedMotion();

  // Timing is read through refs and deliberately kept out of the dependency list.
  // The draw is a mount event, so only the value at mount matters — and the queue
  // list derives each row's delay from its position, which changes every time a
  // socket update re-sorts the list. As a dependency that would redraw forty rails
  // every time one conversation received a message.
  const timing = useRef({ delay, seconds });
  timing.current = { delay, seconds };

  useGSAP(
    () => {
      const bar = barRef.current;
      const head = markerRef.current;
      if (!bar || reduced || !enabled) return;
      const { delay: startAfter, seconds: runFor } = timing.current;

      const wipe = { remaining: 100 };
      // Set the first frame inside the layout effect, so the finished bar is
      // never painted before the wipe starts.
      bar.style.clipPath = 'inset(0 100% 0 0)';
      if (head) gsap.set(head, { left: '0%', opacity: 1 });

      const timeline = gsap.timeline({ delay: startAfter });

      timeline.to(wipe, {
        remaining: 0,
        duration: runFor,
        ease: 'none',
        onUpdate: () => {
          bar.style.clipPath = `inset(0 ${wipe.remaining}% 0 0)`;
          if (head) head.style.left = `${100 - wipe.remaining}%`;
        },
        onComplete: () => {
          // Cleared rather than set to `inset(0 0 0 0)`: an identity clip still
          // clips, and the open segment grows past the bar on later live updates.
          bar.style.clipPath = '';
        },
      });

      if (head) {
        // The playhead is scaffolding. It leaves once the bar is drawn rather
        // than parking at the end, where it would read as a live cursor.
        timeline.to(head, { opacity: 0, duration: DUR.fast, ease: GSAP_EASE.outCubic });
      }

      return () => {
        timeline.kill();
        bar.style.clipPath = '';
      };
    },
    { dependencies: [enabled, reduced, marker] },
  );

  return { barRef, markerRef };
}

export function CustodyTrack({
  segments,
  size = 'sm',
  annotated = false,
  delay = 0,
  className,
}: CustodyTrackProps) {
  const total = segments.reduce((sum, s) => sum + s.durationMs, 0);
  const hasShape = segments.length > 0 && total > 0;

  // The annotated header track is the one place the playhead marker earns its
  // keep. At 3px in a list row it would be a speck of noise on every row.
  const marker = size === 'lg';
  const { barRef, markerRef } = usePlayhead({
    enabled: hasShape,
    delay,
    seconds: size === 'lg' ? DUR.draw + 0.24 : DUR.draw,
    marker,
  });

  // A conversation one second old has no shape worth drawing yet.
  if (!hasShape) {
    return <div className={cn('bg-line w-full', size === 'lg' ? 'h-1.5' : 'h-[3px]', className)} aria-hidden />;
  }

  const aiMs = segments.filter((s) => s.actor === 'ai').reduce((sum, s) => sum + s.durationMs, 0);
  const handoffs = segments.filter((s, i) => i > 0 && s.reason !== 'assign').length;

  const summary = `Assistant held this ${percent((aiMs / total) * 100)} of ${duration(total)}${
    handoffs ? `, ${handoffs} handoff${handoffs === 1 ? '' : 's'}` : ', no handoffs'
  }`;

  return (
    <div className={cn('flex w-full flex-col gap-1.5', className)}>
      <div className={cn('relative w-full', size === 'lg' ? 'h-1.5' : 'h-[3px]')}>
        <div
          ref={barRef}
          className="bg-ink-050 flex h-full w-full overflow-hidden"
          role="img"
          aria-label={summary}
          title={size === 'sm' ? summary : undefined}
        >
          {segments.map((segment, i) => {
            // Floor at 1.5% so a two-second assistant attempt before a handoff is
            // still visible — otherwise the most interesting case disappears.
            const share = Math.max(1.5, (segment.durationMs / total) * 100);
            return (
              <div
                key={`${segment.from}-${i}`}
                className={cn(
                  'relative h-full transition-[width] duration-500',
                  segment.actor === 'ai' ? 'bg-ai' : 'bg-human',
                  // An open segment is hatched, so "still running" is visible
                  // rather than implied by the bar simply ending.
                  segment.open && 'opacity-70',
                  i > 0 && 'border-ink-100 border-l',
                )}
                style={{ width: `${share}%` }}
                title={
                  size === 'lg'
                    ? `${segment.actor === 'ai' ? 'Assistant' : 'Agent'} · ${durationShort(segment.durationMs)} · ${
                        HANDOFF_LABEL[segment.reason] ?? segment.reason
                      }`
                    : undefined
                }
              />
            );
          })}
        </div>

        {marker ? (
          <span
            ref={markerRef}
            className="bg-text-hi pointer-events-none absolute inset-y-[-2px] left-0 w-px opacity-0"
            aria-hidden
          />
        ) : null}
      </div>

      {annotated ? <CustodyLegend segments={segments} totalMs={total} aiMs={aiMs} delay={delay} /> : null}
    </div>
  );
}

function CustodyLegend({
  segments,
  totalMs,
  aiMs,
  delay,
}: {
  segments: CustodySegment[];
  totalMs: number;
  aiMs: number;
  delay: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();

  // The legend names what the bar just showed, so it arrives after the playhead
  // has finished rather than competing with it for attention.
  useGSAP(
    () => {
      if (reduced || !ref.current) return;
      const tween = gsap.from(ref.current.children, {
        opacity: 0,
        y: 3,
        duration: DUR.base,
        stagger: STAGGER.row,
        delay: delay + DUR.draw + 0.18,
        ease: GSAP_EASE.outQuint,
        clearProps: 'opacity,transform',
      });
      return () => tween.kill();
    },
    { scope: ref, dependencies: [reduced, delay] },
  );

  // Only handoffs are worth naming; the opening segment and plain assignments are noise.
  const handoffs = segments.filter((s, i) => i > 0 && s.reason !== 'assign' && s.reason !== 'start');

  return (
    <div ref={ref} className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <span className="mono-label text-ai flex items-center gap-1">
        <span className="bg-ai inline-block h-[3px] w-3" />
        assistant {percent((aiMs / totalMs) * 100)}
      </span>
      <span className="mono-label text-human flex items-center gap-1">
        <span className="bg-human inline-block h-[3px] w-3" />
        agent {percent(((totalMs - aiMs) / totalMs) * 100)}
      </span>
      <span className="bg-line h-2.5 w-px" />
      <span className="mono-label text-text-dim">{durationShort(totalMs)} elapsed</span>
      {handoffs.length ? (
        <>
          <span className="bg-line h-2.5 w-px" />
          <span className="mono-label text-text-lo">
            {handoffs.length} handoff{handoffs.length === 1 ? '' : 's'}
            <span className="text-text-dim"> · {HANDOFF_LABEL[handoffs[0].reason] ?? handoffs[0].reason}</span>
          </span>
        </>
      ) : null}
    </div>
  );
}

/**
 * Aggregate custody across many conversations. Same colour language and the same
 * playhead as the per-conversation track, so the dashboard and the queue read as
 * one system rather than two charts that happen to share a palette.
 */
export function CustodyBand({
  aiCount,
  agentCount,
  className,
  showLabels = true,
  delay = 0,
}: {
  aiCount: number;
  agentCount: number;
  className?: string;
  showLabels?: boolean;
  delay?: number;
}) {
  const total = aiCount + agentCount;
  const aiShare = total ? (aiCount / total) * 100 : 0;

  const { barRef } = usePlayhead({ enabled: total > 0, delay, seconds: DUR.draw, marker: false });

  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <div
        ref={barRef}
        className="bg-ink-050 flex h-2 w-full overflow-hidden"
        role="img"
        aria-label={`Assistant handled ${aiCount} of ${total} conversations`}
      >
        <div className="bg-ai transition-[width] duration-700" style={{ width: `${aiShare}%` }} />
        <div
          className="bg-human border-ink-100 border-l transition-[width] duration-700"
          style={{ width: `${100 - aiShare}%` }}
        />
      </div>
      {showLabels ? (
        <div className="flex items-baseline justify-between">
          <span className="mono-label text-ai">
            assistant <span className="numeric text-text-hi">{aiCount}</span>
          </span>
          <span className="mono-label text-human">
            <span className="numeric text-text-hi">{agentCount}</span> agent
          </span>
        </div>
      ) : null}
    </div>
  );
}

/**
 * Vertical custody timeline for the conversation detail panel: one row per
 * segment with who, how long, and why it changed hands.
 *
 * The same playhead turned ninety degrees — the connecting rule draws downward
 * and each row arrives as the rule reaches it. The rule is eased here rather than
 * linear, because these rows are a fixed height rather than proportional to
 * duration, so there is no time axis to misrepresent.
 */
export function CustodyTimeline({ segments, delay = 0 }: { segments: CustodySegment[]; delay?: number }) {
  const ref = useRef<HTMLOListElement>(null);
  const reduced = useReducedMotion();

  useGSAP(
    () => {
      const el = ref.current;
      if (!el || reduced || !segments.length) return;

      const timeline = gsap.timeline({ delay });
      const rules = gsap.utils.toArray<HTMLElement>('[data-rule]', el);
      const rows = gsap.utils.toArray<HTMLElement>('[data-row]', el);

      if (rules.length) {
        timeline.from(
          rules,
          {
            scaleY: 0,
            transformOrigin: 'top center',
            duration: DUR.base,
            stagger: STAGGER.row * 2,
            ease: GSAP_EASE.outCubic,
            clearProps: 'transform',
          },
          0,
        );
      }

      timeline.from(
        rows,
        {
          opacity: 0,
          x: -4,
          duration: DUR.base,
          stagger: STAGGER.row * 2,
          ease: GSAP_EASE.outQuint,
          clearProps: 'opacity,transform',
        },
        0.04,
      );

      return () => timeline.kill();
    },
    { scope: ref, dependencies: [reduced, delay, segments.length] },
  );

  if (!segments.length) return <p className="text-text-dim text-[0.75rem]">No custody history yet.</p>;

  return (
    <ol ref={ref} className="flex flex-col">
      {segments.map((segment, i) => (
        <li key={`${segment.from}-${i}`} className="relative flex gap-2.5 pb-2.5 last:pb-0">
          {/* Rule connecting the segments, stopped short on the last one. */}
          {i < segments.length - 1 ? (
            <span data-rule className="bg-line absolute top-3 bottom-0 left-[3px] w-px" />
          ) : null}
          <span
            className={cn(
              'relative mt-[5px] size-[7px] shrink-0 rounded-[1px]',
              segment.actor === 'ai' ? 'bg-ai' : 'bg-human',
              segment.open && 'live-dot',
            )}
            aria-hidden
          />
          <div data-row className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between gap-2">
              <span className={cn('mono-label', segment.actor === 'ai' ? 'text-ai' : 'text-human')}>
                {segment.actor === 'ai' ? 'assistant' : 'agent'}
                {segment.open ? ' · now' : ''}
              </span>
              <span className="numeric text-text-dim text-[0.6875rem]">{durationShort(segment.durationMs)}</span>
            </div>
            <p className="text-text-lo text-[0.75rem] leading-snug">
              {HANDOFF_LABEL[segment.reason] ?? segment.reason}
              {segment.messages > 0 ? (
                <span className="text-text-dim"> · {segment.messages} repl{segment.messages === 1 ? 'y' : 'ies'}</span>
              ) : null}
            </p>
          </div>
        </li>
      ))}
    </ol>
  );
}
