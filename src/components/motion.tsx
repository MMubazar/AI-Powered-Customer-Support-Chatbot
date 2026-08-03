'use client';

import { useRef, type CSSProperties, type ReactNode } from 'react';
import { MotionConfig, motion, useReducedMotion } from 'framer-motion';
import { gsap, useGSAP } from '@/lib/gsap';
import { DUR, EASE, GSAP_EASE, RISE, STAGGER, T } from '@/lib/motion';
import { cn } from '@/lib/format';

/*
  Motion primitives.

  The console's structural signature is that panels butt against each other on
  1px hairlines: every gutter is a rule showing through a gap, never whitespace.
  That makes one thing possible here that is not possible in a layout built from
  floating cards — the gutters themselves are a continuous circuit, so a light can
  travel along them.

  So the interface does not fade in. It powers on: a bright band runs the gutters
  of a cluster while its panels rise into place, then the readouts spin up to their
  values. One orchestrated moment per screen, on one timeline, playing once.

  Everything here is inert under `prefers-reduced-motion`. Not damped — inert. The
  final state is the state, reached with no interpolation at all.
*/

// ─── Global config ──────────────────────────────────────────────────────────

/**
 * Wraps the app so every Framer component inherits the shared timing, and so a
 * reduced-motion preference is honoured without each call site checking. Framer's
 * `reducedMotion="user"` keeps opacity changes (which are not vestibular
 * triggers) and drops transforms.
 */
export function MotionProvider({ children }: { children: ReactNode }) {
  return (
    <MotionConfig reducedMotion="user" transition={T.base}>
      {children}
    </MotionConfig>
  );
}

export { useReducedMotion };

// ─── The cluster: gutter sweep plus panel arrival ───────────────────────────

interface ClusterProps {
  children: ReactNode;
  className?: string;
  /** Run the gutter sweep. Off for clusters that are not the screen's opening. */
  sweep?: boolean;
  /** Offset before the sequence starts, for chaining clusters down a page. */
  delay?: number;
  /** Per-child offset. Tiles are quicker than panels. */
  stagger?: number;
  /**
   * Gradient angle for the sweep. A wide row of tiles wants a near-horizontal
   * sweep that matches the direction the tiles arrive in; a tall two-panel split
   * wants something closer to a diagonal.
   */
  angle?: number;
  style?: CSSProperties;
}

/**
 * A hairline-guttered grid, in place of `<div className="cluster">`.
 *
 * The sweep and the child reveal share one timeline on purpose. Run as two
 * independent animations they drift apart by a frame or two on a loaded main
 * thread, and the effect stops reading as one instrument and starts reading as
 * two effects that happen to overlap.
 *
 * ── `data-seq` marks content, never a panel ────────────────────────────────────
 *
 * This is the important constraint, and it is not obvious. The gutters exist
 * because opaque panels cover a rule-coloured container, leaving 1px of it
 * showing. Fade a panel out and it stops covering anything, so the "hairline
 * gutter" becomes a solid slab of `--color-line` the size of the panel — the
 * precise opposite of the effect this is going for, and it looks like a rendering
 * fault.
 *
 * So the panels are never animated. They are furniture: present, opaque and still
 * from the first frame. What arrives is what is *inside* them — the readouts, the
 * charts, the bands — which is also the honest reading, because the layout is not
 * information and the numbers are. `Panel seq` and `Metric` both put `data-seq` on
 * an inner wrapper for this reason.
 */
export function Cluster({
  children,
  className,
  sweep = true,
  delay = 0,
  stagger = STAGGER.tile,
  angle = 100,
  style,
}: ClusterProps) {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();

  useGSAP(
    () => {
      const el = ref.current;
      if (!el || reduced) return;

      const timeline = gsap.timeline({ delay });
      const contents = gsap.utils.toArray<HTMLElement>('[data-seq]', el);

      if (sweep) {
        // The band position is a custom property read by the container's
        // background gradient. Because the container's background only shows
        // through the 1px gaps, this lights the gutters and nothing else — the
        // panel surfaces on top are untouched.
        const band = { pos: -30 };
        timeline.to(
          band,
          {
            pos: 130,
            duration: DUR.sweep,
            ease: GSAP_EASE.inOut,
            onUpdate: () => el.style.setProperty('--sweep', `${band.pos}%`),
            // Back to a flat rule once it has passed. Leaving the gradient in
            // place would keep a permanent bright edge somewhere in the layout.
            onComplete: () => el.style.removeProperty('background-image'),
          },
          0,
        );
      }

      if (contents.length) {
        timeline.from(
          contents,
          {
            opacity: 0,
            y: RISE,
            duration: DUR.slow,
            stagger,
            ease: GSAP_EASE.outQuint,
            // Without this the inline opacity/transform survive the tween and
            // beat the hover transitions these panels rely on.
            clearProps: 'opacity,transform',
          },
          // Contents start a beat after the light reaches them rather than with it.
          sweep ? 0.12 : 0,
        );
      }

      return () => timeline.kill();
    },
    { scope: ref, dependencies: [reduced, sweep, delay, stagger] },
  );

  return (
    <div
      ref={ref}
      className={cn('cluster', className)}
      /*
        The gradient is emitted from `sweep` alone and never from `reduced`.

        `useReducedMotion` cannot agree with the server — there is no media query
        to read there — so branching the markup on it produces a hydration
        mismatch on this exact style attribute. Instead the gradient is always
        rendered and is inert until something animates `--sweep`: at its default
        of -30% every colour stop sits left of 0%, so the element paints flat
        `--color-line` and is pixel-identical to a plain `cluster`. Under reduced
        motion nothing ever moves it, and it stays that way.
      */
      style={{
        ...(sweep
          ? {
              backgroundImage: `linear-gradient(${angle}deg, var(--color-line) calc(var(--sweep, -30%) - 12%), var(--color-line-bright) var(--sweep, -30%), var(--color-line) calc(var(--sweep, -30%) + 12%))`,
            }
          : null),
        ...style,
      }}
    >
      {children}
    </div>
  );
}

