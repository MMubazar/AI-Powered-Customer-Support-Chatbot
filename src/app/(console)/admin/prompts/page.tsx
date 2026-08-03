'use client';

import { useEffect, useState } from 'react';
import { AnimatePresence } from 'framer-motion';
import { api } from '@/lib/api';
import { useQuery } from '@/lib/useQuery';
import { cn, count, relativeTime, titleCase, tokens } from '@/lib/format';
import type { PromptScope, PromptTemplate } from '@/lib/types';
import { useToast } from '@/components/Toast';
import {
  Badge,
  Button,
  Divider,
  EmptyState,
  Field,
  Input,
  Notice,
  Panel,
  PanelHeader,
  Scroller,
  Segmented,
  Skeleton,
  Textarea,
  ModalLayer,
} from '@/components/ui';
import { IconPlus, IconSpark } from '@/components/icons';

interface DefaultPrompt {
  scope: PromptScope;
  name: string;
  description: string;
  template: string;
  variables: string[];
  temperature: number | null;
  maxTokens: number | null;
}

/*
  Prompt templates.

  Every AI feature runs on an editable prompt with a built-in fallback. That
  matters for two reasons: an operator can change the assistant's voice or tighten
  a rule without a deploy, and a broken template degrades to the shipped default
  instead of taking replies down.

  The preview renders the template with sample values and shows the token count,
  so you can see exactly what the model will receive before making it live.
*/

const SCOPE_ORDER: PromptScope[] = ['system', 'summary', 'suggest', 'sentiment', 'categorize', 'ticket'];

const SCOPE_LABEL: Record<PromptScope, string> = {
  system: 'Customer replies',
  summary: 'Conversation summaries',
  suggest: 'Suggested replies',
  sentiment: 'Sentiment analysis',
  categorize: 'Auto categorisation',
  ticket: 'Ticket assessment',
};

export default function PromptsPage() {
  const toast = useToast();
  const [scope, setScope] = useState<PromptScope>('system');
  const [editing, setEditing] = useState<PromptTemplate | 'new' | null>(null);
  /** Prefills a new template from the built-in prompt. */
  const [seed, setSeed] = useState<DefaultPrompt | null>(null);

  const templates = useQuery<{ templates: PromptTemplate[]; activeByScope: Record<string, string> }>(
    (signal) => api.get('/api/prompts', {}, signal),
    [],
  );

  const defaults = useQuery<{ prompts: DefaultPrompt[] }>((signal) => api.get('/api/prompts/defaults', {}, signal), []);

  const forScope = (templates.data?.templates ?? []).filter((t) => t.scope === scope);
  const activeSource = templates.data?.activeByScope?.[scope] ?? 'default';
  const builtIn = defaults.data?.prompts.find((p) => p.scope === scope);

  return (
    <div className="cluster border-line border-b lg:grid-cols-[1fr_20rem]">
      <Panel>
        <PanelHeader
          title="Prompts"
          actions={
            <Button variant="primary" icon={<IconPlus size={12} />} onClick={() => setEditing('new')}>
              New template
            </Button>
          }
        />

        <div className="border-line overflow-x-auto border-b px-2.5 py-2">
          <Segmented
            options={SCOPE_ORDER.map((s) => ({
              value: s,
              label: SCOPE_LABEL[s],
              tone: templates.data?.activeByScope?.[s] === 'custom' ? ('ai' as const) : undefined,
            }))}
            value={scope}
            onChange={setScope}
          />
        </div>

        <Scroller className="flex flex-col gap-4 p-4">
          <Notice tone={activeSource === 'custom' ? 'ai' : 'default'} title={
            activeSource === 'custom' ? 'Running a custom template' : 'Running the built-in prompt'
          }>
            {activeSource === 'custom'
              ? 'Deactivate it to fall back to the shipped default at any time.'
              : 'Create a template and activate it to override this. The built-in stays as the fallback if anything goes wrong with yours.'}
          </Notice>

          {templates.loading ? (
            <Skeleton className="h-24 w-full" />
          ) : forScope.length ? (
            <div className="flex flex-col gap-2">
              {forScope.map((template) => (
                <TemplateCard
                  key={template.id}
                  template={template}
                  onEdit={() => setEditing(template)}
                  onChanged={() => void templates.refetch()}
                />
              ))}
            </div>
          ) : (
            <EmptyState
              title="No custom templates for this feature"
              detail="The built-in prompt is running. Copy it below as a starting point."
            />
          )}

          {builtIn ? (
            <section>
              <Divider label="The built-in prompt" className="mb-2.5" />
              <p className="text-text-lo mb-2.5 text-[0.8125rem] leading-relaxed">{builtIn.description}</p>
              <pre className="border-line bg-ink-050 max-h-72 overflow-auto rounded-[2px] border p-3 font-mono text-[0.6875rem] leading-relaxed whitespace-pre-wrap">
                {builtIn.template}
              </pre>
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <span className="mono-label text-text-dim">placeholders:</span>
                {builtIn.variables.map((variable) => (
                  <Badge key={variable}>{`{{${variable}}}`}</Badge>
                ))}
                <span className="flex-1" />
                <Button
                  variant="ghost"
                  onClick={() => {
                    // Prefill from the built-in — nobody should have to retype a
                    // working prompt to change one line of it.
                    setSeed({ ...builtIn, name: `${builtIn.name} (copy)` });
                    setEditing('new');
                  }}
                >
                  Copy as a new template
                </Button>
              </div>
            </section>
          ) : null}
        </Scroller>
      </Panel>

      <Panel>
        <PanelHeader title="How this works" />
        <Scroller className="flex flex-col gap-4 p-3.5">
          <p className="text-text-lo text-[0.8125rem] leading-relaxed">
            One template can be active per feature. When none is active, the shipped prompt runs. A stored template that
            renders to almost nothing is treated as broken and skipped, so a bad edit degrades rather than breaking
            replies.
          </p>

          <div className="border-line border-t pt-3">
            <p className="eyebrow mb-1.5">Placeholders</p>
            <p className="text-text-dim text-[0.75rem] leading-relaxed">
              Written as <code className="text-ai font-mono">{'{{snake_case}}'}</code>. Only the ones a feature actually
              supplies are allowed — anything else is rejected when you save, rather than silently rendering empty.
            </p>
          </div>

          <div className="border-line border-t pt-3">
            <p className="eyebrow mb-1.5">The escalation sentinel</p>
            <p className="text-text-dim text-[0.75rem] leading-relaxed">
              The reply prompt instructs the model to answer with exactly{' '}
              <code className="text-ai font-mono">[[ESCALATE]]</code> when the knowledge base does not cover a question.
              The platform strips it and hands the conversation to a person. If you rewrite the reply prompt, keep that
              instruction — without it the assistant will start guessing.
            </p>
          </div>

          <div className="border-line border-t pt-3">
            <p className="eyebrow mb-1.5">Caching</p>
            <p className="text-text-dim text-[0.75rem] leading-relaxed">
              The cache key includes a fingerprint of the rendered prompt, so activating or editing a template
              automatically invalidates answers produced by the old wording.
            </p>
          </div>
        </Scroller>
      </Panel>

      {/* Kept mounted through its exit animation; see `ModalLayer`. */}
      <AnimatePresence>
        {editing ? (
          <TemplateEditor
            scope={scope}
            template={editing === 'new' ? null : editing}
            seed={editing === 'new' ? seed : null}
            variables={builtIn?.variables ?? []}
            onClose={() => {
              setEditing(null);
              setSeed(null);
            }}
            onSaved={() => {
              setEditing(null);
              setSeed(null);
              void templates.refetch();
              toast.success('Template saved');
            }}
          />
        ) : null}
      </AnimatePresence>
    </div>
  );
}

