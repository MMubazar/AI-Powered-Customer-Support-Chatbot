'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { api } from '@/lib/api';
import { useQuery } from '@/lib/useQuery';
import { useSocket, useSocketEvent, useTypingSignal } from '@/lib/socket';
import { useAuth } from '@/lib/auth';
import { cn, durationShort, percent, relativeTime, titleCase } from '@/lib/format';
import type { Attachment, Conversation, Message, Paged, Priority } from '@/lib/types';
import { isPopulated } from '@/lib/types';
import { Thread, rateMessage } from '@/components/Thread';
import { Composer } from '@/components/Composer';
import { Copilot } from '@/components/Copilot';
import { CustodyTrack } from '@/components/CustodyTrack';
import { useToast } from '@/components/Toast';
import {
  Avatar,
  Badge,
  Button,
  ErrorState,
  IconButton,
  Panel,
  PanelHeader,
  PriorityBadge,
  Select,
  Spinner,
  StatusDot,
  statusTone,
} from '@/components/ui';
import { IconCheck, IconHandoff, IconSpark } from '@/components/icons';

/*
  One conversation.

  Three regions: the header states who this is and who holds it, the transcript
  fills the middle, and the copilot sits on the right. The composer is pinned to
  the bottom of the transcript column so it never moves as messages arrive.

  Everything realtime lands here: streamed assistant tokens, typing, read
  receipts, and handoffs. Streaming is applied by patching the message in place —
  the placeholder arrives with `streaming: true`, deltas append to its body, and
  `message:done` replaces it with the server's authoritative text so a dropped
  frame cannot corrupt the transcript.
*/

const PAGE_SIZE = 50;

