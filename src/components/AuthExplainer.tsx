'use client';

import { useRef } from 'react';
import { gsap, ScrollTrigger, useGSAP } from '@/lib/gsap';
import { DUR, GSAP_EASE, RISE, STAGGER } from '@/lib/motion';
import { Counter, useReducedMotion } from './motion';
import { duration } from '@/lib/format';

/*
  The panel beside the sign-in form.

  This is the one place in the product where the custody idea gets stated in
  words, and it is the first thing a new operator should understand. So it is not
  decoration and it does not get a decorative treatment.

  ── On the motion ──────────────────────────────────────────────────────────────

  The worked example plays itself once, using exactly the gesture the console uses:
  a playhead crossing a proportional bar at a constant rate, left to right. It is a
  legend, so demonstrating the reading is the whole job — a static picture of the
  bar teaches you what the colours mean, and the playhead teaches you that the
  width is time.

  Two details make it a demonstration rather than an effect. The elapsed readout
  counts up as the playhead travels, which is what proves the axis is time and not
  message count. And each of the two annotation rows appears as the playhead
  reaches its segment, so the bar and the prose are the same claim rather than two.

  It runs slower than the console's version — 1.6s against 0.6s — because here
  somebody is being taught the reading, and once, because after that they are
  trying to sign in.
*/

/** Illustrative figures. Stable module-level formatters, as `Counter` requires. */
const CONVERSATION_MS = 252_000; // 4m 12s
const AI_SHARE = 38;

const asPercent = (value: number) => `${Math.round(value)}%`;
const asSeconds = (value: number) => `${value.toFixed(1)}s`;
const asCents = (value: number) => `$${value.toFixed(3)}`;

export function AuthExplainer() {
  const ref = useRef<HTMLElement>(null);
  const reduced = useReducedMotion();

  useGSAP(
    () => {
      const root = ref.current;
      if (!root || reduced) return;

      const bar = root.querySelector<HTMLElement>('[data-bar]');
      const head = root.querySelector<HTMLElement>('[data-head]');
      const clock = root.querySelector<HTMLElement>('[data-clock]');
      const rows = gsap.utils.toArray<HTMLElement>('[data-row]', root);
      const intro = gsap.utils.toArray<HTMLElement>('[data-intro]', root);

      const timeline = gsap.timeline({ delay: 0.1 });

      // The prose first. Someone reads this before they look at the diagram.
      if (intro.length) {
        timeline.from(intro, {
          opacity: 0,
          y: RISE,
          duration: DUR.slow,
          stagger: STAGGER.panel,
          ease: GSAP_EASE.outQuint,
          clearProps: 'opacity,transform',
        });
      }

      if (bar) {
        const wipe = { remaining: 100, elapsed: 0 };
        bar.style.clipPath = 'inset(0 100% 0 0)';
        if (head) gsap.set(head, { left: '0%', opacity: 1 });
        rows.forEach((row) => gsap.set(row, { opacity: 0, x: -4 }));

        const PLAY = 1.6;
        const start = timeline.duration() - 0.2;

        timeline.to(
          wipe,
          {
            remaining: 0,
            elapsed: CONVERSATION_MS,
            duration: PLAY,
            // Linear, for the same reason the console's rail is: an eased
            // playhead would imply the last minute took longer than the first.
            ease: 'none',
            onUpdate: () => {
              bar.style.clipPath = `inset(0 ${wipe.remaining}% 0 0)`;
              if (head) head.style.left = `${100 - wipe.remaining}%`;
              if (clock) clock.textContent = duration(wipe.elapsed);
            },
            onComplete: () => {
              bar.style.clipPath = '';
              if (clock) clock.textContent = duration(CONVERSATION_MS);
            },
          },
          start,
        );

        // Each annotation lands as the playhead enters the segment it describes:
        // the first at the very start, the second at the handoff.
        rows.forEach((row, i) => {
          timeline.to(
            row,
            { opacity: 1, x: 0, duration: DUR.base, ease: GSAP_EASE.outQuint, clearProps: 'opacity,transform' },
            start + (i === 0 ? 0.1 : PLAY * (AI_SHARE / 100)),
          );
        });

        if (head) timeline.to(head, { opacity: 0, duration: DUR.fast }, start + PLAY);
      }

      return () => timeline.kill();
    },
    { scope: ref, dependencies: [reduced] },
  );

  return (
    /* The three groups are one centred column, not three islands. `justify-between`
       flung the heading, the worked example and the figures to the extremes of a
       full-height panel, and `mx-auto` on each group keeps the reading measure
       centred in its half instead of hugging the left edge of a wide monitor. */
    <aside ref={ref} className="bg-ink-050 relative hidden flex-col justify-center overflow-hidden px-10 py-12 lg:flex">
      <div className="mx-auto w-full max-w-md">
        <p data-intro className="eyebrow">
          Helix · support operations
        </p>
        <h2 data-intro className="display text-text-hi mt-4 max-w-md text-[1.75rem] leading-[1.15]">
          Every conversation is
          <span className="text-ai"> part assistant</span>,
          <span className="text-human"> part person</span>.
        </h2>
        <p data-intro className="text-text-lo mt-4 max-w-md text-[0.875rem] leading-relaxed">
          The assistant answers from your knowledge base and hands off the moment it is out of its depth — when the
          documentation does not cover the question, when someone asks for a person, or when they have clearly run out of
          patience. Helix records who held every conversation and for how long, so you can see the split rather than
          guess at it.
        </p>
      </div>

      {/* A worked example of the custody track, the console's signature reading. */}
      <div data-intro className="mx-auto my-10 w-full max-w-md">
        <p className="eyebrow mb-3">A conversation, read left to right</p>
        <div className="bg-ink-000 border-line border p-4">
          <div className="mono-label text-text-dim flex items-baseline justify-between">
            <span>C-4821 · billing</span>
            {/* Counts up with the playhead. This is what makes the width read as
                time rather than as a proportion of messages. */}
            <span data-clock className="numeric">
              {duration(CONVERSATION_MS)}
            </span>
          </div>
          <div className="relative mt-3">
            <div data-bar className="bg-ink-050 flex h-1.5 w-full overflow-hidden">
              <div className="bg-ai" style={{ width: `${AI_SHARE}%` }} />
              <div className="bg-human border-ink-000 border-l" style={{ width: `${100 - AI_SHARE}%` }} />
            </div>
            <span data-head className="bg-text-hi pointer-events-none absolute inset-y-[-2px] left-0 w-px opacity-0" aria-hidden />
          </div>
          <div className="mt-3 space-y-2">
            <ExplainerRow tone="ai" title="Assistant answered from the refund policy" detail="1m 36s · 2 replies" />
            <ExplainerRow
              tone="human"
              title="Handed to Marta — customer was frustrated"
              detail="2m 36s · 3 replies · resolved, rated 4/5"
            />
          </div>
        </div>
        <p className="text-text-dim mt-3 text-[0.75rem] leading-relaxed">
          Aqua is the assistant. Indigo is a person. The tick is the handoff, and the reason is always recorded.
        </p>
      </div>

      <Stats />
    </aside>
  );
}

