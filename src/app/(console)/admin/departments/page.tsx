'use client';

import { useState } from 'react';
import { api } from '@/lib/api';
import { useQuery } from '@/lib/useQuery';
import { useAuth } from '@/lib/auth';
import { cn, count, titleCase } from '@/lib/format';
import type { Department } from '@/lib/types';
import { useToast } from '@/components/Toast';
import { Meter } from '@/components/charts';
import {
  Badge,
  Button,
  EmptyState,
  Field,
  Input,
  Notice,
  Panel,
  PanelHeader,
  Scroller,
  Skeleton,
  Textarea,
  Toggle,
} from '@/components/ui';
import { IconPlus } from '@/components/icons';

/*
  Departments.

  Two things a department does. It routes: a conversation in one of its categories
  prefers an agent who belongs to it. And it can override the reply prompt, which
  is the mechanism for giving billing a different voice from engineering without
  running two workspaces.

  Exactly one department is the default, and it cannot be deleted or deactivated —
  unrouted conversations have to land somewhere known.
*/

const BLANK = {
  id: '',
  name: '',
  key: '',
  description: '',
  categories: [] as string[],
  systemPromptOverride: '',
  color: '#7AA2F7',
  isDefault: false,
  isActive: true,
  sla: { firstResponseMinutes: 0, resolutionMinutes: 0 },
};

type Draft = typeof BLANK;

