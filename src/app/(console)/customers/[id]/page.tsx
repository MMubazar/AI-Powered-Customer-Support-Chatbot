'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { api } from '@/lib/api';
import { useQuery } from '@/lib/useQuery';
import { useAuth } from '@/lib/auth';
import { cn, count, dateTime, durationShort, relativeTime, titleCase } from '@/lib/format';
import type { Conversation, Customer, Ticket } from '@/lib/types';
import { isPopulated } from '@/lib/types';
import { CustodyTrack } from '@/components/CustodyTrack';
import { useToast } from '@/components/Toast';
import {
  Avatar,
  Badge,
  Button,
  DataRow,
  Divider,
  EmptyState,
  ErrorState,
  Input,
  Panel,
  PanelHeader,
  PriorityBadge,
  Scroller,
  Spinner,
  StatusDot,
  Textarea,
  statusTone,
  ticketTone,
} from '@/components/ui';

interface CustomerDetail extends Customer {
  conversations: Conversation[];
  tickets: Ticket[];
}

/*
  One customer.

  The point of this page is context before replying: the last ten conversations
  with their custody tracks, so an agent can see at a glance whether this person
  keeps getting bounced to a human, and every open ticket in their name.

  Notes are staff-only and free-form. They sit above the history because they are
  the thing a colleague deliberately wrote down for whoever comes next.
*/

