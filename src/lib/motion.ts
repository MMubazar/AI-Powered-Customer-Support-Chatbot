/*
  Motion tokens.

  Two animation engines run in this app and they have to agree, or the interface
  develops a stutter you can feel but not name. GSAP drives continuous,
  timeline-orchestrated things — a number counting, the custody rail drawing, the
  load sequence. Framer Motion drives React lifecycle things — mount and unmount,
  layout shifts, list reorders, the sliding rail marker. Both read their durations
  and easings from here.

  The scale is short on purpose. This is a console someone sits in for a full
  shift: motion that delights on the first load is an irritation by the four
  hundredth. So the budget is spent in one place — the arrival sequence and the
  custody rail, which is the product's signature reading — and every interaction
  outside that is under 180ms, fast enough to feel like the interface responding
  rather than performing.
*/

/** Seconds, matching GSAP's unit. Framer takes seconds too. */
export const DUR = {
  /** State flips that must not be perceptible as motion: a press, a toggle. */
  instant: 0.09,
  /** Hover, colour, opacity. The ceiling for anything on the interaction path. */
  fast: 0.16,
  /** Enter and exit of something small: a menu, a toast, a message row. */
  base: 0.26,
  /** A panel arriving, a layout settling. */
  slow: 0.42,
  /** The custody rail and chart geometry drawing themselves. */
  draw: 0.62,
  /** A readout counting to its value. */
  count: 0.9,
  /** The gutter sweep that opens the dashboard. One shot, never repeated. */
  sweep: 1.05,
} as const;

/**
 * Matched easing pairs. The cubic-bezier arrays are for Framer and CSS; the
 * GSAP names are the closest built-in equivalent, so a Framer transition and a
 * GSAP tween started together stay visually in step.
 *
 * `outQuint` is the same curve as `--ease-out-quint` in globals.css, which the
 * existing CSS keyframes already use. Everything decelerates: nothing in an
 * operations console should accelerate away from the operator.
 */
type Bezier = [number, number, number, number];

export const EASE: Record<'outQuint' | 'outExpo' | 'outCubic' | 'inOut', Bezier> = {
  outQuint: [0.22, 1, 0.36, 1],
  outExpo: [0.16, 1, 0.3, 1],
  outCubic: [0.33, 1, 0.68, 1],
  inOut: [0.65, 0, 0.35, 1],
};

export const GSAP_EASE = {
  outQuint: 'power4.out',
  outExpo: 'expo.out',
  outCubic: 'power2.out',
  inOut: 'power2.inOut',
} as const;

/**
 * Springs for Framer only. Used where a value is being tracked rather than
 * played — the rail marker following the active route, a row settling into a new
 * position after a reorder. A spring is right there because the target can change
 * mid-flight and a tween would have to restart.
 */
export const SPRING = {
  /** The rail marker and segmented thumb. Stiff, barely any overshoot. */
  snap: { type: 'spring', stiffness: 620, damping: 42, mass: 0.7 } as const,
  /** Rows settling after a list reorder. Softer, so a busy queue is not jumpy. */
  glide: { type: 'spring', stiffness: 320, damping: 34, mass: 0.9 } as const,
};

/** Per-item offsets for sequenced reveals. */
export const STAGGER = {
  /** Metric tiles across the cluster. */
  tile: 0.055,
  /** Rows in a list. */
  row: 0.028,
  /** Panels down the page. */
  panel: 0.07,
} as const;

/**
 * The distance an element travels when it arrives. Small: 6–10px reads as the
 * thing settling into place, while 24px reads as it flying in from off-screen,
 * which is a different and much louder claim.
 */
export const RISE = 7;

/** Framer transition presets, so call sites do not re-type the same object. */
export const T = {
  fast: { duration: DUR.fast, ease: EASE.outCubic },
  base: { duration: DUR.base, ease: EASE.outQuint },
  slow: { duration: DUR.slow, ease: EASE.outQuint },
} as const;

/**
 * Enter/exit for anything that pops over the interface: menus, toasts, popovers.
 * Exit is deliberately quicker than enter — a dismissed thing that lingers feels
 * like the interface arguing with you.
 */
export const OVERLAY = {
  initial: { opacity: 0, y: -4, scale: 0.985 },
  animate: { opacity: 1, y: 0, scale: 1 },
  exit: { opacity: 0, y: -3, scale: 0.99, transition: { duration: DUR.fast, ease: EASE.outCubic } },
  transition: T.base,
} as const;
