'use client';

import { useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { useQuery } from '@/lib/useQuery';
import { cn, count, duration, durationShort, FAILURE_LABEL, HANDOFF_LABEL, percent, titleCase, tokens, usd } from '@/lib/format';
import type { AgentPerformance, Breakdown, FeedbackSummary, Overview, TimeseriesPoint, UsageSeries } from '@/lib/types';
import { Page } from '@/components/Shell';
import { Metric, MetricRow } from '@/components/Metric';
import { Cluster } from '@/components/motion';
import { STAGGER } from '@/lib/motion';
import { CustodyBand } from '@/components/CustodyTrack';
import { BarList, ColumnChart, Distribution, Meter, Sparkline } from '@/components/charts';
import {
  Avatar,
  Badge,
  Divider,
  EmptyState,
  ErrorState,
  Notice,
  Panel,
  PanelHeader,
  Scroller,
  Segmented,
  Skeleton,
} from '@/components/ui';

/*
  Analytics.

  Four questions, in order of how often they get asked: is the assistant carrying
  its share, is it getting things right, what is it costing, and how is the team
  doing. Handoff reasons and failure reasons are given real space because they are
  the only two lists here that tell you what to change — everything else tells you
  where you stand.
*/

type Window = '7' | '30' | '90';

export default function AnalyticsPage() {
  const [days, setDays] = useState<Window>('30');

  const overview = useQuery<Overview>((signal) => api.get('/api/analytics/overview', { days }, signal), [days]);
  const series = useQuery<{ series: TimeseriesPoint[] }>(
    (signal) => api.get('/api/analytics/timeseries', { days }, signal),
    [days],
  );
  const breakdown = useQuery<Breakdown>((signal) => api.get('/api/analytics/breakdown', { days }, signal), [days]);
  const agents = useQuery<{ agents: AgentPerformance[] }>(
    (signal) => api.get('/api/analytics/agents', { days }, signal),
    [days],
  );
  const feedback = useQuery<FeedbackSummary>((signal) => api.get('/api/feedback/summary', { days }, signal), [days]);
  const usage = useQuery<UsageSeries>((signal) => api.get('/api/ai/usage', { days, groupBy: 'day' }, signal), [days]);
  const byFeature = useQuery<UsageSeries>(
    (signal) => api.get('/api/ai/usage', { days, groupBy: 'feature' }, signal),
    [days],
  );

  const columns = useMemo(
    () => (series.data?.series ?? []).map((p) => ({ key: p.key, ai: p.openedAi, agent: p.openedAgent })),
    [series.data],
  );
  const costSeries = useMemo(() => (usage.data?.series ?? []).map((p) => p.costUsd), [usage.data]);
  const latencySeries = useMemo(() => (usage.data?.series ?? []).map((p) => p.avgLatencyMs), [usage.data]);
  const resolvedSeries = useMemo(() => (series.data?.series ?? []).map((p) => p.resolved), [series.data]);

  const o = overview.data;

  if (overview.error && !o) return <ErrorState message={overview.error} onRetry={() => void overview.refetch()} />;

  return (
    <Page
      title="Analytics"
      description="How the assistant and the team are performing, and what it costs."
      actions={
        <Segmented
          options={[
            { value: '7', label: '7d' },
            { value: '30', label: '30d' },
            { value: '90', label: '90d' },
          ]}
          value={days}
          onChange={setDays}
        />
      }
    >
      {/* ── Headline ──────────────────────────────────────────────────────── */}
      <MetricRow className="border-line border-b">
        <Metric
          index={0}
          loading={overview.loading}
          label="Conversations"
          to={o?.volume.total ?? null}
          format={count}
          value="—"
          change={o?.volume.change}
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
          label="Assistant share"
          to={o?.custody.aiShare ?? null}
          format={percent}
          value="—"
          detail={o ? `${count(o.custody.ai)} of ${count(o.volume.total)} held by the assistant` : undefined}
        />
        <Metric
          index={3}
          loading={overview.loading}
          label="First reply"
          to={o?.responseTime.avgFirstResponseMs ?? null}
          format={durationShort}
          value="—"
          change={o?.responseTime.change}
          seriesColor="var(--color-human)"
        />
        <Metric
          index={4}
          loading={overview.loading}
          label="Time to resolve"
          to={o?.resolved.avgResolutionMs ?? null}
          format={durationShort}
          value="—"
          higherIsBetter={false}
        />
        <Metric
          index={5}
          loading={usage.loading}
          label="AI cost"
          to={usage.data?.totals.costUsd ?? null}
          format={usd}
          value="—"
          higherIsBetter={false}
          detail={
            usage.data
              ? `${usd(usage.data.totals.savedUsd)} saved by the cache`
              : undefined
          }
          series={costSeries}
          seriesColor="var(--color-warn)"
        />
      </MetricRow>

      {/* ── Volume and custody ────────────────────────────────────────────── */}
      <Cluster
        sweep={false}
        delay={0.14}
        stagger={STAGGER.panel}
        className="border-line border-b lg:grid-cols-[1fr_19rem]"
      >
        <Panel seq>
          <PanelHeader title="Volume, split by who handled it" />
          <div className="p-4">
            {series.loading ? <Skeleton className="h-40 w-full" /> : <ColumnChart data={columns} height={160} delay={0.3} />}
          </div>
        </Panel>

        <Panel seq>
          <PanelHeader title="Custody" />
          <div className="flex flex-col gap-4 p-3.5">
            <CustodyBand aiCount={o?.custody.ai ?? 0} agentCount={o?.custody.agent ?? 0} delay={0.34} />

            <div className="border-line border-t pt-3">
              <p className="eyebrow mb-1">Resolved without a person</p>
              <p className="numeric text-ai text-[1.75rem] leading-none">{o ? percent(o.deflection.rate) : '—'}</p>
              <p className="text-text-dim mt-1.5 text-[0.75rem] leading-relaxed">
                {count(o?.deflection.resolvedByAiAlone ?? 0)} conversations closed with no agent message at all. This is
                the number that translates directly into hours not spent.
              </p>
            </div>

            <div className="border-line border-t pt-3">
              <p className="eyebrow mb-2">Why it handed off</p>
              <BarList
                data={breakdown.data?.handoffReasons ?? []}
                labelFor={(key) => HANDOFF_LABEL[key] ?? titleCase(key)}
                color="var(--color-human)"
                emptyLabel="No handoffs in this window"
              />
              <p className="text-text-dim mt-2 text-[0.75rem] leading-relaxed">
                &ldquo;Knowledge base did not cover it&rdquo; is the actionable one — each of those is a question you
                could document.
              </p>
            </div>
          </div>
        </Panel>
      </Cluster>

      {/* ── Quality ───────────────────────────────────────────────────────── */}
      <Cluster sweep={false} delay={0.26} stagger={STAGGER.panel} className="border-line border-b lg:grid-cols-3">
        <Panel seq>
          <PanelHeader title="AI accuracy" />
          <div className="flex flex-col gap-3 p-3.5">
            {feedback.data?.aiAccuracy.rate !== null && feedback.data?.aiAccuracy.rate !== undefined ? (
              <>
                <p className="numeric text-text-hi text-[1.75rem] leading-none">
                  {percent(feedback.data.aiAccuracy.rate)}
                </p>
                <Meter
                  value={feedback.data.aiAccuracy.accurate}
                  max={feedback.data.aiAccuracy.rated}
                  label="rated correct"
                  format={(v) => String(v)}
                />
                <p className="text-text-dim text-[0.75rem] leading-relaxed">
                  From {count(feedback.data.aiAccuracy.rated)} explicitly rated replies. Only ratings count — inferring
                  accuracy from whether a conversation escalated would treat a correct handoff as a wrong answer.
                </p>
              </>
            ) : (
              <EmptyState
                title="No replies rated yet"
                detail="Rate an assistant reply from the transcript with the thumbs beneath it. That is the only input to this figure."
              />
            )}

            {feedback.data?.failureReasons.length ? (
              <div className="border-line border-t pt-3">
                <p className="eyebrow mb-2">When it was wrong</p>
                <BarList
                  data={feedback.data.failureReasons.map((r) => ({ key: r.reason, count: r.count }))}
                  labelFor={(key) => FAILURE_LABEL[key] ?? titleCase(key)}
                  color="var(--color-crit)"
                />
              </div>
            ) : null}
          </div>
        </Panel>

        <Panel seq>
          <PanelHeader title="Customer satisfaction" />
          <div className="flex flex-col gap-3 p-3.5">
            {feedback.data?.csat.score !== null && feedback.data?.csat.score !== undefined ? (
              <>
                <div className="flex items-baseline gap-2">
                  <span className="numeric text-text-hi text-[1.75rem] leading-none">
                    {feedback.data.csat.score.toFixed(1)}
                  </span>
                  <span className="mono-label text-text-lo">/ 5</span>
                  {feedback.data.csat.satisfiedRate !== null ? (
                    <Badge tone={feedback.data.csat.satisfiedRate >= 80 ? 'ok' : 'warn'} className="ml-auto">
                      {percent(feedback.data.csat.satisfiedRate)} satisfied
                    </Badge>
                  ) : null}
                </div>
                <Distribution distribution={feedback.data.csat.distribution} />
                <p className="text-text-dim text-[0.75rem] leading-relaxed">
                  {count(feedback.data.csat.responses)} ratings. &ldquo;Satisfied&rdquo; is the share of 4s and 5s.
                </p>
              </>
            ) : (
              <EmptyState title="No ratings yet" detail="Customers rate a conversation after it is resolved." />
            )}
          </div>
        </Panel>

        <Panel seq>
          <PanelHeader title="What they ask about" />
          <div className="flex flex-col gap-3 p-3.5">
            <BarList data={breakdown.data?.categories ?? []} labelFor={titleCase} limit={8} />
            <div className="border-line border-t pt-3">
              <p className="eyebrow mb-2">Sentiment</p>
              <BarList
                data={breakdown.data?.sentiments ?? []}
                labelFor={titleCase}
                color="var(--color-warn)"
                limit={4}
              />
            </div>
          </div>
        </Panel>
      </Cluster>

      {/* ── Cost ──────────────────────────────────────────────────────────── */}
      <Cluster sweep={false} stagger={STAGGER.panel} className="border-line border-b lg:grid-cols-[1fr_19rem]">
        <Panel seq>
          <PanelHeader title="Model usage by feature">
            {usage.data ? (
              <span className="mono-label text-text-dim">
                {count(usage.data.totals.calls)} calls · {tokens(usage.data.totals.totalTokens)} tokens ·{' '}
                {percent(usage.data.totals.cacheHitRate)} from cache
              </span>
            ) : null}
          </PanelHeader>

          {byFeature.loading ? (
            <div className="p-4">
              <Skeleton className="h-32 w-full" />
            </div>
          ) : !byFeature.data?.series.length ? (
            <EmptyState title="No model calls in this window" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[34rem] text-left">
                <thead className="bg-ink-150 border-line border-b">
                  <tr>
                    <th className="eyebrow px-3.5 py-2">Feature</th>
                    <th className="eyebrow px-3.5 py-2 text-right">Calls</th>
                    <th className="eyebrow px-3.5 py-2 text-right">Tokens</th>
                    <th className="eyebrow px-3.5 py-2 text-right">Cost</th>
                    <th className="eyebrow px-3.5 py-2 text-right">Cached</th>
                    <th className="eyebrow px-3.5 py-2 text-right">Latency</th>
                  </tr>
                </thead>
                <tbody>
                  {byFeature.data.series
                    .slice()
                    .sort((a, b) => b.calls - a.calls)
                    .map((row) => (
                      <tr key={row.key} className="border-line hover:bg-ink-200 border-b transition-colors">
                        <td className="px-3.5 py-2">
                          <span className="text-text-hi text-[0.8125rem]">{FEATURE_LABEL[row.key] ?? titleCase(row.key)}</span>
                          {row.errors > 0 ? (
                            <span className="mono-label text-crit ml-2">{row.errors} failed</span>
                          ) : null}
                        </td>
                        <td className="numeric text-text-mid px-3.5 py-2 text-right text-[0.8125rem]">{count(row.calls)}</td>
                        <td className="numeric text-text-mid px-3.5 py-2 text-right text-[0.8125rem]">{tokens(row.totalTokens)}</td>
                        <td className="numeric text-text-hi px-3.5 py-2 text-right text-[0.8125rem]">{usd(row.costUsd)}</td>
                        <td className="numeric px-3.5 py-2 text-right text-[0.8125rem]">
                          <span className={row.cached > 0 ? 'text-ai' : 'text-text-dim'}>
                            {row.calls ? percent((row.cached / row.calls) * 100) : '—'}
                          </span>
                        </td>
                        <td className="numeric text-text-mid px-3.5 py-2 text-right text-[0.8125rem]">
                          {durationShort(row.avgLatencyMs)}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <Panel seq>
          <PanelHeader title="Spend and speed" />
          <div className="flex flex-col gap-4 p-3.5">
            <div>
              <p className="eyebrow mb-1">Cost, daily</p>
              <div className="flex items-baseline gap-2">
                <span className="numeric text-text-hi text-[1.25rem] leading-none">
                  {usd(usage.data?.totals.costUsd ?? 0)}
                </span>
                <span className="mono-label text-text-lo">over {days} days</span>
              </div>
              <div className="mt-2">
                <Sparkline values={costSeries} width={240} height={36} color="var(--color-warn)" />
              </div>
            </div>

            <div className="border-line border-t pt-3">
              <p className="eyebrow mb-1">Cache saving</p>
              <p className="numeric text-ai text-[1.25rem] leading-none">{usd(usage.data?.totals.savedUsd ?? 0)}</p>
              <p className="text-text-dim mt-1.5 text-[0.75rem] leading-relaxed">
                What the repeated questions would have cost had they missed the cache. Support traffic repeats, which is
                why leaving the cache on is close to free money.
              </p>
            </div>

            <div className="border-line border-t pt-3">
              <p className="eyebrow mb-1">Time to first token</p>
              <p className="numeric text-text-hi text-[1.25rem] leading-none">
                {durationShort(usage.data?.totals.avgTtfbMs ?? 0)}
              </p>
              <p className="text-text-dim mt-1.5 text-[0.75rem] leading-relaxed">
                What the customer actually experiences as speed, since replies stream. Total latency averages{' '}
                {durationShort(usage.data?.totals.avgLatencyMs ?? 0)}.
              </p>
              <div className="mt-2">
                <Sparkline values={latencySeries} width={240} height={30} color="var(--color-human)" />
              </div>
            </div>
          </div>
        </Panel>
      </Cluster>

      {/* ── Team ──────────────────────────────────────────────────────────── */}
      <Panel className="border-line border-b">
        <PanelHeader title={`Agent performance, ${days} days`} />

        {agents.loading ? (
          <div className="flex flex-col gap-px p-3">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </div>
        ) : !agents.data?.agents.length ? (
          <EmptyState title="No resolutions in this window" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[46rem] text-left">
              <thead className="bg-ink-150 border-line border-b">
                <tr>
                  <th className="eyebrow px-3.5 py-2">Agent</th>
                  <th className="eyebrow px-3.5 py-2 text-right">Resolved</th>
                  <th className="eyebrow px-3.5 py-2 text-right">First reply</th>
                  <th className="eyebrow px-3.5 py-2 text-right">Handling time</th>
                  <th className="eyebrow px-3.5 py-2 text-right">Messages each</th>
                  <th className="eyebrow px-3.5 py-2 text-right">Escalations taken</th>
                  <th className="eyebrow px-3.5 py-2 text-right">CSAT</th>
                  <th className="eyebrow px-3.5 py-2">Load now</th>
                </tr>
              </thead>
              <tbody>
                {agents.data.agents.map((row) =>
                  row.agent ? (
                    <tr key={row.agent.id} className="border-line hover:bg-ink-200 border-b transition-colors">
                      <td className="px-3.5 py-2">
                        <span className="flex items-center gap-2">
                          <Avatar name={row.agent.name} color={row.agent.avatarColor} presence={row.agent.presence} size={22} />
                          <span className="min-w-0">
                            <span className="text-text-hi block truncate text-[0.8125rem]">{row.agent.name}</span>
                            <span className="text-text-dim block truncate text-[0.625rem]">
                              {row.agent.title || row.agent.role}
                            </span>
                          </span>
                        </span>
                      </td>
                      <td className="numeric text-text-hi px-3.5 py-2 text-right text-[0.8125rem]">{count(row.resolved)}</td>
                      <td className="numeric text-text-mid px-3.5 py-2 text-right text-[0.8125rem]">
                        {durationShort(row.avgFirstResponseMs)}
                      </td>
                      <td className="numeric text-text-mid px-3.5 py-2 text-right text-[0.8125rem]">
                        {durationShort(row.avgResolutionMs)}
                      </td>
                      <td className="numeric text-text-mid px-3.5 py-2 text-right text-[0.8125rem]">{row.avgMessages}</td>
                      <td className="numeric text-text-mid px-3.5 py-2 text-right text-[0.8125rem]">
                        {count(row.escalationsReceived)}
                      </td>
                      <td className="numeric px-3.5 py-2 text-right text-[0.8125rem]">
                        <span
                          className={cn(
                            row.csat === null
                              ? 'text-text-dim'
                              : row.csat >= 4.5
                                ? 'text-ok'
                                : row.csat < 3.5
                                  ? 'text-warn'
                                  : 'text-text-mid',
                          )}
                        >
                          {row.csat !== null ? row.csat.toFixed(1) : '—'}
                        </span>
                        {row.csatResponses ? (
                          <span className="text-text-dim ml-1 text-[0.625rem]">({row.csatResponses})</span>
                        ) : null}
                      </td>
                      <td className="w-28 px-3.5 py-2">
                        {row.load ? <Meter value={row.load.active} max={row.load.capacity} tone="human" /> : '—'}
                      </td>
                    </tr>
                  ) : null,
                )}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {/* ── Channels ──────────────────────────────────────────────────────── */}
      <Cluster sweep={false} stagger={STAGGER.panel} className="border-line border-b lg:grid-cols-2">
        <Panel seq>
          <PanelHeader title="Channels" />
          <div className="p-3.5">
            <BarList data={breakdown.data?.channels ?? []} labelFor={titleCase} />
          </div>
        </Panel>
        <Panel seq>
          <PanelHeader title="Where tickets come from" />
          <div className="p-3.5">
            <BarList
              data={breakdown.data?.ticketSources ?? []}
              labelFor={(key) => (key === 'ai_auto' ? 'Opened by the assistant' : titleCase(key))}
              color="var(--color-violet)"
              emptyLabel="No tickets in this window"
            />
            <p className="text-text-dim mt-3 text-[0.75rem] leading-relaxed">
              Automatically-opened tickets are worth spot-checking. Each one carries the assistant&rsquo;s stated reason
              for filing it.
            </p>
          </div>
        </Panel>
      </Cluster>
    </Page>
  );
}

const FEATURE_LABEL: Record<string, string> = {
  reply: 'Customer replies',
  summary: 'Conversation summaries',
  suggest: 'Suggested replies',
  sentiment: 'Sentiment analysis',
  categorize: 'Auto categorisation',
  ticket: 'Ticket assessment',
  embedding: 'Knowledge embeddings',
};