export default function DepartmentsPage() {
  const toast = useToast();
  const { organization } = useAuth();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);

  const list = useQuery<{ departments: Department[] }>(
    (signal) => api.get('/api/departments', { includeInactive: true }, signal),
    [],
  );

  async function save() {
    if (!draft) return;
    setSaving(true);
    try {
      const body = {
        name: draft.name,
        key: draft.key || undefined,
        description: draft.description,
        categories: draft.categories,
        systemPromptOverride: draft.systemPromptOverride,
        color: draft.color,
        isDefault: draft.isDefault,
        isActive: draft.isActive,
        sla: draft.sla,
      };
      if (draft.id) await api.patch(`/api/departments/${draft.id}`, body);
      else await api.post('/api/departments', body);
      setDraft(null);
      void list.refetch();
      toast.success(draft.id ? 'Department saved' : 'Department created');
    } catch (err) {
      toast.error('Could not save', err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  }

  const orgSla = organization?.sla;

  return (
    <div className="cluster border-line border-b lg:grid-cols-[1fr_20rem]">
      <Panel>
        <PanelHeader
          title="Departments"
          actions={
            <Button variant="primary" icon={<IconPlus size={12} />} onClick={() => setDraft({ ...BLANK })}>
              New department
            </Button>
          }
        />

        {list.loading ? (
          <div className="flex flex-col gap-px p-3">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-16 w-full" />
            ))}
          </div>
        ) : !list.data?.departments.length ? (
          <EmptyState title="No departments" detail="A workspace needs at least a default department to route into." />
        ) : (
          <Scroller>
            <ul className="flex flex-col">
              {list.data.departments.map((department) => (
                <li
                  key={department.id}
                  className={cn(
                    'border-line hover:bg-ink-200/60 border-b px-3.5 py-3 transition-colors',
                    !department.isActive && 'opacity-55',
                  )}
                >
                  <div className="flex flex-wrap items-start gap-3">
                    <span
                      className="mt-1.5 block h-6 w-[3px] shrink-0"
                      style={{ background: department.color }}
                      aria-hidden
                    />

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline gap-2">
                        <span className="display text-text-hi text-[0.875rem]">{department.name}</span>
                        <span className="numeric text-text-dim text-[0.6875rem]">{department.key}</span>
                        {department.isDefault ? <Badge tone="human">default</Badge> : null}
                        {!department.isActive ? <Badge tone="crit">inactive</Badge> : null}
                        {department.hasPromptOverride ? <Badge tone="ai">custom prompt</Badge> : null}
                      </div>

                      {department.description ? (
                        <p className="text-text-lo mt-0.5 text-[0.75rem]">{department.description}</p>
                      ) : null}

                      <div className="mt-1.5 flex flex-wrap items-center gap-1">
                        {department.categories.length ? (
                          department.categories.map((category) => <Badge key={category}>{titleCase(category)}</Badge>)
                        ) : (
                          <span className="mono-label text-text-dim">no categories routed here</span>
                        )}
                      </div>

                      <div className="mono-label text-text-dim mt-1.5 flex flex-wrap items-center gap-x-3">
                        <span>
                          {department.agentsOnline ?? 0} of {department.agents ?? 0} agents online
                        </span>
                        <span>{count(department.queueDepth ?? 0)} in the queue</span>
                        <span>
                          first reply{' '}
                          {department.sla.firstResponseMinutes || orgSla?.firstResponseMinutes || 5}m
                          {department.sla.firstResponseMinutes ? '' : ' (inherited)'}
                        </span>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <span className="hidden w-24 sm:block">
                        <Meter
                          value={department.queueDepth ?? 0}
                          max={Math.max(1, (department.agents ?? 1) * 5)}
                          tone="human"
                        />
                      </span>
                      <Button
                        variant="ghost"
                        onClick={() =>
                          setDraft({
                            id: department.id,
                            name: department.name,
                            key: department.key,
                            description: department.description,
                            categories: department.categories,
                            systemPromptOverride: department.systemPromptOverride,
                            color: department.color,
                            isDefault: department.isDefault,
                            isActive: department.isActive,
                            sla: department.sla,
                          })
                        }
                      >
                        Edit
                      </Button>
                      {!department.isDefault ? (
                        <Button
                          variant="danger"
                          onClick={async () => {
                            if (
                              !window.confirm(
                                `Delete ${department.name}? Its open conversations move to the default department.`,
                              )
                            )
                              return;
                            try {
                              const result = await api.del<{ conversationsMoved: number }>(
                                `/api/departments/${department.id}`,
                              );
                              void list.refetch();
                              toast.success(
                                'Department deleted',
                                result.conversationsMoved
                                  ? `${result.conversationsMoved} conversations moved to the default.`
                                  : undefined,
                              );
                            } catch (err) {
                              toast.error('Could not delete it', err instanceof Error ? err.message : undefined);
                            }
                          }}
                        >
                          Delete
                        </Button>
                      ) : null}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </Scroller>
        )}
      </Panel>

      <Panel>
        {draft ? (
          <>
            <PanelHeader
              title={draft.id ? 'Edit department' : 'New department'}
              actions={
                <Button variant="quiet" onClick={() => setDraft(null)}>
                  Cancel
                </Button>
              }
            />
            <Scroller className="flex flex-col gap-3.5 p-3.5">
              <Field label="Name">
                <Input
                  autoFocus
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  placeholder="Billing"
                />
              </Field>

              {!draft.id ? (
                <Field label="Key" hint="Lowercase, used in the API. Generated from the name if left blank.">
                  <Input
                    value={draft.key}
                    onChange={(e) => setDraft({ ...draft, key: e.target.value })}
                    placeholder="billing"
                  />
                </Field>
              ) : null}

              <Field label="Description">
                <Input
                  value={draft.description}
                  onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                  placeholder="Invoices, payments, refunds"
                />
              </Field>

              <Field
                label="Categories routed here"
                hint="A conversation classified into any of these prefers an agent in this department."
              >
                <div className="flex flex-wrap gap-1">
                  {(organization?.categories ?? []).map((category) => {
                    const on = draft.categories.includes(category);
                    return (
                      <button
                        key={category}
                        type="button"
                        onClick={() =>
                          setDraft({
                            ...draft,
                            categories: on
                              ? draft.categories.filter((c) => c !== category)
                              : [...draft.categories, category],
                          })
                        }
                        className={cn(
                          'mono-label rounded-[2px] border px-1.5 py-[2px] transition-colors',
                          on ? 'border-ai/40 text-ai bg-ai/10' : 'border-line text-text-dim hover:text-text-mid',
                        )}
                      >
                        {titleCase(category)}
                      </button>
                    );
                  })}
                </div>
              </Field>

              <Field label="Colour" hint="Used on the department badge and its queue meter.">
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={draft.color}
                    onChange={(e) => setDraft({ ...draft, color: e.target.value })}
                    className="h-8 w-12 cursor-pointer p-0.5"
                    aria-label="Department colour"
                  />
                  <Input
                    value={draft.color}
                    onChange={(e) => setDraft({ ...draft, color: e.target.value })}
                    className="w-24"
                  />
                </div>
              </Field>

              <div className="grid grid-cols-2 gap-3">
                <Field label="First reply, minutes" hint="0 inherits the workspace SLA.">
                  <Input
                    type="number"
                    min={0}
                    value={draft.sla.firstResponseMinutes}
                    onChange={(e) =>
                      setDraft({ ...draft, sla: { ...draft.sla, firstResponseMinutes: Number(e.target.value) } })
                    }
                  />
                </Field>
                <Field label="Resolution, minutes" hint="0 inherits.">
                  <Input
                    type="number"
                    min={0}
                    value={draft.sla.resolutionMinutes}
                    onChange={(e) =>
                      setDraft({ ...draft, sla: { ...draft.sla, resolutionMinutes: Number(e.target.value) } })
                    }
                  />
                </Field>
              </div>

              <Field
                label="Prompt override"
                hint="Replaces the workspace operating instructions for conversations routed here. Leave blank to inherit."
              >
                <Textarea
                  rows={5}
                  value={draft.systemPromptOverride}
                  onChange={(e) => setDraft({ ...draft, systemPromptOverride: e.target.value })}
                  className="text-[0.6875rem] leading-relaxed"
                  placeholder="Never quote a refund amount without checking the invoice first."
                />
              </Field>

              <div className="divide-line flex flex-col divide-y">
                <Toggle
                  label="Default department"
                  hint="Where unrouted conversations land. Exactly one department has this."
                  checked={draft.isDefault}
                  onChange={(v) => setDraft({ ...draft, isDefault: v })}
                />
                <Toggle
                  label="Active"
                  hint="Inactive departments stop receiving new conversations."
                  checked={draft.isActive}
                  disabled={draft.isDefault}
                  onChange={(v) => setDraft({ ...draft, isActive: v })}
                />
              </div>

              <Button variant="primary" loading={saving} disabled={draft.name.trim().length < 2} onClick={() => void save()}>
                {draft.id ? 'Save department' : 'Create department'}
              </Button>
            </Scroller>
          </>
        ) : (
          <>
            <PanelHeader title="What departments do" />
            <div className="flex flex-col gap-4 p-3.5">
              <div>
                <p className="eyebrow mb-1.5">Routing</p>
                <p className="text-text-lo text-[0.8125rem] leading-relaxed">
                  When the assistant classifies a conversation, it is routed to the department that claims that category.
                  A handoff then prefers an available agent in that department, falling back to anyone available so a
                  customer is never stuck behind an empty queue.
                </p>
              </div>

              <div className="border-line border-t pt-3">
                <p className="eyebrow mb-1.5">Voice</p>
                <p className="text-text-lo text-[0.8125rem] leading-relaxed">
                  A prompt override lets one department answer differently from the rest — stricter about money, more
                  technical about integrations — without running separate workspaces.
                </p>
              </div>

              <div className="border-line border-t pt-3">
                <p className="eyebrow mb-1.5">SLA</p>
                <p className="text-text-lo text-[0.8125rem] leading-relaxed">
                  A department SLA of 0 inherits the workspace value, currently{' '}
                  <span className="numeric text-text-hi">{orgSla?.firstResponseMinutes ?? 5}m</span> to first reply and{' '}
                  <span className="numeric text-text-hi">{orgSla?.resolutionMinutes ?? 480}m</span> to resolve.
                </p>
              </div>

              <Notice>
                The default department cannot be deleted or deactivated. Make another one the default first if you need to
                remove it.
              </Notice>
            </div>
          </>
        )}
      </Panel>
    </div>
  );
}
