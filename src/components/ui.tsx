'use client';

import {
  forwardRef,
  useId,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { motion } from 'framer-motion';
import { cn, initials } from '@/lib/format';
import { DUR, EASE, RISE, SPRING } from '@/lib/motion';
import type { ConversationStatus, CustodyActor, Presence, Priority, Sentiment, TicketStatus } from '@/lib/types';

/*
  Primitives.

  Two rules hold across all of them: radius never exceeds 2px, and there are no
  shadows. Depth comes from the surface ladder (ink-050 sunken → ink-300 raised)
  and from hairlines, which is what keeps the interface reading as one panel of
  instruments instead of a stack of floating cards.

  ── On the motion ──────────────────────────────────────────────────────────────

  These are the parts an operator touches hundreds of times a shift, so the budget
  here is almost nothing: press and hover feedback runs on CSS transitions under
  180ms and never on the JavaScript main thread, because a button that waits for a
  frame to acknowledge a click feels broken in a way that is hard to diagnose.

  The two exceptions both replace a hard cut with a continuous one, where the
  movement itself carries the meaning: the segmented control's thumb travels to the
  option you picked rather than teleporting, and the toggle knob springs across so
  the switch reads as a physical throw.
*/

// ─── Panels ─────────────────────────────────────────────────────────────────

export function Panel({
  children,
  className,
  as: Tag = 'section',
  seq = false,
}: {
  children: ReactNode;
  className?: string;
  as?: 'section' | 'div' | 'aside' | 'article';
  /** Opt this panel's contents into its parent `Cluster`'s arrival sequence. */
  seq?: boolean;
}) {
  if (!seq) return <Tag className={cn('panel flex flex-col', className)}>{children}</Tag>;

  /*
    The marker goes on a wrapper inside the panel, never on the panel itself.

    The panel's opaque background is what turns the container's rule colour into a
    1px gutter. Animate the panel's own opacity and it stops covering the container,
    so every gutter briefly becomes a solid slab of `--color-line` — see the note in
    `Cluster`. The wrapper is a transparent flex column, so children keep the exact
    flex context they had as direct panel children.
  */
  return (
    <Tag className={cn('panel flex flex-col', className)}>
      <div data-seq className="flex min-h-0 min-w-0 flex-1 flex-col">
        {children}
      </div>
    </Tag>
  );
}

export function PanelHeader({
  title,
  children,
  actions,
  className,
}: {
  title?: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <header className={cn('panel-header', className)}>
      {title ? <h2 className="eyebrow shrink-0">{title}</h2> : null}
      {children ? <div className="flex min-w-0 flex-1 items-center gap-3">{children}</div> : <div className="flex-1" />}
      {actions ? <div className="flex shrink-0 items-center gap-1.5">{actions}</div> : null}
    </header>
  );
}

export function Eyebrow({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cn('eyebrow', className)}>{children}</span>;
}

/** A labelled hairline. Used to divide a panel's body into named regions. */
export function Divider({ label, className }: { label?: string; className?: string }) {
  if (!label) return <hr className={cn('border-line border-t', className)} />;
  return (
    <div className={cn('flex items-center gap-2', className)}>
      <span className="eyebrow shrink-0">{label}</span>
      <hr className="border-line flex-1 border-t" />
    </div>
  );
}

// ─── Status indicators ──────────────────────────────────────────────────────

/**
 * Square, not round. Circles read as decoration; a 6px square reads as an LED on
 * a panel, and it matches the zero-radius vocabulary everywhere else.
 */
export function StatusDot({
  tone,
  live,
  className,
  label,
}: {
  tone: 'ai' | 'human' | 'ok' | 'warn' | 'crit' | 'idle';
  live?: boolean;
  className?: string;
  label?: string;
}) {
  const color = {
    ai: 'bg-ai text-ai',
    human: 'bg-human text-human',
    ok: 'bg-ok text-ok',
    warn: 'bg-warn text-warn',
    crit: 'bg-crit text-crit',
    idle: 'bg-text-dim text-text-dim',
  }[tone];

  return (
    <span
      className={cn('inline-block size-1.5 shrink-0 rounded-[1px]', color, live && 'live-dot', className)}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    />
  );
}

const STATUS_TONE: Record<ConversationStatus, 'ai' | 'human' | 'ok' | 'warn' | 'crit' | 'idle'> = {
  ai_handling: 'ai',
  open: 'human',
  pending: 'warn',
  escalated: 'crit',
  resolved: 'ok',
  closed: 'idle',
};

export const statusTone = (status: ConversationStatus) => STATUS_TONE[status] ?? 'idle';

const TICKET_TONE: Record<TicketStatus, 'ai' | 'human' | 'ok' | 'warn' | 'crit' | 'idle'> = {
  open: 'crit',
  in_progress: 'human',
  waiting: 'warn',
  resolved: 'ok',
  closed: 'idle',
};

export const ticketTone = (status: TicketStatus) => TICKET_TONE[status] ?? 'idle';

export function PresenceDot({ presence, className }: { presence: Presence; className?: string }) {
  const tone = presence === 'online' ? 'ok' : presence === 'away' ? 'warn' : 'idle';
  return <StatusDot tone={tone} live={presence === 'online'} className={className} label={presence} />;
}

// ─── Badges ─────────────────────────────────────────────────────────────────

type BadgeTone = 'default' | 'ai' | 'human' | 'ok' | 'warn' | 'crit' | 'violet';

const BADGE_TONE: Record<BadgeTone, string> = {
  default: 'border-line text-text-lo',
  ai: 'border-ai/35 text-ai bg-ai/[0.06]',
  human: 'border-human/35 text-human bg-human/[0.06]',
  ok: 'border-ok/35 text-ok bg-ok/[0.06]',
  warn: 'border-warn/40 text-warn bg-warn/[0.07]',
  crit: 'border-crit/40 text-crit bg-crit/[0.07]',
  violet: 'border-violet/35 text-violet bg-violet/[0.06]',
};

export function Badge({
  children,
  tone = 'default',
  className,
  title,
}: {
  children: ReactNode;
  tone?: BadgeTone;
  className?: string;
  title?: string;
}) {
  return (
    <span
      title={title}
      className={cn(
        'mono-label inline-flex shrink-0 items-center gap-1 rounded-[2px] border px-1.5 py-[1px] whitespace-nowrap',
        BADGE_TONE[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

/** Priority is ordinal, so it reads as a rank rather than a colour swatch. */
export function PriorityBadge({ priority }: { priority: Priority }) {
  const config: Record<Priority, { tone: BadgeTone; label: string }> = {
    urgent: { tone: 'crit', label: 'P1 urgent' },
    high: { tone: 'warn', label: 'P2 high' },
    normal: { tone: 'default', label: 'P3 normal' },
    low: { tone: 'default', label: 'P4 low' },
  };
  const { tone, label } = config[priority];
  return <Badge tone={tone}>{label}</Badge>;
}

const SENTIMENT_CONFIG: Record<Sentiment, { tone: BadgeTone; label: string }> = {
  positive: { tone: 'ok', label: 'positive' },
  neutral: { tone: 'default', label: 'neutral' },
  negative: { tone: 'warn', label: 'negative' },
  frustrated: { tone: 'crit', label: 'frustrated' },
};

export function SentimentBadge({ label, score }: { label: Sentiment; score?: number }) {
  const config = SENTIMENT_CONFIG[label] ?? SENTIMENT_CONFIG.neutral;
  return (
    <Badge tone={config.tone} title={score !== undefined ? `Score ${score.toFixed(2)} on a -1 to +1 scale` : undefined}>
      {config.label}
      {score !== undefined ? <span className="numeric opacity-70">{score > 0 ? `+${score.toFixed(1)}` : score.toFixed(1)}</span> : null}
    </Badge>
  );
}

/** Who holds the conversation. The one badge that appears on every row. */
export function CustodyBadge({ actor, name }: { actor: CustodyActor; name?: string }) {
  return (
    <Badge tone={actor === 'ai' ? 'ai' : 'human'}>
      <StatusDot tone={actor === 'ai' ? 'ai' : 'human'} live />
      {actor === 'ai' ? 'assistant' : (name ?? 'agent')}
    </Badge>
  );
}

// ─── Avatar ─────────────────────────────────────────────────────────────────

export function Avatar({
  name,
  color = '#7AA2F7',
  size = 24,
  presence,
  className,
}: {
  name: string;
  color?: string;
  size?: number;
  presence?: Presence;
  className?: string;
}) {
  return (
    <span className={cn('relative inline-flex shrink-0', className)} style={{ width: size, height: size }}>
      <span
        className="display flex size-full items-center justify-center rounded-[2px] border"
        style={{
          // A tinted wash rather than a solid fill: solid avatar blocks would be
          // the loudest thing in a dense list.
          borderColor: `${color}55`,
          background: `${color}14`,
          color,
          fontSize: Math.max(9, Math.round(size * 0.4)),
          letterSpacing: '0.02em',
        }}
        aria-hidden
      >
        {initials(name)}
      </span>
      {presence ? (
        <span className="bg-ink-100 absolute -right-0.5 -bottom-0.5 rounded-[1px] p-[1px]">
          <PresenceDot presence={presence} />
        </span>
      ) : null}
      <span className="sr-only">{name}</span>
    </span>
  );
}

// ─── Buttons ────────────────────────────────────────────────────────────────

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'quiet';

const BUTTON_VARIANT: Record<ButtonVariant, string> = {
  primary: 'bg-ai text-ink-000 border-ai hover:bg-ai/85 font-semibold',
  secondary: 'bg-ink-200 text-text-hi border-line hover:bg-ink-300 hover:border-line-bright',
  ghost: 'bg-transparent text-text-mid border-line hover:bg-ink-200 hover:text-text-hi',
  quiet: 'bg-transparent text-text-lo border-transparent hover:bg-ink-200 hover:text-text-hi',
  danger: 'bg-transparent text-crit border-crit/40 hover:bg-crit/10',
};

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: 'sm' | 'md';
  icon?: ReactNode;
  loading?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'sm', icon, loading, children, className, disabled, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      className={cn(
        'display inline-flex items-center justify-center gap-1.5 rounded-[2px] border whitespace-nowrap',
        // Colour and press on one short transition. A press that has to wait for
        // a React render to acknowledge itself feels like a dropped click.
        'transition-[background-color,border-color,color,transform] duration-[110ms] ease-out',
        'active:scale-[0.98]',
        'disabled:pointer-events-none disabled:opacity-40 disabled:active:scale-100',
        size === 'sm' ? 'h-7 px-2.5 text-[0.75rem]' : 'h-9 px-3.5 text-[0.8125rem]',
        BUTTON_VARIANT[variant],
        className,
      )}
      {...rest}
    >
      {loading ? <Spinner size={11} /> : icon}
      {children}
    </button>
  );
});

/** Square icon-only button, sized to sit inside a panel header. */
export const IconButton = forwardRef<HTMLButtonElement, ButtonProps & { label: string }>(function IconButton(
  { label, variant = 'quiet', className, children, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      aria-label={label}
      title={label}
      className={cn(
        'inline-flex size-7 items-center justify-center rounded-[2px] border',
        'transition-[background-color,border-color,color,transform] duration-[110ms] ease-out active:scale-[0.94]',
        'disabled:pointer-events-none disabled:opacity-40 disabled:active:scale-100',
        BUTTON_VARIANT[variant],
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
});

/**
 * Segmented control. Used for every filter row in the console.
 *
 * The selected background is one shared element that travels between options
 * rather than a class that switches on. On a window picker — 24h / 7d / 30d — the
 * direction it travels tells you which way you moved through the range, which a
 * cut does not. The id is per-instance, so two controls in the same header do not
 * try to share a thumb.
 */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  className,
}: {
  options: Array<{ value: T; label: string; count?: number; tone?: 'ai' | 'human' | 'warn' | 'crit' }>;
  value: T;
  onChange: (value: T) => void;
  className?: string;
}) {
  const thumbId = useId();

  return (
    <div className={cn('border-line flex overflow-hidden rounded-[2px] border', className)} role="tablist">
      {options.map((option, i) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            role="tab"
            aria-selected={active}
            onClick={() => onChange(option.value)}
            className={cn(
              'display relative flex h-7 items-center gap-1.5 px-2.5 text-[0.75rem] transition-colors',
              i > 0 && 'border-line border-l',
              active ? 'text-text-hi' : 'text-text-lo hover:bg-ink-200 hover:text-text-mid',
            )}
          >
            {active ? (
              <motion.span
                layoutId={`segmented-${thumbId}`}
                className="bg-ink-300 absolute inset-0"
                transition={SPRING.snap}
                aria-hidden
              />
            ) : null}
            {/* The label sits above the travelling background. */}
            <span className="relative flex items-center gap-1.5">
              {option.tone && active ? <StatusDot tone={option.tone} /> : null}
              {option.label}
              {option.count !== undefined ? (
                <span className={cn('numeric text-[0.6875rem]', active ? 'text-text-mid' : 'text-text-dim')}>
                  {option.count}
                </span>
              ) : null}
            </span>
          </button>
        );
      })}
    </div>
  );
}

// ─── Form controls ──────────────────────────────────────────────────────────

export function Field({
  label,
  hint,
  error,
  children,
  className,
  htmlFor,
}: {
  label: string;
  hint?: string;
  error?: string;
  children: ReactNode;
  className?: string;
  htmlFor?: string;
}) {
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label htmlFor={htmlFor} className="eyebrow">
        {label}
      </label>
      {children}
      {/* Error replaces the hint rather than stacking, so the layout does not jump. */}
      {error ? (
        <p className="text-crit text-[0.75rem]" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="text-text-dim text-[0.75rem]">{hint}</p>
      ) : null}
    </div>
  );
}

/*
  No `w-full` in the base classes.

  Tailwind emits utilities in its own order, not the order they appear in a class
  attribute, so a base `w-full` silently beats a caller's `w-28` — which is how a
  compact inline picker ends up spanning a whole header. Instead these size to
  their container: inside `Field` (a flex column, so cross-axis stretch) they fill
  the width automatically, and inside a flex row they take an explicit width.
*/

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input(
  { className, ...rest },
  ref,
) {
  return <input ref={ref} className={cn('h-8 px-2.5 text-[0.8125rem]', className)} {...rest} />;
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea(
  { className, ...rest },
  ref,
) {
  return <textarea ref={ref} className={cn('resize-y px-2.5 py-2 text-[0.8125rem]', className)} {...rest} />;
});

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Select(
  { className, children, ...rest },
  ref,
) {
  return (
    <select ref={ref} className={cn('h-8 px-2 text-[0.8125rem]', className)} {...rest}>
      {children}
    </select>
  );
});