export default function CustomerPage() {
  const params = useParams<{ id: string }>();
  const toast = useToast();
  const { can } = useAuth();

  const customer = useQuery<CustomerDetail>((signal) => api.get(`/api/customers/${params.id}`, {}, signal), [params.id]);

  const [notes, setNotes] = useState('');
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (customer.data) {
      setNotes(customer.data.notes);
      setDirty(false);
    }
  }, [customer.data]);

  const c = customer.data;

  if (customer.error && !c) return <ErrorState message={customer.error} onRetry={() => void customer.refetch()} />;

  if (!c) {
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner size={16} className="text-ai" />
      </div>
    );
  }

  async function saveNotes() {
    setSaving(true);
    try {
      await api.patch(`/api/customers/${c!.id}`, { notes });
      setDirty(false);
      toast.success('Notes saved');
    } catch (err) {
      toast.error('Could not save the notes', err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  }

  const openTickets = c.tickets.filter((t) => !['resolved', 'closed'].includes(t.status));

  return (
    <div className="bg-line grid h-full min-h-0 gap-px lg:grid-cols-[1fr_19rem]">
      {/* ── History ───────────────────────────────────────────────────────── */}
      <Panel className="min-h-0">
        <PanelHeader
          actions={
            <Link href="/customers">
              <Button variant="quiet">All customers</Button>
            </Link>
          }
        >
          <Avatar name={c.name} color={c.avatarColor} size={22} />
          <span className="display text-text-hi truncate text-[0.8125rem]">{c.name}</span>
          {c.isBlocked ? <Badge tone="crit">blocked</Badge> : null}
        </PanelHeader>

        <Scroller className="p-4">
          <Divider label={`Conversations (${c.conversations.length})`} className="mb-3" />

          {c.conversations.length ? (
            <ul className="flex flex-col gap-px">
              {c.conversations.map((conversation) => {
                const agent = isPopulated(conversation.assignedAgent) ? conversation.assignedAgent : null;
                return (
                  <li key={conversation.id}>
                    <Link
                      href={`/conversations/${conversation.id}`}
                      className="border-line hover:bg-ink-200 block rounded-[2px] border px-3 py-2.5 transition-colors"
                    >
                      <div className="flex items-baseline gap-2">
                        <StatusDot tone={statusTone(conversation.status)} />
                        <span className="numeric text-text-dim text-[0.6875rem]">{conversation.reference}</span>
                        <span className="text-text-hi min-w-0 flex-1 truncate text-[0.8125rem]">
                          {conversation.subject || conversation.lastMessagePreview || 'No subject'}
                        </span>
                        <span className="numeric text-text-dim shrink-0 text-[0.625rem]">
                          {relativeTime(conversation.lastMessageAt)}
                        </span>
                      </div>

                      <div className="mt-2 max-w-md">
                        <CustodyTrack segments={conversation.custody} />
                      </div>

                      <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1">
                        <span className="mono-label text-text-dim">{titleCase(conversation.category)}</span>
                        <span className="mono-label text-text-dim">
                          {conversation.metrics.messageCount} messages
                        </span>
                        {conversation.metrics.firstResponseMs > 0 ? (
                          <span className="mono-label text-text-dim">
                            first reply {durationShort(conversation.metrics.firstResponseMs)}
                          </span>
                        ) : null}
                        {conversation.metrics.handoffs > 1 ? (
                          <span className="mono-label text-warn">{conversation.metrics.handoffs} handoffs</span>
                        ) : null}
                        {agent ? <span className="mono-label text-human">{agent.name.split(' ')[0]}</span> : null}
                        {conversation.csat ? (
                          <Badge tone={conversation.csat >= 4 ? 'ok' : 'warn'}>rated {conversation.csat}/5</Badge>
                        ) : null}
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyState title="No conversations yet" />
          )}

          <div className="mt-6">
            <Divider label={`Tickets (${c.tickets.length})`} className="mb-3" />
            {c.tickets.length ? (
              <ul className="flex flex-col gap-px">
                {c.tickets.map((ticket) => (
                  <li key={ticket.id}>
                    <Link
                      href={`/tickets/${ticket.id}`}
                      className="border-line hover:bg-ink-200 flex items-center gap-2.5 rounded-[2px] border px-3 py-2 transition-colors"
                    >
                      <StatusDot tone={ticketTone(ticket.status)} live={ticket.overdue} />
                      <span className="numeric text-text-dim shrink-0 text-[0.6875rem]">#{ticket.number}</span>
                      <span className="text-text-mid min-w-0 flex-1 truncate text-[0.8125rem]">{ticket.subject}</span>
                      {ticket.source === 'ai_auto' ? <Badge tone="ai">auto</Badge> : null}
                      {ticket.priority !== 'normal' ? <PriorityBadge priority={ticket.priority} /> : null}
                      <Badge>{titleCase(ticket.status)}</Badge>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-text-dim text-[0.8125rem]">Nothing tracked for this customer.</p>
            )}
          </div>
        </Scroller>
      </Panel>

      {/* ── Profile ───────────────────────────────────────────────────────── */}
      <Panel className="min-h-0">
        <PanelHeader title="Profile" />
        <Scroller className="flex flex-col gap-4 p-3.5">
          <div className="flex items-start gap-2.5">
            <Avatar name={c.name} color={c.avatarColor} size={34} />
            <div className="min-w-0">
              <p className="display text-text-hi truncate text-[0.9375rem]">{c.name}</p>
              {c.company ? <p className="text-text-lo truncate text-[0.75rem]">{c.company}</p> : null}
              {c.email ? <p className="numeric text-text-dim truncate text-[0.6875rem]">{c.email}</p> : null}
              {c.phone ? <p className="numeric text-text-dim truncate text-[0.6875rem]">{c.phone}</p> : null}
            </div>
          </div>

          <div className="border-line flex flex-col border-t pt-3">
            <DataRow label="Conversations" value={count(c.stats.conversations)} />
            <DataRow label="Tickets" value={count(c.stats.tickets)} />
            <DataRow label="Open tickets" value={count(openTickets.length)} tone={openTickets.length ? 'warn' : 'default'} />
            <DataRow
              label="Average rating"
              value={c.stats.csat !== null ? `${c.stats.csat.toFixed(1)} / 5` : '—'}
              tone={c.stats.csat !== null && c.stats.csat < 3.5 ? 'warn' : 'default'}
            />
            <DataRow label="First seen" value={dateTime(c.firstSeenAt)} />
            <DataRow label="Last seen" value={relativeTime(c.lastSeenAt)} />
            {c.externalId ? <DataRow label="Visitor id" value={c.externalId} /> : null}
            <DataRow label="Locale" value={c.locale || '—'} />
          </div>

          {Object.keys(c.attributes ?? {}).length ? (
            <div className="border-line border-t pt-3">
              <p className="eyebrow mb-1.5">From your app</p>
              <div className="flex flex-col">
                {Object.entries(c.attributes).map(([key, value]) => (
                  <DataRow key={key} label={titleCase(key)} value={String(value)} />
                ))}
              </div>
              <p className="text-text-dim mt-1.5 text-[0.6875rem] leading-snug">
                Passed in when the widget opens. The assistant can use these when answering.
              </p>
            </div>
          ) : null}

          {c.tags.length ? (
            <div className="border-line border-t pt-3">
              <p className="eyebrow mb-1.5">Tags</p>
              <div className="flex flex-wrap gap-1">
                {c.tags.map((tag) => (
                  <Badge key={tag}>{tag}</Badge>
                ))}
              </div>
            </div>
          ) : null}

          <div className="border-line border-t pt-3">
            <p className="eyebrow mb-1.5">Internal notes</p>
            <Textarea
              rows={5}
              value={notes}
              onChange={(e) => {
                setNotes(e.target.value);
                setDirty(true);
              }}
              placeholder="Context the next person on this account should know."
            />
            <div className="mt-2 flex items-center gap-2">
              <span className="text-text-dim text-[0.6875rem]">Staff only. Never shown to the customer.</span>
              <span className="flex-1" />
              {dirty ? (
                <Button variant="secondary" loading={saving} onClick={() => void saveNotes()}>
                  Save
                </Button>
              ) : null}
            </div>
          </div>

          {can('supervisor') ? (
            <div className="border-line mt-auto border-t pt-3">
              <Button
                variant={c.isBlocked ? 'ghost' : 'danger'}
                className="w-full"
                onClick={async () => {
                  const next = !c.isBlocked;
                  if (
                    next &&
                    !window.confirm(`Block ${c.name}? They will not be able to open the chat or start a conversation.`)
                  ) {
                    return;
                  }
                  try {
                    await api.post(`/api/customers/${c.id}/block`, { blocked: next });
                    void customer.refetch();
                    toast.success(next ? 'Customer blocked' : 'Customer unblocked');
                  } catch (err) {
                    toast.error('That did not work', err instanceof Error ? err.message : undefined);
                  }
                }}
              >
                {c.isBlocked ? 'Unblock customer' : 'Block customer'}
              </Button>
              <p className="text-text-dim mt-1.5 text-[0.6875rem] leading-snug">
                Blocking stops new conversations. Existing transcripts are kept.
              </p>
            </div>
          ) : null}
        </Scroller>
      </Panel>
    </div>
  );
}