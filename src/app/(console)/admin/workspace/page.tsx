'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { cn, titleCase } from '@/lib/format';
import type { Organization } from '@/lib/types';
import { useToast } from '@/components/Toast';
import {
  Badge,
  Button,
  Divider,
  Field,
  Input,
  Notice,
  Panel,
  PanelHeader,
  Scroller,
} from '@/components/ui';
import { IconCopy, IconExternal, IconRefresh } from '@/components/icons';

/*
  Workspace settings.

  The widget embed lives here because it is the one thing on this page that leaves
  the building. The key is a public embed credential, not a secret — it identifies
  the workspace and nothing more — but rotating it breaks every page that has the
  old snippet, so that action says so plainly and is owner-only.
*/

export default function WorkspacePage() {
  const toast = useToast();
  const { organization, patchOrganization, can } = useAuth();

  const [draft, setDraft] = useState<Organization | null>(null);
  const [saving, setSaving] = useState(false);
  const [newCategory, setNewCategory] = useState('');

  useEffect(() => {
    if (organization) setDraft(organization);
  }, [organization]);

  if (!draft || !organization) return null;

  const dirty =
    draft.name !== organization.name ||
    draft.timezone !== organization.timezone ||
    JSON.stringify(draft.categories) !== JSON.stringify(organization.categories) ||
    JSON.stringify(draft.sla) !== JSON.stringify(organization.sla) ||
    JSON.stringify(draft.branding) !== JSON.stringify(organization.branding);

  async function save() {
    setSaving(true);
    try {
      const updated = await api.patch<Organization>('/api/organization', {
        name: draft!.name,
        timezone: draft!.timezone,
        categories: draft!.categories,
        sla: draft!.sla,
        branding: draft!.branding,
      });
      patchOrganization(updated);
      toast.success('Workspace saved');
    } catch (err) {
      toast.error('Could not save', err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  }

  const widgetUrl =
    typeof window !== 'undefined' && organization.widgetKey
      ? `${window.location.origin}/widget?key=${organization.widgetKey}`
      : '';

  const embed = `<iframe
  src="${widgetUrl}"
  title="Support chat"
  style="position:fixed;bottom:20px;right:20px;width:400px;height:620px;border:0;
         border-radius:2px;z-index:9999;box-shadow:0 8px 40px rgba(0,0,0,.35)"
  allow="microphone"
></iframe>`;

  return (
    <div className="cluster border-line border-b lg:grid-cols-[1fr_20rem]">
      <Panel>
        <PanelHeader
          title="Workspace"
          actions={
            dirty ? (
              <>
                <Button variant="ghost" onClick={() => setDraft(organization)}>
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

        <Scroller className="flex flex-col gap-5 p-4">
          <section className="flex flex-col gap-3.5">
            <Divider label="Identity" />
            <div className="grid gap-3.5 sm:grid-cols-2">
              <Field label="Company name" hint="Shown in the console header and to customers in the widget.">
                <Input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
              </Field>
              <Field label="Workspace slug" hint="Used at sign-in when an email belongs to more than one workspace.">
                <Input value={draft.slug} disabled readOnly className="opacity-60" />
              </Field>
            </div>
            <Field label="Timezone" hint="Used for business-hours messaging.">
              <Input
                value={draft.timezone}
                onChange={(e) => setDraft({ ...draft, timezone: e.target.value })}
                placeholder="UTC"
                className="sm:w-64"
              />
            </Field>
          </section>

          <section className="flex flex-col gap-3">
            <Divider label="Categories" />
            <p className="text-text-lo text-[0.8125rem] leading-relaxed">
              What the classifier may choose from, and what departments route on. A category still in use by a
              conversation cannot be removed — reassign those conversations first.
            </p>
            <div className="flex flex-wrap gap-1.5">
              {draft.categories.map((category) => (
                <span
                  key={category}
                  className="border-line bg-ink-050 flex items-center gap-1.5 rounded-[2px] border py-1 pr-1 pl-2"
                >
                  <span className="text-text-mid text-[0.75rem]">{titleCase(category)}</span>
                  {category !== 'other' ? (
                    <button
                      onClick={() => setDraft({ ...draft, categories: draft.categories.filter((c) => c !== category) })}
                      className="text-text-dim hover:text-crit px-0.5 transition-colors"
                      aria-label={`Remove ${category}`}
                    >
                      ×
                    </button>
                  ) : null}
                </span>
              ))}
            </div>
            <div className="flex gap-2">
              <Input
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ''))}
                placeholder="warranty"
                className="sm:w-48"
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && newCategory.length >= 2) {
                    setDraft({ ...draft, categories: [...new Set([...draft.categories, newCategory])] });
                    setNewCategory('');
                  }
                }}
              />
              <Button
                variant="secondary"
                disabled={newCategory.length < 2}
                onClick={() => {
                  setDraft({ ...draft, categories: [...new Set([...draft.categories, newCategory])] });
                  setNewCategory('');
                }}
              >
                Add
              </Button>
            </div>
          </section>

          <section className="flex flex-col gap-3.5">
            <Divider label="Service targets" />
            <p className="text-text-lo text-[0.8125rem] leading-relaxed">
              A conversation past its first-reply target is flagged in the queue and counted on the rail. Departments can
              override these.
            </p>
            <div className="grid gap-3.5 sm:grid-cols-2">
              <Field label="First reply, minutes">
                <Input
                  type="number"
                  min={1}
                  value={draft.sla.firstResponseMinutes}
                  onChange={(e) => setDraft({ ...draft, sla: { ...draft.sla, firstResponseMinutes: Number(e.target.value) } })}
                />
              </Field>
              <Field label="Resolution, minutes">
                <Input
                  type="number"
                  min={5}
                  value={draft.sla.resolutionMinutes}
                  onChange={(e) => setDraft({ ...draft, sla: { ...draft.sla, resolutionMinutes: Number(e.target.value) } })}
                />
              </Field>
            </div>
          </section>

          <section className="flex flex-col gap-3.5">
            <Divider label="Widget appearance" />
            <div className="grid gap-3.5 sm:grid-cols-2">
              <Field label="Display name" hint="What customers see. Defaults to the company name.">
                <Input
                  value={draft.branding.displayName}
                  onChange={(e) => setDraft({ ...draft, branding: { ...draft.branding, displayName: e.target.value } })}
                  placeholder={draft.name}
                />
              </Field>
              <Field label="Accent colour">
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={draft.branding.accent}
                    onChange={(e) => setDraft({ ...draft, branding: { ...draft.branding, accent: e.target.value } })}
                    className="h-8 w-12 cursor-pointer p-0.5"
                    aria-label="Accent colour"
                  />
                  <Input
                    value={draft.branding.accent}
                    onChange={(e) => setDraft({ ...draft, branding: { ...draft.branding, accent: e.target.value } })}
                    className="w-24"
                  />
                </div>
              </Field>
            </div>

            <Field label="Welcome message" hint="The first thing a visitor reads. Set the expectation honestly.">
              <Input
                value={draft.branding.welcomeMessage}
                onChange={(e) => setDraft({ ...draft, branding: { ...draft.branding, welcomeMessage: e.target.value } })}
              />
            </Field>

            <Field label="Outside hours message" hint="Shown when nobody on the team is online.">
              <Input
                value={draft.branding.offlineMessage}
                onChange={(e) => setDraft({ ...draft, branding: { ...draft.branding, offlineMessage: e.target.value } })}
              />
            </Field>
          </section>

          {dirty ? (
            <div className="border-line bg-ink-150 sticky bottom-0 -mx-4 -mb-4 flex items-center gap-3 border-t px-4 py-2.5">
              <span className="text-text-lo text-[0.75rem]">Unsaved changes</span>
              <span className="flex-1" />
              <Button variant="ghost" onClick={() => setDraft(organization)}>
                Discard
              </Button>
              <Button variant="primary" loading={saving} onClick={() => void save()}>
                Save changes
              </Button>
            </div>
          ) : null}
        </Scroller>
      </Panel>

      {/* ── Embed ─────────────────────────────────────────────────────────── */}
      <Panel>
        <PanelHeader title="Embed the chat" />
        <Scroller className="flex flex-col gap-4 p-3.5">
          {organization.widgetKey ? (
            <>
              <div>
                <p className="eyebrow mb-1.5">Widget key</p>
                <div className="flex items-center gap-1.5">
                  <code className="border-line bg-ink-050 numeric min-w-0 flex-1 truncate rounded-[2px] border px-2 py-1.5 text-[0.6875rem]">
                    {organization.widgetKey}
                  </code>
                  <CopyButton value={organization.widgetKey} label="Copy the widget key" />
                </div>
                <p className="text-text-dim mt-1.5 text-[0.6875rem] leading-relaxed">
                  A public embed credential, not a secret. It identifies the workspace so a visitor can open a chat
                  without an account, and grants nothing beyond that visitor&rsquo;s own conversations.
                </p>
              </div>

              <div className="border-line border-t pt-3">
                <p className="eyebrow mb-1.5">Paste this into your site</p>
                <pre className="border-line bg-ink-050 overflow-x-auto rounded-[2px] border p-2.5 font-mono text-[0.625rem] leading-relaxed">
                  {embed}
                </pre>
                <div className="mt-2 flex gap-1.5">
                  <CopyButton value={embed} label="Copy the embed snippet" wide />
                  <a href={widgetUrl} target="_blank" rel="noreferrer" className="shrink-0">
                    <Button variant="ghost" icon={<IconExternal size={12} />}>
                      Preview
                    </Button>
                  </a>
                </div>
                <p className="text-text-dim mt-2 text-[0.6875rem] leading-relaxed">
                  <code className="font-mono">allow=&quot;microphone&quot;</code> is what enables voice notes from inside
                  the iframe. Drop it if you do not want them.
                </p>
              </div>

              {can('owner') ? (
                <div className="border-line mt-auto border-t pt-3">
                  <RotateKeyButton />
                </div>
              ) : null}
            </>
          ) : (
            <Notice tone="warn" title="Widget key hidden">
              Only admins and owners can see the embed credential.
            </Notice>
          )}
        </Scroller>
      </Panel>
    </div>
  );
}

