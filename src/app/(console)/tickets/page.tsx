'use client';

import { useMemo, useState } from 'react';
import { AnimatePresence } from 'framer-motion';
import Link from 'next/link';
import { api } from '@/lib/api';
import { useQuery, useDebounced } from '@/lib/useQuery';
import { useSocketEvent } from '@/lib/socket';
import { cn, count, dateTime, durationShort, relativeTime, titleCase } from '@/lib/format';
import type { Paged, Priority, Ticket, TicketCounts, TicketStatus } from '@/lib/types';
import { isPopulated } from '@/lib/types';
import { Page } from '@/components/Shell';
import { useToast } from '@/components/Toast';
import { BarList } from '@/components/charts';
import {
  Avatar,
  Badge,
  Button,
  EmptyState,
  ErrorState,
  Panel,
  PanelHeader,
  PriorityBadge,
  SearchInput,
  Segmented,
  Select,
  Skeleton,
  StatusDot,
  ticketTone,
  ModalLayer,
} from '@/components/ui';
import { IconSpark, IconTicket } from '@/components/icons';

/*
  Tickets.

  Tickets exist for work that outlives the chat, so the list leads with what is
  overdue and who owns it rather than with creation date. The `auto` badge marks
  tickets the assistant opened on its own — those need review more than the ones a
  person deliberately filed, and hiding that distinction would be dishonest.
*/

type Scope = 'open_all' | 'mine' | 'overdue' | 'ai' | 'all';

