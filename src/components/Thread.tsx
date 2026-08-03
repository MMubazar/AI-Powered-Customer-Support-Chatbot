'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { api, assetUrl } from '@/lib/api';
import { useToast } from './Toast';
import { DUR, EASE } from '@/lib/motion';
import { bytes, clockTime, cn, dateTime, duration, percent, tokens, usd } from '@/lib/format';
import type { Message } from '@/lib/types';
import { isPopulated } from '@/lib/types';
import { Badge, Button, EmptyState, Skeleton, StatusDot } from './ui';
import { IconCheck, IconSpark, IconThumbDown, IconThumbUp } from './icons';

/*
  The transcript.

  Not chat bubbles. Bubbles waste horizontal space, make long replies hard to
  scan, and force every message into a left/right binary that cannot express four
  roles. This is a transcript: a fixed mono gutter naming the speaker and the
  time, and the message body in a single column beside it.

  Custody colour does the work a bubble alignment would. An assistant reply has an
  aqua edge, an agent reply an indigo one, a customer message none. Reading down
  the left edge tells you the shape of the conversation before you read a word.

  ── On the motion ──────────────────────────────────────────────────────────────

  This is the surface an agent reads all day, and the place where restraint costs
  the most to get wrong. Two rules.

  History does not animate. Loading a conversation, or paging in earlier messages,
  puts them on screen with no motion at all — animating a hundred messages the
  agent is about to read is noise between them and the text.

  Only a message that arrives *while you are watching* animates, and only enough to
  say "this is new": a short slide up from the bottom edge it came from. Everything
  after that — the streaming caret, the thinking sweep, the typing dots — was
  already here and is left alone, because each of those is a state indicator whose
  motion means something specific.
*/

interface ThreadProps {
  messages: Message[];
  loading: boolean;
  /** Set while the assistant is generating, before the first token lands. */
  thinking: boolean;
  typing: { name: string; actor: string } | null;
  /** Set once the customer has read the latest outgoing message. */
  onRate?: (messageId: string, accurate: boolean) => void;
  hasMore?: boolean;
  onLoadMore?: () => void;
  loadingMore?: boolean;
}

