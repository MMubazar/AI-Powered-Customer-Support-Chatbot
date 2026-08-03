'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { useQuery } from '@/lib/useQuery';
import { useAuth } from '@/lib/auth';
import { cn, dateTime, duration, relativeTime, titleCase } from '@/lib/format';
import type { Agent, Paged, Priority, Ticket, TicketStatus } from '@/lib/types';
import { isPopulated } from '@/lib/types';
import { useToast } from '@/components/Toast';
import {
  Avatar,
  Badge,
  Button,
  DataRow,
  Divider,
  EmptyState,
  ErrorState,
  Notice,
  Panel,
  PanelHeader,
  PriorityBadge,
  Scroller,
  Select,
  Spinner,
  StatusDot,
  Textarea,
  ticketTone,
} from '@/components/ui';
import { IconChat, IconSpark } from '@/components/icons';

/*
  One ticket.

  The left column is the ticket and its timeline; the right is everything that
  changes it. The timeline is append-only and shows who did what, including the
  assistant — an automatically-opened ticket carries the reason it was opened, so
  nobody has to guess why it exists.
*/

const STATUSES: TicketStatus[] = ['open', 'in_progress', 'waiting', 'resolved', 'closed'];
const PRIORITIES: Priority[] = ['low', 'normal', 'high', 'urgent'];

