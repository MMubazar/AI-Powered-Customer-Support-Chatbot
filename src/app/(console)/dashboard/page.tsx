'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { useQuery } from '@/lib/useQuery';
import { useSocketEvent } from '@/lib/socket';
import { useAuth } from '@/lib/auth';
import {
  cn,
  count,
  duration,
  durationShort,
  HANDOFF_LABEL,
  percent,
  relativeTime,
  titleCase,
  tokens,
  usd,
} from '@/lib/format';
import type { AgentPerformance, Breakdown, Conversation, Overview, TimeseriesPoint } from '@/lib/types';
import { isPopulated } from '@/lib/types';
import { Metric, MetricRow } from '@/components/Metric';
import { Cluster, Reveal } from '@/components/motion';
import { STAGGER } from '@/lib/motion';
import { CustodyBand, CustodyTrack } from '@/components/CustodyTrack';
import { BarList, ColumnChart, Meter } from '@/components/charts';
import {
  Avatar,
  Badge,
  Button,
  CustodyBadge,
  EmptyState,
  ErrorState,
  Panel,
  PanelHeader,
  PriorityBadge,
  Scroller,
  Segmented,
  Skeleton,
  StatusDot,
  statusTone,
} from '@/components/ui';
import { IconRefresh, IconSpark } from '@/components/icons';

/*
  The dashboard.

  Ordered by what a support lead actually asks, in order: is anything on fire
  right now, how did the assistant do, what is it costing, and who on the team is
  carrying the load. The live queue sits above the historical charts for that
  reason — a 30-day trend is never the most urgent thing on the screen.

  ── On the motion ──────────────────────────────────────────────────────────────

  The screen powers on rather than fading in, in the same reading order the layout
  is built in. One light runs the hairline gutters of the metric row while the tiles'
  contents rise into place; as they settle, the readouts count to their values and
  the sparklines draw. The clusters below arrive after, each offset a little further
  down the page, and the custody band and charts draw along their own axes. The team
  panel at the bottom waits until it is scrolled to.

  The panels themselves never move — they are what makes the gutters 1px wide, and
  fading one turns its gutter into a slab. See the note in `Cluster`.

  Only the top cluster carries the gutter sweep. It is the screen's opening, and a
  light in every cluster would stop being an event and become a texture.

  Nothing here replays on a poll. The dashboard refreshes itself every sixty seconds
  and a lead leaves it open on a second monitor for the whole day; a dashboard that
  re-animated every minute would be unusable as ambient information. The one thing
  that does animate on new data is the readouts when the window changes, because
  the operator asked for that.
*/

type Window = '1' | '7' | '30';

const WINDOWS: Array<{ value: Window; label: string }> = [
  { value: '1', label: '24h' },
  { value: '7', label: '7d' },
  { value: '30', label: '30d' },
];