export function Thread({
  messages,
  loading,
  thinking,
  typing,
  onRate,
  hasMore,
  onLoadMore,
  loadingMore,
}: ThreadProps) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const [pinned, setPinned] = useState(true);

  /*
    The moment the agent opened this transcript. Anything stamped after it arrived
    while they were watching and animates; anything before is history and does not.

    A timestamp rather than a set of seen ids, for two reasons. It classifies
    correctly in both directions — messages paged in by "load earlier" are older,
    so they are silently history, which a seen-set would get wrong. And it is a
    pure read during render, where accumulating ids into a ref would be a mutation
    that React's double-invoked development render gets to observe.

    Set in an effect rather than an initialiser so it is never read during server
    rendering, where `Date.now()` would disagree with the client and hydration
    would mismatch on the inline styles Framer writes for an initial state.
  */
  const openedAt = useRef(0);
  useEffect(() => {
    openedAt.current = Date.now();
  }, []);

  // Stick to the bottom while the user is already there, but never yank them
  // back down if they have scrolled up to read history.
  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const onScroll = () => {
      const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
      setPinned(distance < 80);
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (pinned) bottomRef.current?.scrollIntoView({ block: 'end' });
  }, [messages, thinking, typing, pinned]);

  const grouped = useMemo(() => groupByDay(messages), [messages]);

  if (loading) {
    return (
      <div className="flex flex-1 flex-col gap-4 p-4">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex gap-3">
            <Skeleton className="h-3 w-16 shrink-0" />
            <Skeleton className="h-12 flex-1" />
          </div>
        ))}
      </div>
    );
  }

  if (!messages.length) {
    return (
      <EmptyState
        title="No messages yet"
        detail="The transcript appears here as soon as either side says something."
      />
    );
  }

  return (
    // A live-updating transcript is a log region: assistive tech should announce
    // arriving messages without re-reading the history.
    <div
      ref={scrollerRef}
      role="log"
      aria-label="Conversation transcript"
      aria-live="polite"
      aria-relevant="additions"
      className="well min-h-0 flex-1 overflow-y-auto overscroll-contain"
    >
      {hasMore ? (
        <div className="flex justify-center p-3">
          <Button variant="ghost" onClick={onLoadMore} loading={loadingMore}>
            Load earlier messages
          </Button>
        </div>
      ) : null}

      <div className="flex flex-col">
        {grouped.map((group) => (
          <div key={group.day}>
            <DayDivider label={group.day} />
            {group.messages.map((message, i) => (
              <MessageRow
                key={message.id}
                message={message}
                // Consecutive messages from the same speaker drop the gutter
                // label, so a multi-part reply reads as one utterance.
                continued={
                  i > 0 &&
                  group.messages[i - 1].role === message.role &&
                  speakerKey(group.messages[i - 1]) === speakerKey(message)
                }
                arriving={
                  openedAt.current > 0 && new Date(message.createdAt ?? 0).getTime() > openedAt.current
                }
                onRate={onRate}
              />
            ))}
          </div>
        ))}

        {/* The assistant's two waiting states swap between each other — searching
            the knowledge base, then a person typing. Cross-fading them keeps that
            as one continuous "something is coming" signal instead of a flicker
            between two indicators. */}
        <AnimatePresence initial={false} mode="wait">
          {thinking ? (
            <ThinkingRow key="thinking" />
          ) : typing ? (
            <TypingRow key="typing" name={typing.name} />
          ) : null}
        </AnimatePresence>
      </div>

      <div ref={bottomRef} className="h-3" />

      <AnimatePresence>
        {!pinned ? (
          <motion.button
            onClick={() => {
              setPinned(true);
              bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
            }}
            className="bg-ink-200 border-line hover:bg-ink-300 sticky bottom-3 left-1/2 z-10 rounded-[2px] border px-2.5 py-1"
            // The x offset that used to be a `-translate-x-1/2` utility is folded
            // into the animated transform: a class-based translate and an animated
            // one write the same property, and the animation would win and shove
            // the button off-centre.
            initial={{ opacity: 0, y: 6, x: '-50%' }}
            animate={{ opacity: 1, y: 0, x: '-50%' }}
            exit={{ opacity: 0, y: 4, x: '-50%', transition: { duration: DUR.fast } }}
            transition={{ duration: DUR.base, ease: EASE.outQuint }}
          >
            <span className="mono-label text-text-mid">jump to latest ↓</span>
          </motion.button>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

// ─── Rows ───────────────────────────────────────────────────────────────────

function MessageRow({
  message,
  continued,
  arriving,
  onRate,
}: {
  message: Message;
  continued: boolean;
  /** True only for a message that landed after the agent opened this transcript. */
  arriving?: boolean;
  onRate?: (messageId: string, accurate: boolean) => void;
}) {
  if (message.role === 'system') return <SystemRow message={message} arriving={arriving} />;

  const agent = isPopulated(message.agent) ? message.agent : null;
  const customer = isPopulated(message.customer) ? message.customer : null;

  const speaker =
    message.role === 'ai' ? 'assistant' : message.role === 'agent' ? (agent?.name ?? 'agent') : (customer?.name ?? 'customer');

  const edge =
    message.role === 'ai' ? 'border-l-ai' : message.role === 'agent' ? 'border-l-human' : 'border-l-transparent';

  return (
    <motion.article
      className={cn(
        'group relative flex gap-3 border-l-2 py-1.5 pr-4 pl-3.5 transition-colors',
        edge,
        message.internal && 'bg-warn/[0.04] border-l-warn',
        'hover:bg-ink-100/60',
        continued ? 'pt-0.5' : 'pt-3',
      )}
      // `false` is not "animate from nothing" — it tells Framer to skip the
      // enter entirely and render at rest, which is what a transcript of
      // history needs. Only a live arrival gets the short lift.
      initial={arriving ? { opacity: 0, y: 8 } : false}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: DUR.base, ease: EASE.outQuint }}
    >
      {/* Gutter: who and when, in mono so every row lines up. */}
      <div className="w-[5.5rem] shrink-0 pt-[2px] text-right sm:w-24">
        {continued ? (
          <span className="numeric text-text-dim text-[0.625rem] opacity-0 transition-opacity group-hover:opacity-100">
            {clockTime(message.createdAt)}
          </span>
        ) : (
          <>
            <span
              className={cn(
                'mono-label block truncate',
                message.role === 'ai' ? 'text-ai' : message.role === 'agent' ? 'text-human' : 'text-text-mid',
              )}
              title={speaker}
            >
              {speaker}
            </span>
            <span className="numeric text-text-dim block text-[0.625rem]" title={dateTime(message.createdAt)}>
              {clockTime(message.createdAt)}
            </span>
          </>
        )}
      </div>

      <div className="min-w-0 flex-1">
        {message.internal && !continued ? (
          <Badge tone="warn" className="mb-1">
            internal note · not sent to the customer
          </Badge>
        ) : null}
        {message.fromSuggestion && !continued ? (
          <Badge tone="ai" className="mb-1">
            <IconSpark size={9} />
            sent from a suggestion
          </Badge>
        ) : null}

        {message.body ? (
          <div className="text-text-mid text-[0.8125rem] leading-relaxed whitespace-pre-wrap">
            {message.body}
            {message.streaming ? <span className="caret text-ai ml-0.5 inline-block">▍</span> : null}
          </div>
        ) : message.streaming ? (
          <span className="caret text-ai inline-block text-[0.8125rem]">▍</span>
        ) : null}

        {message.attachments.length ? <Attachments attachments={message.attachments} /> : null}

        {message.ai ? <AiFooter message={message} onRate={onRate} /> : null}

        {/* Read receipt on outgoing messages only — an agent does not need a
            receipt for the customer's own message. */}
        {(message.role === 'ai' || message.role === 'agent') && !message.internal ? (
          <div className="mt-1 flex items-center gap-1.5">
            {message.readByCustomerAt ? (
              <span className="mono-label text-text-dim flex items-center gap-1" title={`Read ${dateTime(message.readByCustomerAt)}`}>
                <IconCheck size={9} />
                read
              </span>
            ) : message.streaming ? null : (
              <span className="mono-label text-text-dim opacity-0 transition-opacity group-hover:opacity-100">
                delivered
              </span>
            )}
          </div>
        ) : null}
      </div>
    </motion.article>
  );
}

/** Model accounting under an assistant reply. Collapsed to one line by default. */
function AiFooter({ message, onRate }: { message: Message; onRate?: (id: string, accurate: boolean) => void }) {
  const [open, setOpen] = useState(false);
  const [rated, setRated] = useState<boolean | null>(null);
  const ai = message.ai!;

  if (message.streaming) return null;

  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1">
      <button
        onClick={() => setOpen((v) => !v)}
        className="mono-label text-text-dim hover:text-text-lo flex items-center gap-1.5 transition-colors"
        aria-expanded={open}
      >
        <span>{ai.cached ? 'cached' : ai.model}</span>
        <span className="bg-line h-2 w-px" />
        <span>{duration(ai.latencyMs)}</span>
        {ai.confidence !== null ? (
          <>
            <span className="bg-line h-2 w-px" />
            <span className={ai.confidence >= 0.75 ? 'text-ai' : 'text-warn'}>
              {percent(ai.confidence * 100)} match
            </span>
          </>
        ) : null}
      </button>

      {/* Rating is the only input to the AI accuracy metric, so it lives right
          next to the reply being judged. */}
      {onRate && rated === null ? (
        <span className="flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
          <button
            onClick={() => {
              onRate(message.id, true);
              setRated(true);
            }}
            className="text-text-dim hover:text-ok p-0.5 transition-colors"
            aria-label="This reply was correct"
            title="Correct"
          >
            <IconThumbUp size={11} />
          </button>
          <button
            onClick={() => {
              onRate(message.id, false);
              setRated(false);
            }}
            className="text-text-dim hover:text-crit p-0.5 transition-colors"
            aria-label="This reply was wrong"
            title="Wrong"
          >
            <IconThumbDown size={11} />
          </button>
        </span>
      ) : rated !== null ? (
        <span className={cn('mono-label', rated ? 'text-ok' : 'text-crit')}>
          {rated ? 'marked correct' : 'marked wrong'}
        </span>
      ) : null}

      {/* Expands on its own height so the messages below it are pushed rather
          than jumped past — the agent's eye stays on the reply they were reading. */}
      <AnimatePresence initial={false}>
        {open ? (
          <motion.div
            className="border-line bg-ink-100 mt-1 w-full overflow-hidden rounded-[2px] border p-2.5"
            initial={{ height: 0, opacity: 0, marginTop: 0, paddingTop: 0, paddingBottom: 0 }}
            animate={{ height: 'auto', opacity: 1, marginTop: 4, paddingTop: 10, paddingBottom: 10 }}
            exit={{ height: 0, opacity: 0, marginTop: 0, paddingTop: 0, paddingBottom: 0 }}
            transition={{ duration: DUR.base, ease: EASE.outQuint }}
          >
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-4">
              <Cell label="prompt" value={tokens(ai.promptTokens)} />
              <Cell label="completion" value={tokens(ai.completionTokens)} />
              <Cell label="cost" value={ai.cached ? 'cached' : usd(ai.costUsd)} />
              <Cell label="provider" value={ai.provider} />
            </div>
            {ai.sources.length ? (
              <div className="border-line mt-2.5 border-t pt-2">
                <p className="eyebrow mb-1.5">Answered from</p>
                <ul className="flex flex-col gap-1">
                  {ai.sources.map((source, i) => (
                    <li key={i} className="flex items-baseline justify-between gap-3">
                      <span className="text-text-mid truncate text-[0.75rem]">{source.title}</span>
                      <span className="numeric text-text-dim shrink-0 text-[0.625rem]">{source.score.toFixed(2)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className="text-text-dim mt-2 text-[0.75rem]">No knowledge base entries were quoted.</p>
            )}
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

function Cell({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="mono-label text-text-dim text-[0.5625rem]">{label}</p>
      <p className="numeric text-text-hi text-[0.75rem]">{value}</p>
    </div>
  );
}

function Attachments({ attachments }: { attachments: Message['attachments'] }) {
  return (
    <div className="mt-2 flex flex-wrap gap-1.5">
      {attachments.map((attachment, i) =>
        attachment.kind === 'image' ? (
          <a
            key={i}
            href={assetUrl(attachment.url)}
            target="_blank"
            rel="noreferrer"
            className="border-line hover:border-line-bright block overflow-hidden rounded-[2px] border transition-colors"
          >
            {/* Plain img: the API host is arbitrary and these are small
                agent-facing thumbnails, so the optimiser earns nothing here. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={assetUrl(attachment.url)}
              alt={attachment.name}
              className="max-h-40 max-w-[14rem] object-cover"
              loading="lazy"
            />
          </a>
        ) : attachment.kind === 'audio' ? (
          <audio key={i} controls src={assetUrl(attachment.url)} className="h-8 max-w-[16rem]">
            <a href={assetUrl(attachment.url)}>{attachment.name}</a>
          </audio>
        ) : (
          <a
            key={i}
            href={assetUrl(attachment.url)}
            target="_blank"
            rel="noreferrer"
            className="border-line hover:border-line-bright bg-ink-100 flex items-center gap-2 rounded-[2px] border px-2 py-1.5 transition-colors"
          >
            <span className="text-text-mid max-w-[12rem] truncate text-[0.75rem]">{attachment.name}</span>
            <span className="numeric text-text-dim text-[0.625rem]">{bytes(attachment.size)}</span>
          </a>
        ),
      )}
    </div>
  );
}

/**
 * Platform narration: handoffs, assignments, returns to the assistant.
 *
 * A live handoff is the most consequential thing that happens in a transcript, so
 * its rules draw outward from the centre as the row lands. It is the only message
 * type that gets more than a fade, and only when it happens in front of you.
 */
function SystemRow({ message, arriving }: { message: Message; arriving?: boolean }) {
  return (
    <motion.div
      className="flex items-center gap-3 px-4 py-3"
      initial={arriving ? { opacity: 0 } : false}
      animate={{ opacity: 1 }}
      transition={{ duration: DUR.base, ease: EASE.outQuint }}
    >
      <motion.span
        className="bg-line h-px flex-1 origin-right"
        initial={arriving ? { scaleX: 0 } : false}
        animate={{ scaleX: 1 }}
        transition={{ duration: DUR.slow, ease: EASE.outQuint }}
      />
      <span className="mono-label text-text-dim max-w-md text-center leading-snug">{message.body}</span>
      <span className="numeric text-text-dim shrink-0 text-[0.625rem]">{clockTime(message.createdAt)}</span>
      <motion.span
        className="bg-line h-px flex-1 origin-left"
        initial={arriving ? { scaleX: 0 } : false}
        animate={{ scaleX: 1 }}
        transition={{ duration: DUR.slow, ease: EASE.outQuint }}
      />
    </motion.div>
  );
}

function DayDivider({ label }: { label: string }) {
  return (
    <div className="bg-ink-050/95 sticky top-0 z-10 flex items-center gap-3 px-4 py-2 backdrop-blur-sm">
      <span className="bg-line h-px flex-1" />
      <span className="eyebrow">{label}</span>
      <span className="bg-line h-px flex-1" />
    </div>
  );
}

/*
  The two waiting states share an enter and exit so they can cross-fade into each
  other. Their internal indicators — the sweep and the typing dots — are left on
  CSS keyframes: each is a continuous "still working" signal that has to keep
  running for as long as it takes, which is a loop, not a transition.
*/
const WAITING = {
  initial: { opacity: 0, y: 4 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, transition: { duration: DUR.instant } },
  transition: { duration: DUR.base, ease: EASE.outQuint },
} as const;

function ThinkingRow() {
  return (
    <motion.div className="border-l-ai flex gap-3 border-l-2 py-2 pr-4 pl-3.5" {...WAITING}>
      <div className="w-[5.5rem] shrink-0 pt-[2px] text-right sm:w-24">
        <span className="mono-label text-ai">assistant</span>
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <span className="mono-label text-text-lo">searching the knowledge base</span>
        {/* An indeterminate sweep on a hairline: honest about not knowing how long. */}
        <span className="sweep bg-ink-200 block h-[2px] w-32" />
      </div>
    </motion.div>
  );
}

function TypingRow({ name }: { name: string }) {
  return (
    <motion.div className="flex gap-3 py-2 pr-4 pl-3.5" {...WAITING}>
      <div className="w-[5.5rem] shrink-0 text-right sm:w-24">
        <span className="mono-label text-text-lo truncate">{name}</span>
      </div>
      <span className="flex items-center gap-1 pt-1.5" aria-label={`${name} is typing`}>
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className="bg-text-lo size-1 rounded-[1px]"
            style={{ animation: `helix-typing 1.1s ease-in-out ${i * 0.14}s infinite` }}
          />
        ))}
      </span>
    </motion.div>
  );
}

// ─── Helpers ────────────────────────────────────────────────────────────────

function speakerKey(message: Message): string {
  if (message.role === 'agent') return `agent:${isPopulated(message.agent) ? message.agent.id : String(message.agent)}`;
  return message.role;
}

function groupByDay(messages: Message[]): Array<{ day: string; messages: Message[] }> {
  const groups: Array<{ day: string; messages: Message[] }> = [];
  const today = new Date().toDateString();
  const yesterday = new Date(Date.now() - 86_400_000).toDateString();

  for (const message of messages) {
    const date = new Date(message.createdAt ?? Date.now());
    const key = date.toDateString();
    const label =
      key === today
        ? 'Today'
        : key === yesterday
          ? 'Yesterday'
          : date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });

    const last = groups[groups.length - 1];
    if (last?.day === label) last.messages.push(message);
    else groups.push({ day: label, messages: [message] });
  }
  return groups;
}

/** Records a per-reply accuracy rating. Exposed so the page can wire the toast. */
export async function rateMessage(messageId: string, accurate: boolean): Promise<void> {
  await api.post(`/api/feedback/messages/${messageId}`, {
    accurate,
    // A rating of "wrong" needs a reason server-side; the transcript's thumb-down
    // is a fast signal, so it defaults to the least presumptuous option.
    ...(accurate ? {} : { reason: 'other' }),
  });
}

export { useToast };