/** Search input with a leading glyph, sized for a panel header. */
export function SearchInput({
  value,
  onChange,
  placeholder = 'Search',
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
}) {
  return (
    <div className={cn('relative flex-1', className)}>
      <span className="text-text-dim pointer-events-none absolute top-1/2 left-2 -translate-y-1/2 text-[0.75rem]">
        <svg width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden>
          <circle cx="5" cy="5" r="3.5" stroke="currentColor" strokeWidth="1.2" />
          <path d="M7.8 7.8L11 11" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
        </svg>
      </span>
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="h-7 w-full pr-2 pl-7 text-[0.8125rem]"
      />
    </div>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  hint,
  disabled,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  hint?: string;
  disabled?: boolean;
}) {
  return (
    <label
      className={cn(
        'group flex items-start justify-between gap-4 py-2',
        disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer',
      )}
    >
      <span className="min-w-0">
        <span className="text-text-hi block text-[0.8125rem]">{label}</span>
        {hint ? <span className="text-text-dim mt-0.5 block text-[0.75rem] leading-snug">{hint}</span> : null}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          'relative mt-0.5 h-4 w-7 shrink-0 rounded-[2px] border transition-colors',
          checked ? 'border-ai bg-ai/25' : 'border-line bg-ink-050',
        )}
      >
        {/* Thrown rather than switched: the knob carries across, which is the one
            thing that distinguishes a switch from a checkbox. */}
        <motion.span
          className={cn('absolute top-[2px] size-2.5 rounded-[1px]', checked ? 'bg-ai' : 'bg-text-dim')}
          animate={{ left: checked ? 13 : 2 }}
          transition={SPRING.snap}
        />
      </button>
    </label>
  );
}