function ExplainerRow({ tone, title, detail }: { tone: 'ai' | 'human'; title: string; detail: string }) {
  return (
    <div data-row className="flex items-start gap-2">
      <span
        className={`mt-[6px] size-[6px] shrink-0 rounded-[1px] ${tone === 'ai' ? 'bg-ai' : 'bg-human'}`}
        aria-hidden
      />
      <div className="min-w-0">
        <p className="text-text-mid text-[0.8125rem] leading-snug">{title}</p>
        <p className="mono-label text-text-dim">{detail}</p>
      </div>
    </div>
  );
}

/**
 * The three headline figures.
 *
 * This is the app's one ScrollTrigger, and it is here rather than in the console
 * for a specific reason: the sign-in page is an ordinary scrolling document, so
 * the trigger's default scroller is correct. Everywhere in the console the page
 * scrolls inside a panel, where an IntersectionObserver handles a nested scroller
 * without being told which element moves — which is why `Reveal` uses one.
 */
function Stats() {
  const ref = useRef<HTMLDListElement>(null);
  const reduced = useReducedMotion();

  useGSAP(
    () => {
      const el = ref.current;
      if (!el || reduced) return;

      const trigger = ScrollTrigger.create({
        trigger: el,
        start: 'top 92%',
        once: true,
        onEnter: () => {
          gsap.from(el.children, {
            opacity: 0,
            y: RISE,
            duration: DUR.slow,
            stagger: STAGGER.tile * 2,
            ease: GSAP_EASE.outQuint,
            clearProps: 'opacity,transform',
          });
        },
      });

      return () => trigger.kill();
    },
    { scope: ref, dependencies: [reduced] },
  );

  return (
    <dl ref={ref} className="mx-auto grid w-full max-w-md grid-cols-3 gap-px">
      <Stat label="Answered without a person" to={61} format={asPercent} tone="ai" />
      <Stat label="Median first reply" to={1.4} format={asSeconds} />
      <Stat label="Cost per conversation" to={0.004} format={asCents} />
    </dl>
  );
}

function Stat({
  label,
  to,
  format,
  tone,
}: {
  label: string;
  to: number;
  format: (value: number) => string;
  tone?: 'ai';
}) {
  return (
    <div>
      <dd className={`numeric text-[1.25rem] leading-none ${tone === 'ai' ? 'text-ai' : 'text-text-hi'}`}>
        <Counter to={to} format={format} delay={0.55} />
      </dd>
      <dt className="eyebrow mt-1.5 leading-tight">{label}</dt>
    </div>
  );
}