export default function TicketPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
  const { user, can } = useAuth();

  const ticket = useQuery<Ticket>((signal) => api.get(`/api/tickets/${params.id}`, {}, signal), [params.id]);
  const agents = useQuery<Paged<Agent>>((signal) => api.get('/api/agents', { limit: 50 }, signal), []);

  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  const t = ticket.data;

  async function patch(label: string, body: Record<string, unknown>, success: string) {
    setBusy(label);
    try {
      const updated = await api.patch<Ticket>(`/api/tickets/${params.id}`, body);
      ticket.setData(updated);
      toast.success(success);
    } catch (err) {
      toast.error('That did not work', err instanceof Error ? err.message : undefined);
    } finally {
      setBusy(null);
    }
  }

  if (ticket.error && !t) return <ErrorState message={ticket.error} onRetry={() => void ticket.refetch()} />;

  if (!t) {
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner size={16} className="text-ai" />
      </div>
    );
  }

  const customer = isPopulated(t.customer) ? t.customer : null;
  const assignee = isPopulated(t.assignee) ? t.assignee : null;
  const createdBy = isPopulated(t.createdBy) ? t.createdBy : null;
  const done = t.status === 'resolved' || t.status === 'closed';

  return (
    <div className="bg-line grid h-full min-h-0 gap-px lg:grid-cols-[1fr_19rem]">
      <Panel className="min-h-0">
        <PanelHeader
          actions={
            <>
              <Link href="/tickets">
                <Button variant="quiet">All tickets</Button>
              </Link>
              {!done ? (
                <Button
                  variant="primary"
                  loading={busy === 'resolve'}
                  onClick={() => void patch('resolve', { status: 'resolved' }, 'Marked resolved')}
                >
                  Resolve
                </Button>
              ) : (
                <Button
                  variant="ghost"
                  loading={busy === 'reopen'}
                  onClick={() => void patch('reopen', { status: 'open' }, 'Reopened')}
                >
                  Reopen
                </Button>
              )}
            </>
          }
        >
          <StatusDot tone={ticketTone(t.status)} live={t.overdue} />
          <span className="numeric text-text-dim text-[0.75rem]">#{t.number}</span>
          <span className="mono-label text-text-lo">{titleCase(t.status)}</span>
        </PanelHeader>

        <Scroller className="p-4">
          <div className="flex flex-wrap items-start gap-3">
            <div className="min-w-0 flex-1">
              <h1 className="display text-text-hi text-[1.125rem] leading-snug">{t.subject}</h1>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <PriorityBadge priority={t.priority} />
                <Badge>{titleCase(t.category)}</Badge>
                {t.overdue ? <Badge tone="crit">overdue</Badge> : null}
                {t.source === 'ai_auto' ? (
                  <Badge tone="ai">
                    <IconSpark size={9} />
                    opened by the assistant
                  </Badge>
                ) : null}
                {t.tags.map((tag) => (
                  <Badge key={tag}>{tag}</Badge>
                ))}
              </div>
            </div>
          </div>

          {t.source === 'ai_auto' && t.aiReason ? (
            <div className="mt-4">
              <Notice tone="ai" title="Why the assistant opened this">
                {t.aiReason}
              </Notice>
            </div>
          ) : null}

          {t.description ? (
            <div className="mt-4">
              <Divider label="Description" className="mb-2" />
              <p className="text-text-mid text-[0.8125rem] leading-relaxed whitespace-pre-wrap">{t.description}</p>
            </div>
          ) : null}

          {t.conversation ? (
            <div className="mt-4">
              <Link
                href={`/conversations/${t.conversation}`}
                className="border-line hover:border-ai/50 hover:bg-ai/[0.04] flex items-center gap-2 rounded-[2px] border px-2.5 py-2 transition-colors"
              >
                <IconChat size={13} />
                <span className="text-text-mid text-[0.8125rem]">Open the conversation this came from</span>
                <span className="text-text-dim ml-auto text-[0.75rem]">→</span>
              </Link>
            </div>
          ) : null}

          <div className="mt-6">
            <Divider label="Timeline" className="mb-3" />
            {t.events.length ? (
              <ol className="flex flex-col">
                {[...t.events].reverse().map((event, i) => (
                  <li key={i} className="relative flex gap-3 pb-3 last:pb-0">
                    {i < t.events.length - 1 ? (
                      <span className="bg-line absolute top-3.5 bottom-0 left-[3px] w-px" />
                    ) : null}
                    <span
                      className={cn(
                        'mt-[6px] size-[7px] shrink-0 rounded-[1px]',
                        event.actor === 'ai' ? 'bg-ai' : event.type === 'status' ? 'bg-human' : 'bg-text-dim',
                      )}
                      aria-hidden
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-text-mid text-[0.8125rem] leading-snug">
                        {describeEvent(event, agents.data?.items ?? [])}
                      </p>
                      {event.note ? (
                        <p className="text-text-lo mt-1 text-[0.75rem] leading-relaxed whitespace-pre-wrap">{event.note}</p>
                      ) : null}
                      <p className="mono-label text-text-dim mt-0.5">{dateTime(event.at)}</p>
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <EmptyState title="No history yet" />
            )}
          </div>

          <div className="mt-5">
            <Divider label="Add a note" className="mb-2" />
            <Textarea
              rows={3}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="What changed, what you tried, what is still blocked"
            />
            <div className="mt-2 flex justify-end">
              <Button
                variant="secondary"
                disabled={!comment.trim()}
                loading={busy === 'comment'}
                onClick={async () => {
                  await patch('comment', { comment: comment.trim() }, 'Note added');
                  setComment('');
                }}
              >
                Add note
              </Button>
            </div>
          </div>
        </Scroller>
      </Panel>

      {/* ── Controls ──────────────────────────────────────────────────────── */}
      <Panel className="min-h-0">
        <PanelHeader title="Details" />
        <Scroller className="flex flex-col gap-4 p-3.5">
          <div className="flex flex-col gap-2.5">
            <label className="flex flex-col gap-1.5">
              <span className="eyebrow">Status</span>
              <Select
                value={t.status}
                disabled={busy !== null}
                onChange={(e) => void patch('status', { status: e.target.value }, `Moved to ${titleCase(e.target.value)}`)}
              >
                {STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {titleCase(status)}
                  </option>
                ))}
              </Select>
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="eyebrow">Priority</span>
              <Select
                value={t.priority}
                disabled={busy !== null}
                onChange={(e) => void patch('priority', { priority: e.target.value }, 'Priority updated')}
              >
                {PRIORITIES.map((priority) => (
                  <option key={priority} value={priority}>
                    {titleCase(priority)}
                  </option>
                ))}
              </Select>
              <span className="text-text-dim text-[0.6875rem] leading-snug">
                Changing this resets the due date to match.
              </span>
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="eyebrow">Owner</span>
              <Select
                value={assignee?.id ?? ''}
                disabled={busy !== null || (!can('supervisor') && assignee?.id !== user?.id)}
                onChange={(e) =>
                  void patch('assign', { assigneeId: e.target.value || null }, e.target.value ? 'Reassigned' : 'Unassigned')
                }
              >
                <option value="">Unassigned</option>
                {(agents.data?.items ?? []).map((agent) => (
                  <option key={agent.id} value={agent.id}>
                    {agent.name}
                    {agent.id === user?.id ? ' (you)' : ''}
                  </option>
                ))}
              </Select>
              {!can('supervisor') && assignee && assignee.id !== user?.id ? (
                <span className="text-text-dim text-[0.6875rem]">Only a supervisor can move someone else&rsquo;s ticket.</span>
              ) : null}
            </label>
          </div>

          <div className="border-line border-t pt-3">
            <p className="eyebrow mb-2">Customer</p>
            {customer ? (
              <Link
                href={`/customers/${customer.id}`}
                className="hover:bg-ink-200 -mx-1.5 flex items-center gap-2 rounded-[2px] px-1.5 py-1 transition-colors"
              >
                <Avatar name={customer.name} color={customer.avatarColor} size={24} />
                <span className="min-w-0">
                  <span className="text-text-hi block truncate text-[0.8125rem]">{customer.name}</span>
                  <span className="text-text-dim block truncate text-[0.6875rem]">
                    {customer.company || customer.email || '—'}
                  </span>
                </span>
              </Link>
            ) : (
              <p className="text-text-dim text-[0.75rem]">Unknown</p>
            )}
          </div>

          <div className="border-line border-t pt-3">
            <div className="flex flex-col">
              <DataRow label="Opened" value={relativeTime(t.createdAt)} />
              <DataRow
                label="Due"
                value={t.dueAt ? dateTime(t.dueAt) : '—'}
                tone={t.overdue ? 'crit' : 'default'}
              />
              {t.resolvedAt ? <DataRow label="Resolved" value={relativeTime(t.resolvedAt)} tone="ok" /> : null}
              {t.resolutionMs > 0 ? <DataRow label="Time to resolve" value={duration(t.resolutionMs)} tone="ok" /> : null}
              <DataRow label="Source" value={t.source === 'ai_auto' ? 'assistant' : t.source} tone={t.source === 'ai_auto' ? 'ai' : 'default'} />
              <DataRow label="Filed by" value={createdBy?.name ?? (t.source === 'ai_auto' ? 'assistant' : '—')} />
            </div>
          </div>

          {can('supervisor') ? (
            <div className="border-line mt-auto border-t pt-3">
              <Button
                variant="danger"
                className="w-full"
                loading={busy === 'delete'}
                onClick={async () => {
                  if (!window.confirm(`Delete ticket #${t.number}? Closing it instead keeps the history.`)) return;
                  setBusy('delete');
                  try {
                    await api.del(`/api/tickets/${t.id}`);
                    toast.success(`Deleted ticket #${t.number}`);
                    router.push('/tickets');
                  } catch (err) {
                    toast.error('Could not delete it', err instanceof Error ? err.message : undefined);
                    setBusy(null);
                  }
                }}
              >
                Delete ticket
              </Button>
              <p className="text-text-dim mt-1.5 text-[0.6875rem] leading-snug">
                Prefer closing. A closed ticket keeps its timeline and still counts in reporting.
              </p>
            </div>
          ) : null}
        </Scroller>
      </Panel>
    </div>
  );
}

function describeEvent(event: Ticket['events'][number], agents: Agent[]): string {
  const who =
    event.actor === 'ai'
      ? 'The assistant'
      : (agents.find((a) => a.id === event.by)?.name ?? (event.actor === 'customer' ? 'The customer' : 'Someone'));

  switch (event.type) {
    case 'created':
      return `${who} opened this ticket`;
    case 'status':
      return `${who} moved it from ${titleCase(event.from ?? '—')} to ${titleCase(event.to ?? '—')}`;
    case 'priority':
      return `${who} changed the priority from ${titleCase(event.from ?? '—')} to ${titleCase(event.to ?? '—')}`;
    case 'assigned':
      return event.to
        ? `${who} assigned it to ${agents.find((a) => a.id === event.to)?.name ?? 'someone'}`
        : `${who} unassigned it`;
    case 'category':
      return `${who} recategorised it as ${titleCase(event.to ?? '—')}`;
    case 'due':
      return `${who} changed the due date`;
    case 'comment':
      return `${who} added a note`;
    default:
      return `${who} updated it`;
  }
}
