'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { ApiError } from '@/lib/api';
import { Button, Field, Input, Notice } from '@/components/ui';

export default function RegisterPage() {
  const { register } = useAuth();
  const router = useRouter();

  const [form, setForm] = useState({ organizationName: '', name: '', email: '', password: '' });
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((prev) => ({ ...prev, [key]: e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setFields({});
    try {
      await register({ ...form, organizationName: form.organizationName.trim(), name: form.name.trim(), email: form.email.trim() });
      router.replace('/dashboard');
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        setFields(err.fields);
      } else {
        setError('Something went wrong. Try again.');
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-sm">
      <p className="eyebrow">Helix</p>
      <h1 className="display text-text-hi mt-3 text-[1.5rem] leading-tight">Create a workspace</h1>
      <p className="text-text-lo mt-1.5 text-[0.8125rem]">
        You become the owner. General, Billing and Technical departments are set up for you so routing works from the
        first conversation.
      </p>

      <form onSubmit={submit} className="mt-7 flex flex-col gap-4" noValidate>
        {error ? (
          <Notice tone="crit" title="Could not create the workspace">
            {error}
          </Notice>
        ) : null}

        <Field label="Company name" error={fields.organizationName} htmlFor="organizationName">
          <Input
            id="organizationName"
            required
            autoFocus
            value={form.organizationName}
            onChange={set('organizationName')}
            aria-invalid={Boolean(fields.organizationName)}
            placeholder="Northwind Supply"
          />
        </Field>

        <Field label="Your name" error={fields.name} htmlFor="name">
          <Input
            id="name"
            required
            autoComplete="name"
            value={form.name}
            onChange={set('name')}
            aria-invalid={Boolean(fields.name)}
          />
        </Field>

        <Field label="Work email" error={fields.email} htmlFor="email">
          <Input
            id="email"
            type="email"
            required
            autoComplete="username"
            value={form.email}
            onChange={set('email')}
            aria-invalid={Boolean(fields.email)}
            placeholder="you@company.com"
          />
        </Field>

        <Field
          label="Password"
          hint="At least 10 characters. Length matters more than symbols."
          error={fields.password}
          htmlFor="password"
        >
          <Input
            id="password"
            type="password"
            required
            minLength={10}
            autoComplete="new-password"
            value={form.password}
            onChange={set('password')}
            aria-invalid={Boolean(fields.password)}
          />
        </Field>

        <Button type="submit" variant="primary" size="md" loading={busy} className="mt-1 w-full">
          Create workspace
        </Button>
      </form>

      <p className="text-text-lo mt-5 text-[0.8125rem]">
        Already have an account?{' '}
        <Link href="/login" className="text-ai underline underline-offset-2">
          Sign in
        </Link>
      </p>

      <p className="text-text-dim mt-8 text-[0.75rem] leading-relaxed">
        A new workspace has an empty knowledge base, so the assistant will hand every conversation to a person until you
        publish something for it to answer from. That is deliberate — it will not invent an answer to look useful.
      </p>
    </div>
  );
}