// ─── Readouts ───────────────────────────────────────────────────────────────

interface CounterProps {
  /** The value to land on. `null` renders the em dash the console uses for no data. */
  to: number | null | undefined;
  /**
   * Formatter for every intermediate frame. Must be stable across renders — pass
   * a module-level function from `lib/format`, not an inline arrow, or the tween
   * restarts on every parent render.
   */
  format: (value: number) => string;
  className?: string;
  duration?: number;
  delay?: number;
}

/**
 * A readout that counts to its value.
 *
 * This is only defensible because every number in this interface is already set
 * in tabular mono figures — the type system was built so a changing value does
 * not shift the figures beside it or reflow its row. In a proportional face the
 * same animation would make the whole cluster twitch.
 *
 * It counts on arrival and again whenever the value changes, so switching the
 * dashboard window from 7d to 30d shows the figures travelling to their new
 * positions rather than cutting. The direction of travel is itself information.
 */
export function Counter({ to, format, className, duration = DUR.count, delay = 0 }: CounterProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const previous = useRef(0);
  const reduced = useReducedMotion();

  const target = typeof to === 'number' && Number.isFinite(to) ? to : null;
  // Rendered on the server and as the React-owned content, so the accessible
  // text and the no-JS text are both the real value, never a zero.
  const settled = target === null ? '—' : format(target);

  useGSAP(
    () => {
      const el = ref.current;
      if (!el || target === null) return;

      if (reduced) {
        previous.current = target;
        return;
      }

      const from = previous.current;
      if (from === target) return;

      /*
        Counts of things are whole numbers all the way up.

        `count()` renders through `toLocaleString`, which faithfully prints what it
        is given — so an un-rounded frame on the way to 1,420 resolved conversations
        reads "1,419.44", and a two-digit metric spends its whole count showing
        nonsense like "43.27 tickets". Snapping to integers when the destination is
        one keeps every frame a number that could actually be true.

        Fractional targets are left alone: money and percentages have their own
        precision, which their formatters already impose.
      */
      const whole = Number.isInteger(target);
      const frame = (value: number) => format(whole ? Math.round(value) : value);

      const band = { value: from };
      // Set the start frame inside the same layout effect, before paint, so the
      // settled value React just rendered is never visible.
      el.textContent = frame(from);

      const tween = gsap.to(band, {
        value: target,
        duration,
        delay,
        ease: GSAP_EASE.outCubic,
        onUpdate: () => {
          el.textContent = frame(band.value);
        },
        // Land on the formatted target exactly. Interpolation can finish a hair
        // short and render "$9.99" for a $10.00 figure.
        onComplete: () => {
          previous.current = target;
          el.textContent = settled;
        },
      });

      /*
        `previous` is only advanced by work that actually happened — in
        `onComplete`, or here to whatever was last painted.

        Advancing it optimistically at the top of the effect looks equivalent and
        is not. React invokes mount effects twice in development to surface
        exactly this class of bug: the first run would claim the target, the
        cleanup would tear its tween down, and the second run would find
        `from === target` and animate nothing. Every readout in the app would
        silently stop counting in development while working in production, which
        is the worst possible split.

        Resuming from `band.value` rather than resetting to `from` also means a
        window switch that lands mid-count continues from the figure on screen
        instead of jumping back to where the interrupted tween began.
      */
      return () => {
        tween.kill();
        previous.current = band.value;
        el.textContent = settled;
      };
    },
    { dependencies: [target, reduced, duration, delay] },
  );

  return (
    <span ref={ref} className={className}>
      {settled}
    </span>
  );
}

// ─── Arrival ────────────────────────────────────────────────────────────────

/**
 * Fade and rise once, when scrolled into view.
 *
 * Deliberately Framer rather than GSAP ScrollTrigger: the console's pages scroll
 * inside a panel, not the document, and an IntersectionObserver handles a nested
 * scroller correctly without being told which element scrolls. ScrollTrigger is
 * used on the sign-in page, where the document itself scrolls and its scrubbing
 * is worth the configuration.
 */
export function Reveal({
  children,
  className,
  delay = 0,
  y = RISE,
  amount = 0.15,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
  y?: number;
  amount?: number;
}) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount }}
      transition={{ duration: DUR.slow, ease: EASE.outQuint, delay }}
    >
      {children}
    </motion.div>
  );
}
