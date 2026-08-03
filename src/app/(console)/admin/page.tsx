'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useQuery } from '@/lib/useQuery';
import { useAuth } from '@/lib/auth';
import { cn, count, percent, titleCase, tokens, usd } from '@/lib/format';
import type { AiSettings, AiStatus, ModelOption, UsageSeries } from '@/lib/types';
import { useToast } from '@/components/Toast';
import { Meter } from '@/components/charts';
import {
  Badge,
  Button,
  DataRow,
  Divider,
  Field,
  Input,
  Notice,
  Panel,
  PanelHeader,
  Slider,
  Textarea,
  Toggle,
} from '@/components/ui';
import { IconSpark } from '@/components/icons';

/*
  Model settings.

  Every control here has a consequence that is stated next to it, because these
  settings decide what customers are told. The confidence threshold in particular
  is the most important number in the product — it is the dial between "answer
  more questions" and "invent fewer answers" — so it gets a full explanation
  rather than a tooltip.

  Changing the model, temperature, token ceiling or system prompt clears the
  response cache, since cached answers were produced under the old settings.
*/

export default function ModelSettingsPage() {
  const toast = useToast();
  const { organization, patchOrganization, aiStatus } = useAuth();

  const models = useQuery<{ models: ModelOption[] }>((signal) => api.get('/api/ai/models', {}, signal), []);
  const usage = useQuery<UsageSeries>((signal) => api.get('/api/ai/usage', { days: 30, groupBy: 'model' }, signal), []);
  const status = useQuery<AiStatus>((signal) => api.get('/api/ai/status', {}, signal), []);

  const [draft, setDraft] = useState<AiSettings | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (organization) setDraft(organization.ai);
  }, [organization]);

  if (!draft || !organization) return null;

  const dirty = JSON.stringify(draft) !== JSON.stringify(organization.ai);
  const selected = models.data?.models.find((m) => m.id === draft.model);

  async function save() {
    setSaving(true);
    try {
      const result = await api.put<{ ai: AiSettings; cacheCleared: number }>('/api/ai/settings', draft);
      patchOrganization({ ai: result.ai });
      void status.refetch();
      toast.success(
        'Settings saved',
        result.cacheCleared > 0
          ? `${result.cacheCleared} cached answers cleared, because they were produced under the old settings.`
          : undefined,
      );
    } catch (err) {
      toast.error('Could not save', err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  }

  const set = <K extends keyof AiSettings>(key: K, value: AiSettings[K]) => setDraft({ ...draft, [key]: value });

  return (
    <div className="cluster border-line border-b lg:grid-cols-[1fr_20rem]">
      {/* ── Controls ──────────────────────────────────────────────────────── */}
      <Panel>
        <PanelHeader
          title="Model and behaviour"
          actions={
            dirty ? (
              <>
                <Button variant="ghost" onClick={() => setDraft(organization.ai)}>
                  Discard
                </Button>
                <Button variant="primary" loading={saving} onClick={() => void save()}>
                  Save changes
                </Button>
              </>
            ) : (
              <span className="mono-label text-text-dim">saved</span>
            )
          }
        />

        <div className="flex flex-col gap-5 p-4">
          {aiStatus?.provider === 'fallback' ? (
            <Notice tone="warn" title="No OpenAI key is configured">
              Everything below is saved and will take effect the moment a key is added, but right now replies come from
              the built-in retrieval provider rather than a model. Set{' '}
              <code className="text-ai font-mono">OPENAI_API_KEY</code> in your environment and restart the API.
            </Notice>
          ) : null}

          {/* ── Model ───────────────────────────────────────────────────── */}
          <section>
            <Divider label="Model" className="mb-3" />

            <div className="flex flex-col gap-1.5">
              {(models.data?.models ?? []).map((model) => {
                const active = model.id === draft.model;
                return (
                  <button
                    key={model.id}
                    onClick={() => set('model', model.id)}
                    className={cn(
                      'flex items-center gap-3 rounded-[2px] border px-3 py-2.5 text-left transition-colors',
                      active ? 'border-ai/50 bg-ai/[0.05]' : 'border-line hover:bg-ink-200',
                    )}
                  >
                    <span
                      className={cn('size-2 shrink-0 rounded-[1px]', active ? 'bg-ai' : 'bg-line')}
                      aria-hidden
                    />
                    <span className="min-w-0 flex-1">
                      <span className="text-text-hi block text-[0.8125rem]">{model.label}</span>
                      <span className="numeric text-text-dim block text-[0.6875rem]">{model.id}</span>
                    </span>
                    <span className="hidden shrink-0 text-right sm:block">
                      <span className="numeric text-text-mid block text-[0.75rem]">
                        ${model.inputPerMillion} / ${model.outputPerMillion}
                      </span>
                      <span className="mono-label text-text-dim block text-[0.5625rem]">per 1M in / out</span>
                    </span>
                    <span className="numeric text-text-dim hidden w-20 shrink-0 text-right text-[0.6875rem] md:block">
                      {tokens(model.context)} ctx
                    </span>
                  </button>
                );
              })}
            </div>

            {selected ? (
              <p className="text-text-dim mt-2.5 text-[0.75rem] leading-relaxed">
                At roughly 1,400 prompt tokens and 200 completion tokens per reply, {selected.label} costs about{' '}
                <span className="numeric text-text-mid">
                  {usd((1400 / 1_000_000) * selected.inputPerMillion + (200 / 1_000_000) * selected.outputPerMillion)}
                </span>{' '}
                per answer before caching.
              </p>
            ) : null}
          </section>

          {/* ── Sampling ────────────────────────────────────────────────── */}
          <section>
            <Divider label="Sampling" className="mb-1" />

            <Slider
              label="Temperature"
              value={draft.temperature}
              min={0}
              max={1}
              step={0.05}
              onChange={(v) => set('temperature', v)}
              format={(v) => v.toFixed(2)}
              hint="Low is right for support. At 0 the same question gets the same answer, which is what you want when the answer is a policy. Above about 0.5 it starts paraphrasing your documentation instead of quoting it."
            />

            <Slider
              label="Reply length ceiling"
              value={draft.maxTokens}
              min={128}
              max={2048}
              step={64}
              onChange={(v) => set('maxTokens', v)}
              format={(v) => `${v} tokens`}
              hint="Roughly four characters per token. 700 is about two paragraphs — enough for a real answer, short enough that it will not ramble."
            />

            <Slider
              label="Conversation memory"
              value={draft.memoryWindow}
              min={2}
              max={40}
              step={2}
              onChange={(v) => set('memoryWindow', v)}
              format={(v) => `${v} messages`}
              hint="How many recent messages are replayed to the model. Anything older is represented by the stored summary instead, which keeps cost flat as a conversation grows rather than climbing with every turn."
            />
          </section>

          {/* ── Handoff ─────────────────────────────────────────────────── */}
          <section>
            <Divider label="When to hand off to a person" className="mb-1" />

            <Slider
              label="Confidence threshold"
              value={draft.confidenceThreshold}
              min={0}
              max={0.95}
              step={0.05}
              onChange={(v) => set('confidenceThreshold', v)}
              format={(v) => v.toFixed(2)}
              hint="The dial between answering more questions and inventing fewer answers. Below this retrieval strength the assistant escalates without calling the model at all. Raise it if you see wrong answers; lower it if too much reaches your team."
            />

            <div className="mt-1 flex items-center gap-2">
              <span className="mono-label text-text-dim">effect:</span>
              <span className="text-text-lo text-[0.75rem]">
                {draft.confidenceThreshold >= 0.75
                  ? 'Cautious — only well-documented questions get answered'
                  : draft.confidenceThreshold >= 0.5
                    ? 'Balanced — answers what the knowledge base covers, escalates the rest'
                    : draft.confidenceThreshold >= 0.25
                      ? 'Eager — will attempt loosely-matched questions'
                      : 'Reckless — will answer almost anything, including things it should not'}
              </span>
            </div>

            <Field
              label="Handoff phrases"
              hint="If a customer says any of these as a request, the conversation goes to a person immediately, with no model call. Comma separated."
              className="mt-4"
            >
              <Input
                value={draft.handoffKeywords.join(', ')}
                onChange={(e) =>
                  set(
                    'handoffKeywords',
                    e.target.value.split(',').map((k) => k.trim()).filter(Boolean),
                  )
                }
              />
            </Field>
          </section>

          {/* ── System prompt ───────────────────────────────────────────── */}
          <section>
            <Divider label="Operating instructions" className="mb-2" />
            <Textarea
              rows={5}
              value={draft.systemPrompt}
              onChange={(e) => set('systemPrompt', e.target.value)}
              className="text-[0.75rem] leading-relaxed"
              placeholder="Never promise a delivery date you cannot verify."
            />
            <p className="text-text-dim mt-1.5 text-[0.75rem] leading-relaxed">
              Injected into the reply prompt as house rules. Use it for the things a new agent would be told on day one —
              what never to promise, what to always check. For rewriting the prompt itself, use the Prompts tab.
            </p>
          </section>

          {/* ── Features ────────────────────────────────────────────────── */}
          <section>
            <Divider label="Features" className="mb-1" />
            <div className="divide-line flex flex-col divide-y">
              <Toggle
                label="Stream replies"
                hint="Tokens appear as they are generated. The answer arrives at the same time either way, but it feels immediate instead of delayed."
                checked={draft.streaming}
                onChange={(v) => set('streaming', v)}
              />
              <Toggle
                label="Cache answers"
                hint="Repeated questions with the same knowledge behind them reuse the previous answer at no cost. Cleared automatically when you edit the knowledge base."
                checked={draft.cacheEnabled}
                onChange={(v) => set('cacheEnabled', v)}
              />
              <Toggle
                label="Analyse sentiment"
                hint="Rates how the customer feels after each message, and escalates automatically when they are visibly out of patience."
                checked={draft.sentimentAnalysis}
                onChange={(v) => set('sentimentAnalysis', v)}
              />
              <Toggle
                label="Categorise automatically"
                hint="Classifies each conversation for routing and reporting. Never lowers a priority a person has set."
                checked={draft.autoCategorize}
                onChange={(v) => set('autoCategorize', v)}
              />
              <Toggle
                label="Open tickets automatically"
                hint="Files a ticket when a conversation ends with something outstanding. Each one records the reason it was opened."
                checked={draft.autoTicket}
                onChange={(v) => set('autoTicket', v)}
              />
              <Toggle
                label="Suggest replies to agents"
                hint="Three drafts in the copilot panel, on request. Nothing is generated until an agent asks."
                checked={draft.suggestReplies}
                onChange={(v) => set('suggestReplies', v)}
              />
              <Toggle
                label="Summarise conversations"
                hint="A short brief for whoever picks up a conversation they have not read."
                checked={draft.conversationSummary}
                onChange={(v) => set('conversationSummary', v)}
              />
            </div>
          </section>

          {/* ── Budget ──────────────────────────────────────────────────── */}
          <section>
            <Divider label="Spending limit" className="mb-2" />
            <Field
              label="Monthly ceiling, USD"
              hint="Enforced, not advisory. Once reached, the assistant stops answering and routes everything to people rather than running up a bill. 0 means unlimited."
            >
              <Input
                type="number"
                min={0}
                step={5}
                value={draft.monthlyBudgetUsd}
                onChange={(e) => set('monthlyBudgetUsd', Number(e.target.value))}
                className="w-32"
              />
            </Field>
          </section>

          {dirty ? (
            <div className="border-line sticky bottom-0 -mx-4 -mb-4 flex items-center gap-3 border-t bg-ink-150 px-4 py-2.5">
              <span className="text-text-lo text-[0.75rem]">Unsaved changes</span>
              <span className="flex-1" />
              <Button variant="ghost" onClick={() => setDraft(organization.ai)}>
                Discard
              </Button>
              <Button variant="primary" loading={saving} onClick={() => void save()}>
                Save changes
              </Button>
            </div>
          ) : null}
        </div>
      </Panel>

      {/* ── Live state ────────────────────────────────────────────────────── */}
      <Panel>
        <PanelHeader title="Right now" />
        <div className="flex flex-col gap-4 p-3.5">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="eyebrow">Provider</span>
              <Badge tone={status.data?.provider === 'openai' ? 'ai' : 'warn'}>
                <IconSpark size={10} />
                {status.data?.provider === 'openai' ? 'OpenAI' : 'local fallback'}
              </Badge>
            </div>
            <p className="text-text-dim mt-2 text-[0.75rem] leading-relaxed">
              {status.data?.provider === 'openai'
                ? `Answering with ${status.data.model}. Embeddings are available, so knowledge retrieval re-ranks by meaning as well as keywords.`
                : 'Replies, summaries, sentiment and categorisation all still work, produced locally from keyword retrieval and lexicons. Embeddings are unavailable, so retrieval is keyword-only.'}
            </p>
          </div>

          <div className="border-line border-t pt-3">
            <p className="eyebrow mb-2">Month to date</p>
            {draft.monthlyBudgetUsd > 0 ? (
              <Meter
                value={status.data?.spend.monthToDateUsd ?? 0}
                max={draft.monthlyBudgetUsd}
                label="against the limit"
                format={usd}
              />
            ) : (
              <p className="numeric text-text-hi text-[1.25rem] leading-none">
                {usd(status.data?.spend.monthToDateUsd ?? 0)}
              </p>
            )}
            {status.data?.spend.exceeded ? (
              <Notice tone="crit" title="Budget reached">
                The assistant is routing every conversation to a person until the month rolls over or you raise the limit.
              </Notice>
            ) : null}
          </div>

          <div className="border-line border-t pt-3">
            <p className="eyebrow mb-2">Last 30 days, by model</p>
            {usage.data?.series.length ? (
              <div className="flex flex-col">
                {usage.data.series
                  .slice()
                  .sort((a, b) => b.costUsd - a.costUsd)
                  .map((row) => (
                    <DataRow key={row.key} label={row.key} value={usd(row.costUsd)} title={`${count(row.calls)} calls`} />
                  ))}
                <div className="border-line mt-2 border-t pt-2">
                  <DataRow label="Calls" value={count(usage.data.totals.calls)} />
                  <DataRow label="Tokens" value={tokens(usage.data.totals.totalTokens)} />
                  <DataRow label="Served from cache" value={percent(usage.data.totals.cacheHitRate)} tone="ai" />
                  <DataRow label="Cache saved" value={usd(usage.data.totals.savedUsd)} tone="ai" />
                </div>
              </div>
            ) : (
              <p className="text-text-dim text-[0.75rem]">No model calls yet.</p>
            )}
          </div>

          <div className="border-line border-t pt-3">
            <p className="eyebrow mb-2">Cache</p>
            <p className="text-text-dim text-[0.75rem] leading-relaxed">
              Answers are cached for {Math.round((status.data?.cacheTtlSeconds ?? 900) / 60)} minutes, keyed on the
              question, the model, its settings, and which knowledge went into the prompt. Editing an article or a prompt
              clears the affected entries automatically.
            </p>
            <ClearCacheButton onCleared={() => void usage.refetch()} />
          </div>
        </div>
      </Panel>
    </div>
  );
}

function ClearCacheButton({ onCleared }: { onCleared: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  return (
    <Button
      variant="ghost"
      className="mt-2.5 w-full"
      loading={busy}
      onClick={async () => {
        setBusy(true);
        try {
          const result = await api.del<{ cleared: number }>('/api/ai/cache');
          toast.success(
            result.cleared > 0 ? `Cleared ${result.cleared} cached answers` : 'Cache was already empty',
          );
          onCleared();
        } catch (err) {
          toast.error('Could not clear the cache', err instanceof Error ? err.message : undefined);
        } finally {
          setBusy(false);
        }
      }}
    >
      Clear cached answers
    </Button>
  );
}