export default function DashboardPage() {
  const { user, aiStatus } = useAuth();
  const [days, setDays] = useState<Window>('7');

  const overview = useQuery<Overview>((signal) => api.get('/api/analytics/overview', { days }, signal), [days], {
    pollMs: 60_000,
  });

  const series = useQuery<{ series: TimeseriesPoint[] }>(
    (signal) => api.get('/api/analytics/timeseries', { days, interval: days === '1' ? 'hour' : 'day' }, signal),
    [days],
  );

  const breakdown = useQuery<Breakdown>((signal) => api.get('/api/analytics/breakdown', { days }, signal), [days]);

  const agents = useQuery<{ agents: AgentPerformance[] }>(
    (signal) => api.get('/api/analytics/agents', { days: 30 }, signal),
    [],
  );

  const live = useQuery<{ items: Conversation[] }>(
    (signal) => api.get('/api/conversations', { status: 'active', limit: 8, sort: 'recent' }, signal),
    [],
  );

  // The live panel has to move on its own, or the "live" label is a lie.
  useSocketEvent('conversation:new', () => void live.refetch());
  useSocketEvent('conversation:updated', () => void live.refetch());
  useSocketEvent('handoff', () => {
    void live.refetch();
    void overview.refetch();
  });

  const columns = useMemo(
    () => (series.data?.series ?? []).map((p) => ({ key: p.key, ai: p.openedAi, agent: p.openedAgent })),
    [series.data],
  );

  const volumeSeries = useMemo(() => (series.data?.series ?? []).map((p) => p.opened), [series.data]);
  const resolvedSeries = useMemo(() => (series.data?.series ?? []).map((p) => p.resolved), [series.data]);
  const responseSeries = useMemo(
    () => (series.data?.series ?? []).map((p) => p.avgFirstResponseMs).filter((v) => v > 0),
    [series.data],
  );

  const o = overview.data;
  const greeting = new Date().getHours() < 12 ? 'Good morning' : new Date().getHours() < 18 ? 'Good afternoon' : 'Good evening';

  if (overview.error && !o) {
    return <ErrorState message={overview.error} onRetry={() => void overview.refetch()} />;
  }

  return (
    <div className="h-full overflow-y-auto">
      {/* ── Header ────────────────────────────────────────────────────────── */}
      <div className="border-line flex flex-wrap items-end justify-between gap-3 border-b px-4 py-3">
        <div>
          <h1 className="display text-text-hi text-[1rem] leading-tight">
            {greeting}, {user?.name.split(' ')[0]}
          </h1>
          <p className="text-text-lo mt-0.5 text-[0.8125rem]">
            {o ? (
              <>
                <span className="numeric text-text-hi">{o.liveQueue.total}</span> open now ·{' '}
                <span className="numeric text-text-hi">{count(o.volume.total)}</span> conversations in the last{' '}
                {days === '1' ? '24 hours' : `${days} days`}
              </>
            ) : (
              'Loading'
            )}
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <Segmented options={WINDOWS} value={days} onChange={setDays} />
          <Button
            variant="ghost"
            icon={<IconRefresh size={13} />}
            loading={overview.refreshing}
            onClick={() => {
              void overview.refetch();
              void series.refetch();
              void breakdown.refetch();
            }}
          >
            Refresh
          </Button>
        </div>
      </div>

      {/* ── Metric cluster ────────────────────────────────────────────────── */}
      <MetricRow className="border-line border-b">
        <Metric
          index={0}
          loading={overview.loading}
          // The unit stays inside the formatted value. Splitting "4m" into a
          // number and a subscript reads as a rendering fault, not a readout.
          label="First reply"
          to={o?.responseTime.avgFirstResponseMs ?? null}
          format={durationShort}
          value="—"
          change={o?.responseTime.change}
          detail={o ? `${count(o.responseTime.sample)} measured` : undefined}
          series={responseSeries}
          seriesColor="var(--color-human)"
        />
        <Metric
          index={1}
          loading={overview.loading}
          label="Resolved"
          to={o?.resolved.total ?? null}
          format={count}
          value="—"
          change={o?.resolved.change}
          detail={o ? `${percent(o.resolved.rate)} of volume` : undefined}
          series={resolvedSeries}
          seriesColor="var(--color-ok)"
        />
        <Metric
          index={2}
          loading={overview.loading}
          label="Assistant only"
          to={o?.deflection.rate ?? null}
          format={percent}
          value="—"
          detail={o ? `${count(o.deflection.resolvedByAiAlone)} never reached a person` : undefined}
          series={volumeSeries}
        />
        <Metric
          index={3}
          loading={overview.loading}
          label="AI accuracy"
          to={o?.aiAccuracy.rate ?? null}
          format={percent}
          value="—"
          detail={
            o
              ? o.aiAccuracy.rated > 0
                ? `${o.aiAccuracy.accurate} of ${o.aiAccuracy.rated} replies rated correct`
                : 'No replies rated yet'
              : undefined
          }
        />
        <Metric
          index={4}
          loading={overview.loading}
          label="CSAT"
          // Deliberately not counted. A score out of five has one decimal place
          // and a range of four; counting through it would spend a second
          // implying precision the rating scale does not have.
          value={o?.csat.score !== null && o?.csat.score !== undefined ? o.csat.score.toFixed(1) : '—'}
          unit={o?.csat.score !== null ? '/ 5' : undefined}
          detail={o ? `${count(o.csat.responses)} ratings` : undefined}
        />
        <Metric
          index={5}
          loading={overview.loading}
          label="AI spend"
          to={o?.aiSpend.costUsd ?? null}
          format={usd}
          value="—"
          higherIsBetter={false}
          detail={
            o
              ? `${tokens(o.aiSpend.tokens)} tokens · cache saved ${usd(o.aiSpend.savedUsd)}`
              : undefined
          }
        />
      </MetricRow>

      {/* ── Live queue + custody ──────────────────────────────────────────── */}
      <Cluster
        sweep={false}
        delay={0.14}
        stagger={STAGGER.panel}
        className="border-line border-b lg:grid-cols-[1fr_20rem]"
      >
        <Panel seq>
          <PanelHeader
            title="Live queue"
            actions={
              <Link href="/conversations?status=active">
                <Button variant="quiet">Open all</Button>
              </Link>
            }
          >
            <StatusDot tone="ok" live />
            <span className="mono-label text-text-lo">
              {o ? `${o.liveQueue.aiHandling} with the assistant · ${o.liveQueue.escalated} unclaimed` : ''}
            </span>
          </PanelHeader>

          {live.loading ? (
            <div className="flex flex-col gap-px p-3">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          ) : !live.data?.items.length ? (
            <EmptyState
              title="Nothing open"
              detail="Every conversation is resolved. New ones appear here the moment they arrive."
            />
          ) : (
            <Scroller className="max-h-[22rem]">
              <ul className="flex flex-col">
                {live.data.items.map((conversation, i) => (
                  <QueueRow key={conversation.id} conversation={conversation} index={i} />
                ))}
              </ul>
            </Scroller>
          )}
        </Panel>

        <Panel seq>
          <PanelHeader title="Who is handling it" />
          <div className="flex flex-1 flex-col gap-4 p-3.5">
            {/* Draws after its panel has landed, so the two motions read as one
                instrument arriving and then taking a reading. */}
            <CustodyBand aiCount={o?.custody.ai ?? 0} agentCount={o?.custody.agent ?? 0} delay={0.34} />

            <p className="text-text-lo text-[0.8125rem] leading-relaxed">
              The assistant held{' '}
              <span className="text-ai numeric">{percent(o?.custody.aiShare ?? 0)}</span> of conversations opened in this
              window. Of those it resolved,{' '}
              <span className="numeric text-text-hi">{count(o?.deflection.resolvedByAiAlone ?? 0)}</span> never reached a
              person.
            </p>

            <div className="border-line flex flex-col gap-2 border-t pt-3">
              <p className="eyebrow">Why it handed off</p>
              <BarList
                data={breakdown.data?.handoffReasons ?? []}
                labelFor={(key) => HANDOFF_LABEL[key] ?? titleCase(key)}
                color="var(--color-human)"
                limit={4}
                emptyLabel="No handoffs in this window"
              />
            </div>

            {aiStatus ? (
              <div className="border-line mt-auto flex flex-col gap-2 border-t pt-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="eyebrow">Provider</span>
                  <Badge tone={aiStatus.provider === 'openai' ? 'ai' : 'warn'}>
                    <IconSpark size={10} />
                    {aiStatus.provider === 'openai' ? aiStatus.model : 'local fallback'}
                  </Badge>
                </div>
                {aiStatus.spend.limitUsd > 0 ? (
                  <Meter
                    value={aiStatus.spend.monthToDateUsd}
                    max={aiStatus.spend.limitUsd}
                    label="Month to date"
                    format={usd}
                  />
                ) : (
                  <p className="text-text-dim text-[0.75rem]">
                    No monthly budget set. Add one in Admin to cap spend automatically.
                  </p>
                )}
                <p className="text-text-dim text-[0.75rem] leading-snug">
                  Cache hit rate {percent(o?.aiSpend.cacheHitRate ?? 0)} across {count(o?.aiSpend.calls ?? 0)} calls.
                </p>
              </div>
            ) : null}
          </div>
        </Panel>
      </Cluster>

      {/* ── Volume + breakdowns ───────────────────────────────────────────── */}
      <Cluster
        sweep={false}
        delay={0.26}
        stagger={STAGGER.panel}
        className="border-line border-b lg:grid-cols-[1fr_18rem_18rem]"
      >
        <Panel seq>
          <PanelHeader title="Volume" />
          <div className="flex-1 p-3.5">
            {series.loading ? <Skeleton className="h-36 w-full" /> : <ColumnChart data={columns} height={132} delay={0.4} />}
          </div>
        </Panel>

        <Panel seq>
          <PanelHeader title="What they ask about" />
          <div className="flex-1 p-3.5">
            <BarList
              data={breakdown.data?.categories ?? []}
              labelFor={titleCase}
              limit={7}
              emptyLabel="No conversations in this window"
              delay={0.44}
            />
          </div>
        </Panel>

        <Panel seq>
          <PanelHeader title="How they feel" />
          <div className="flex-1 p-3.5">
            <BarList
              data={breakdown.data?.sentiments ?? []}
              labelFor={titleCase}
              color="var(--color-warn)"
              limit={4}
              emptyLabel="Nothing analysed yet"
              delay={0.48}
            />
            <div className="border-line mt-4 border-t pt-3">
              <p className="eyebrow mb-2">Priority mix</p>
              <BarList
                data={breakdown.data?.priorities ?? []}
                labelFor={titleCase}
                color="var(--color-crit)"
                limit={4}
                emptyLabel="—"
                delay={0.56}
              />
            </div>
          </div>
        </Panel>
      </Cluster>

      {/* ── Team ──────────────────────────────────────────────────────────── */}
      {/* Below the fold on most screens, so it arrives when it is scrolled to
          rather than on a fixed delay it would spend playing to nobody. */}
      <Reveal>
        <Panel className="border-line border-b">
          <PanelHeader
            title="Team, last 30 days"
            actions={
              <Link href="/analytics">
                <Button variant="quiet">Full analytics</Button>
              </Link>
            }
          >
            <span className="mono-label text-text-dim">resolved · first reply · handling time · csat · load</span>
          </PanelHeader>

          {agents.loading ? (
            <div className="flex flex-col gap-px p-3">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-9 w-full" />
              ))}
            </div>
          ) : !agents.data?.agents.length ? (
            <EmptyState
              title="No resolutions yet"
              detail="Once your team starts closing conversations, their figures appear here."
            />
          ) : (
            <ul className="flex flex-col">
              {agents.data.agents.slice(0, 6).map((row) => (
                <AgentRow key={row.agent?.id ?? Math.random()} row={row} />
              ))}
            </ul>
          )}
        </Panel>
      </Reveal>
    </div>
  );
}

