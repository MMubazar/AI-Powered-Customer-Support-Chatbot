'use client';

import { useState } from 'react';
import { AnimatePresence } from 'framer-motion';
import Link from 'next/link';
import { api } from '@/lib/api';
import { useDebounced, useQuery } from '@/lib/useQuery';
import { useSocketEvent } from '@/lib/socket';
import { useAuth } from '@/lib/auth';
import { cn, count, durationShort, relativeTime, titleCase } from '@/lib/format';
import type { Agent, Department, Paged, Role } from '@/lib/types';
import { Page } from '@/components/Shell';
import { useToast } from '@/components/Toast';
import { Meter } from '@/components/charts';
import {
  Avatar,
  Badge,
  Button,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Notice,
  Panel,
  PanelHeader,
  PresenceDot,
  Scroller,
  SearchInput,
  Segmented,
  Select,
  Skeleton,
  Toggle,
  ModalLayer,
} from '@/components/ui';
import { IconPlus } from '@/components/icons';

/*
  The team.

  Load is the primary reading, not headcount: routing sends a handed-off
  conversation to the least loaded available agent, so an agent at capacity or set
  to unavailable changes where work goes. Each row shows availability, current
  load against their limit, and the performance figures that matter — first reply,
  handling time, satisfaction.

  Roles are a ladder and the UI enforces it: nobody can grant a role at or above
  their own, and the last owner cannot be demoted or deactivated.
*/

const ROLE_HINT: Record<Role, string> = {
  agent: 'Handles conversations, reads the knowledge base, files tickets',
  supervisor: 'The above, plus reassigning work and team analytics',
  admin: 'The above, plus staff accounts, departments, prompts and model settings',
  owner: 'Everything, including billing and deleting the workspace',
};

