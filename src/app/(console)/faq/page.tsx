'use client';

import { useState } from 'react';
import { api } from '@/lib/api';
import { useDebounced, useQuery } from '@/lib/useQuery';
import { useAuth } from '@/lib/auth';
import { cn, count, relativeTime, titleCase } from '@/lib/format';
import type { Faq, Paged, PublishStatus } from '@/lib/types';
import { Page } from '@/components/Shell';
import { useToast } from '@/components/Toast';
import {
  Badge,
  Button,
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
  StatusDot,
  Textarea,
} from '@/components/ui';
import { IconClose, IconPlus } from '@/components/icons';

/*
  FAQs.

  Two audiences, one list. Customers see published entries in the chat widget
  before they even ask, which deflects the most repetitive questions at zero cost;
  the assistant also retrieves them, weighted higher than long articles because a
  question/answer pair matching a question is a stronger signal than a paragraph
  buried in a document.

  Order matters here in a way it does not for articles — the widget shows the
  first six — so the list is drag-free but explicitly numbered.
*/

interface Draft {
  id: string;
  question: string;
  answer: string;
  category: string;
  status: PublishStatus;
  order: number;
}

const BLANK: Draft = { id: '', question: '', answer: '', category: 'other', status: 'published', order: 0 };

export default function FaqPage() {
  const toast = useToast();
  const { organization, can } = useAuth();

  const [status, setStatus] = useState<'all' | PublishStatus>('all');
  const [search, setSearch] = useState('');
  const query = useDebounced(search, 300);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);

  const list = useQuery<Paged<Faq>>(
    (signal) => api.get('/api/knowledge/faqs', { status, q: query, limit: 100 }, signal),
    [status, query],
  );

  async function save() {
    if (!draft) return;
    setSaving(true);
    try {
      const body = {
        question: draft.question,
        answer: draft.answer,
        category: draft.category,
        status: draft.status,
        order: draft.order,
      };
      if (draft.id) await api.put(`/api/knowledge/faqs/${draft.id}`, body);
      else await api.post('/api/knowledge/faqs', body);

      setDraft(null);
      void list.refetch();
      toast.success(draft.id ? 'FAQ saved' : 'FAQ added', 'Cached assistant answers were cleared.');
    } catch (err) {
      toast.error('Could not save', err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  }

  async function remove(faq: Faq) {
    if (!window.confirm(`Delete “${faq.question}”?`)) return;
    try {
      await api.del(`/api/knowledge/faqs/${faq.id}`);
      void list.refetch();
      toast.success('FAQ deleted');
    } catch (err) {
      toast.error('Could not delete it', err instanceof Error ? err.message : undefined);
    }
  }

  const published = (list.data?.items ?? []).filter((f) => f.status === 'published');

  return (
    <Page
      title="FAQs"
      description="Short question and answer pairs. Shown in the chat widget and retrieved by the assistant."
      actions={
        <Button
          variant="primary"
          icon={<IconPlus size={12} />}
          onClick={() => setDraft({ ...BLANK, order: (list.data?.items.length ?? 0) + 1 })}
        >
          New FAQ
        </Button>
      }
      scroll={false}
    >
      <div className="bg-line grid h-full min-h-0 gap-px lg:grid-cols-[1fr_18rem]">
        <Panel className="min-h-0">
          <PanelHeader>
            <SearchInput value={search} onChange={setSearch} placeholder="Question or answer text" />
          </PanelHeader>
          <div className="border-line border-b px-2.5 py-2">
            <Segmented
              options={[
                { value: 'all', label: 'All', count: list.data?.total },
                { value: 'published', label: 'Live', count: published.length },
                { value: 'draft', label: 'Drafts' },
              ]}
              value={status}
              onChange={(v) => setStatus(v as typeof status)}
            />
          </div>

          {list.loading ? (
            <div className="flex flex-col gap-px p-2.5">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-16 w-full" />
              ))}
            </div>
          ) : list.error ? (
            <ErrorState message={list.error} onRetry={() => void list.refetch()} />
          ) : !list.data?.items.length ? (
            <EmptyState
              title={query ? 'Nothing matched' : 'No FAQs yet'}
              detail="The questions you answer twenty times a week belong here. They appear in the widget before a customer even asks."
              action={
                <Button variant="primary" onClick={() => setDraft({ ...BLANK, order: 1 })}>
                  Add the first one
                </Button>
              }
            />
          ) : (
            <Scroller>
              <ul className="flex flex-col">
                {list.data.items.map((faq, i) => (
                  <li
                    key={faq.id}
                    className="border-line hover:bg-ink-200/60 group border-b px-3.5 py-3 transition-colors"
                  >
                    <div className="flex items-start gap-3">
                      {/* Explicit position: the widget shows the first six, so the
                          order is functional rather than cosmetic. */}
                      <span
                        className="numeric text-text-dim mt-[3px] w-5 shrink-0 text-right text-[0.6875rem]"
                        title={i < 6 && faq.status === 'published' ? 'Shown in the chat widget' : undefined}
                      >
                        {i + 1}
                      </span>

                      <div className="min-w-0 flex-1">
                        <p className="text-text-hi text-[0.8125rem] leading-snug">{faq.question}</p>
                        <p className="text-text-lo mt-1 text-[0.8125rem] leading-relaxed">{faq.answer}</p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-2">
                          <StatusDot tone={faq.status === 'published' ? 'ok' : 'warn'} label={faq.status} />
                          <span className="mono-label text-text-dim">{titleCase(faq.category)}</span>
                          <span className="text-text-dim text-[0.625rem]">·</span>
                          <span className={cn('mono-label', faq.citations > 0 ? 'text-ai' : 'text-text-dim')}>
                            quoted {count(faq.citations)}×
                          </span>
                          <span className="text-text-dim text-[0.625rem]">·</span>
                          <span className="mono-label text-text-dim">viewed {count(faq.views)}×</span>
                          {faq.helpfulUp + faq.helpfulDown > 0 ? (
                            <>
                              <span className="text-text-dim text-[0.625rem]">·</span>
                              <span className="mono-label text-text-dim">
                                {faq.helpfulUp} up · {faq.helpfulDown} down
                              </span>
                            </>
                          ) : null}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                        <Button
                          variant="ghost"
                          onClick={() =>
                            setDraft({
                              id: faq.id,
                              question: faq.question,
                              answer: faq.answer,
                              category: faq.category,
                              status: faq.status,
                              order: faq.order,
                            })
                          }
                        >
                          Edit
                        </Button>
                        {can('supervisor') ? (
                          <Button variant="danger" onClick={() => void remove(faq)}>
                            Delete
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </Scroller>
          )}
        </Panel>

        <Panel className="min-h-0">
          {draft ? (
            <>
              <PanelHeader
                title={draft.id ? 'Edit FAQ' : 'New FAQ'}
                actions={
                  <Button variant="quiet" onClick={() => setDraft(null)} aria-label="Discard">
                    <IconClose size={12} />
                  </Button>
                }
              />
              <Scroller className="flex flex-col gap-3.5 p-3.5">
                <label className="flex flex-col gap-1.5">
                  <span className="eyebrow">Question</span>
                  <Textarea
                    rows={2}
                    autoFocus
                    value={draft.question}
                    onChange={(e) => setDraft({ ...draft, question: e.target.value })}
                    placeholder="How long do refunds take to appear?"
                  />
                  <span className="text-text-dim text-[0.6875rem] leading-snug">
                    Write it as a customer would ask it, not as you would file it.
                  </span>
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className="eyebrow">Answer</span>
                  <Textarea
                    rows={6}
                    value={draft.answer}
                    onChange={(e) => setDraft({ ...draft, answer: e.target.value })}
                    placeholder="Five to ten business days for cards, three to five for bank transfers."
                  />
                  <span className="text-text-dim text-[0.6875rem] leading-snug">
                    Two sentences at most. Anything longer belongs in a knowledge base article.
                  </span>
                </label>

                <div className="grid grid-cols-2 gap-3">
                  <label className="flex flex-col gap-1.5">
                    <span className="eyebrow">Category</span>
                    <Select value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value })}>
                      {(organization?.categories ?? []).map((category) => (
                        <option key={category} value={category}>
                          {titleCase(category)}
                        </option>
                      ))}
                    </Select>
                  </label>
                  <label className="flex flex-col gap-1.5">
                    <span className="eyebrow">Position</span>
                    <Input
                      type="number"
                      min={0}
                      max={999}
                      value={draft.order}
                      onChange={(e) => setDraft({ ...draft, order: Number(e.target.value) })}
                    />
                  </label>
                </div>

                <label className="flex flex-col gap-1.5">
                  <span className="eyebrow">Status</span>
                  <Select
                    value={draft.status}
                    onChange={(e) => setDraft({ ...draft, status: e.target.value as PublishStatus })}
                  >
                    <option value="published">Published — visible in the widget</option>
                    <option value="draft">Draft — hidden</option>
                    <option value="archived">Archived</option>
                  </Select>
                </label>

                <Button
                  variant="primary"
                  loading={saving}
                  disabled={draft.question.trim().length < 5 || draft.answer.trim().length < 5}
                  onClick={() => void save()}
                >
                  {draft.id ? 'Save FAQ' : 'Add FAQ'}
                </Button>
              </Scroller>
            </>
          ) : (
            <>
              <PanelHeader title="How these are used" />
              <div className="flex flex-col gap-4 p-3.5">
                <div>
                  <p className="eyebrow mb-1.5">In the widget</p>
                  <p className="text-text-lo text-[0.8125rem] leading-relaxed">
                    The first six published FAQs appear before the customer types anything. This is the cheapest
                    deflection you have — it costs nothing per view and answers instantly.
                  </p>
                </div>
                <div className="border-line border-t pt-3">
                  <p className="eyebrow mb-1.5">In the assistant</p>
                  <p className="text-text-lo text-[0.8125rem] leading-relaxed">
                    FAQs are retrieved alongside knowledge base articles and weighted higher, because a question matching
                    a question is a stronger signal than a match inside a long document.
                  </p>
                </div>
                {published.length > 0 ? (
                  <Notice tone="ai" title={`${published.length} live`}>
                    {published.slice(0, 6).length} of them show in the widget. Reorder with the position field.
                  </Notice>
                ) : (
                  <Notice tone="warn" title="Nothing published">
                    Draft FAQs are invisible to customers and to the assistant.
                  </Notice>
                )}
                {list.data?.items.length ? (
                  <div className="border-line border-t pt-3">
                    <p className="eyebrow mb-1.5">Most quoted</p>
                    <ul className="flex flex-col gap-1.5">
                      {[...list.data.items]
                        .sort((a, b) => b.citations - a.citations)
                        .slice(0, 4)
                        .map((faq) => (
                          <li key={faq.id} className="flex items-baseline justify-between gap-2">
                            <span className="text-text-mid truncate text-[0.75rem]">{faq.question}</span>
                            <span className="numeric text-ai shrink-0 text-[0.6875rem]">{faq.citations}</span>
                          </li>
                        ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            </>
          )}
        </Panel>
      </div>
    </Page>
  );
}