export default function ConversationPage() {
  const params = useParams<{ id: string }>();
  const conversationId = params.id;

  const toast = useToast();
  const { user, can } = useAuth();
  const { joinConversation, leaveConversation, status: socketStatus, request } = useSocket();
  const { signal: signalTyping, stop: stopTyping } = useTypingSignal(conversationId);

  const [messages, setMessages] = useState<Message[]>([]);
  const [thinking, setThinking] = useState(false);
  const [typing, setTyping] = useState<{ name: string; actor: string } | null>(null);
  const [draft, setDraft] = useState<{ body: string; fromSuggestion: boolean } | null>(null);
  const [older, setOlder] = useState({ loading: false, page: 1, hasMore: false });
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const conversation = useQuery<Conversation>(
    (signal) => api.get(`/api/conversations/${conversationId}`, {}, signal),
    [conversationId],
  );

  const transcript = useQuery<Paged<Message>>(
    (signal) => api.get(`/api/conversations/${conversationId}/messages`, { limit: PAGE_SIZE }, signal),
    [conversationId],
  );

  useEffect(() => {
    if (transcript.data) {
      setMessages(transcript.data.items);
      setOlder({ loading: false, page: 1, hasMore: transcript.data.hasMore });
    }
  }, [transcript.data]);

  // Joining the room also marks the customer's messages read, server-side.
  useEffect(() => {
    if (socketStatus !== 'live') return;
    joinConversation(conversationId);
    return () => leaveConversation(conversationId);
  }, [conversationId, socketStatus, joinConversation, leaveConversation]);

  // ─── Realtime ─────────────────────────────────────────────────────────────

  const isThisConversation = useCallback(
    (payload: { conversationId?: string; conversation?: string }) =>
      (payload.conversationId ?? payload.conversation) === conversationId,
    [conversationId],
  );

  useSocketEvent<Message>('message:new', (message) => {
    if (message.conversation !== conversationId) return;
    setMessages((prev) => (prev.some((m) => m.id === message.id) ? prev : [...prev, message]));
  });

  useSocketEvent<{ conversationId: string; messageId: string; delta: string }>('message:delta', (payload) => {
    if (!isThisConversation(payload)) return;
    setMessages((prev) =>
      prev.map((m) => (m.id === payload.messageId ? { ...m, body: m.body + payload.delta, streaming: true } : m)),
    );
  });

  useSocketEvent<{ conversationId: string; message: Message }>('message:done', (payload) => {
    if (!isThisConversation(payload)) return;
    setMessages((prev) => {
      const exists = prev.some((m) => m.id === payload.message.id);
      // Replace wholesale rather than merging: the server's text is the record.
      return exists ? prev.map((m) => (m.id === payload.message.id ? payload.message : m)) : [...prev, payload.message];
    });
    setThinking(false);
  });

  useSocketEvent<{ conversationId: string; thinking: boolean }>('ai:thinking', (payload) => {
    if (isThisConversation(payload)) setThinking(payload.thinking);
  });

  useSocketEvent<{ conversationId: string; message: string }>('ai:error', (payload) => {
    if (!isThisConversation(payload)) return;
    setThinking(false);
    toast.warn('The assistant could not reply', 'It has been handed to a person.');
  });

  useSocketEvent<Conversation>('conversation:updated', (updated) => {
    if (updated.id === conversationId) conversation.setData(updated);
  });

  useSocketEvent<{ conversationId: string; reason: string; agentName: string | null }>('handoff', (payload) => {
    if (!isThisConversation(payload)) return;
    void conversation.refetch();
    toast.info(
      payload.agentName ? `Handed to ${payload.agentName}` : 'Handed off, waiting for someone to claim it',
      titleCase(payload.reason),
    );
  });

  useSocketEvent<{ conversationId: string; by: string }>('message:read', (payload) => {
    if (!isThisConversation(payload) || payload.by !== 'customer') return;
    const now = new Date().toISOString();
    setMessages((prev) =>
      prev.map((m) =>
        (m.role === 'ai' || m.role === 'agent') && !m.readByCustomerAt ? { ...m, readByCustomerAt: now } : m,
      ),
    );
  });

  useSocketEvent<{ conversationId: string; actor: string; actorId: string; name: string; typing: boolean }>(
    'typing',
    (payload) => {
      if (!isThisConversation(payload) || payload.actorId === user?.id) return;
      if (typingTimer.current) clearTimeout(typingTimer.current);
      if (payload.typing) {
        setTyping({ name: payload.name, actor: payload.actor });
        // A client that disconnects mid-typing never sends the stop, so expire it.
        typingTimer.current = setTimeout(() => setTyping(null), 4000);
      } else {
        setTyping(null);
      }
    },
  );

  // ─── Actions ──────────────────────────────────────────────────────────────

  const send = useCallback(
    async (body: string, options: { internal: boolean; attachments: Attachment[]; fromSuggestion: boolean }) => {
      stopTyping();

      // The socket is the fast path; it echoes the message back through
      // `message:new`, which is also what every other viewer receives.
      if (socketStatus === 'live' && !options.attachments.length) {
        await request('message:send', {
          conversationId,
          body,
          internal: options.internal,
          fromSuggestion: options.fromSuggestion,
        });
        return;
      }

      const message = await api.post<Message>(`/api/conversations/${conversationId}/messages`, {
        body,
        internal: options.internal,
        fromSuggestion: options.fromSuggestion,
        attachments: options.attachments,
      });
      setMessages((prev) => (prev.some((m) => m.id === message.id) ? prev : [...prev, message]));
    },
    [conversationId, socketStatus, request, stopTyping],
  );

  const loadOlder = useCallback(async () => {
    setOlder((prev) => ({ ...prev, loading: true }));
    try {
      const page = older.page + 1;
      const result = await api.get<Paged<Message>>(`/api/conversations/${conversationId}/messages`, {
        limit: PAGE_SIZE,
        page,
      });
      setMessages((prev) => {
        const seen = new Set(prev.map((m) => m.id));
        return [...result.items.filter((m) => !seen.has(m.id)), ...prev];
      });
      setOlder({ loading: false, page, hasMore: result.hasMore });
    } catch {
      setOlder((prev) => ({ ...prev, loading: false }));
    }
  }, [conversationId, older.page]);

  const rate = useCallback(
    async (messageId: string, accurate: boolean) => {
      try {
        await rateMessage(messageId, accurate);
        toast.success(accurate ? 'Marked correct' : 'Marked wrong', 'This feeds the AI accuracy figure.');
        void conversation.refetch();
      } catch (err) {
        toast.error('Could not save that rating', err instanceof Error ? err.message : undefined);
      }
    },
    [toast, conversation],
  );

  const c = conversation.data;

  if (conversation.error && !c) {
    return <ErrorState message={conversation.error} onRetry={() => void conversation.refetch()} />;
  }

  if (!c) {
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner size={16} className="text-ai" />
      </div>
    );
  }

  const customer = isPopulated(c.customer) ? c.customer : null;
  const agent = isPopulated(c.assignedAgent) ? c.assignedAgent : null;
  const mine = agent?.id === user?.id;
  const closed = c.status === 'closed';

  return (
    <div className="bg-line grid h-full min-h-0 gap-px xl:grid-cols-[1fr_20rem]">
      <div className="panel flex min-h-0 min-w-0 flex-col">
        <ConversationHeader
          conversation={c}
          mine={mine}
          canReassign={can('supervisor')}
          onChanged={() => void conversation.refetch()}
        />

        <Thread
          messages={messages}
          loading={transcript.loading}
          thinking={thinking}
          typing={typing}
          onRate={rate}
          hasMore={older.hasMore}
          onLoadMore={() => void loadOlder()}
          loadingMore={older.loading}
        />

        {/* The assistant is answering — an agent typing over it would produce two
            replies to the same question. */}
        {c.handledBy === 'ai' && !closed ? (
          <div className="border-line bg-ai/[0.04] flex flex-wrap items-center gap-2.5 border-t px-3 py-2">
            <StatusDot tone="ai" live />
            <span className="text-text-lo text-[0.75rem]">
              The assistant is handling this. Take it over to reply yourself.
            </span>
            <span className="flex-1" />
            <Button
              variant="secondary"
              icon={<IconHandoff size={12} />}
              onClick={async () => {
                try {
                  await api.post(`/api/conversations/${c.id}/claim`);
                  await conversation.refetch();
                  toast.success('You have this conversation');
                } catch (err) {
                  toast.error('Could not take it over', err instanceof Error ? err.message : undefined);
                }
              }}
            >
              Take over
            </Button>
          </div>
        ) : null}

        <Composer
          onSend={send}
          onTyping={signalTyping}
          disabled={closed}
          disabledReason="This conversation is closed. Reopen it to reply."
          draft={draft}
          onDraftConsumed={() => setDraft(null)}
        />
      </div>

      <div className="hidden min-h-0 xl:block">
        <Copilot
          conversation={c}
          onUseSuggestion={(body) => setDraft({ body, fromSuggestion: true })}
          onChanged={() => void conversation.refetch()}
        />
      </div>
    </div>
  );
}