export default function AgentsPage() {
  const toast = useToast();
  const { user, can } = useAuth();

  const [search, setSearch] = useState('');
  const query = useDebounced(search, 300);
  const [scope, setScope] = useState<'all' | 'available' | 'inactive'>('all');
  const [creating, setCreating] = useState(false);

  const list = useQuery<Paged<Agent>>(
    (signal) =>
      api.get(
        '/api/agents',
        {
          q: query,
          limit: 100,
          available: scope === 'available' ? true : undefined,
          includeInactive: scope === 'inactive' ? true : undefined,
        },
        signal,
      ),
    [query, scope],
  );

  const departments = useQuery<{ departments: Department[] }>(
    (signal) => api.get('/api/departments', { includeInactive: true }, signal),
    [],
  );

  useSocketEvent<{ userId: string; presence: Agent['presence'] }>('presence', (payload) => {
    list.setData((prev) =>
      prev
        ? { ...prev, items: prev.items.map((a) => (a.id === payload.userId ? { ...a, presence: payload.presence } : a)) }
        : prev,
    );
  });

  const shown = scope === 'inactive' ? (list.data?.items ?? []).filter((a) => !a.isActive) : (list.data?.items ?? []);

  return (
    <Page
      title="Team"
      description="Who is available, what they are carrying, and how the work is going."
      actions={
        can('admin') ? (
          <Button variant="primary" icon={<IconPlus size={12} />} onClick={() => setCreating(true)}>
            Add someone
          </Button>
        ) : null
      }
      scroll={false}
    >
      <div className="bg-line grid h-full min-h-0 gap-px lg:grid-cols-[1fr_18rem]">
        <Panel className="min-h-0">
          <PanelHeader>
            <SearchInput value={search} onChange={setSearch} placeholder="Name, email or title" />
          </PanelHeader>
          <div className="border-line border-b px-2.5 py-2">
            <Segmented
              options={[
                { value: 'all', label: 'Everyone' },
                { value: 'available', label: 'Available now', tone: 'ai' },
                { value: 'inactive', label: 'Deactivated' },
              ]}
              value={scope}
              onChange={(v) => setScope(v as typeof scope)}
            />
          </div>

          {list.loading ? (
            <div className="flex flex-col gap-px p-3">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-14 w-full" />
              ))}
            </div>
          ) : list.error ? (
            <ErrorState message={list.error} onRetry={() => void list.refetch()} />
          ) : !shown.length ? (
            <EmptyState
              title={scope === 'available' ? 'Nobody is available' : 'No accounts'}
              detail={
                scope === 'available'
                  ? 'Handed-off conversations will wait unclaimed until someone comes online. The assistant keeps answering what it can.'
                  : undefined
              }
            />
          ) : (
            <Scroller>
              <ul className="flex flex-col">
                {shown.map((agent) => (
                  <AgentRow
                    key={agent.id}
                    agent={agent}
                    isSelf={agent.id === user?.id}
                    canManage={can('admin')}
                    departments={departments.data?.departments ?? []}
                    onChanged={() => void list.refetch()}
                  />
                ))}
              </ul>
            </Scroller>
          )}
        </Panel>

        <Panel className="min-h-0">
          <PanelHeader title="How routing works" />
          <Scroller className="flex flex-col gap-4 p-3.5">
            <p className="text-text-lo text-[0.8125rem] leading-relaxed">
              When the assistant hands a conversation over, it goes to the agent with the fewest active chats who is
              online, accepting chats, and under their limit. Department is preferred; if nobody in it is free, it falls
              back to anyone available rather than leaving a customer waiting.
            </p>

            <div className="border-line border-t pt-3">
              <p className="eyebrow mb-2">Departments</p>
              {departments.data?.departments.length ? (
                <ul className="flex flex-col gap-2">
                  {departments.data.departments.map((department) => (
                    <li key={department.id}>
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="flex items-center gap-1.5">
                          <span
                            className="inline-block size-1.5 rounded-[1px]"
                            style={{ background: department.color }}
                            aria-hidden
                          />
                          <span className="text-text-mid text-[0.8125rem]">{department.name}</span>
                          {department.isDefault ? <Badge>default</Badge> : null}
                        </span>
                        <span className="numeric text-text-dim shrink-0 text-[0.6875rem]">
                          {department.agentsOnline ?? 0}/{department.agents ?? 0} on
                        </span>
                      </div>
                      <div className="mt-1">
                        <Meter
                          value={department.queueDepth ?? 0}
                          max={Math.max(1, (department.agents ?? 1) * 5)}
                          tone="human"
                        />
                      </div>
                      <p className="mono-label text-text-dim mt-0.5">
                        {count(department.queueDepth ?? 0)} in the queue
                        {department.hasPromptOverride ? ' · custom prompt' : ''}
                      </p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-text-dim text-[0.75rem]">No departments configured.</p>
              )}
              {can('admin') ? (
                <Link href="/admin/departments">
                  <Button variant="ghost" className="mt-3 w-full">
                    Manage departments
                  </Button>
                </Link>
              ) : null}
            </div>

            <div className="border-line border-t pt-3">
              <p className="eyebrow mb-2">Roles</p>
              <dl className="flex flex-col gap-2">
                {(['agent', 'supervisor', 'admin', 'owner'] as Role[]).map((role) => (
                  <div key={role}>
                    <dt className="text-text-mid text-[0.8125rem]">{titleCase(role)}</dt>
                    <dd className="text-text-dim text-[0.6875rem] leading-snug">{ROLE_HINT[role]}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </Scroller>
        </Panel>
      </div>

      <AnimatePresence>
        {creating ? (
          <NewAgentDialog
            onClose={() => setCreating(false)}
            onCreated={() => {
              setCreating(false);
              void list.refetch();
            }}
            departments={departments.data?.departments ?? []}
          />
        ) : null}
      </AnimatePresence>
    </Page>
  );
}

// ─── Row ────────────────────────────────────────────────────────────────────

function AgentRow({
  agent,
  isSelf,
  canManage,
  departments,
  onChanged,
}: {
  agent: Agent;
  isSelf: boolean;
  canManage: boolean;
  departments: Department[];
  onChanged: () => void;
}) {
  const toast = useToast();
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  async function patch(body: Record<string, unknown>, success: string) {
    setBusy(true);
    try {
      await api.patch(`/api/agents/${agent.id}`, body);
      onChanged();
      toast.success(success);
    } catch (err) {
      toast.error('That did not work', err instanceof Error ? err.message : undefined);
    } finally {
      setBusy(false);
    }
  }

  const editable = canManage || isSelf;

  return (
    <li className={cn('border-line border-b', !agent.isActive && 'opacity-55')}>
      <div className="hover:bg-ink-200 flex items-center gap-3 px-3.5 py-2.5 transition-colors">
        <Avatar name={agent.name} color={agent.avatarColor} presence={agent.presence} size={28} />

        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <span className="text-text-hi truncate text-[0.8125rem]">{agent.name}</span>
            {isSelf ? <Badge tone="ai">you</Badge> : null}
            <Badge tone={agent.role === 'owner' || agent.role === 'admin' ? 'human' : 'default'}>{agent.role}</Badge>
            {!agent.isActive ? <Badge tone="crit">deactivated</Badge> : null}
            {agent.isActive && !agent.acceptingChats ? <Badge tone="warn">not taking chats</Badge> : null}
          </span>
          <span className="text-text-dim block truncate text-[0.6875rem]">
            {agent.title || titleCase(agent.role)} · {agent.email}
          </span>
        </span>

        <span className="hidden w-28 shrink-0 sm:block">
          <Meter
            value={agent.activeChatCount}
            max={agent.maxConcurrentChats}
            label="load"
            format={(v) => String(v)}
            tone="human"
          />
        </span>

        <Stat label="resolved" value={count(agent.stats?.resolved ?? 0)} />
        <Stat label="first reply" value={durationShort(agent.stats?.avgFirstResponseMs ?? 0)} />
        <Stat
          label="csat"
          value={agent.stats?.csat !== null && agent.stats?.csat !== undefined ? agent.stats.csat.toFixed(1) : '—'}
        />

        <span className="numeric text-text-dim hidden w-16 shrink-0 text-right text-[0.625rem] xl:block">
          {agent.presence === 'online' ? 'online' : relativeTime(agent.lastSeenAt)}
        </span>

        {editable ? (
          <Button variant="quiet" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
            {open ? 'Close' : 'Edit'}
          </Button>
        ) : null}
      </div>

      {open && editable ? (
        <div className="bg-ink-050 border-line border-t px-3.5 py-3">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="flex flex-col gap-2">
              <Toggle
                label="Accepting new chats"
                hint="Turn this off to keep existing conversations but stop new ones routing here."
                checked={agent.acceptingChats}
                disabled={busy || !agent.isActive}
                onChange={(checked) => void patch({ acceptingChats: checked }, checked ? 'Now accepting chats' : 'No longer accepting chats')}
              />

              <label className="flex items-center justify-between gap-3 py-2">
                <span className="min-w-0">
                  <span className="text-text-hi block text-[0.8125rem]">Concurrent chat limit</span>
                  <span className="text-text-dim block text-[0.6875rem] leading-snug">
                    Routing skips this person once they hit it.
                  </span>
                </span>
                <Input
                  type="number"
                  min={1}
                  max={30}
                  defaultValue={agent.maxConcurrentChats}
                  disabled={busy}
                  onBlur={(e) => {
                    const value = Number(e.target.value);
                    if (value !== agent.maxConcurrentChats) void patch({ maxConcurrentChats: value }, 'Limit updated');
                  }}
                  className="w-16 shrink-0 text-right"
                />
              </label>
            </div>

            {canManage ? (
              <div className="flex flex-col gap-2.5">
                <Field label="Role" hint={ROLE_HINT[agent.role]}>
                  <Select
                    value={agent.role}
                    disabled={busy || (agent.role === 'owner' && !isSelf)}
                    onChange={(e) => void patch({ role: e.target.value }, `Now a ${e.target.value}`)}
                  >
                    {(['agent', 'supervisor', 'admin', 'owner'] as Role[])
                      // You cannot grant a role at or above your own.
                      .filter((role) => rank(role) < rank(user?.role ?? 'agent') || role === agent.role)
                      .map((role) => (
                        <option key={role} value={role}>
                          {titleCase(role)}
                        </option>
                      ))}
                  </Select>
                </Field>

                <Field label="Departments" hint="Handed-off conversations prefer someone in the matching department.">
                  <div className="flex flex-wrap gap-1">
                    {departments.map((department) => {
                      const inIt = agent.departments.includes(department.id);
                      return (
                        <button
                          key={department.id}
                          disabled={busy}
                          onClick={() =>
                            void patch(
                              {
                                departments: inIt
                                  ? agent.departments.filter((d) => d !== department.id)
                                  : [...agent.departments, department.id],
                              },
                              inIt ? `Removed from ${department.name}` : `Added to ${department.name}`,
                            )
                          }
                          className={cn(
                            'mono-label rounded-[2px] border px-1.5 py-[2px] transition-colors',
                            inIt ? 'border-human/40 text-human bg-human/10' : 'border-line text-text-dim hover:text-text-mid',
                          )}
                        >
                          {department.name}
                        </button>
                      );
                    })}
                  </div>
                </Field>

                {!isSelf ? (
                  <div className="mt-1 flex gap-2">
                    <Button
                      variant={agent.isActive ? 'danger' : 'ghost'}
                      loading={busy}
                      onClick={async () => {
                        if (agent.isActive) {
                          if (
                            !window.confirm(
                              `Deactivate ${agent.name}? They are signed out immediately and their open conversations return to the queue.`,
                            )
                          )
                            return;
                          try {
                            const result = await api.del<{ conversationsReleased: number }>(`/api/agents/${agent.id}`);
                            onChanged();
                            toast.success(
                              `${agent.name} deactivated`,
                              result.conversationsReleased
                                ? `${result.conversationsReleased} conversations returned to the queue.`
                                : undefined,
                            );
                          } catch (err) {
                            toast.error('Could not deactivate', err instanceof Error ? err.message : undefined);
                          }
                        } else {
                          void patch({ isActive: true }, `${agent.name} restored`);
                        }
                      }}
                    >
                      {agent.isActive ? 'Deactivate account' : 'Restore account'}
                    </Button>
                    <ResetPasswordButton agent={agent} />
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </li>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <span className="hidden w-16 shrink-0 flex-col items-end lg:flex">
      <span className="numeric text-text-mid text-[0.8125rem]">{value}</span>
      <span className="mono-label text-text-dim text-[0.5625rem]">{label}</span>
    </span>
  );
}

function ResetPasswordButton({ agent }: { agent: Agent }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  return (
    <Button
      variant="ghost"
      loading={busy}
      onClick={async () => {
        const password = window.prompt(
          `Set a new password for ${agent.name}. At least 10 characters. They are signed out of every session and should change it.`,
        );
        if (!password) return;
        setBusy(true);
        try {
          await api.put(`/api/agents/${agent.id}/password`, { password });
          toast.success('Password reset', 'Every session for this account has been ended.');
        } catch (err) {
          toast.error('Could not reset it', err instanceof Error ? err.message : undefined);
        } finally {
          setBusy(false);
        }
      }}
    >
      Reset password
    </Button>
  );
}

// ─── New account ────────────────────────────────────────────────────────────

function NewAgentDialog({
  onClose,
  onCreated,
  departments,
}: {
  onClose: () => void;
  onCreated: () => void;
  departments: Department[];
}) {
  const toast = useToast();
  const { user } = useAuth();
  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    role: 'agent' as Role,
    title: '',
    departments: [] as string[],
    maxConcurrentChats: 5,
  });
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setFields({});
    try {
      await api.post('/api/agents', form);
      toast.success(`${form.name} added`, 'Share the password with them directly — there is no invite email in this build.');
      onCreated();
    } catch (err) {
      const apiErr = err as { fields?: Record<string, string>; message?: string };
      setFields(apiErr.fields ?? {});
      toast.error('Could not create the account', apiErr.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <ModalLayer onClose={onClose}>
      <form
        onSubmit={submit}
        className="bg-ink-100 border-line w-full max-w-md border"
        role="dialog"
        aria-modal="true"
        aria-label="Add a staff member"
      >
        <PanelHeader title="Add someone" />
        <div className="flex flex-col gap-3.5 p-4">
          <Notice>
            There is no invite email in this build. Set a password here and hand it over; they change it on first sign-in.
          </Notice>

          <Field label="Full name" error={fields.name}>
            <Input required autoFocus value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </Field>

          <Field label="Work email" error={fields.email}>
            <Input
              type="email"
              required
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder="name@company.com"
            />
          </Field>

          <Field label="Temporary password" hint="At least 10 characters." error={fields.password}>
            <Input
              type="text"
              required
              minLength={10}
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
            />
          </Field>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Role" hint={ROLE_HINT[form.role]}>
              <Select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })}>
                {(['agent', 'supervisor', 'admin'] as Role[])
                  .filter((role) => rank(role) < rank(user?.role ?? 'agent'))
                  .map((role) => (
                    <option key={role} value={role}>
                      {titleCase(role)}
                    </option>
                  ))}
              </Select>
            </Field>
            <Field label="Job title">
              <Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Support Specialist" />
            </Field>
          </div>

          <Field label="Departments">
            <div className="flex flex-wrap gap-1">
              {departments.map((department) => {
                const inIt = form.departments.includes(department.id);
                return (
                  <button
                    key={department.id}
                    type="button"
                    onClick={() =>
                      setForm({
                        ...form,
                        departments: inIt
                          ? form.departments.filter((d) => d !== department.id)
                          : [...form.departments, department.id],
                      })
                    }
                    className={cn(
                      'mono-label rounded-[2px] border px-1.5 py-[2px] transition-colors',
                      inIt ? 'border-human/40 text-human bg-human/10' : 'border-line text-text-dim hover:text-text-mid',
                    )}
                  >
                    {department.name}
                  </button>
                );
              })}
            </div>
          </Field>
        </div>

        <div className="border-line flex justify-end gap-2 border-t p-3">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" loading={busy}>
            Create account
          </Button>
        </div>
      </form>
    </ModalLayer>
  );
}

const RANK: Record<Role, number> = { owner: 4, admin: 3, supervisor: 2, agent: 1 };
const rank = (role: Role) => RANK[role] ?? 0;