/** Numeric slider with the value rendered in mono beside the label. */
export function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
  format = String,
  hint,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  format?: (value: number) => string;
  hint?: string;
}) {
  return (
    <div className="flex flex-col gap-1.5 py-2">
      <div className="flex items-baseline justify-between gap-3">
        <span className="eyebrow">{label}</span>
        <span className="numeric text-text-hi text-[0.8125rem]">{format(value)}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-label={label}
        className="accent-ai h-1 w-full cursor-pointer appearance-none rounded-none border-0 bg-transparent p-0
                   [&::-webkit-slider-runnable-track]:bg-line [&::-webkit-slider-runnable-track]:h-[3px]
                   [&::-webkit-slider-thumb]:bg-ai [&::-webkit-slider-thumb]:mt-[-4px] [&::-webkit-slider-thumb]:size-[11px]
                   [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-[1px]"
      />
      {hint ? <p className="text-text-dim text-[0.75rem] leading-snug">{hint}</p> : null}
    </div>
  );
}

// ─── Feedback ───────────────────────────────────────────────────────────────

export function Spinner({ size = 13, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      className={cn('animate-spin', className)}
      aria-hidden
      style={{ animationDuration: '0.7s' }}
    >
      <circle cx="8" cy="8" r="6.5" stroke="currentColor" strokeWidth="1.5" opacity="0.18" fill="none" />
      <path d="M8 1.5A6.5 6.5 0 0 1 14.5 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" fill="none" />
    </svg>
  );
}

/**
 * Loading placeholder.
 *
 * A light band passes over it rather than the whole block pulsing. That reuses the
 * console's existing sweep vocabulary — the same gesture as the indeterminate bar
 * under a thinking assistant — and stays legible on a dark surface, where an
 * opacity pulse mostly reads as flicker.
 */
export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('skeleton rounded-[2px]', className)} />;
}

