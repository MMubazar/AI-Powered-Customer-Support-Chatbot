'use client';

import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import { gsap, useGSAP } from '@/lib/gsap';
import { DUR, EASE, GSAP_EASE, RISE, SPRING, STAGGER } from '@/lib/motion';
import { useReducedMotion } from '@/components/motion';
import { api, setTokens, useTokenScope } from '@/lib/api';
import { SocketProvider, useSocket, useSocketEvent, useTypingSignal } from '@/lib/socket';
import { clockTime, cn } from '@/lib/format';
import type { Conversation, Faq, Message } from '@/lib/types';
import { isPopulated } from '@/lib/types';
import { Spinner } from '@/components/ui';
import { IconCheck, IconSend, IconSpark } from '@/components/icons';

/*
  The customer-facing chat.

  A separate, deliberately plainer surface from the console. Customers get no
  jargon, no metrics, and no mention of a model — just an answer, an honest signal
  of who is replying, and a visible route to a person. The console's aqua/indigo
  custody language carries over in one place only: the small label above each
  reply, so a customer can tell an assistant answer from a human one without being
  told twice.

  Designed to be dropped in an iframe, so it fills its viewport and scrolls
  internally.

  ── On the motion ──────────────────────────────────────────────────────────────

  This is the one surface in the product where the motion budget is deliberately
  larger than the console's, because the two audiences are opposites. An agent
  sits in the console for eight hours and needs it to hold still. A customer opens
  this once, is probably already annoyed about something, and needs to see that
  the thing is alive and listening.

  So: the opening panel builds itself, messages arrive from the side they came
  from, and the rating strip rises into view when the conversation closes. What is
  *not* here is any motion that delays the customer — the composer is usable on
  the first frame, and every reveal is under half a second.
*/

interface Session {
  customer: { id: string; name: string };
  workspace: { name: string; accent: string; welcomeMessage: string; offlineMessage: string };
  availability: { agentsOnline: number };
}

export default function WidgetPage() {
  return (
    <Suspense fallback={<Centered><Spinner size={16} className="text-ai" /></Centered>}>
      <WidgetBoot />
    </Suspense>
  );
}