// ─── Rows ───────────────────────────────────────────────────────────────────

function QueueRow({ conversation, index = 0 }: { conversation: Conversation; index?: number }) {
  const customer = isPopulated(conversation.customer) ? conversation.customer : null;
  const agent = isPopulated(conversation.assignedAgent) ? conversation.assignedAgent : null;

  return (
    <li>
      <Link
        href={`/conversations/${conversation.id}`}
        className="border-line hover:bg-ink-200 group flex items-center gap-3 border-b px-3.5 py-2.5 transition-colors last:border-b-0"
      >
        <StatusDot
          tone={statusTone(conversation.status)}
          live={conversation.status === 'ai_handling' || conversation.status === 'escalated'}
          label={conversation.status}
        />

        <span className="numeric text-text-dim w-14 shrink-0 text-[0.6875rem]">{conversation.reference}</span>

        <span className="min-w-0 flex-1">
          <span className="flex items-baseline gap-2">
            <span className="text-text-hi truncate text-[0.8125rem]">
              {customer?.name ?? 'Guest'}
              {customer?.company ? <span className="text-text-dim"> · {customer.company}</span> : null}
            </span>
            {conversation.unreadForAgent > 0 ? (
              <span className="numeric bg-ai/15 text-ai shrink-0 rounded-[2px] px-1 text-[0.625rem]">
                {conversation.unreadForAgent} new
              </span>
            ) : null}
          </span>
          <span className="text-text-lo mt-0.5 block truncate text-[0.75rem]">
            {conversation.lastMessagePreview || 'No messages yet'}
          </span>
          {/* The custody rail, at row scale. Offset down the queue so the rails
              ink in as a sweep rather than eight simultaneous redraws, and started
              after the panel around them has landed. */}
          <span className="mt-1.5 block w-full max-w-[16rem]">
            <CustodyTrack segments={conversation.custody} delay={0.3 + index * STAGGER.row} />
          </span>
        </span>

        <span className="hidden shrink-0 flex-col items-end gap-1 sm:flex">
          <CustodyBadge actor={conversation.handledBy} name={agent?.name.split(' ')[0]} />
          <span className="numeric text-text-dim text-[0.6875rem]">{relativeTime(conversation.lastMessageAt)}</span>
        </span>

        <span className="hidden shrink-0 items-center gap-1.5 lg:flex">
          {conversation.slaBreached ? <Badge tone="crit">SLA missed</Badge> : null}
          {conversation.priority !== 'normal' && conversation.priority !== 'low' ? (
            <PriorityBadge priority={conversation.priority} />
          ) : null}
        </span>
      </Link>
    </li>
  );
}