export function EmptyState({
  title,
  detail,
  action,
  className,
}: {
  title: string;
  detail?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <motion.div
      className={cn('flex flex-1 flex-col items-center justify-center gap-2.5 px-6 py-12 text-center', className)}
      initial={{ opacity: 0, y: RISE }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: DUR.slow, ease: EASE.outQuint }}
    >
      {/* A hairline bracket instead of an illustration — quieter, and consistent
          with the rest of the vocabulary. */}
      <div className="border-line text-text-dim numeric mb-1 flex size-8 items-center justify-center border text-[0.75rem]">
        ⌀
      </div>
      <p className="display text-text-mid text-[0.875rem]">{title}</p>
      {detail ? <p className="text-text-dim max-w-sm text-[0.8125rem] leading-relaxed">{detail}</p> : null}
      {action ? <div className="mt-1.5">{action}</div> : null}
    </motion.div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <motion.div
      className="flex flex-1 flex-col items-center justify-center gap-2.5 px-6 py-12 text-center"
      initial={{ opacity: 0, y: RISE }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: DUR.slow, ease: EASE.outQuint }}
    >
      <StatusDot tone="crit" className="mb-1 size-2" />
      <p className="text-text-hi text-[0.8125rem]">{message}</p>
      {onRetry ? (
        <Button variant="ghost" onClick={onRetry}>
          Try again
        </Button>
      ) : null}
    </motion.div>
  );
}