export default function TicketsPage() {
  const toast = useToast();
  const [scope, setScope] = useState<Scope>('open_all');
  const [priority, setPriority] = useState<Priority | ''>('');
  const [search, setSearch] = useState('');
  const query = useDebounced(search, 320);

  const filters = useMemo(() => {
    const base: Record<string, string | number | boolean> = { limit: 40, sort: 'due' };
    if (query) base.q = query;
    if (priority) base.priority = priority;
    if (scope === 'mine') {
      base.assignee = 'me';
      base.status = 'open_all';
    } else if (scope === 'overdue') {
      base.overdue = true;
    } else if (scope === 'ai') {
      base.source = 'ai_auto';
      base.status = 'all';
    } else {
      base.status = scope;
    }
    return base;
  }, [scope, priority, query]);

  const list = useQuery<Paged<Ticket>>((signal) => api.get('/api/tickets', filters, signal), [filters]);
  const counts = useQuery<TicketCounts>((signal) => api.get('/api/tickets/counts', {}, signal), [], { pollMs: 60_000 });

  useSocketEvent<Ticket>('ticket:new', (ticket) => {
    list.setData((prev) => (prev ? { ...prev, items: [ticket, ...prev.items], total: prev.total + 1 } : prev));
    void counts.refetch();
    toast.info(`New ticket #${ticket.number}`, ticket.subject);
  });

  useSocketEvent<Ticket>('ticket:updated', (ticket) => {
    list.setData((prev) => (prev ? { ...prev, items: prev.items.map((t) => (t.id === ticket.id ? ticket : t)) } : prev));
    void counts.refetch();
  });

  const scopes: Array<{ value: Scope; label: string; count?: number; tone?: 'crit' | 'ai' }> = [
    { value: 'open_all', label: 'Open', count: counts.data?.openAll },
    { value: 'mine', label: 'Mine', count: counts.data?.mine },
    { value: 'overdue', label: 'Overdue', count: counts.data?.overdue, tone: 'crit' },
    { value: 'ai', label: 'Opened by AI', count: counts.data?.aiOpened, tone: 'ai' },
    { value: 'all', label: 'All' },
  ];

  return (
    <Page
      title="Tickets"
      description="Work that outlives the conversation it came from."
      actions={
        <>
          <Select
            value={priority}
            onChange={(e) => setPriority(e.target.value as Priority | '')}
            aria-label="Priority"
            className="w-32"
          >
            <option value="">Any priority</option>
            <option value="urgent">Urgent</option>
            <option value="high">High</option>
            <option value="normal">Normal</option>
            <option value="low">Low</option>
          </Select>
          <NewTicketButton onCreated={() => void list.refetch()} />
        </>
      }
      scroll={false}
    >
      <div className="bg-line grid h-full min-h-0 gap-px lg:grid-cols-[1fr_17rem]">
        <Panel className="min-h-0">
          <PanelHeader>
            <SearchInput value={search} onChange={setSearch} placeholder="Subject, description, or #number" />
          </PanelHeader>

          <div className="border-line border-b px-2.5 py-2">
            <Segmented options={scopes} value={scope} onChange={setScope} />
          </div>

          {list.loading ? (
            <div className="flex flex-col gap-px p-3">
              {[0, 1, 2, 3, 4].map((i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          ) : list.error ? (
            <ErrorState message={list.error} onRetry={() => void list.refetch()} />
          ) : !list.data?.items.length ? (
            <EmptyState
              title={query ? 'Nothing matched' : scope === 'overdue' ? 'Nothing overdue' : 'No tickets'}
              detail={
                scope === 'overdue'
                  ? 'Every open ticket is inside its due date.'
                  : 'Tickets appear here when an agent files one, or when the assistant decides a conversation left something outstanding.'
              }
            />
          ) : (
            <div className="min-h-0 flex-1 overflow-y-auto">
              <ul className="flex flex-col">
                {list.data.items.map((ticket) => (
                  <TicketRow key={ticket.id} ticket={ticket} />
                ))}
              </ul>
              {list.data.hasMore ? (
                <p className="mono-label text-text-dim border-line border-t px-3 py-2.5 text-center">
                  Showing {list.data.items.length} of {list.data.total}
                </p>
              ) : null}
            </div>
          )}
        </Panel>

        <Panel className="min-h-0">
          <PanelHeader title="Breakdown" />
          <div className="flex flex-col gap-4 overflow-y-auto p-3.5">
            <div>
              <p className="eyebrow mb-2">By status</p>
              <BarList
                data={Object.entries(counts.data?.statuses ?? {}).map(([key, value]) => ({ key, count: value }))}
                labelFor={(key) => titleCase(key)}
                emptyLabel="No tickets yet"
              />
            </div>

            <div className="border-line border-t pt-3">
              <p className="eyebrow mb-2">Open, by priority</p>
              <BarList
                data={Object.entries(counts.data?.priorities ?? {}).map(([key, value]) => ({ key, count: value }))}
                labelFor={(key) => titleCase(key)}
                color="var(--color-crit)"
                emptyLabel="Nothing open"
              />
            </div>

            {counts.data && counts.data.aiOpened > 0 ? (
              <div className="border-line border-t pt-3">
                <p className="eyebrow mb-1.5">Opened by the assistant</p>
                <p className="numeric text-ai text-[1.25rem] leading-none">{count(counts.data.aiOpened)}</p>
                <p className="text-text-dim mt-1.5 text-[0.75rem] leading-relaxed">
                  Filed without an agent asking, because the conversation left something outstanding. Worth a glance —
                  each one carries the reason it was opened.
                </p>
                <Button variant="ghost" className="mt-2 w-full" onClick={() => setScope('ai')}>
                  Review them
                </Button>
              </div>
            ) : null}
          </div>
        </Panel>
      </div>
    </Page>
  );
}

function TicketRow({ ticket }: { ticket: Ticket }) {
  const customer = isPopulated(ticket.customer) ? ticket.customer : null;
  const assignee = isPopulated(ticket.assignee) ? ticket.assignee : null;
  const done = ticket.status === 'resolved' || ticket.status === 'closed';

  return (
    <li>
      <Link
        href={`/tickets/${ticket.id}`}
        className="border-line hover:bg-ink-200 flex items-center gap-3 border-b px-3.5 py-2.5 transition-colors"
      >
        <StatusDot tone={ticketTone(ticket.status)} live={ticket.overdue} />

        <span className="numeric text-text-dim w-12 shrink-0 text-[0.6875rem]">#{ticket.number}</span>

        <span className="min-w-0 flex-1">
          <span className="flex items-baseline gap-2">
            <span className={cn('truncate text-[0.8125rem]', done ? 'text-text-lo' : 'text-text-hi')}>
              {ticket.subject}
            </span>
            {ticket.source === 'ai_auto' ? (
              <Badge tone="ai" title={ticket.aiReason || 'Opened by the assistant'}>
                <IconSpark size={9} />
                auto
              </Badge>
            ) : null}
          </span>
          <span className="text-text-dim mt-0.5 flex flex-wrap items-center gap-x-2 text-[0.6875rem]">
            <span className="truncate">{customer?.name ?? 'Unknown customer'}</span>
            <span>·</span>
            <span className="mono-label">{titleCase(ticket.category)}</span>
            <span>·</span>
            <span>{relativeTime(ticket.createdAt)}</span>
            {ticket.resolutionMs > 0 ? (
              <>
                <span>·</span>
                <span className="text-ok">closed in {durationShort(ticket.resolutionMs)}</span>
              </>
            ) : null}
          </span>
        </span>

        <span className="hidden shrink-0 items-center gap-1.5 sm:flex">
          {ticket.overdue ? <Badge tone="crit">overdue</Badge> : null}
          {ticket.priority !== 'normal' ? <PriorityBadge priority={ticket.priority} /> : null}
          <Badge>{titleCase(ticket.status)}</Badge>
        </span>

        <span className="hidden w-24 shrink-0 items-center gap-1.5 lg:flex">
          {assignee ? (
            <>
              <Avatar name={assignee.name} color={assignee.avatarColor} size={20} />
              <span className="text-text-lo truncate text-[0.6875rem]">{assignee.name.split(' ')[0]}</span>
            </>
          ) : (
            <span className="mono-label text-text-dim">unassigned</span>
          )}
        </span>

        <span className="numeric text-text-dim hidden w-20 shrink-0 text-right text-[0.625rem] xl:block">
          {ticket.dueAt ? `due ${dateTime(ticket.dueAt)}` : ''}
        </span>
      </Link>
    </li>
  );
}

// ─── New ticket ─────────────────────────────────────────────────────────────

function NewTicketButton({ onCreated }: { onCreated: () => void }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button variant="primary" icon={<IconTicket size={12} />} onClick={() => setOpen(true)}>
        New ticket
      </Button>
      {/* `AnimatePresence` keeps the dialog mounted long enough for its exit to
          play; without it React removes the subtree on the same frame. */}
      <AnimatePresence>
        {open ? (
          <NewTicketDialog
            onClose={() => setOpen(false)}
            onCreated={(ticket) => {
              setOpen(false);
              onCreated();
              toast.success(`Opened ticket #${ticket.number}`, ticket.subject);
            }}
          />
        ) : null}
      </AnimatePresence>
    </>
  );
}

function NewTicketDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (ticket: Ticket) => void }) {
  const toast = useToast();
  const [form, setForm] = useState({ subject: '', description: '', customerId: '', priority: 'normal', category: 'other' });
  const [busy, setBusy] = useState(false);
  const [customerSearch, setCustomerSearch] = useState('');
  const query = useDebounced(customerSearch, 300);

  const customers = useQuery<Paged<{ id: string; name: string; email: string; company: string }>>(
    (signal) => api.get('/api/customers', { q: query, limit: 8 }, signal),
    [query],
  );

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.customerId) {
      toast.warn('Pick a customer', 'A ticket has to belong to someone.');
      return;
    }
    setBusy(true);
    try {
      const ticket = await api.post<Ticket>('/api/tickets', form);
      onCreated(ticket);
    } catch (err) {
      toast.error('Could not open the ticket', err instanceof Error ? err.message : undefined);
    } finally {
      setBusy(false);
    }
  }

  return (
    <ModalLayer onClose={onClose}>
      <form
        onSubmit={submit}
        className="bg-ink-100 border-line w-full max-w-lg border"
        role="dialog"
        aria-modal="true"
        aria-label="New ticket"
      >
        <PanelHeader title="New ticket" actions={<Button variant="quiet" onClick={onClose} type="button">Cancel</Button>} />

        <div className="flex flex-col gap-3.5 p-4">
          <label className="flex flex-col gap-1.5">
            <span className="eyebrow">Subject</span>
            <input
              required
              minLength={3}
              autoFocus
              value={form.subject}
              onChange={(e) => setForm({ ...form, subject: e.target.value })}
              placeholder="Duplicate charge on invoice 40182"
              className="h-8 w-full px-2.5"
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="eyebrow">Customer</span>
            <input
              value={customerSearch}
              onChange={(e) => setCustomerSearch(e.target.value)}
              placeholder="Search by name, email or company"
              className="h-8 w-full px-2.5"
            />
            <div className="border-line max-h-40 overflow-y-auto border">
              {customers.data?.items.length ? (
                customers.data.items.map((customer) => (
                  <button
                    key={customer.id}
                    type="button"
                    onClick={() => {
                      setForm({ ...form, customerId: customer.id });
                      setCustomerSearch(customer.name);
                    }}
                    className={cn(
                      'flex w-full items-baseline justify-between gap-2 px-2.5 py-1.5 text-left transition-colors',
                      form.customerId === customer.id ? 'bg-ink-300' : 'hover:bg-ink-200',
                    )}
                  >
                    <span className="text-text-hi truncate text-[0.8125rem]">{customer.name}</span>
                    <span className="text-text-dim shrink-0 truncate text-[0.6875rem]">
                      {customer.company || customer.email}
                    </span>
                  </button>
                ))
              ) : (
                <p className="text-text-dim px-2.5 py-2 text-[0.75rem]">
                  {customers.loading ? 'Searching' : 'No customers matched'}
                </p>
              )}
            </div>
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1.5">
              <span className="eyebrow">Priority</span>
              <Select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
                <option value="urgent">Urgent — 4h</option>
                <option value="high">High — 24h</option>
                <option value="normal">Normal — 3d</option>
                <option value="low">Low — 7d</option>
              </Select>
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="eyebrow">Category</span>
              <Select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                {['billing', 'refund', 'technical', 'account', 'shipping', 'product', 'feedback', 'other'].map((c) => (
                  <option key={c} value={c}>
                    {titleCase(c)}
                  </option>
                ))}
              </Select>
            </label>
          </div>

          <label className="flex flex-col gap-1.5">
            <span className="eyebrow">What needs to happen</span>
            <textarea
              rows={4}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="What is outstanding, and what does done look like?"
              className="w-full resize-y px-2.5 py-2"
            />
          </label>
        </div>

        <div className="border-line flex justify-end gap-2 border-t p-3">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" loading={busy}>
            Open ticket
          </Button>
        </div>
      </form>
    </ModalLayer>
  );
}