function WidgetBoot() {
  const params = useSearchParams();
  const widgetKey = params.get('key') ?? '';

  const [session, setSession] = useState<Session | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Declared before any token is written. The widget preview in Admin runs on the
  // console's own origin, and without this the visitor session would overwrite the
  // admin's.
  useTokenScope('widget');

  useEffect(() => {
    document.body.classList.add('scrollable');
    return () => document.body.classList.remove('scrollable');
  }, []);

  useEffect(() => {
    if (!widgetKey) {
      setError('This chat is missing its workspace key.');
      return;
    }

    (async () => {
      try {
        // A stable per-browser handle so a returning visitor keeps their history
        // instead of appearing as somebody new every time.
        const storageKey = `helix.visitor.${widgetKey.slice(-8)}`;
        let externalId = localStorage.getItem(storageKey);
        if (!externalId) {
          externalId = `v_${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
          localStorage.setItem(storageKey, externalId);
        }

        const result = await api.post<Session & { accessToken: string; refreshToken: string }>(
          '/api/widget/session',
          { widgetKey, externalId },
          { anonymous: true },
        );

        setTokens(result.accessToken, result.refreshToken);
        setSession({ customer: result.customer, workspace: result.workspace, availability: result.availability });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Chat is unavailable right now.');
      }
    })();
  }, [widgetKey]);

  if (error) {
    return (
      <Centered>
        <div className="max-w-xs px-6 text-center">
          <p className="display text-text-mid text-[0.875rem]">Chat is unavailable</p>
          <p className="text-text-dim mt-2 text-[0.8125rem] leading-relaxed">{error}</p>
        </div>
      </Centered>
    );
  }

  if (!session) {
    return (
      <Centered>
        <Spinner size={16} className="text-ai" />
      </Centered>
    );
  }

  return (
    <SocketProvider>
      <WidgetChat session={session} />
    </SocketProvider>
  );
}

function WidgetChat({ session }: { session: Session }) {
  const { joinConversation, status: socketStatus, request, setTyping } = useSocket();

  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [faqs, setFaqs] = useState<Faq[]>([]);
  const [thinking, setThinking] = useState(false);
  const [agentTyping, setAgentTyping] = useState<string | null>(null);
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);
  const [rated, setRated] = useState(false);

  const bottomRef = useRef<HTMLDivElement>(null);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { signal: signalTyping, stop: stopTyping } = useTypingSignal(conversation?.id ?? null);

  // When this session started. A returning customer's earlier transcript is
  // history and appears at rest; anything after this moment arrived while they
  // were looking and slides in from the side that sent it. Set in an effect, so
  // it is never read during server rendering where the clock would disagree.
  const openedAt = useRef(0);
  useEffect(() => {
    openedAt.current = Date.now();
  }, []);

  // ─── Bootstrap ────────────────────────────────────────────────────────────

  useEffect(() => {
    (async () => {
      const result = await api.get<{ conversations: Conversation[]; faqs: Faq[] }>('/api/widget/bootstrap');
      setFaqs(result.faqs);
      const existing = result.conversations[0];
      if (existing) {
        setConversation(existing);
        const transcript = await api.get<{ items: Message[] }>(`/api/conversations/${existing.id}/messages`, {
          limit: 100,
        });
        setMessages(transcript.items);
      }
    })().catch(() => undefined);
  }, []);

  useEffect(() => {
    if (conversation && socketStatus === 'live') joinConversation(conversation.id);
  }, [conversation, socketStatus, joinConversation]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, thinking, agentTyping]);

  // ─── Realtime ─────────────────────────────────────────────────────────────

  useSocketEvent<Message>('message:new', (message) => {
    if (!conversation || message.conversation !== conversation.id || message.internal) return;
    setMessages((prev) => (prev.some((m) => m.id === message.id) ? prev : [...prev, message]));
  });

  useSocketEvent<{ messageId: string; delta: string; conversationId: string }>('message:delta', (payload) => {
    if (payload.conversationId !== conversation?.id) return;
    setMessages((prev) =>
      prev.map((m) => (m.id === payload.messageId ? { ...m, body: m.body + payload.delta, streaming: true } : m)),
    );
  });

  useSocketEvent<{ conversationId: string; message: Message }>('message:done', (payload) => {
    if (payload.conversationId !== conversation?.id) return;
    setMessages((prev) =>
      prev.some((m) => m.id === payload.message.id)
        ? prev.map((m) => (m.id === payload.message.id ? payload.message : m))
        : [...prev, payload.message],
    );
    setThinking(false);
  });

  useSocketEvent<{ conversationId: string; thinking: boolean }>('ai:thinking', (payload) => {
    if (payload.conversationId === conversation?.id) setThinking(payload.thinking);
  });

  useSocketEvent<Conversation>('conversation:updated', (updated) => {
    if (updated.id === conversation?.id) setConversation(updated);
  });

  useSocketEvent<{ conversationId: string; actor: string; name: string; typing: boolean }>('typing', (payload) => {
    if (payload.conversationId !== conversation?.id || payload.actor === 'customer') return;
    if (typingTimer.current) clearTimeout(typingTimer.current);
    if (payload.typing) {
      setAgentTyping(payload.name);
      typingTimer.current = setTimeout(() => setAgentTyping(null), 4000);
    } else {
      setAgentTyping(null);
    }
  });

  // ─── Send ─────────────────────────────────────────────────────────────────

  const send = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed || sending) return;

      setSending(true);
      stopTyping();
      try {
        let active = conversation;
        if (!active) {
          const created = await api.post<{ conversation: Conversation }>('/api/widget/conversations', {});
          active = created.conversation;
          setConversation(active);
          joinConversation(active.id);
        }

        setBody('');

        if (socketStatus === 'live') {
          await request('message:send', { conversationId: active.id, body: trimmed });
        } else {
          const result = await api.post<{ message: Message; reply: Message | null }>(
            `/api/conversations/${active.id}/messages`,
            { body: trimmed },
          );
          setMessages((prev) => [...prev, result.message, ...(result.reply ? [result.reply] : [])]);
        }
      } catch {
        setMessages((prev) => [
          ...prev,
          {
            id: `local-${Date.now()}`,
            conversation: conversation?.id ?? '',
            role: 'system',
            body: 'That message did not send. Check your connection and try again.',
            attachments: [],
            agent: null,
            customer: null,
            ai: null,
            fromSuggestion: false,
            streaming: false,
            internal: false,
            deliveredAt: null,
            readByCustomerAt: null,
            readByAgentAt: null,
            editedAt: null,
            createdAt: new Date().toISOString(),
          },
        ]);
      } finally {
        setSending(false);
      }
    },
    [conversation, sending, socketStatus, request, joinConversation, stopTyping],
  );

  const agent = conversation && isPopulated(conversation.assignedAgent) ? conversation.assignedAgent : null;
  const withPerson = conversation?.handledBy === 'agent';
  const resolved = conversation?.status === 'resolved' || conversation?.status === 'closed';
  const accent = session.workspace.accent;

  return (
    // Fades up from the boot spinner rather than replacing it, so the widget does
    // not flash a different layout at a customer who has just clicked to open it.
    <motion.div
      // Capped and centred. Inside the embed iframe this is a no-op — the frame
      // is already narrow — but it stops the widget from stretching across a
      // whole monitor when /widget is opened directly, which is how it gets
      // demoed and tested.
      className="bg-ink-000 border-line mx-auto flex h-dvh w-full max-w-md flex-col border-x"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: DUR.base, ease: EASE.outCubic }}
    >
      {/* ── Header ────────────────────────────────────────────────────────── */}
      <header className="border-line bg-ink-150 flex shrink-0 items-center gap-2.5 border-b px-3.5 py-2.5">
        <span className="flex flex-col gap-[2px]" aria-hidden>
          <span className="flex gap-[2px]">
            <span className="block h-[3px] w-3" style={{ background: accent }} />
            <span className="bg-human block h-[3px] w-1.5" />
          </span>
          <span className="flex gap-[2px]">
            <span className="block h-[3px] w-1.5" style={{ background: accent }} />
            <span className="bg-human block h-[3px] w-3" />
          </span>
        </span>

        <div className="min-w-0 flex-1">
          <p className="display text-text-hi truncate text-[0.875rem] leading-tight">{session.workspace.name}</p>
          <p className="text-text-dim flex items-center gap-1.5 text-[0.6875rem]">
            {/* Say plainly who is replying. A customer who thinks they have a
                person when they do not gets angry later. */}
            {withPerson ? (
              <>
                <span className="bg-human size-1.5 rounded-[1px]" />
                {agent ? `${agent.name} is helping you` : 'Connecting you with someone'}
              </>
            ) : session.availability.agentsOnline > 0 ? (
              <>
                <span className="bg-ok size-1.5 rounded-[1px]" />
                Assistant replying · people available
              </>
            ) : (
              <>
                <span className="bg-warn size-1.5 rounded-[1px]" />
                Assistant replying · team offline
              </>
            )}
          </p>
        </div>

        {conversation && !withPerson && !resolved ? (
          <button
            onClick={async () => {
              try {
                await api.post(`/api/conversations/${conversation.id}/handoff`, {});
              } catch {
                /* the system message from the server is the confirmation */
              }
            }}
            className="border-line hover:bg-ink-200 text-text-lo hover:text-text-hi shrink-0 rounded-[2px] border px-2 py-1 text-[0.6875rem] transition-colors"
          >
            Talk to a person
          </button>
        ) : null}
      </header>

      {/* ── Transcript ────────────────────────────────────────────────────── */}
      <div
        role="log"
        aria-label="Conversation"
        aria-live="polite"
        aria-relevant="additions"
        className="min-h-0 flex-1 overflow-y-auto px-3.5 py-4"
      >
        {!messages.length ? (
          <Welcome
            workspace={session.workspace}
            faqs={faqs}
            offline={session.availability.agentsOnline === 0}
            onAsk={(question) => void send(question)}
          />
        ) : (
          <div className="flex flex-col gap-3">
            {messages.map((message) => (
              <Bubble
                key={message.id}
                message={message}
                accent={accent}
                arriving={openedAt.current > 0 && new Date(message.createdAt ?? 0).getTime() > openedAt.current}
              />
            ))}

            {/* The waiting indicators cross-fade into each other: "the assistant
                is looking this up" becoming "a person is typing" is one continuous
                reassurance, and the customer should not see it blink. */}
            <AnimatePresence initial={false} mode="wait">
              {thinking ? (
                <motion.div key="thinking" className="flex flex-col gap-1" {...WAITING}>
                  <span className="mono-label" style={{ color: accent }}>
                    assistant
                  </span>
                  <span className="sweep bg-ink-200 block h-[2px] w-24" />
                </motion.div>
              ) : agentTyping ? (
                <motion.div key="typing" className="flex flex-col gap-1" {...WAITING}>
                  <span className="mono-label text-human">{agentTyping}</span>
                  <span className="flex items-center gap-1">
                    {[0, 1, 2].map((i) => (
                      <span
                        key={i}
                        className="bg-text-lo size-1 rounded-[1px]"
                        style={{ animation: `helix-typing 1.1s ease-in-out ${i * 0.14}s infinite` }}
                      />
                    ))}
                  </span>
                </motion.div>
              ) : null}
            </AnimatePresence>
          </div>
        )}
        <div ref={bottomRef} className="h-1" />
      </div>

      {/* ── Rate, once resolved ───────────────────────────────────────────── */}
      {/* Rises out of the bottom edge on its own height, so the transcript above
          it is pushed up rather than covered. A rating prompt that appears over
          the last message reads as an interruption. */}
      <AnimatePresence>
        {resolved && conversation && !rated && !conversation.csat ? (
          <motion.div
            className="shrink-0 overflow-hidden"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: DUR.slow, ease: EASE.outQuint }}
          >
            <RateBar conversationId={conversation.id} onRated={() => setRated(true)} accent={accent} />
          </motion.div>
        ) : null}
      </AnimatePresence>

      {/* ── Composer ──────────────────────────────────────────────────────── */}
      <div className="border-line bg-ink-150 shrink-0 border-t">
        <div className="flex items-end gap-2 px-3 py-2.5">
          <textarea
            value={body}
            onChange={(e) => {
              setBody(e.target.value);
              signalTyping();
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void send(body);
              }
            }}
            rows={1}
            placeholder={resolved ? 'Reply to reopen this conversation' : 'Type your message'}
            aria-label="Your message"
            className="max-h-28 min-h-8 flex-1 resize-none border-transparent bg-transparent px-0 py-1 text-[0.8125rem] leading-relaxed focus:border-transparent focus-visible:outline-none"
          />
          <button
            onClick={() => void send(body)}
            disabled={!body.trim() || sending}
            aria-label="Send"
            className="text-ink-000 flex size-8 shrink-0 items-center justify-center rounded-[2px] transition-[opacity,transform] duration-[110ms] active:scale-[0.94] disabled:opacity-35 disabled:active:scale-100"
            style={{ background: accent }}
          >
            {sending ? <Spinner size={13} /> : <IconSend size={14} />}
          </button>
        </div>
        <p className="text-text-dim px-3 pb-2 text-[0.625rem]">
          {withPerson ? 'You are talking to a person.' : 'An assistant replies first. Ask for a person any time.'}
        </p>
      </div>
    </motion.div>
  );
}

// ─── Pieces ─────────────────────────────────────────────────────────────────

/** Enter and exit for the two "something is coming" indicators. */
const WAITING = {
  initial: { opacity: 0, y: 4 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, transition: { duration: DUR.instant } },
  transition: { duration: DUR.base, ease: EASE.outQuint },
} as const;

/**
 * The opening panel, and the widget's one composed moment.
 *
 * It builds in reading order — the greeting, then the availability notice if there
 * is one, then the suggested questions one after another. That order is the point:
 * a customer who reads the greeting and starts typing has already got what they
 * needed, and a customer who hesitates watches the shortcuts arrive.
 *
 * GSAP rather than a Framer stagger because the parts are heterogeneous — a
 * paragraph, a conditional notice, a list of unknown length — and one timeline
 * over `[data-step]` handles that without threading an index through three
 * different components.
 */
function Welcome({
  workspace,
  faqs,
  offline,
  onAsk,
}: {
  workspace: Session['workspace'];
  faqs: Faq[];
  offline: boolean;
  onAsk: (question: string) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();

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
        stagger: STAGGER.row * 2.5,
        ease: GSAP_EASE.outQuint,
        clearProps: 'opacity,transform',
      });

      return () => tween.kill();
    },
    { scope: ref, dependencies: [reduced, faqs.length] },
  );

  return (
    <div ref={ref} className="flex flex-col gap-4">
      <p data-step className="text-text-mid text-[0.875rem] leading-relaxed">
        {workspace.welcomeMessage || 'Ask us anything.'}
      </p>

      {offline && workspace.offlineMessage ? (
        <p
          data-step
          className="border-warn/35 bg-warn/[0.05] text-text-lo rounded-[2px] border p-2.5 text-[0.8125rem] leading-relaxed"
        >
          {workspace.offlineMessage}
        </p>
      ) : null}

      {faqs.length ? (
        <div>
          <p data-step className="eyebrow mb-2">
            Common questions
          </p>
          <ul className="flex flex-col gap-1">
            {faqs.map((faq) => (
              <li key={faq.id} data-step>
                <button
                  onClick={() => onAsk(faq.question)}
                  className="border-line hover:bg-ink-100 group flex w-full items-center gap-2 rounded-[2px] border px-2.5 py-2 text-left transition-[background-color,border-color,transform] duration-[110ms] active:scale-[0.99]"
                >
                  <span className="text-text-mid group-hover:text-text-hi min-w-0 flex-1 text-[0.8125rem] leading-snug">
                    {faq.question}
                  </span>
                  {/* Nudges toward the direction it will send the question. */}
                  <span className="text-text-dim shrink-0 text-[0.75rem] transition-transform duration-[160ms] group-hover:translate-x-0.5">
                    →
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <p data-step className="text-text-dim mt-2 text-[0.6875rem] leading-relaxed">
            Tap one to ask it, or type your own question below.
          </p>
        </div>
      ) : null}
    </div>
  );
}

function Bubble({
  message,
  accent,
  arriving,
}: {
  message: Message;
  accent: string;
  /** True only for a message that landed after the customer opened the chat. */
  arriving?: boolean;
}) {
  if (message.role === 'system') {
    return (
      <motion.div
        className="flex items-center gap-2.5 py-1"
        initial={arriving ? { opacity: 0 } : false}
        animate={{ opacity: 1 }}
        transition={{ duration: DUR.slow, ease: EASE.outQuint }}
      >
        <span className="bg-line h-px flex-1" />
        <span className="mono-label text-text-dim max-w-[16rem] text-center leading-snug">{message.body}</span>
        <span className="bg-line h-px flex-1" />
      </motion.div>
    );
  }

  const mine = message.role === 'customer';
  const agent = isPopulated(message.agent) ? message.agent : null;

  return (
    // Enters from the side it belongs to — the customer's own message from the
    // right, a reply from the left. In a layout where side already encodes who is
    // speaking, moving along that axis reinforces the one thing the reader needs
    // to know rather than adding a second, unrelated signal.
    <motion.div
      className={cn('flex flex-col gap-1', mine ? 'items-end' : 'items-start')}
      initial={arriving ? { opacity: 0, y: 8, x: mine ? 10 : -10 } : false}
      animate={{ opacity: 1, y: 0, x: 0 }}
      transition={SPRING.glide}
    >
      {!mine ? (
        <span
          className="mono-label flex items-center gap-1"
          style={{ color: message.role === 'ai' ? accent : 'var(--color-human)' }}
        >
          {message.role === 'ai' ? (
            <>
              <IconSpark size={9} />
              assistant
            </>
          ) : (
            (agent?.name ?? 'support')
          )}
        </span>
      ) : null}

      <div
        className={cn(
          'max-w-[85%] rounded-[2px] px-2.5 py-2 text-[0.8125rem] leading-relaxed whitespace-pre-wrap',
          mine ? 'bg-ink-300 text-text-hi' : 'bg-ink-100 border-line text-text-mid border',
        )}
        // Assistant replies get a coloured edge, matching the console's custody
        // language, so the two surfaces tell the same story.
        style={!mine ? { borderLeft: `2px solid ${message.role === 'ai' ? accent : 'var(--color-human)'}` } : undefined}
      >
        {message.body}
        {message.streaming ? <span className="caret ml-0.5 inline-block" style={{ color: accent }}>▍</span> : null}
      </div>

      <span className="mono-label text-text-dim flex items-center gap-1 text-[0.5625rem]">
        {clockTime(message.createdAt)}
        {mine && message.readByAgentAt ? <IconCheck size={8} /> : null}
      </span>
    </motion.div>
  );
}

function RateBar({
  conversationId,
  onRated,
  accent,
}: {
  conversationId: string;
  onRated: () => void;
  accent: string;
}) {
  const [busy, setBusy] = useState(false);

  return (
    <div className="border-line bg-ink-100 shrink-0 border-t px-3.5 py-3">
      <p className="text-text-mid text-[0.8125rem]">How did that go?</p>
      <div className="mt-2 flex gap-1.5">
        {[1, 2, 3, 4, 5].map((rating) => (
          <button
            key={rating}
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await api.post('/api/feedback/csat', { conversationId, rating });
                onRated();
              } finally {
                setBusy(false);
              }
            }}
            className="border-line hover:border-line-bright numeric text-text-mid hover:text-text-hi h-8 flex-1 rounded-[2px] border transition-colors disabled:opacity-40"
            style={rating >= 4 ? { borderColor: `${accent}55` } : undefined}
            aria-label={`Rate ${rating} out of 5`}
          >
            {rating}
          </button>
        ))}
      </div>
      <p className="text-text-dim mt-1.5 text-[0.625rem]">1 is poor, 5 is great.</p>
    </div>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="bg-ink-000 flex h-dvh items-center justify-center">{children}</div>;
}