/**
 * The backdrop and motion shared by every dialog in the console.
 *
 * Dialogs used to arrive on the `rise` CSS animation and then disappear on the
 * frame they were dismissed, with no exit at all — which reads as the interface
 * having done something drastic rather than having closed a form. This gives them
 * a reversible entrance: the backdrop fades, the panel rises a little and settles,
 * and both reverse faster than they arrived on the way out.
 *
 * The caller keeps ownership of its own `<form>` or `<div role="dialog">` and its
 * submit handling; this only supplies the layer and the timing. Wrap the call site
 * in `AnimatePresence` for the exit to run — without it React unmounts the subtree
 * immediately and there is nothing left to animate.
 */
export function ModalLayer({
  children,
  onClose,
  closeLabel = 'Close',
  align = 'start',
}: {
  children: ReactNode;
  onClose: () => void;
  closeLabel?: string;
  align?: 'start' | 'center';
}) {
  return (
    <motion.div
      className={cn(
        'fixed inset-0 z-50 flex justify-center overflow-y-auto bg-black/60 p-4 sm:p-8',
        align === 'center' ? 'items-center' : 'items-start',
      )}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: DUR.fast } }}
      transition={{ duration: DUR.base, ease: EASE.outCubic }}
    >
      <button className="fixed inset-0 cursor-default" onClick={onClose} aria-label={closeLabel} tabIndex={-1} />
      <motion.div
        className="relative flex w-full justify-center"
        initial={{ opacity: 0, y: RISE + 3, scale: 0.99 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 4, scale: 0.995, transition: { duration: DUR.fast, ease: EASE.outCubic } }}
        transition={{ duration: DUR.base, ease: EASE.outQuint }}
      >
        {children}
      </motion.div>
    </motion.div>
  );
}