// ─── Card ───────────────────────────────────────────────────────────────────

function TemplateCard({
  template,
  onEdit,
  onChanged,
}: {
  template: PromptTemplate;
  onEdit: () => void;
  onChanged: () => void;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  async function toggle() {
    setBusy(true);
    try {
      await api.put(`/api/prompts/${template.id}`, { isActive: !template.isActive });
      onChanged();
      toast.success(
        template.isActive ? 'Reverted to the built-in prompt' : 'Template is now live',
        'Cached answers from the previous wording were cleared.',
      );
    } catch (err) {
      toast.error('That did not work', err instanceof Error ? err.message : undefined);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className={cn(
        'rounded-[2px] border p-3',
        template.isActive ? 'border-ai/45 bg-ai/[0.04]' : 'border-line',
      )}
    >
      <div className="flex flex-wrap items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="display text-text-hi text-[0.875rem]">{template.name}</p>
          {template.description ? (
            <p className="text-text-dim mt-0.5 text-[0.75rem] leading-snug">{template.description}</p>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {template.isActive ? (
            <Badge tone="ai">
              <IconSpark size={9} />
              live
            </Badge>
          ) : null}
          <Button variant="ghost" onClick={onEdit}>
            Edit
          </Button>
          <Button variant={template.isActive ? 'ghost' : 'secondary'} loading={busy} onClick={() => void toggle()}>
            {template.isActive ? 'Deactivate' : 'Make live'}
          </Button>
        </div>
      </div>

      <div className="mono-label text-text-dim mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
        <span>v{template.version}</span>
        {template.temperature !== null ? <span>temp {template.temperature}</span> : null}
        {template.maxTokens !== null ? <span>{template.maxTokens} tokens max</span> : null}
        <span>used {count(template.usageCount)}×</span>
        {template.lastUsedAt ? <span>last {relativeTime(template.lastUsedAt)}</span> : null}
      </div>
    </div>
  );
}

// ─── Editor ─────────────────────────────────────────────────────────────────

function TemplateEditor({
  scope,
  template,
  seed: seedValue,
  variables,
  onClose,
  onSaved,
}: {
  scope: PromptScope;
  template: PromptTemplate | null;
  seed: DefaultPrompt | null;
  variables: string[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [form, setForm] = useState({
    name: template?.name ?? seedValue?.name ?? `${SCOPE_LABEL[scope]} template`,
    description: template?.description ?? '',
    template: template?.template ?? seedValue?.template ?? '',
    temperature: template?.temperature ?? seedValue?.temperature ?? null,
    maxTokens: template?.maxTokens ?? seedValue?.maxTokens ?? null,
    isActive: template?.isActive ?? false,
  });
  const [preview, setPreview] = useState<{ rendered: string; unknownVariables: string[]; approximateTokens: number } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);

  // Preview as you type, debounced by the effect's own dependency on the text.
  useEffect(() => {
    if (form.template.trim().length < 20) {
      setPreview(null);
      return;
    }
    const timer = setTimeout(() => {
      api
        .post<{ rendered: string; unknownVariables: string[]; approximateTokens: number }>('/api/prompts/preview', {
          scope,
          template: form.template,
        })
        .then(setPreview)
        .catch(() => setPreview(null));
    }, 500);
    return () => clearTimeout(timer);
  }, [form.template, scope]);

  async function save() {
    setBusy(true);
    try {
      if (template) {
        await api.put(`/api/prompts/${template.id}`, form);
      } else {
        await api.post('/api/prompts', { scope, ...form });
      }
      onSaved();
    } catch (err) {
      toast.error('Could not save the template', err instanceof Error ? err.message : undefined);
    } finally {
      setBusy(false);
    }
  }

  const unknown = preview?.unknownVariables ?? [];

  return (
    <ModalLayer onClose={onClose}>
      <div
        className="bg-ink-100 border-line w-full max-w-3xl border"
        role="dialog"
        aria-modal="true"
        aria-label={template ? 'Edit prompt template' : 'New prompt template'}
      >
        <PanelHeader
          title={template ? `Edit · ${SCOPE_LABEL[scope]}` : `New · ${SCOPE_LABEL[scope]}`}
          actions={
            <>
              <Button variant="ghost" onClick={onClose}>
                Cancel
              </Button>
              <Button
                variant="primary"
                loading={busy}
                disabled={form.template.trim().length < 20 || unknown.length > 0}
                onClick={() => void save()}
              >
                {form.isActive ? 'Save and make live' : 'Save template'}
              </Button>
            </>
          }
        />

        <div className="grid max-h-[75vh] gap-px overflow-y-auto bg-line lg:grid-cols-2">
          <div className="bg-ink-100 flex flex-col gap-3.5 p-4">
            <Field label="Name">
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </Field>

            <Field label="What this changes" hint="For whoever reads this after you.">
              <Input
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="Tighter refund wording, no apologies"
              />
            </Field>

            <Field
              label="Template"
              hint={`Placeholders available here: ${variables.map((v) => `{{${v}}}`).join(', ') || 'none'}`}
            >
              <Textarea
                rows={14}
                value={form.template}
                onChange={(e) => setForm({ ...form, template: e.target.value })}
                className="font-mono text-[0.6875rem] leading-relaxed"
              />
            </Field>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Temperature" hint="Blank inherits the workspace setting.">
                <Input
                  type="number"
                  min={0}
                  max={2}
                  step={0.05}
                  value={form.temperature ?? ''}
                  onChange={(e) => setForm({ ...form, temperature: e.target.value === '' ? null : Number(e.target.value) })}
                />
              </Field>
              <Field label="Token ceiling" hint="Blank inherits.">
                <Input
                  type="number"
                  min={32}
                  max={4096}
                  step={32}
                  value={form.maxTokens ?? ''}
                  onChange={(e) => setForm({ ...form, maxTokens: e.target.value === '' ? null : Number(e.target.value) })}
                />
              </Field>
            </div>

            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                className="accent-ai size-3.5"
              />
              <span className="text-text-mid text-[0.8125rem]">Make this live for {SCOPE_LABEL[scope].toLowerCase()}</span>
            </label>
          </div>

          <div className="bg-ink-050 flex flex-col gap-3 p-4">
            <div className="flex items-center gap-2">
              <span className="eyebrow">Preview with sample values</span>
              <span className="flex-1" />
              {preview ? (
                <span className="numeric text-text-dim text-[0.6875rem]">
                  ≈ {tokens(preview.approximateTokens)} tokens
                </span>
              ) : null}
            </div>

            {unknown.length ? (
              <Notice tone="crit" title="Unknown placeholder">
                {unknown.map((v) => `{{${v}}}`).join(', ')} is not supplied to this feature. Remove it — it would render
                as nothing.
              </Notice>
            ) : null}

            {preview ? (
              <pre className="border-line bg-ink-100 flex-1 overflow-auto rounded-[2px] border p-3 font-mono text-[0.6875rem] leading-relaxed whitespace-pre-wrap">
                {preview.rendered}
              </pre>
            ) : (
              <p className="text-text-dim text-[0.75rem]">
                Write at least a couple of sentences to see what the model would receive.
              </p>
            )}

            <p className="text-text-dim text-[0.6875rem] leading-relaxed">
              This is exactly the text sent as the system message, with placeholders filled from a worked example.
              Nothing is sent to the model to produce this preview.
            </p>
          </div>
        </div>
      </div>
    </ModalLayer>
  );
}