function CopyButton({ value, label, wide }: { value: string; label: string; wide?: boolean }) {
  const toast = useToast();
  const [copied, setCopied] = useState(false);

  return (
    <Button
      variant={copied ? 'secondary' : 'ghost'}
      icon={<IconCopy size={12} />}
      className={wide ? 'flex-1' : undefined}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          setTimeout(() => setCopied(false), 1800);
        } catch {
          // Clipboard access is denied in some embedded contexts; say so rather
          // than showing a success state that did not happen.
          toast.warn('Could not copy', 'Select the text and copy it manually.');
        }
      }}
    >
      {copied ? 'Copied' : label.startsWith('Copy the embed') ? 'Copy snippet' : 'Copy'}
    </Button>
  );
}

function RotateKeyButton() {
  const toast = useToast();
  const { patchOrganization } = useAuth();
  const [busy, setBusy] = useState(false);

  return (
    <>
      <Button
        variant="danger"
        className="w-full"
        icon={<IconRefresh size={12} />}
        loading={busy}
        onClick={async () => {
          if (
            !window.confirm(
              'Rotate the widget key? Every page still using the old snippet stops working immediately. Update your site first.',
            )
          )
            return;
          setBusy(true);
          try {
            const result = await api.post<{ widgetKey: string }>('/api/organization/widget-key');
            patchOrganization({ widgetKey: result.widgetKey });
            toast.success('Widget key rotated', 'Update the embed snippet on your site now.');
          } catch (err) {
            toast.error('Could not rotate the key', err instanceof Error ? err.message : undefined);
          } finally {
            setBusy(false);
          }
        }}
      >
        Rotate widget key
      </Button>
      <p className="text-text-dim mt-1.5 text-[0.6875rem] leading-relaxed">
        Owner only. Existing conversations are unaffected, but no new ones can start until the snippet is updated.
      </p>
    </>
  );
}