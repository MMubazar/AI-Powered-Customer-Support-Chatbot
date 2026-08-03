'use client';

import { useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { useDebounced, useQuery } from '@/lib/useQuery';
import { count, relativeTime } from '@/lib/format';
import type { Customer, Paged } from '@/lib/types';
import { Page } from '@/components/Shell';
import {
  Avatar,
  Badge,
  EmptyState,
  ErrorState,
  Panel,
  PanelHeader,
  SearchInput,
  Segmented,
  Skeleton,
} from '@/components/ui';

/*
  Customers.

  Sorted by last seen rather than alphabetically, because the useful question is
  "who has been in touch" not "who exists". Each row carries the three things an
  agent wants before opening a conversation: how often they contact us, whether
  anything is outstanding, and how satisfied they have been.
*/

type Sort = 'recent' | 'conversations' | 'name';

export default function CustomersPage() {
  const [search, setSearch] = useState('');
  const query = useDebounced(search, 320);
  const [sort, setSort] = useState<Sort>('recent');

  const list = useQuery<Paged<Customer>>(
    (signal) => api.get('/api/customers', { q: query, sort, limit: 50 }, signal),
    [query, sort],
  );

  return (
    <Page
      title="Customers"
      description="Everyone who has contacted support, with their history."
      actions={
        <Segmented
          options={[
            { value: 'recent', label: 'Last seen' },
            { value: 'conversations', label: 'Most contact' },
            { value: 'name', label: 'A–Z' },
          ]}
          value={sort}
          onChange={setSort}
        />
      }
      scroll={false}
    >
      <Panel className="h-full min-h-0">
        <PanelHeader>
          <SearchInput value={search} onChange={setSearch} placeholder="Name, email, company or phone" />
          {list.data ? (
            <span className="numeric text-text-dim shrink-0 text-[0.6875rem]">{count(list.data.total)} total</span>
          ) : null}
        </PanelHeader>

        {list.loading ? (
          <div className="flex flex-col gap-px p-3">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <Skeleton key={i} className="h-11 w-full" />
            ))}
          </div>
        ) : list.error ? (
          <ErrorState message={list.error} onRetry={() => void list.refetch()} />
        ) : !list.data?.items.length ? (
          <EmptyState
            title={query ? 'Nobody matched' : 'No customers yet'}
            detail={
              query
                ? 'Try part of an email address or a company name.'
                : 'Customers are created automatically the first time someone opens the chat widget.'
            }
          />
        ) : (
          <div className="min-h-0 flex-1 overflow-y-auto">
            {/* Column headers, in the same mono vocabulary as the values. */}
            <div className="bg-ink-150 border-line sticky top-0 z-10 hidden items-center gap-3 border-b px-3.5 py-1.5 md:flex">
              <span className="w-[26px] shrink-0" />
              <span className="eyebrow flex-1">Customer</span>
              <span className="eyebrow w-24 text-right">Conversations</span>
              <span className="eyebrow w-16 text-right">Tickets</span>
              <span className="eyebrow w-16 text-right">Rating</span>
              <span className="eyebrow w-20 text-right">Last seen</span>
            </div>

            <ul className="flex flex-col">
              {list.data.items.map((customer) => (
                <li key={customer.id}>
                  <Link
                    href={`/customers/${customer.id}`}
                    className="border-line hover:bg-ink-200 flex items-center gap-3 border-b px-3.5 py-2 transition-colors"
                  >
                    <Avatar name={customer.name} color={customer.avatarColor} size={26} />

                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline gap-2">
                        <span className="text-text-hi truncate text-[0.8125rem]">{customer.name}</span>
                        {customer.isBlocked ? <Badge tone="crit">blocked</Badge> : null}
                        {customer.tags.slice(0, 2).map((tag) => (
                          <Badge key={tag}>{tag}</Badge>
                        ))}
                      </span>
                      <span className="text-text-dim block truncate text-[0.6875rem]">
                        {customer.email || customer.externalId || 'Anonymous visitor'}
                        {customer.company ? ` · ${customer.company}` : ''}
                      </span>
                    </span>

                    <Cell value={count(customer.stats.conversations)} className="w-24" />
                    <Cell value={count(customer.stats.tickets)} className="w-16" />
                    <Cell
                      value={customer.stats.csat !== null ? customer.stats.csat.toFixed(1) : '—'}
                      className="w-16"
                      tone={
                        customer.stats.csat === null
                          ? undefined
                          : customer.stats.csat >= 4.5
                            ? 'ok'
                            : customer.stats.csat < 3.5
                              ? 'warn'
                              : undefined
                      }
                    />
                    <span className="numeric text-text-dim hidden w-20 shrink-0 text-right text-[0.6875rem] md:block">
                      {relativeTime(customer.lastSeenAt)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>

            {list.data.hasMore ? (
              <p className="mono-label text-text-dim border-line border-t px-3 py-2.5 text-center">
                Showing {list.data.items.length} of {count(list.data.total)} — narrow the search to see the rest
              </p>
            ) : null}
          </div>
        )}
      </Panel>
    </Page>
  );
}

function Cell({ value, className, tone }: { value: string; className?: string; tone?: 'ok' | 'warn' }) {
  return (
    <span
      className={`numeric hidden shrink-0 text-right text-[0.8125rem] md:block ${className ?? ''} ${
        tone === 'ok' ? 'text-ok' : tone === 'warn' ? 'text-warn' : 'text-text-mid'
      }`}
    >
      {value}
    </span>
  );
}