function AgentRow({ row }: { row: AgentPerformance }) {
  if (!row.agent) return null;
  const load = row.load;

  return (
    <li className="border-line hover:bg-ink-200 flex items-center gap-3 border-b px-3.5 py-2 transition-colors last:border-b-0">
      <Avatar name={row.agent.name} color={row.agent.avatarColor} presence={row.agent.presence} size={24} />

      <span className="min-w-0 flex-1">
        <span className="text-text-hi block truncate text-[0.8125rem]">{row.agent.name}</span>
        <span className="text-text-dim block truncate text-[0.6875rem]">{row.agent.title || row.agent.role}</span>
      </span>

      <Stat label="resolved" value={String(row.resolved)} />
      <Stat label="first reply" value={durationShort(row.avgFirstResponseMs)} />
      <Stat label="handling" value={durationShort(row.avgResolutionMs)} />
      <Stat
        label="csat"
        value={row.csat !== null ? row.csat.toFixed(1) : '—'}
        tone={row.csat !== null && row.csat >= 4.5 ? 'ok' : row.csat !== null && row.csat < 3.5 ? 'warn' : undefined}
      />

      {load ? (
        <span className="hidden w-24 shrink-0 sm:block" title={`${load.active} of ${load.capacity} concurrent chats`}>
          <Meter value={load.active} max={load.capacity} tone="human" />
        </span>
      ) : null}
    </li>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: 'ok' | 'warn' }) {
  return (
    <span className="hidden w-16 shrink-0 flex-col items-end sm:flex">
      <span
        className={cn(
          'numeric text-[0.8125rem]',
          tone === 'ok' ? 'text-ok' : tone === 'warn' ? 'text-warn' : 'text-text-hi',
        )}
      >
        {value}
      </span>
      <span className="mono-label text-text-dim text-[0.5625rem]">{label}</span>
    </span>
  );
}
