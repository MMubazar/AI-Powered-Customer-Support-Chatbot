'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useDebounced, useQuery } from '@/lib/useQuery';
import { useAuth } from '@/lib/auth';
import { cn, count, relativeTime, titleCase } from '@/lib/format';
import { Markdown, excerpt, wordCount } from '@/lib/markdown';
import type { Article, Paged, PublishStatus } from '@/lib/types';
import { isPopulated } from '@/lib/types';
import { Page } from '@/components/Shell';
import { useToast } from '@/components/Toast';
import {
  Badge,
  Button,
  DataRow,
  Divider,
  EmptyState,
  ErrorState,
  Input,
  Notice,
  Panel,
  PanelHeader,
  Scroller,
  SearchInput,
  Segmented,
  Select,
  Skeleton,
  Spinner,
  StatusDot,
  Textarea,
} from '@/components/ui';
import { IconPlus, IconRefresh, IconSpark } from '@/components/icons';

/*
  The knowledge base.

  This is the assistant's entire world: it answers from these articles and hands
  off when they do not cover the question. So the editor foregrounds the things
  that determine whether an article will actually get found and used — the
  retrieval keywords, whether it has been embedded, and how many times the
  assistant has quoted it.

  The retrieval tester at the bottom of the editor runs the same search the
  assistant runs. It is the fastest way to answer "why did it escalate that?"
*/

const BLANK = {
  id: '',
  title: '',
  body: '',
  summary: '',
  category: 'other',
  tags: [] as string[],
  keywords: [] as string[],
  status: 'draft' as PublishStatus,
};

type Draft = typeof BLANK;