// ─── Header ─────────────────────────────────────────────────────────────────

function ConversationHeader({
  conversation: c,
  mine,
  canReassign,
  onChanged,
}: {
  conversation: Conversation;
  mine: boolean;
  canReassign: boolean;
  onChanged: () => void;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);

  const customer = isPopulated(c.customer) ? c.customer : null;
  const agent = isPopulated(c.assignedAgent) ? c.assignedAgent : null;
  const department = isPopulated(c.department) ? c.department : null;

  const act = async (label: string, run: () => Promise<unknown>, success: string) => {
    setBusy(label);
    try {
      await run();
      onChanged();
      toast.success(success);
    } catch (err) {
      toast.error('That did not work', err instanceof Error ? err.message : undefined);
    } finally {
      setBusy(null);
    }
  };

  const resolved = c.status === 'resolved' || c.status === 'closed';

  return (
    <header className="border-line flex flex-col gap-2 border-b px-3.5 py-2.5">
      <div className="flex flex-wrap items-start gap-3">
        <Avatar name={customer?.name ?? 'Guest'} color={customer?.avatarColor} size={30} />

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <h1 className="display text-text-hi truncate text-[0.9375rem]">{customer?.name ?? 'Guest'}</h1>
            {customer?.company ? <span className="text-text-lo text-[0.75rem]">{customer.company}</span> : null}
            <span className="numeric text-text-dim text-[0.6875rem]">{c.reference}</span>
          </div>

          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            <Badge tone={c.handledBy === 'ai' ? 'ai' : 'human'}>
              <StatusDot tone={statusTone(c.status)} live={!resolved} />
              {c.handledBy === 'ai' ? 'assistant' : (agent?.name ?? 'unclaimed')}
            </Badge>
            <Badge>{titleCase(c.category)}</Badge>
            {c.categorySource === 'ai' ? (
              <Badge tone="ai" title="Classified by the assistant. Change it to override.">
                <IconSpark size={9} />
                auto
              </Badge>
            ) : null}
            {c.priority !== 'normal' ? <PriorityBadge priority={c.priority} /> : null}
            {department ? <Badge>{department.name}</Badge> : null}
            {c.slaBreached ? <Badge tone="crit">first reply overdue</Badge> : null}
            {c.csat ? <Badge tone={c.csat >= 4 ? 'ok' : 'warn'}>rated {c.csat}/5</Badge> : null}
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          {!mine && c.handledBy === 'agent' && !resolved ? (
            <Button
              variant="secondary"
              loading={busy === 'claim'}
              onClick={() => act('claim', () => api.post(`/api/conversations/${c.id}/claim`), 'You have this conversation')}
            >
              Claim
            </Button>
          ) : null}

          {c.handledBy === 'agent' && !resolved ? (
            <Button
              variant="ghost"
              loading={busy === 'return'}
              onClick={() =>
                act('return', () => api.post(`/api/conversations/${c.id}/return-to-ai`), 'Back with the assistant')
              }
              title="Give this back to the assistant for follow-up questions"
            >
              To assistant
            </Button>
          ) : null}

          {!resolved ? (
            <Button
              variant="primary"
              icon={<IconCheck size={12} />}
              loading={busy === 'resolve'}
              onClick={() =>
                act('resolve', () => api.post(`/api/conversations/${c.id}/status`, { status: 'resolved' }), 'Marked resolved')
              }
            >
              Resolve
            </Button>
          ) : (
            <Button
              variant="ghost"
              loading={busy === 'reopen'}
              onClick={() =>
                act('reopen', () => api.post(`/api/conversations/${c.id}/status`, { status: 'open' }), 'Reopened')
              }
            >
              Reopen
            </Button>
          )}
        </div>
      </div>

      {/* The custody track at full width, annotated. This is the header's real
          content: it answers "what happened here" before you read anything. */}
      <CustodyTrack segments={c.custody} size="lg" annotated />

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Meta label="opened" value={relativeTime(c.createdAt)} />
        <Meta label="first reply" value={durationShort(c.metrics.firstResponseMs)} />
        <Meta label="avg reply" value={durationShort(c.metrics.avgResponseMs)} />
        <Meta label="messages" value={String(c.metrics.messageCount)} />
        {c.aiVerdict !== 'unrated' ? (
          <Meta label="ai verdict" value={c.aiVerdict} tone={c.aiVerdict === 'accurate' ? 'ok' : 'crit'} />
        ) : null}

        <span className="flex-1" />

        {canReassign ? <CategoryPicker conversation={c} onChanged={onChanged} /> : null}
        {canReassign ? <PriorityPicker conversation={c} onChanged={onChanged} /> : null}
        <Link href={`/customers/${customer?.id ?? ''}`} className="mono-label text-text-dim hover:text-ai transition-colors">
          customer history →
        </Link>
      </div>
    </header>
  );
}

