'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import { api } from '@/lib/api';
import { useQuery, useDebounced } from '@/lib/useQuery';
import { useSocketEvent } from '@/lib/socket';
import { cn, relativeTime, titleCase } from '@/lib/format';
import { DUR, EASE, SPRING, STAGGER } from '@/lib/motion';
import type { Conversation, ConversationCounts, Paged } from '@/lib/types';
import { isPopulated } from '@/lib/types';
import { CustodyTrack } from './CustodyTrack';
import {
  Avatar,
  Badge,
  EmptyState,
  ErrorState,
  PanelHeader,
  PriorityBadge,
  Scroller,
  SearchInput,
  Segmented,
  Skeleton,
  StatusDot,
  statusTone,
} from './ui';

/*
  The conversation list.

  Rows are flight strips, not cards: one line of who, one line of what was last
  said, and the custody rail underneath. The rail is what makes the list scannable
  — you can see at a glance which conversations the assistant is still carrying
  and which have already bounced to a person, without reading a single word.

  Updates arrive over the socket. A conversation that changes is patched in place
  and re-sorted rather than triggering a refetch, so the list does not flicker
  while someone is reading it.

  ── On the motion ──────────────────────────────────────────────────────────────

  This is the one list in the console where the animation is load-bearing rather
  than pleasant. The list re-sorts itself under the operator's eyes: a customer
  replies and their conversation jumps to the top. Without motion a row teleports
  and everything below it shifts down by one, and the only way to find out what
  changed is to re-read the list. With it, the row visibly travels, and the answer
  is in peripheral vision.

  So rows animate their reorder, their arrival and their departure — and nothing
  else here does. The selection marker in particular is deliberately left as a
  hard cut: a marker sliding between rows while those rows are themselves sliding
  produces two overlapping motions and neither can be read.
*/

type Scope = 'active' | 'mine' | 'unassigned' | 'all';

export function ConversationList() {
  const params = useParams<{ id?: string }>();
  const selectedId = params?.id;

  const [scope, setScope] = useState<Scope>('active');
  const [search, setSearch] = useState('');
  const query = useDebounced(search, 320);

  const filters = useMemo(() => {
    const base: Record<string, string | number> = { limit: 40, sort: 'recent' };
    if (query) base.q = query;
    if (scope === 'mine') {
      base.agent = 'me';
      base.status = 'active';
    } else if (scope === 'unassigned') {
      base.agent = 'unassigned';
      base.status = 'active';
    } else if (scope === 'active') {
      base.status = 'active';
    } else {
      base.status = 'all';
    }
    return base;
  }, [scope, query]);

  const list = useQuery<Paged<Conversation>>(
    (signal) => api.get('/api/conversations', filters, signal),
    [filters],
  );

  const counts = useQuery<ConversationCounts>((signal) => api.get('/api/conversations/counts', {}, signal), [], {
    pollMs: 60_000,
  });

  /** Patches one conversation in place, keeping the list sorted by recency. */
  const upsert = useCallback(
    (incoming: Conversation) => {
      list.setData((prev) => {
        if (!prev) return prev;
        const without = prev.items.filter((c) => c.id !== incoming.id);
        // A conversation that no longer matches the filter should drop out rather
        // than linger at the top.
        const stillMatches =
          scope === 'all' ||
          ['ai_handling', 'open', 'pending', 'escalated'].includes(incoming.status);
        const items = stillMatches ? [incoming, ...without] : without;
        items.sort((a, b) => new Date(b.lastMessageAt ?? 0).getTime() - new Date(a.lastMessageAt ?? 0).getTime());
        return { ...prev, items: items.slice(0, 60) };
      });
    },
    [list, scope],
  );

  useSocketEvent<Conversation>('conversation:new', (conversation) => {
    upsert(conversation);
    void counts.refetch();
  });
  useSocketEvent<Conversation>('conversation:updated', upsert);
  useSocketEvent<Conversation>('conversation:assigned', upsert);
  useSocketEvent<Conversation>('conversation:resolved', (conversation) => {
    upsert(conversation);
    void counts.refetch();
  });
  useSocketEvent('handoff', () => {
    void counts.refetch();
  });

  // Re-poll when the tab regains focus: a background tab may have missed events
  // if the socket dropped and the browser throttled the reconnect.
  useEffect(() => {
    const onFocus = () => void list.refetch();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const scopes: Array<{ value: Scope; label: string; count?: number }> = [
    { value: 'active', label: 'Open', count: counts.data?.active },
    { value: 'mine', label: 'Mine', count: counts.data?.mine },
    { value: 'unassigned', label: 'Unclaimed', count: counts.data?.unassigned },
    { value: 'all', label: 'All' },
  ];

  return (
    <div className="panel flex h-full min-h-0 flex-col">
      <PanelHeader>
        <SearchInput value={search} onChange={setSearch} placeholder="Reference, subject, last message" />
      </PanelHeader>

      <div className="border-line flex items-center gap-2 border-b px-2.5 py-2">
        <Segmented options={scopes} value={scope} onChange={setScope} className="flex-1" />
      </div>

      {/* Opens and closes on its own height, so the list below it slides rather
          than jumping by 33px the moment a target is missed or cleared. */}
      <AnimatePresence initial={false}>
        {counts.data && counts.data.slaBreached > 0 ? (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: DUR.base, ease: EASE.outQuint }}
            className="shrink-0 overflow-hidden"
          >
            <Link
              href="/conversations"
              onClick={() => setScope('active')}
              className="border-crit/30 bg-crit/[0.06] hover:bg-crit/10 flex items-center gap-2 border-b px-3 py-2 transition-colors"
            >
              <StatusDot tone="crit" live />
              <span className="text-crit text-[0.75rem]">
                <span className="numeric">{counts.data.slaBreached}</span> past the first-reply target
              </span>
            </Link>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {list.loading ? (
        <div className="flex flex-col gap-px p-2.5">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <Skeleton key={i} className="h-[4.5rem] w-full" />
          ))}
        </div>
      ) : list.error ? (
        <ErrorState message={list.error} onRetry={() => void list.refetch()} />
      ) : !list.data?.items.length ? (
        <EmptyState
          title={query ? 'Nothing matched' : 'Nothing here'}
          detail={
            query
              ? 'Try a reference like C-4821, a customer name, or a word from the message.'
              : scope === 'unassigned'
                ? 'Every conversation has an owner.'
                : 'New conversations appear here as they arrive.'
          }
        />
      ) : (
        <Scroller>
          <ul className="flex flex-col">
            {/* `popLayout` takes a departing row out of flow immediately, so the
                rows below close the gap while it fades instead of waiting for it
                to finish and then jumping. */}
            <AnimatePresence initial={false} mode="popLayout">
              {list.data.items.map((conversation, i) => (
                <ConversationRow
                  key={conversation.id}
                  conversation={conversation}
                  selected={conversation.id === selectedId}
                  index={i}
                />
              ))}
            </AnimatePresence>
          </ul>
          {list.data.hasMore ? (
            <p className="mono-label text-text-dim border-line border-t px-3 py-2.5 text-center">
              Showing {list.data.items.length} of {list.data.total} — narrow the search to see the rest
            </p>
          ) : null}
        </Scroller>
      )}
    </div>
  );
}

