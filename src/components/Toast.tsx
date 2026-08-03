'use client';

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { cn } from '@/lib/format';
import { DUR, EASE, SPRING } from '@/lib/motion';
import { StatusDot } from './ui';

/*
  Toasts.

  Confirmation lives inline wherever it can — a saved form shows its saved state,
  a sent message appears in the thread. Toasts are only for things that happened
  away from where the user is looking: an escalation landing in the queue, a
  background job finishing, a write that failed.

  Errors do not auto-dismiss. If something went wrong the user has to be able to
  read it, and a message that vanishes mid-sentence is worse than no message.
*/

type ToastTone = 'info' | 'success' | 'warn' | 'error';

interface Toast {
  id: number;
  tone: ToastTone;
  title: string;
  detail?: string;
  action?: { label: string; onClick: () => void };
}

interface ToastValue {
  show(toast: Omit<Toast, 'id'>): void;
  info(title: string, detail?: string): void;
  success(title: string, detail?: string): void;
  warn(title: string, detail?: string): void;
  error(title: string, detail?: string): void;
  dismiss(id: number): void;
}

const ToastContext = createContext<ToastValue | null>(null);

let nextId = 1;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const dismiss = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const show = useCallback(
    (toast: Omit<Toast, 'id'>) => {
      const id = nextId++;
      // Four is the point at which a stack stops being readable.
      setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);
      if (toast.tone !== 'error') {
        setTimeout(() => dismiss(id), toast.tone === 'warn' ? 7000 : 4200);
      }
    },
    [dismiss],
  );

  const value = useMemo<ToastValue>(
    () => ({
      show,
      dismiss,
      info: (title, detail) => show({ tone: 'info', title, detail }),
      success: (title, detail) => show({ tone: 'success', title, detail }),
      warn: (title, detail) => show({ tone: 'warn', title, detail }),
      error: (title, detail) => show({ tone: 'error', title, detail }),
    }),
    [show, dismiss],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        className="pointer-events-none fixed right-3 bottom-3 z-50 flex w-[min(24rem,calc(100vw-1.5rem))] flex-col gap-1.5"
        role="region"
        aria-live="polite"
        aria-label="Notifications"
      >
        {/* `initial={false}` so a toast raised by a page that is itself still
            arriving does not animate in twice, and the stack is not animated on
            first mount when there is nothing in it. */}
        <AnimatePresence initial={false}>
          {toasts.map((toast) => (
            <ToastCard key={toast.id} toast={toast} onDismiss={() => dismiss(toast.id)} />
          ))}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

function ToastCard({ toast, onDismiss }: { toast: Toast; onDismiss: () => void }) {
  const tone = { info: 'ai', success: 'ok', warn: 'warn', error: 'crit' } as const;
  const border = {
    info: 'border-line',
    success: 'border-ok/35',
    warn: 'border-warn/40',
    error: 'border-crit/45',
  }[toast.tone];

  return (
    // Enters from the right edge it is anchored to, so it reads as arriving from
    // outside the interface rather than materialising over it. `layout` makes the
    // rest of the stack slide up when one is dismissed from the middle — without
    // it the remaining cards jump, and a jump in a corner of the screen is exactly
    // the kind of motion that pulls an operator's eye off their work.
    <motion.div
      layout
      className={cn('bg-ink-150 pointer-events-auto flex items-start gap-2.5 rounded-[2px] border p-2.5', border)}
      role={toast.tone === 'error' ? 'alert' : undefined}
      initial={{ opacity: 0, x: 18, scale: 0.97 }}
      animate={{ opacity: 1, x: 0, scale: 1 }}
      // Dismissal is quicker than arrival. A toast that lingers on its way out
      // feels like the interface arguing with the click that closed it.
      exit={{ opacity: 0, x: 12, scale: 0.98, transition: { duration: DUR.fast, ease: EASE.outCubic } }}
      transition={SPRING.glide}
    >
      <StatusDot tone={tone[toast.tone]} className="mt-[5px]" />
      <div className="min-w-0 flex-1">
        <p className="display text-text-hi text-[0.8125rem] leading-snug">{toast.title}</p>
        {toast.detail ? <p className="text-text-lo mt-0.5 text-[0.75rem] leading-snug">{toast.detail}</p> : null}
        {toast.action ? (
          <button
            onClick={() => {
              toast.action?.onClick();
              onDismiss();
            }}
            className="display text-ai mt-1.5 text-[0.75rem] underline underline-offset-2"
          >
            {toast.action.label}
          </button>
        ) : null}
      </div>
      <button
        onClick={onDismiss}
        aria-label="Dismiss"
        className="text-text-dim hover:text-text-hi -mt-0.5 -mr-0.5 shrink-0 p-1 text-[0.875rem] leading-none transition-colors"
      >
        ×
      </button>
    </motion.div>
  );
}

export function useToast(): ToastValue {
  const value = useContext(ToastContext);
  if (!value) throw new Error('useToast must be used inside ToastProvider');
  return value;
}