function Meta({ label, value, tone }: { label: string; value: string; tone?: 'ok' | 'crit' }) {
  return (
    <span className="flex items-baseline gap-1">
      <span className="mono-label text-text-dim">{label}</span>
      <span
        className={cn(
          'numeric text-[0.6875rem]',
          tone === 'ok' ? 'text-ok' : tone === 'crit' ? 'text-crit' : 'text-text-mid',
        )}
      >
        {value}
      </span>
    </span>
  );
}

function CategoryPicker({ conversation, onChanged }: { conversation: Conversation; onChanged: () => void }) {
  const { organization } = useAuth();
  const toast = useToast();
  const categories = organization?.categories ?? [];

  return (
    <Select
      value={conversation.category}
      aria-label="Category"
      className="h-6 w-28 text-[0.6875rem]"
      onChange={async (e) => {
        try {
          await api.patch(`/api/conversations/${conversation.id}`, { category: e.target.value });
          onChanged();
        } catch (err) {
          toast.error('Could not change the category', err instanceof Error ? err.message : undefined);
        }
      }}
    >
      {categories.map((category) => (
        <option key={category} value={category}>
          {titleCase(category)}
        </option>
      ))}
    </Select>
  );
}

const PRIORITIES: Priority[] = ['low', 'normal', 'high', 'urgent'];

function PriorityPicker({ conversation, onChanged }: { conversation: Conversation; onChanged: () => void }) {
  const toast = useToast();
  return (
    <Select
      value={conversation.priority}
      aria-label="Priority"
      className="h-6 w-24 text-[0.6875rem]"
      onChange={async (e) => {
        try {
          await api.patch(`/api/conversations/${conversation.id}`, { priority: e.target.value });
          onChanged();
        } catch (err) {
          toast.error('Could not change the priority', err instanceof Error ? err.message : undefined);
        }
      }}
    >
      {PRIORITIES.map((priority) => (
        <option key={priority} value={priority}>
          {titleCase(priority)}
        </option>
      ))}
    </Select>
  );
}