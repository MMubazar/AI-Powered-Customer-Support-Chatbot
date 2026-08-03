'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useQuery } from '@/lib/useQuery';
import { useAuth } from '@/lib/auth';
import { useSocket } from '@/lib/socket';
import { count, durationShort, relativeTime, titleCase } from '@/lib/format';
import { useToast } from '@/components/Toast';
import { Meter } from '@/components/charts';
import {
  Avatar,
  Badge,
  Button,
  DataRow,
  Divider,
  Field,
  Input,
  Notice,
  Panel,
  PanelHeader,
  PresenceDot,
  Scroller,
  Toggle,
} from '@/components/ui';
import { Page } from '@/components/Shell';

/*
  Your own account.

  Availability sits at the top because it is the setting with an immediate
  consequence for other people: turning off "accepting chats" changes where the
  next handoff goes. Everything below it only affects you.
*/

export default function SettingsPage() {
  const toast = useToast();
  const { user, patchUser, signOut } = useAuth();
  const { emit } = useSocket();

  const [profile, setProfile] = useState({ name: '', title: '' });
  const [passwords, setPasswords] = useState({ currentPassword: '', newPassword: '' });
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);

  const performance = useQuery<{
    days: number;
    resolved: number;
    avgFirstResponseMs: number;
    avgResolutionMs: number;
    avgMessages: number;
    csat: number | null;
    csatResponses: number;
  }>((signal) => api.get(`/api/agents/${user?.id}/performance`, { days: 30 }, signal), [user?.id], {
    enabled: Boolean(user?.id),
  });

  const sessions = useQuery<{ count: number }>((signal) => api.get('/api/auth/sessions', {}, signal), []);

  useEffect(() => {
    if (user) setProfile({ name: user.name, title: user.title });
  }, [user]);

  if (!user) return null;

  const profileDirty = profile.name !== user.name || profile.title !== user.title;

  async function saveProfile() {
    setBusy('profile');
    try {
      await api.patch(`/api/agents/${user!.id}`, profile);
      patchUser(profile);
      toast.success('Profile saved');
    } catch (err) {
      toast.error('Could not save', err instanceof Error ? err.message : undefined);
    } finally {
      setBusy(null);
    }
  }

  async function changePassword(e: React.FormEvent) {
    e.preventDefault();
    setBusy('password');
    setFields({});
    try {
      await api.put('/api/auth/password', passwords);
      setPasswords({ currentPassword: '', newPassword: '' });
      void sessions.refetch();
      toast.success('Password changed', 'Every other session was signed out.');
    } catch (err) {
      const apiErr = err as { fields?: Record<string, string>; message?: string };
      setFields(apiErr.fields ?? {});
      toast.error('Could not change your password', apiErr.message);
    } finally {
      setBusy(null);
    }
  }

  async function patchAvailability(body: Record<string, unknown>, success: string) {
    try {
      await api.patch(`/api/agents/${user!.id}`, body);
      patchUser(body as never);
      toast.success(success);
    } catch (err) {
      toast.error('That did not work', err instanceof Error ? err.message : undefined);
    }
  }

  return (
    <Page title="Your profile" description="Availability, details and security.">
      <div className="cluster border-line border-b lg:grid-cols-[1fr_19rem]">
        <Panel>
          <PanelHeader title="Account" />
          <Scroller className="flex flex-col gap-5 p-4">
            {/* ── Availability ────────────────────────────────────────────── */}
            <section>
              <Divider label="Availability" className="mb-1" />
              <p className="text-text-lo mb-2 text-[0.8125rem] leading-relaxed">
                Handed-off conversations route to whoever is online, accepting chats, and under their limit — with the
                fewest active chats winning. These two settings decide whether that is you.
              </p>

              <div className="divide-line flex flex-col divide-y">
                <div className="flex items-center justify-between gap-4 py-2">
                  <span className="min-w-0">
                    <span className="text-text-hi block text-[0.8125rem]">Presence</span>
                    <span className="text-text-dim block text-[0.6875rem] leading-snug">
                      Also set automatically when you connect and disconnect.
                    </span>
                  </span>
                  <div className="flex shrink-0 gap-1">
                    {(['online', 'away', 'offline'] as const).map((presence) => (
                      <button
                        key={presence}
                        onClick={() => {
                          patchUser({ presence });
                          emit('presence:set', { presence });
                        }}
                        className={`mono-label flex items-center gap-1.5 rounded-[2px] border px-2 py-1 transition-colors ${
                          user.presence === presence
                            ? 'border-line-bright bg-ink-300 text-text-hi'
                            : 'border-line text-text-dim hover:text-text-mid'
                        }`}
                      >
                        <PresenceDot presence={presence} />
                        {presence}
                      </button>
                    ))}
                  </div>
                </div>

                <Toggle
                  label="Accepting new chats"
                  hint="Turn this off to finish what you have without new conversations arriving."
                  checked={user.acceptingChats}
                  onChange={(checked) =>
                    void patchAvailability(
                      { acceptingChats: checked },
                      checked ? 'Accepting new chats' : 'No longer accepting new chats',
                    )
                  }
                />

                <label className="flex items-center justify-between gap-4 py-2">
                  <span className="min-w-0">
                    <span className="text-text-hi block text-[0.8125rem]">Concurrent chat limit</span>
                    <span className="text-text-dim block text-[0.6875rem] leading-snug">
                      Routing skips you once you are carrying this many.
                    </span>
                  </span>
                  <Input
                    type="number"
                    min={1}
                    max={30}
                    defaultValue={user.maxConcurrentChats}
                    className="w-16 shrink-0 text-right"
                    onBlur={(e) => {
                      const value = Number(e.target.value);
                      if (value !== user.maxConcurrentChats) {
                        void patchAvailability({ maxConcurrentChats: value }, 'Limit updated');
                      }
                    }}
                  />
                </label>
              </div>

              <div className="mt-3">
                <Meter
                  value={user.activeChatCount}
                  max={user.maxConcurrentChats}
                  label="Carrying now"
                  format={(v) => String(v)}
                  tone="human"
                />
              </div>
            </section>

            {/* ── Profile ─────────────────────────────────────────────────── */}
            <section>
              <Divider label="Details" className="mb-3" />
              <div className="grid gap-3.5 sm:grid-cols-2">
                <Field label="Name" hint="Shown to customers on every reply you send.">
                  <Input value={profile.name} onChange={(e) => setProfile({ ...profile, name: e.target.value })} />
                </Field>
                <Field label="Job title" hint="Internal only.">
                  <Input
                    value={profile.title}
                    onChange={(e) => setProfile({ ...profile, title: e.target.value })}
                    placeholder="Support Specialist"
                  />
                </Field>
              </div>
              <div className="mt-3 flex items-center gap-3">
                <Field label="Email" className="flex-1">
                  <Input value={user.email} disabled readOnly className="opacity-60" />
                </Field>
                <Field label="Role" className="w-40">
                  <Input value={titleCase(user.role)} disabled readOnly className="opacity-60" />
                </Field>
              </div>
              <p className="text-text-dim mt-1.5 text-[0.6875rem]">
                An admin changes your email or role — you cannot change your own.
              </p>
              {profileDirty ? (
                <div className="mt-3 flex justify-end gap-2">
                  <Button variant="ghost" onClick={() => setProfile({ name: user.name, title: user.title })}>
                    Discard
                  </Button>
                  <Button variant="primary" loading={busy === 'profile'} onClick={() => void saveProfile()}>
                    Save
                  </Button>
                </div>
              ) : null}
            </section>

            {/* ── Password ────────────────────────────────────────────────── */}
            <section>
              <Divider label="Password" className="mb-3" />
              <form onSubmit={changePassword} className="flex flex-col gap-3.5">
                <div className="grid gap-3.5 sm:grid-cols-2">
                  <Field label="Current password" error={fields.currentPassword}>
                    <Input
                      type="password"
                      autoComplete="current-password"
                      required
                      value={passwords.currentPassword}
                      onChange={(e) => setPasswords({ ...passwords, currentPassword: e.target.value })}
                    />
                  </Field>
                  <Field
                    label="New password"
                    hint="At least 10 characters."
                    error={fields.newPassword}
                  >
                    <Input
                      type="password"
                      autoComplete="new-password"
                      required
                      minLength={10}
                      value={passwords.newPassword}
                      onChange={(e) => setPasswords({ ...passwords, newPassword: e.target.value })}
                    />
                  </Field>
                </div>
                <Notice>
                  Changing your password signs out every other session, including any other browser or device you are
                  signed in on.
                </Notice>
                <div className="flex justify-end">
                  <Button
                    type="submit"
                    variant="secondary"
                    loading={busy === 'password'}
                    disabled={!passwords.currentPassword || passwords.newPassword.length < 10}
                  >
                    Change password
                  </Button>
                </div>
              </form>
            </section>
          </Scroller>
        </Panel>

        {/* ── Sidebar ───────────────────────────────────────────────────────── */}
        <Panel>
          <PanelHeader title="You" />
          <Scroller className="flex flex-col gap-4 p-3.5">
            <div className="flex items-center gap-2.5">
              <Avatar name={user.name} color={user.avatarColor} presence={user.presence} size={36} />
              <div className="min-w-0">
                <p className="display text-text-hi truncate text-[0.9375rem]">{user.name}</p>
                <p className="text-text-dim truncate text-[0.6875rem]">{user.email}</p>
                <Badge tone={user.role === 'owner' || user.role === 'admin' ? 'human' : 'default'} className="mt-1">
                  {user.role}
                </Badge>
              </div>
            </div>

            <div className="border-line border-t pt-3">
              <p className="eyebrow mb-2">Last 30 days</p>
              <div className="flex flex-col">
                <DataRow label="Resolved" value={count(performance.data?.resolved ?? 0)} />
                <DataRow label="First reply" value={durationShort(performance.data?.avgFirstResponseMs ?? 0)} />
                <DataRow label="Handling time" value={durationShort(performance.data?.avgResolutionMs ?? 0)} />
                <DataRow label="Messages each" value={String(performance.data?.avgMessages ?? 0)} />
                <DataRow
                  label="Satisfaction"
                  value={
                    performance.data?.csat !== null && performance.data?.csat !== undefined
                      ? `${performance.data.csat.toFixed(1)} / 5`
                      : '—'
                  }
                  tone={
                    performance.data?.csat !== null && performance.data?.csat !== undefined && performance.data.csat >= 4.5
                      ? 'ok'
                      : 'default'
                  }
                />
                {performance.data?.csatResponses ? (
                  <p className="mono-label text-text-dim mt-1">from {performance.data.csatResponses} ratings</p>
                ) : null}
              </div>
            </div>

            <div className="border-line border-t pt-3">
              <p className="eyebrow mb-2">Sessions</p>
              <div className="flex flex-col">
                <DataRow label="Active sessions" value={String(sessions.data?.count ?? 1)} />
                <DataRow label="Last seen" value={relativeTime(user.lastSeenAt)} />
                <DataRow label="Account created" value={relativeTime(user.createdAt)} />
              </div>
              <Button
                variant="danger"
                className="mt-3 w-full"
                onClick={() => {
                  if (window.confirm('Sign out of every session, including this one?')) void signOut(true);
                }}
              >
                Sign out everywhere
              </Button>
              <p className="text-text-dim mt-1.5 text-[0.6875rem] leading-relaxed">
                Ends every session and invalidates outstanding tokens immediately. Use this if you have signed in
                somewhere you should not have.
              </p>
            </div>
          </Scroller>
        </Panel>
      </div>
    </Page>
  );
}
