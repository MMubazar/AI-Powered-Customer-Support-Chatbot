'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import { gsap, useGSAP } from '@/lib/gsap';
import { DUR, EASE, GSAP_EASE, RISE, STAGGER } from '@/lib/motion';
import { useReducedMotion } from '@/components/motion';
import { useAuth } from '@/lib/auth';
import { ApiError } from '@/lib/api';
import { Button, Field, Input, Notice } from '@/components/ui';

/** Demo accounts from the seed script, offered as one-click fills. */
const DEMO = [
  { role: 'Owner', email: 'amara@northwind.test', note: 'Everything, including billing' },
  { role: 'Admin', email: 'dev@northwind.test', note: 'Model settings and prompts' },
  { role: 'Supervisor', email: 'marta@northwind.test', note: 'Reassign work, team analytics' },
  { role: 'Agent', email: 'tobias@northwind.test', note: 'Handle conversations' },
];
const DEMO_PASSWORD = 'helix-demo-2026';

export default function LoginPage() {
  const { signIn, signedIn, loading } = useAuth();
  const router = useRouter();

  const ref = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [workspace, setWorkspace] = useState('');
  const [showWorkspace, setShowWorkspace] = useState(false);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!loading && signedIn) router.replace('/dashboard');
  }, [loading, signedIn, router]);

  /*
    The form arrives in reading order, and quickly — the whole sequence is under
    half a second and the email field is focusable from the first frame, because
    the one thing a sign-in page must never do is make someone wait to type.

    The seeded-accounts block is the last thing in, since it is the least likely
    thing anyone came here for.
  */
  useGSAP(
    () => {
      const el = ref.current;
      if (!el || reduced) return;
      const steps = gsap.utils.toArray<HTMLElement>('[data-step]', el);
      if (!steps.length) return;

      const tween = gsap.from(steps, {
        opacity: 0,
        y: RISE,
        duration: DUR.slow,
        stagger: STAGGER.tile,
        ease: GSAP_EASE.outQuint,
        clearProps: 'opacity,transform',
      });

      return () => tween.kill();
    },
    { scope: ref, dependencies: [reduced] },
  );

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setFields({});
    try {
      await signIn(email.trim(), password, workspace.trim() || undefined);
      router.replace('/dashboard');
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        setFields(err.fields);
        // More than one workspace can share an email, so offer the narrowing
        // input only once it is actually relevant.
        if (err.code === 'unauthorized') setShowWorkspace(true);
      } else {
        setError('Something went wrong. Try again.');
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div ref={ref} className="mx-auto w-full max-w-sm">
      <p data-step className="eyebrow">
        Helix
      </p>
      <h1 data-step className="display text-text-hi mt-3 text-[1.5rem] leading-tight">
        Sign in to the console
      </h1>
      <p data-step className="text-text-lo mt-1.5 text-[0.8125rem]">
        Your queue, the knowledge base and the model settings.
      </p>

      {/* The form arrives as one block rather than field by field. Staggering the
          inputs individually would be a second, competing sequence, and it would
          mean the password field is still moving while someone is already typing
          their email into the one above it. */}
      <form data-step onSubmit={submit} className="mt-7 flex flex-col gap-4" noValidate>
        {/* The failure animates in on its own height so the fields below are
            pushed down visibly. A message that appears in a gap that was already
            there is a message people miss. */}
        <AnimatePresence initial={false}>
          {error ? (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: DUR.base, ease: EASE.outQuint }}
              className="overflow-hidden"
            >
              <Notice tone="crit" title="Could not sign you in">
                {error}
              </Notice>
            </motion.div>
          ) : null}
        </AnimatePresence>

        <Field label="Work email" error={fields.email} htmlFor="email">
          <Input
            id="email"
            type="email"
            autoComplete="username"
            autoFocus
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-invalid={Boolean(fields.email)}
            placeholder="you@company.com"
          />
        </Field>

        <Field label="Password" error={fields.password} htmlFor="password">
          <Input
            id="password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            aria-invalid={Boolean(fields.password)}
          />
        </Field>

        {/* This field only appears after a failed attempt, so it opens rather than
            popping — the button below it moving down is the cue that a new thing
            was added above it. */}
        <AnimatePresence initial={false}>
          {showWorkspace ? (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: DUR.base, ease: EASE.outQuint }}
              className="overflow-hidden"
            >
              <Field
                label="Workspace"
                hint="Only needed if your email belongs to more than one workspace."
                htmlFor="workspace"
              >
                <Input
                  id="workspace"
                  value={workspace}
                  onChange={(e) => setWorkspace(e.target.value)}
                  placeholder="northwind"
                />
              </Field>
            </motion.div>
          ) : null}
        </AnimatePresence>

        <Button type="submit" variant="primary" size="md" loading={busy} className="mt-1 w-full">
          Sign in
        </Button>
      </form>

      <p data-step className="text-text-lo mt-5 text-[0.8125rem]">
        No workspace yet?{' '}
        <Link href="/register" className="text-ai underline underline-offset-2">
          Create one
        </Link>
      </p>

      <div data-step className="border-line mt-8 border-t pt-5">
        <p className="eyebrow">Seeded accounts</p>
        <p className="text-text-dim mt-1.5 text-[0.75rem] leading-relaxed">
          Run <code className="text-ai font-mono">npm run seed</code> first. Every account uses the password{' '}
          <code className="text-ai font-mono">{DEMO_PASSWORD}</code>.
        </p>
        <ul className="mt-3 flex flex-col gap-px">
          {DEMO.map((account) => (
            <li key={account.email}>
              <button
                type="button"
                onClick={() => {
                  setEmail(account.email);
                  setPassword(DEMO_PASSWORD);
                  setError('');
                }}
                className="hover:bg-ink-200 group flex w-full items-baseline justify-between gap-3 rounded-[2px] px-2 py-1.5 text-left transition-[background-color,transform] duration-[110ms] active:scale-[0.99]"
              >
                <span className="min-w-0">
                  <span className="display text-text-mid group-hover:text-text-hi block text-[0.8125rem]">
                    {account.role}
                  </span>
                  <span className="text-text-dim block text-[0.6875rem]">{account.note}</span>
                </span>
                <span className="mono-label text-text-dim group-hover:text-ai shrink-0">use</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