function ConversationRow({
  conversation,
  selected,
  index,
}: {
  conversation: Conversation;
  selected: boolean;
  index: number;
}) {
  const customer = isPopulated(conversation.customer) ? conversation.customer : null;
  const agent = isPopulated(conversation.assignedAgent) ? conversation.assignedAgent : null;
  const unread = conversation.unreadForAgent > 0;

  return (
    <motion.li
      layout="position"
      // Arrives from above, because that is where new work lands: the list is
      // sorted by recency, so anything new pushes in at the top.
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, x: -10, transition: { duration: DUR.fast, ease: EASE.outCubic } }}
      transition={SPRING.glide}
    >
      <Link
        href={`/conversations/${conversation.id}`}
        aria-current={selected ? 'true' : undefined}
        className={cn(
          'border-line relative flex gap-2.5 border-b px-3 py-2.5 transition-colors',
          selected ? 'bg-ink-300' : 'hover:bg-ink-200',
        )}
      >
        {/* Selection marker on the leading edge, matching the nav rail. */}
        {selected ? <span className="bg-ai absolute inset-y-0 left-0 w-[2px]" aria-hidden /> : null}

        <span className="pt-0.5">
          <Avatar name={customer?.name ?? 'Guest'} color={customer?.avatarColor} size={26} />
        </span>

        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2">
            <span
              className={cn(
                'truncate text-[0.8125rem]',
                unread ? 'text-text-hi font-medium' : 'text-text-mid',
              )}
            >
              {customer?.name ?? 'Guest'}
            </span>
            <span className="numeric text-text-dim shrink-0 text-[0.625rem]">
              {relativeTime(conversation.lastMessageAt)}
            </span>
          </span>

          <span className="mt-0.5 flex items-center gap-1.5">
            <StatusDot
              tone={statusTone(conversation.status)}
              live={conversation.status === 'ai_handling' || conversation.status === 'escalated'}
            />
            <span className="numeric text-text-dim text-[0.625rem]">{conversation.reference}</span>
            <span className="text-text-dim text-[0.625rem]">·</span>
            <span className="mono-label text-text-lo truncate">{titleCase(conversation.category)}</span>
            {agent ? (
              <>
                <span className="text-text-dim text-[0.625rem]">·</span>
                <span className="mono-label text-human truncate">{agent.name.split(' ')[0]}</span>
              </>
            ) : null}
          </span>

          <span
            className={cn(
              'mt-1 block truncate text-[0.75rem] leading-snug',
              unread ? 'text-text-mid' : 'text-text-dim',
            )}
          >
            {conversation.lastMessageRole === 'customer' ? '' : '↩ '}
            {conversation.lastMessagePreview || 'No messages yet'}
          </span>

          <span className="mt-1.5 block">
            {/* Staggered down the list on first load, so forty rails ink in as a
                sweep rather than forty simultaneous redraws. Capped, because past
                half a second the rows at the bottom are just late. */}
            <CustodyTrack segments={conversation.custody} delay={Math.min(index * STAGGER.row, 0.5)} />
          </span>

          {(unread || conversation.slaBreached || conversation.priority === 'urgent') ? (
            <span className="mt-1.5 flex flex-wrap items-center gap-1">
              {unread ? (
                <span className="numeric bg-ai/15 text-ai rounded-[2px] px-1 text-[0.5625rem]">
                  {conversation.unreadForAgent} new
                </span>
              ) : null}
              {conversation.slaBreached ? <Badge tone="crit">SLA missed</Badge> : null}
              {conversation.priority === 'urgent' ? <PriorityBadge priority="urgent" /> : null}
            </span>
          ) : null}
        </span>
      </Link>
    </motion.li>
  );
}