export default function KnowledgePage() {
  const toast = useToast();
  const { organization, can } = useAuth();

  const [status, setStatus] = useState<'all' | PublishStatus>('all');
  const [search, setSearch] = useState('');
  const query = useDebounced(search, 320);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState(false);

  const list = useQuery<Paged<Article>>(
    (signal) => api.get('/api/knowledge/articles', { status, q: query, limit: 60, sort: 'recent' }, signal),
    [status, query],
  );

  const article = useQuery<Article>(
    (signal) => api.get(`/api/knowledge/articles/${selectedId}`, {}, signal),
    [selectedId],
    { enabled: Boolean(selectedId) },
  );

  useEffect(() => {
    if (article.data) {
      setDraft({
        id: article.data.id,
        title: article.data.title,
        body: article.data.body ?? '',
        summary: article.data.summary,
        category: article.data.category,
        tags: article.data.tags,
        keywords: article.data.keywords,
        status: article.data.status,
      });
    }
  }, [article.data]);

  const startNew = useCallback(() => {
    setSelectedId(null);
    setDraft({ ...BLANK });
    setPreview(false);
  }, []);

  async function save() {
    if (!draft) return;
    setSaving(true);
    try {
      const body = {
        title: draft.title,
        body: draft.body,
        summary: draft.summary || undefined,
        category: draft.category,
        tags: draft.tags,
        keywords: draft.keywords,
        status: draft.status,
      };
      const saved = draft.id
        ? await api.put<Article>(`/api/knowledge/articles/${draft.id}`, body)
        : await api.post<Article>('/api/knowledge/articles', body);

      setSelectedId(saved.id);
      void list.refetch();
      toast.success(
        draft.id ? 'Article saved' : 'Article created',
        saved.status === 'published'
          ? 'Published, so the assistant can quote it now. Cached answers were cleared.'
          : 'Saved as a draft — the assistant will not use it until it is published.',
      );
    } catch (err) {
      toast.error('Could not save', err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!draft?.id || !window.confirm(`Delete “${draft.title}”? The assistant will stop using it immediately.`)) return;
    try {
      await api.del(`/api/knowledge/articles/${draft.id}`);
      setDraft(null);
      setSelectedId(null);
      void list.refetch();
      toast.success('Article deleted');
    } catch (err) {
      toast.error('Could not delete it', err instanceof Error ? err.message : undefined);
    }
  }

  return (
    <Page
      title="Knowledge base"
      description="What the assistant answers from. If it is not in here, it hands the conversation to a person."
      actions={
        <>
          {can('supervisor') ? <ReindexButton /> : null}
          <Button variant="primary" icon={<IconPlus size={12} />} onClick={startNew}>
            New article
          </Button>
        </>
      }
      scroll={false}
    >
      <div className="bg-line grid h-full min-h-0 gap-px lg:grid-cols-[20rem_1fr]">
        {/* ── List ────────────────────────────────────────────────────────── */}
        <Panel className="min-h-0">
          <PanelHeader>
            <SearchInput value={search} onChange={setSearch} placeholder="Title, keyword or tag" />
          </PanelHeader>
          <div className="border-line border-b px-2.5 py-2">
            <Segmented
              options={[
                { value: 'all', label: 'All', count: list.data?.total },
                { value: 'published', label: 'Live' },
                { value: 'draft', label: 'Drafts' },
              ]}
              value={status}
              onChange={(v) => setStatus(v as typeof status)}
            />
          </div>

          {list.loading ? (
            <div className="flex flex-col gap-px p-2.5">
              {[0, 1, 2, 3, 4].map((i) => (
                <Skeleton key={i} className="h-14 w-full" />
              ))}
            </div>
          ) : list.error ? (
            <ErrorState message={list.error} onRetry={() => void list.refetch()} />
          ) : !list.data?.items.length ? (
            <EmptyState
              title={query ? 'Nothing matched' : 'No articles yet'}
              detail={
                query
                  ? 'Try the words a customer would use, not the words you would.'
                  : 'Until you publish something, the assistant escalates every conversation. Start with your three most-asked questions.'
              }
              action={
                <Button variant="primary" onClick={startNew}>
                  Write the first one
                </Button>
              }
            />
          ) : (
            <Scroller>
              <ul className="flex flex-col">
                {list.data.items.map((item) => (
                  <li key={item.id}>
                    <button
                      onClick={() => {
                        setSelectedId(item.id);
                        setPreview(false);
                      }}
                      className={cn(
                        'border-line relative w-full border-b px-3 py-2.5 text-left transition-colors',
                        item.id === selectedId ? 'bg-ink-300' : 'hover:bg-ink-200',
                      )}
                    >
                      {item.id === selectedId ? <span className="bg-ai absolute inset-y-0 left-0 w-[2px]" /> : null}
                      <span className="flex items-start justify-between gap-2">
                        <span className="text-text-hi min-w-0 flex-1 truncate text-[0.8125rem]">{item.title}</span>
                        <StatusDot
                          tone={item.status === 'published' ? 'ok' : item.status === 'draft' ? 'warn' : 'idle'}
                          className="mt-[5px]"
                          label={item.status}
                        />
                      </span>
                      <span className="text-text-dim mt-0.5 block truncate text-[0.6875rem]">
                        {item.summary || 'No summary'}
                      </span>
                      <span className="mono-label text-text-dim mt-1 flex items-center gap-2">
                        <span>{titleCase(item.category)}</span>
                        <span>·</span>
                        <span className={item.citations > 0 ? 'text-ai' : undefined}>
                          quoted {count(item.citations)}×
                        </span>
                        {item.embedded ? (
                          <>
                            <span>·</span>
                            <span title="Searchable by meaning as well as keywords">embedded</span>
                          </>
                        ) : null}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </Scroller>
          )}
        </Panel>

        {/* ── Editor ──────────────────────────────────────────────────────── */}
        <Panel className="min-h-0">
          {!draft ? (
            <EmptyState
              title="Pick an article, or write a new one"
              detail="Each article is a self-contained answer. The assistant quotes from it verbatim, so write it the way you would want it read back to a customer."
            />
          ) : article.loading && selectedId ? (
            <div className="flex flex-1 items-center justify-center">
              <Spinner size={16} className="text-ai" />
            </div>
          ) : (
            <>
              <PanelHeader
                title={draft.id ? 'Edit article' : 'New article'}
                actions={
                  <>
                    <Segmented
                      options={[
                        { value: 'edit', label: 'Edit' },
                        { value: 'preview', label: 'Preview' },
                      ]}
                      value={preview ? 'preview' : 'edit'}
                      onChange={(v) => setPreview(v === 'preview')}
                    />
                    {draft.id && can('supervisor') ? (
                      <Button variant="danger" onClick={() => void remove()}>
                        Delete
                      </Button>
                    ) : null}
                    <Button variant="primary" loading={saving} onClick={() => void save()} disabled={!draft.title || draft.body.length < 20}>
                      {draft.status === 'published' ? 'Save and publish' : 'Save draft'}
                    </Button>
                  </>
                }
              />

              <Scroller className="p-4">
                {preview ? (
                  <>
                    <h1 className="display text-text-hi text-[1.25rem] leading-snug">{draft.title || 'Untitled'}</h1>
                    {draft.summary ? <p className="text-text-lo mt-1.5 text-[0.875rem]">{draft.summary}</p> : null}
                    <div className="border-line mt-4 border-t pt-4">
                      <Markdown>{draft.body}</Markdown>
                    </div>
                  </>
                ) : (
                  <div className="flex flex-col gap-4">
                    <label className="flex flex-col gap-1.5">
                      <span className="eyebrow">Title</span>
                      <Input
                        value={draft.title}
                        onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                        placeholder="Refund window and how refunds are processed"
                      />
                      <span className="text-text-dim text-[0.6875rem]">
                        Weighted highest in retrieval. Phrase it the way a customer would search.
                      </span>
                    </label>

                    <label className="flex flex-col gap-1.5">
                      <span className="eyebrow">One-line summary</span>
                      <Input
                        value={draft.summary}
                        onChange={(e) => setDraft({ ...draft, summary: e.target.value })}
                        placeholder="Refunds are available within 30 days and reach the card in 5–10 business days."
                      />
                      <span className="text-text-dim text-[0.6875rem]">
                        Goes into the prompt ahead of the body, so make it the actual answer if you can.
                      </span>
                    </label>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <label className="flex flex-col gap-1.5">
                        <span className="eyebrow">Category</span>
                        <Select
                          value={draft.category}
                          onChange={(e) => setDraft({ ...draft, category: e.target.value })}
                        >
                          {(organization?.categories ?? []).map((category) => (
                            <option key={category} value={category}>
                              {titleCase(category)}
                            </option>
                          ))}
                        </Select>
                      </label>

                      <label className="flex flex-col gap-1.5">
                        <span className="eyebrow">Status</span>
                        <Select
                          value={draft.status}
                          onChange={(e) => setDraft({ ...draft, status: e.target.value as PublishStatus })}
                        >
                          <option value="draft">Draft — not used by the assistant</option>
                          <option value="published">Published — the assistant can quote it</option>
                          <option value="archived">Archived — kept, not used</option>
                        </Select>
                      </label>
                    </div>

                    <label className="flex flex-col gap-1.5">
                      <span className="eyebrow">Retrieval keywords</span>
                      <Input
                        value={draft.keywords.join(', ')}
                        onChange={(e) =>
                          setDraft({ ...draft, keywords: e.target.value.split(',').map((k) => k.trim()).filter(Boolean) })
                        }
                        placeholder="money back, return window, reimbursement"
                      />
                      <span className="text-text-dim text-[0.6875rem] leading-snug">
                        Comma separated. Add the words customers use that the article does not — this is the single most
                        effective fix when the assistant keeps escalating a question you have already documented.
                      </span>
                    </label>

                    <label className="flex flex-col gap-1.5">
                      <span className="eyebrow">Body</span>
                      <Textarea
                        rows={16}
                        value={draft.body}
                        onChange={(e) => setDraft({ ...draft, body: e.target.value })}
                        placeholder={'Markdown. Headings, lists, bold and code are supported.\n\nLead with the answer, then the detail.'}
                        className="font-mono text-[0.75rem] leading-relaxed"
                      />
                      <span className="text-text-dim flex items-center justify-between text-[0.6875rem]">
                        <span>Markdown: # headings, - lists, **bold**, `code`</span>
                        <span className="numeric">{wordCount(draft.body)} words</span>
                      </span>
                    </label>

                    {draft.body.length > 0 && draft.body.length < 20 ? (
                      <Notice tone="warn">An article needs at least a paragraph before it can be saved.</Notice>
                    ) : null}
                  </div>
                )}
              </Scroller>

              {/* Facts about this article, plus the retrieval tester. */}
              <div className="border-line bg-ink-150 border-t">
                {article.data && draft.id ? (
                  <div className="grid grid-cols-2 gap-x-5 px-4 py-2.5 sm:grid-cols-4">
                    <DataRow label="Quoted by the assistant" value={`${count(article.data.citations)}×`} tone="ai" />
                    <DataRow label="Views" value={count(article.data.views)} />
                    <DataRow
                      label="Helpful"
                      value={`${article.data.helpfulUp} up · ${article.data.helpfulDown} down`}
                    />
                    <DataRow
                      label="Semantic search"
                      value={article.data.embedded ? 'embedded' : 'keywords only'}
                      tone={article.data.embedded ? 'ok' : 'default'}
                    />
                  </div>
                ) : null}
                <RetrievalTester title={draft.title} />
              </div>
            </>
          )}
        </Panel>
      </div>
    </Page>
  );
}

// ─── Retrieval tester ───────────────────────────────────────────────────────

/**
 * Runs the assistant's own retrieval against a question. The score shown is the
 * same number the confidence threshold is compared against, so this directly
 * answers whether a given question would be answered or escalated.
 */
function RetrievalTester({ title }: { title: string }) {
  const [question, setQuestion] = useState('');
  const [results, setResults] = useState<Array<{ id: string; title: string; kind: string; score: number; excerpt: string }> | null>(
    null,
  );
  const [busy, setBusy] = useState(false);

  async function run() {
    if (question.trim().length < 3) return;
    setBusy(true);
    try {
      const result = await api.get<{ results: typeof results }>('/api/knowledge/search', { q: question, limit: 4 });
      setResults(result.results ?? []);
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="border-line border-t">
      <summary className="text-text-lo hover:text-text-hi flex cursor-pointer items-center gap-2 px-4 py-2.5 text-[0.8125rem] transition-colors">
        <IconSpark size={12} />
        Test what the assistant would find
      </summary>

      <div className="px-4 pb-3.5">
        <div className="flex gap-2">
          <Input
            className="flex-1"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void run();
            }}
            placeholder={title ? `e.g. a question this article should answer` : 'Type a customer question'}
          />
          <Button variant="secondary" loading={busy} onClick={() => void run()}>
            Search
          </Button>
        </div>

        {results ? (
          results.length ? (
            <ul className="mt-3 flex flex-col gap-1.5">
              {results.map((result) => (
                <li key={result.id} className="border-line rounded-[2px] border p-2">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-text-mid truncate text-[0.8125rem]">{result.title}</span>
                    <span
                      className={cn(
                        'numeric shrink-0 text-[0.6875rem]',
                        result.score >= 0.55 ? 'text-ai' : 'text-warn',
                      )}
                      title="Retrieval strength. Below the workspace threshold, the assistant escalates instead of answering."
                    >
                      {result.score.toFixed(2)}
                    </span>
                  </div>
                  <p className="text-text-dim mt-1 line-clamp-2 text-[0.75rem] leading-snug">{result.excerpt}</p>
                </li>
              ))}
            </ul>
          ) : (
            <Notice tone="warn" title="Nothing matched">
              The assistant would hand this question to a person. Add the customer&rsquo;s wording to an article&rsquo;s
              keywords, or write a new article.
            </Notice>
          )
        ) : null}
      </div>
    </details>
  );
}

function ReindexButton() {
  const toast = useToast();
  const { aiStatus } = useAuth();
  const [busy, setBusy] = useState(false);

  return (
    <Button
      variant="ghost"
      icon={<IconRefresh size={12} />}
      loading={busy}
      title={
        aiStatus?.supportsEmbeddings
          ? 'Regenerate embeddings for every published article'
          : 'Embeddings need a model — the local fallback provider has none, so retrieval is keyword-only'
      }
      onClick={async () => {
        setBusy(true);
        try {
          const result = await api.post<{ embedded: number }>('/api/knowledge/reindex');
          if (result.embedded > 0) toast.success(`Embedded ${result.embedded} articles`);
          else
            toast.info(
              'Nothing to embed',
              'Embeddings need an OpenAI key. Retrieval still works on keywords without one.',
            );
        } catch (err) {
          toast.error('Reindex failed', err instanceof Error ? err.message : undefined);
        } finally {
          setBusy(false);
        }
      }}
    >
      Reindex
    </Button>
  );
}