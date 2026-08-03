'use client';

import { useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { useQuery } from '@/lib/useQuery';
import { useAuth } from '@/lib/auth';
import { cn, count, dateTime, duration, durationShort, percent, relativeTime, titleCase, tokens, usd } from '@/lib/format';
import type { Conversation, Customer, Ticket } from '@/lib/types';
import { isPopulated } from '@/lib/types';
import { useToast } from './Toast';
import { CustodyTimeline } from './CustodyTrack';
import {
  Badge,
  Button,
  DataRow,
  Divider,
  Notice,
  Panel,
  PanelHeader,
  Scroller,
  SentimentBadge,
  Skeleton,
  Spinner,
  StatusDot,
} from './ui';
import { IconRefresh, IconSpark, IconTicket } from './icons';

/*
  The copilot panel.

  Ordered by what an agent needs in the seconds after opening a conversation they
  have not read: the summary first, then drafts they can send, then who this
  person is and what has already been tried. Model accounting is at the bottom —
  it matters, but never before answering someone.

  Each block is explicitly requested rather than generated on open. Loading a
  conversation should not silently spend money, so the summary and the suggestions
  both have a button, and both say whether what you are looking at was cached.
*/

interface CopilotProps {
  conversation: Conversation;
  onUseSuggestion: (body: string) => void;
  onChanged: () => void;
}

export function Copilot({ conversation, onUseSuggestion, onChanged }: CopilotProps) {
  const customer = isPopulated(conversation.customer) ? conversation.customer : null;

  return (
    <Panel className="h-full min-h-0" as="aside">
      <PanelHeader title="Copilot">
        <span className="flex-1" />
        <Badge tone={conversation.handledBy === 'ai' ? 'ai' : 'human'}>
          {conversation.handledBy === 'ai' ? 'assistant holds this' : 'you hold this'}
        </Badge>
      </PanelHeader>

      <Scroller className="flex flex-col gap-4 p-3.5">
        <SummaryBlock conversation={conversation} />
        <SuggestionsBlock conversation={conversation} onUse={onUseSuggestion} />
        <SentimentBlock conversation={conversation} onChanged={onChanged} />
        <CustomerBlock customer={customer} conversationId={conversation.id} />
        <CustodyBlock conversation={conversation} />
        <TicketBlock conversation={conversation} onChanged={onChanged} />
        <CostBlock conversation={conversation} />
      </Scroller>
    </Panel>
  );
}

// ─── Summary ────────────────────────────────────────────────────────────────

function SummaryBlock({ conversation }: { conversation: Conversation }) {
  const toast = useToast();
  const [summary, setSummary] = useState(conversation.summary);
  const [busy, setBusy] = useState(false);

  async function generate(force: boolean) {
    setBusy(true);
    try {
      const result = await api.post<{ text: string; model: string; cached: boolean }>(
        `/api/ai/conversations/${conversation.id}/summary`,
        { force },
      );
      setSummary({ text: result.text, generatedAt: new Date().toISOString(), model: result.model, stale: false });
      if (!result.text) toast.info('Not enough to summarise yet', 'There need to be at least two messages.');
    } catch (err) {
      toast.error('Could not summarise', err instanceof Error ? err.message : undefined);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      <Divider label="Summary" className="mb-2.5" />

      {summary.text ? (
        <>
          <p className="text-text-mid text-[0.8125rem] leading-relaxed">{summary.text}</p>
          <div className="mt-2 flex items-center gap-2">
            <span className="mono-label text-text-dim">
              {summary.model || 'generated'} · {relativeTime(summary.generatedAt)}
            </span>
            {summary.stale ? <Badge tone="warn">new messages since</Badge> : null}
            <span className="flex-1" />
            <Button variant="quiet" loading={busy} onClick={() => void generate(true)} icon={<IconRefresh size={11} />}>
              Regenerate
            </Button>
          </div>
        </>
      ) : (
        <div className="flex flex-col gap-2">
          <p className="text-text-dim text-[0.8125rem] leading-relaxed">
            A four-sentence brief of what the customer wants, what has been tried, and what is outstanding.
          </p>
          <Button variant="secondary" loading={busy} onClick={() => void generate(false)} icon={<IconSpark size={12} />}>
            Summarise this conversation
          </Button>
        </div>
      )}
    </section>
  );
}

// ─── Suggested replies ──────────────────────────────────────────────────────

function SuggestionsBlock({ conversation, onUse }: { conversation: Conversation; onUse: (body: string) => void }) {
  const toast = useToast();
  const [replies, setReplies] = useState<string[] | null>(null);
  const [meta, setMeta] = useState<{ model: string; cached: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  async function generate() {
    setBusy(true);
    try {
      const result = await api.post<{ replies: string[]; model: string; cached: boolean }>(
        `/api/ai/conversations/${conversation.id}/suggest`,
      );
      setReplies(result.replies);
      setMeta({ model: result.model, cached: result.cached });
    } catch (err) {
      toast.error('Could not draft replies', err instanceof Error ? err.message : undefined);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      <Divider label="Suggested replies" className="mb-2.5" />

      {replies?.length ? (
        <>
          <ul className="flex flex-col gap-1.5">
            {replies.map((reply, i) => (
              <li key={i}>
                <button
                  onClick={() => onUse(reply)}
                  className="border-line hover:border-ai/50 hover:bg-ai/[0.04] group w-full rounded-[2px] border p-2.5 text-left transition-colors"
                >
                  <span className="text-text-mid group-hover:text-text-hi block text-[0.8125rem] leading-relaxed">
                    {reply}
                  </span>
                  <span className="mono-label text-text-dim group-hover:text-ai mt-1.5 block">
                    {/* Naming what each option is for, since the three are
                        deliberately different in approach. */}
                    {i === 0 ? 'answer from the knowledge base' : i === 1 ? 'ask for the missing detail' : 'set up a handoff'}
                    {' → use as draft'}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <div className="mt-2 flex items-center gap-2">
            <span className="mono-label text-text-dim">
              {meta?.cached ? 'cached' : meta?.model}
            </span>
            <span className="flex-1" />
            <Button variant="quiet" loading={busy} onClick={() => void generate()} icon={<IconRefresh size={11} />}>
              Redraft
            </Button>
          </div>
        </>
      ) : (
        <div className="flex flex-col gap-2">
          <p className="text-text-dim text-[0.8125rem] leading-relaxed">
            Three drafts: one answering directly, one asking for what is missing, one handing off. Editable before you send.
          </p>
          <Button variant="secondary" loading={busy} onClick={() => void generate()} icon={<IconSpark size={12} />}>
            Draft three replies
          </Button>
        </div>
      )}
    </section>
  );
}

// ─── Sentiment ──────────────────────────────────────────────────────────────

function SentimentBlock({ conversation, onChanged }: { conversation: Conversation; onChanged: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ label: string; score: number; rationale: string } | null>(null);

  const current = result ?? conversation.sentiment;

  async function analyse() {
    setBusy(true);
    try {
      const next = await api.post<{ label: string; score: number; rationale: string }>(
        `/api/ai/conversations/${conversation.id}/sentiment`,
      );
      setResult(next);
      onChanged();
    } catch (err) {
      toast.error('Could not read sentiment', err instanceof Error ? err.message : undefined);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      <Divider label="How they feel" className="mb-2.5" />
      <div className="flex items-center gap-2">
        <SentimentBadge label={current.label as never} score={current.score} />
        <span className="flex-1" />
        <Button variant="quiet" loading={busy} onClick={() => void analyse()}>
          {result ? 'Re-read' : 'Read now'}
        </Button>
      </div>
      {result?.rationale ? (
        <p className="text-text-dim mt-2 text-[0.75rem] leading-relaxed">{result.rationale}</p>
      ) : conversation.sentiment.updatedAt ? (
        <p className="mono-label text-text-dim mt-2">measured {relativeTime(conversation.sentiment.updatedAt)}</p>
      ) : null}

      {current.label === 'frustrated' ? (
        <Notice tone="crit" title="This one needs care">
          The assistant escalates automatically at this level. Lead with what you have already fixed, not an apology.
        </Notice>
      ) : null}
    </section>
  );
}

// ─── Customer ───────────────────────────────────────────────────────────────

function CustomerBlock({ customer, conversationId }: { customer: Customer | null; conversationId: string }) {
  if (!customer) return null;

  const attributes = Object.entries(customer.attributes ?? {}).slice(0, 5);

  return (
    <section>
      <Divider label="Customer" className="mb-2.5" />

      <Link
        href={`/customers/${customer.id}`}
        className="display text-text-hi hover:text-ai block text-[0.875rem] transition-colors"
      >
        {customer.name}
      </Link>
      {customer.company ? <p className="text-text-lo text-[0.75rem]">{customer.company}</p> : null}
      {customer.email ? <p className="numeric text-text-dim truncate text-[0.6875rem]">{customer.email}</p> : null}

      <div className="mt-2.5 flex flex-col">
        <DataRow label="Conversations" value={count(customer.stats.conversations)} />
        <DataRow label="Tickets" value={count(customer.stats.tickets)} />
        <DataRow
          label="Average rating"
          value={customer.stats.csat !== null ? `${customer.stats.csat.toFixed(1)} / 5` : '—'}
          tone={customer.stats.csat !== null && customer.stats.csat < 3.5 ? 'warn' : 'default'}
        />
        <DataRow label="First seen" value={relativeTime(customer.firstSeenAt)} />
      </div>

      {attributes.length ? (
        <div className="border-line mt-2.5 border-t pt-2">
          <p className="eyebrow mb-1.5">From your app</p>
          <div className="flex flex-col">
            {attributes.map(([key, value]) => (
              <DataRow key={key} label={titleCase(key)} value={String(value)} />
            ))}
          </div>
        </div>
      ) : null}

      {customer.notes ? (
        <div className="border-line mt-2.5 border-t pt-2">
          <p className="eyebrow mb-1">Notes</p>
          <p className="text-text-lo text-[0.75rem] leading-relaxed">{customer.notes}</p>
        </div>
      ) : null}

      <input type="hidden" value={conversationId} />
    </section>
  );
}

// ─── Custody ────────────────────────────────────────────────────────────────

function CustodyBlock({ conversation }: { conversation: Conversation }) {
  return (
    <section>
      <Divider label="Custody history" className="mb-2.5" />
      <CustodyTimeline segments={conversation.custody} />
      {conversation.metrics.handoffs > 2 ? (
        <Notice tone="warn" title="This has bounced">
          {conversation.metrics.handoffs} handoffs. Worth checking whether the knowledge base is missing something the
          customer keeps asking for.
        </Notice>
      ) : null}
    </section>
  );
}

// ─── Tickets ────────────────────────────────────────────────────────────────

function TicketBlock({ conversation, onChanged }: { conversation: Conversation; onChanged: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  const tickets = useQuery<{ items: Ticket[] }>(
    (signal) => api.get('/api/tickets', { conversation: conversation.id, status: 'all', limit: 5 }, signal),
    [conversation.id],
  );

  async function assess() {
    setBusy(true);
    try {
      const result = await api.post<{
        assessment: { create: boolean; subject: string; reason: string; priority: string };
        ticket: Ticket | null;
      }>(`/api/ai/conversations/${conversation.id}/ticket`, { create: true });

      if (result.ticket) {
        toast.success(`Opened ticket #${result.ticket.number}`, result.assessment.reason);
        void tickets.refetch();
        onChanged();
      } else if (!result.assessment.create) {
        toast.info('No ticket needed', result.assessment.reason);
      } else {
        toast.info('Already tracked', 'This conversation already has an open ticket.');
      }
    } catch (err) {
      toast.error('Could not assess this', err instanceof Error ? err.message : undefined);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      <Divider label="Tickets" className="mb-2.5" />

      {tickets.loading ? (
        <Skeleton className="h-8 w-full" />
      ) : tickets.data?.items.length ? (
        <ul className="flex flex-col gap-1">
          {tickets.data.items.map((ticket) => (
            <li key={ticket.id}>
              <Link
                href={`/tickets/${ticket.id}`}
                className="border-line hover:bg-ink-200 flex items-center gap-2 rounded-[2px] border px-2 py-1.5 transition-colors"
              >
                <StatusDot tone={ticket.status === 'resolved' || ticket.status === 'closed' ? 'ok' : 'crit'} />
                <span className="numeric text-text-dim shrink-0 text-[0.6875rem]">#{ticket.number}</span>
                <span className="text-text-mid min-w-0 flex-1 truncate text-[0.75rem]">{ticket.subject}</span>
                {ticket.source === 'ai_auto' ? <Badge tone="ai">auto</Badge> : null}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-text-dim text-[0.8125rem] leading-relaxed">
          Nothing tracked for this conversation.
        </p>
      )}

      <Button
        variant="ghost"
        className="mt-2 w-full"
        loading={busy}
        onClick={() => void assess()}
        icon={<IconTicket size={12} />}
      >
        Check whether this needs a ticket
      </Button>
    </section>
  );
}

// ─── Cost ───────────────────────────────────────────────────────────────────

function CostBlock({ conversation }: { conversation: Conversation }) {
  const { aiStatus } = useAuth();
  const m = conversation.metrics;

  return (
    <section className="pb-2">
      <Divider label="This conversation" className="mb-2.5" />
      <div className="flex flex-col">
        <DataRow label="Messages" value={count(m.messageCount)} />
        <DataRow label="From the assistant" value={count(m.aiMessageCount)} tone="ai" />
        <DataRow label="From people" value={count(m.agentMessageCount)} tone="human" />
        <DataRow label="First reply" value={durationShort(m.firstResponseMs)} />
        <DataRow label="Average reply" value={durationShort(m.avgResponseMs)} />
        {m.resolutionMs > 0 ? <DataRow label="Time to resolve" value={duration(m.resolutionMs)} tone="ok" /> : null}
        <DataRow label="Tokens" value={tokens(m.aiTokens)} />
        <DataRow label="Model cost" value={usd(m.aiCostUsd)} />
      </div>

      {aiStatus?.provider === 'fallback' ? (
        <p className="text-text-dim mt-2.5 text-[0.75rem] leading-relaxed">
          Running on the local fallback provider, so the cost above is zero and the replies come from keyword retrieval
          rather than a model. Set <code className="text-ai font-mono">OPENAI_API_KEY</code> to switch.
        </p>
      ) : null}

      {conversation.csat ? (
        <div className="border-line mt-2.5 border-t pt-2">
          <DataRow
            label="Customer rating"
            value={`${conversation.csat} / 5`}
            tone={conversation.csat >= 4 ? 'ok' : conversation.csat <= 2 ? 'crit' : 'warn'}
          />
          {conversation.resolvedAt ? (
            <p className="mono-label text-text-dim mt-1">resolved {dateTime(conversation.resolvedAt)}</p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

export { Spinner, cn, percent };