/** Inline notice inside a panel body. */
export function Notice({
  tone = 'default',
  title,
  children,
  action,
}: {
  tone?: 'default' | 'ai' | 'warn' | 'crit';
  title?: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  const border = {
    default: 'border-line',
    ai: 'border-ai/30 bg-ai/[0.04]',
    warn: 'border-warn/35 bg-warn/[0.05]',
    crit: 'border-crit/35 bg-crit/[0.05]',
  }[tone];

  return (
    // A notice almost always appears because something just happened — a failed
    // save, a budget crossed. It expands into place so the surrounding form is
    // visibly pushed rather than silently reflowed, which is how a reader knows
    // where the new thing came from.
    <motion.div
      className={cn('flex items-start gap-2.5 rounded-[2px] border p-2.5', border)}
      // A failure a screen reader never announces is a failure the user does not
      // know about. Warnings are polite; errors interrupt.
      role={tone === 'crit' ? 'alert' : tone === 'warn' ? 'status' : undefined}
      initial={{ opacity: 0, y: -4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: DUR.base, ease: EASE.outQuint }}
    >
      <div className="min-w-0 flex-1">
        {title ? <p className="display text-text-hi mb-0.5 text-[0.8125rem]">{title}</p> : null}
        <div className="text-text-mid text-[0.8125rem] leading-relaxed">{children}</div>
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </motion.div>
  );
}

// ─── Layout helpers ─────────────────────────────────────────────────────────

/** Scrollable region inside a panel. */
export function Scroller({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('min-h-0 flex-1 overflow-y-auto overscroll-contain', className)}>{children}</div>;
}

/** Label/value pair, mono value, right-aligned. The unit of every detail panel. */
export function DataRow({
  label,
  value,
  tone,
  title,
}: {
  label: string;
  value: ReactNode;
  tone?: 'default' | 'ai' | 'human' | 'warn' | 'crit' | 'ok';
  title?: string;
}) {
  const color = {
    default: 'text-text-hi',
    ai: 'text-ai',
    human: 'text-human',
    warn: 'text-warn',
    crit: 'text-crit',
    ok: 'text-ok',
  }[tone ?? 'default'];

  return (
    <div className="flex items-baseline justify-between gap-3 py-1" title={title}>
      <span className="text-text-lo shrink-0 text-[0.75rem]">{label}</span>
      <span className={cn('numeric truncate text-right text-[0.8125rem]', color)}>{value}</span>
    </div>
  );
}

/** Wide content that must scroll inside itself rather than the page. */
export function HScroll({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('max-w-full overflow-x-auto', className)}>{children}</div>;
}
