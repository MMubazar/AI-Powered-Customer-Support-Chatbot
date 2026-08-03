'use client';

import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import { DUR, EASE, OVERLAY, SPRING } from '@/lib/motion';
import { useAuth } from '@/lib/auth';
import { useSocket, useSocketEvent } from '@/lib/socket';
import { api } from '@/lib/api';
import { cn, usd } from '@/lib/format';
import type { ConversationCounts, Presence } from '@/lib/types';
import { Avatar, Badge, Button, IconButton, PresenceDot, Spinner, StatusDot } from './ui';
import {
  IconChart,
  IconChat,
  IconGauge,
  IconQuestion,
  IconBook,
  IconSliders,
  IconSpark,
  IconTeam,
  IconTicket,
  IconUsers,
  IconSignOut,
  IconRefresh,
} from './icons';

/*
  The console shell.

  A 48px icon rail on the left, a 40px status strip across the top, and the page
  filling the rest. The page itself never scrolls — panels do — so the rail and
  the strip are always where the user left them, which is what an operator wants
  from something they sit in all day.

  The strip is deliberately information-dense: connection state, queue pressure,
  which AI provider is live and what it has cost this month. Those four facts
  determine whether anything else on screen can be trusted.

  ── On the motion ──────────────────────────────────────────────────────────────

  The shell itself never animates. It is the frame the operator's eye uses as a
  fixed reference all day, and a frame that moves is not a frame.

  Two things inside it do move, and both are continuous where the interface used
  to cut. The aqua marker on the rail is a single element that travels to the
  section you chose, so peripheral vision registers *where* you went rather than
  just that something changed. And the page area cross-fades on a section change
  instead of swapping, which stops a route change from reading as a flicker.
*/

interface NavItem {
  href: string;
  label: string;
  icon: (props: { size?: number }) => ReactNode;
  /** Minimum role. Omitted means every signed-in user. */
  role?: 'supervisor' | 'admin';
  /** Which count from /api/conversations/counts to badge, if any. */
  badge?: 'active' | 'unassigned';
}

const NAV: NavItem[] = [
  { href: '/dashboard', label: 'Dashboard', icon: IconGauge },
  { href: '/conversations', label: 'Conversations', icon: IconChat, badge: 'active' },
  { href: '/tickets', label: 'Tickets', icon: IconTicket },
  { href: '/knowledge', label: 'Knowledge base', icon: IconBook },
  { href: '/faq', label: 'FAQs', icon: IconQuestion },
  { href: '/customers', label: 'Customers', icon: IconUsers },
  { href: '/agents', label: 'Team', icon: IconTeam, role: 'supervisor' },
  { href: '/analytics', label: 'Analytics', icon: IconChart, role: 'supervisor' },
  { href: '/admin', label: 'Admin', icon: IconSliders, role: 'admin' },
];

export function Shell({ children }: { children: ReactNode }) {
  const { user, organization, loading, signedIn, can } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !signedIn) router.replace('/login');
  }, [loading, signedIn, router]);

  if (loading) {
    return (
      <div className="bg-ink-000 flex h-screen items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <Spinner size={18} className="text-ai" />
          <p className="eyebrow">Restoring session</p>
        </div>
      </div>
    );
  }

  if (!signedIn || !user || !organization) return null;

  const visible = NAV.filter((item) => !item.role || can(item.role));

  return (
    // The shell is centred on the page rather than bled to the viewport edges,
    // and capped at the app measure. The border-x hairlines matter: without them
    // a centred console on a wide display reads as a window floating in a void,
    // whereas the rules make it an instrument seated on a surface — the same
    // hairline vocabulary the panels inside it already use.
    <div className="bg-ink-000 flex h-screen justify-center overflow-hidden">
      <div className="bg-line border-line grid h-full w-full max-w-app grid-cols-[48px_1fr] gap-px overflow-hidden border-x">
        <Rail items={visible} />
        <div className="bg-line grid min-w-0 grid-rows-[40px_1fr] gap-px">
          <StatusStrip />
          <main className="bg-ink-000 min-h-0 min-w-0 overflow-hidden">
            <SectionFade>{children}</SectionFade>
          </main>
        </div>
      </div>
    </div>
  );
}

/**
 * Cross-fades the page area when the operator moves to a different section.
 *
 * Keyed on the first path segment, not the full path. Moving between two
 * conversations in the same queue is navigation *within* one screen — replaying
 * the screen's arrival there would remount the transcript and refetch it, and the
 * queue list deliberately lives in the layout precisely so it survives that. A
 * change of section is a change of screen, and worth marking.
 *
 * Opacity only. The console's panels fill the viewport exactly, and `main` clips,
 * so translating the page would cut its bottom hairline off for the length of the
 * transition and snap it back — a visible defect rather than a flourish.
 */
function SectionFade({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const section = pathname.split('/')[1] || 'root';

  return (
    <motion.div
      key={section}
      className="h-full min-h-0"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: DUR.base, ease: EASE.outCubic }}
    >
      {children}
    </motion.div>
  );
}

// ─── Rail ───────────────────────────────────────────────────────────────────

function Rail({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  const [counts, setCounts] = useState<ConversationCounts | null>(null);

  const loadCounts = () =>
    api.get<ConversationCounts>('/api/conversations/counts').then(setCounts).catch(() => undefined);

  useEffect(() => {
    void loadCounts();
    const timer = setInterval(loadCounts, 60_000);
    return () => clearInterval(timer);
  }, []);

  // The queue badge has to move the moment something lands, not on the next poll.
  useSocketEvent('conversation:new', () => void loadCounts());
  useSocketEvent('conversation:resolved', () => void loadCounts());
  useSocketEvent('handoff', () => void loadCounts());

  return (
    <nav className="bg-ink-100 flex flex-col items-center gap-px py-2" aria-label="Sections">
      <Link
        href="/dashboard"
        className="mb-2 flex size-8 items-center justify-center"
        aria-label="Helix — dashboard"
        title="Helix"
      >
        {/* The custody mark: aqua over indigo, the two colours the whole product
            is built around. Two unequal bars, because the split never is equal. */}
        <span className="flex flex-col gap-[3px]">
          <span className="flex gap-[2px]">
            <span className="bg-ai block h-[3px] w-3.5" />
            <span className="bg-human block h-[3px] w-2" />
          </span>
          <span className="flex gap-[2px]">
            <span className="bg-ai block h-[3px] w-2" />
            <span className="bg-human block h-[3px] w-3.5" />
          </span>
        </span>
      </Link>

      {items.map((item) => {
        const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
        const badge = item.badge === 'active' ? counts?.active : item.badge === 'unassigned' ? counts?.unassigned : 0;

        return (
          <Link
            key={item.href}
            href={item.href}
            title={item.label}
            aria-label={item.label}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'group relative flex size-9 items-center justify-center rounded-[2px] transition-colors',
              active ? 'bg-ink-300 text-ai' : 'text-text-dim hover:bg-ink-200 hover:text-text-mid',
            )}
          >
            {/* Active marker on the outer edge — a filled pill would be louder
                than everything else on the rail.

                One shared element across all the links, so it slides from the old
                section to the new one instead of vanishing and reappearing. The
                rail is in peripheral vision most of the time, and a travelling
                marker is legible there in a way a cut is not. */}
            {active ? (
              <motion.span
                layoutId="rail-active"
                className="bg-ai absolute top-1.5 bottom-1.5 -left-2 w-[2px]"
                transition={SPRING.snap}
                aria-hidden
              />
            ) : null}
            <item.icon size={16} />
            <AnimatePresence>
              {badge && badge > 0 ? (
                // Re-keyed on the value, so a conversation landing in the queue
                // makes the count tick up visibly. This is the one place a socket
                // event is allowed to animate the shell: an operator needs to
                // notice new work arriving without watching for it.
                <motion.span
                  key={badge}
                  className="numeric bg-ink-100 text-text-lo absolute -top-0.5 -right-1 rounded-[2px] px-1 text-[0.5625rem] leading-[1.4]"
                  initial={{ opacity: 0, scale: 0.6 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.7, transition: { duration: DUR.fast } }}
                  transition={SPRING.snap}
                >
                  {badge > 99 ? '99+' : badge}
                </motion.span>
              ) : null}
            </AnimatePresence>
          </Link>
        );
      })}

      <div className="flex-1" />
      {/* The breach counter appearing is bad news, so it arrives rather than
          blinking into existence — but it does not pulse or flash. An alarm that
          keeps moving gets ignored, and this one has to still work on hour seven. */}
      <AnimatePresence>
        {counts && counts.slaBreached > 0 ? (
          <motion.div
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.85, transition: { duration: DUR.fast } }}
            transition={SPRING.snap}
          >
            <Link
              href="/conversations?status=active&sort=waiting"
              title={`${counts.slaBreached} past their first-response target`}
              className="border-crit/40 hover:bg-crit/10 flex size-8 items-center justify-center rounded-[2px] border transition-colors"
            >
              <span className="numeric text-crit text-[0.6875rem]">{counts.slaBreached}</span>
            </Link>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </nav>
  );
}

// ─── Status strip ───────────────────────────────────────────────────────────

function StatusStrip() {
  const { user, organization, aiStatus, patchUser } = useAuth();
  const { status: socketStatus, emit } = useSocket();
  const pathname = usePathname();

  const page = NAV.find((item) => pathname === item.href || pathname.startsWith(`${item.href}/`));

  const setPresence = (presence: Presence) => {
    patchUser({ presence });
    emit('presence:set', { presence });
  };

  const connection = {
    live: { tone: 'ok' as const, label: 'live' },
    connecting: { tone: 'warn' as const, label: 'connecting' },
    reconnecting: { tone: 'warn' as const, label: 'reconnecting' },
    error: { tone: 'crit' as const, label: 'offline' },
    idle: { tone: 'idle' as const, label: 'idle' },
  }[socketStatus];

  return (
    <header className="bg-ink-150 flex items-center gap-3 px-3">
      <div className="flex min-w-0 items-baseline gap-2">
        <span className="display text-text-hi shrink-0 text-[0.8125rem]">{organization?.name}</span>
        {page ? (
          <>
            <span className="text-text-dim">/</span>
            <span className="eyebrow truncate">{page.label}</span>
          </>
        ) : null}
      </div>

      <div className="flex-1" />

      {/* Provider and spend. On the fallback this says so plainly rather than
          letting someone assume a model is answering. */}
      {aiStatus ? (
        <div className="hidden items-center gap-2.5 md:flex">
          <Badge tone={aiStatus.provider === 'openai' ? 'ai' : 'warn'} title={
            aiStatus.provider === 'openai'
              ? `Answering with ${aiStatus.model}`
              : 'No OPENAI_API_KEY is set — answers come from the built-in retrieval provider'
          }>
            <IconSpark size={10} />
            {aiStatus.provider === 'openai' ? aiStatus.model : 'local fallback'}
          </Badge>

          {aiStatus.spend.limitUsd > 0 ? (
            <span
              className="numeric text-[0.6875rem]"
              title={`Month to date against a ${usd(aiStatus.spend.limitUsd)} budget`}
            >
              <span className={aiStatus.spend.exceeded ? 'text-crit' : 'text-text-lo'}>
                {usd(aiStatus.spend.monthToDateUsd)}
              </span>
              <span className="text-text-dim"> / {usd(aiStatus.spend.limitUsd)}</span>
            </span>
          ) : (
            <span className="numeric text-text-lo text-[0.6875rem]" title="Month-to-date AI spend">
              {usd(aiStatus.spend.monthToDateUsd)}
            </span>
          )}
          <span className="bg-line h-3.5 w-px" />
        </div>
      ) : null}

      <span className="flex items-center gap-1.5" title={`Realtime connection: ${connection.label}`}>
        <StatusDot tone={connection.tone} live={socketStatus === 'live'} />
        <span className="mono-label text-text-lo hidden sm:inline">{connection.label}</span>
      </span>

      <span className="bg-line h-3.5 w-px" />

      <PresenceMenu presence={user?.presence ?? 'offline'} onChange={setPresence} />
      <UserMenu />
    </header>
  );
}

function PresenceMenu({ presence, onChange }: { presence: Presence; onChange: (p: Presence) => void }) {
  const [open, setOpen] = useState(false);

  const options: Array<{ value: Presence; label: string; hint: string }> = [
    { value: 'online', label: 'Available', hint: 'New conversations can route to you' },
    { value: 'away', label: 'Away', hint: 'Only conversations already yours' },
    { value: 'offline', label: 'Offline', hint: 'Nothing new routes to you' },
  ];

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className="text-text-lo hover:text-text-hi flex h-7 items-center gap-1.5 rounded-[2px] px-1.5 transition-colors"
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <PresenceDot presence={presence} />
        <span className="mono-label hidden lg:inline">{options.find((o) => o.value === presence)?.label ?? presence}</span>
      </button>

      {/* Menus animate out as well as in. Without an exit the panel is simply
          gone on the next frame, which reads as the click having done something
          else — closing the page, losing focus — rather than dismissing the menu.
          `transformOrigin` is the top-right corner it is anchored to, so the
          scale reads as the menu unfolding from the button that opened it. */}
      <AnimatePresence>
        {open ? (
          <>
            <button
              className="fixed inset-0 z-40 cursor-default"
              onClick={() => setOpen(false)}
              aria-hidden
              tabIndex={-1}
            />
            <motion.div
              role="menu"
              className="bg-ink-150 border-line absolute right-0 z-50 mt-1 w-56 origin-top-right border p-1"
              initial={OVERLAY.initial}
              animate={OVERLAY.animate}
              exit={OVERLAY.exit}
              transition={OVERLAY.transition}
            >
              {options.map((option) => (
                <button
                  key={option.value}
                  role="menuitem"
                  onClick={() => {
                    onChange(option.value);
                    setOpen(false);
                  }}
                  className={cn(
                    'flex w-full items-start gap-2 rounded-[2px] p-2 text-left transition-colors',
                    option.value === presence ? 'bg-ink-300' : 'hover:bg-ink-200',
                  )}
                >
                  <PresenceDot presence={option.value} className="mt-[5px]" />
                  <span className="min-w-0">
                    <span className="text-text-hi block text-[0.8125rem]">{option.label}</span>
                    <span className="text-text-dim block text-[0.6875rem] leading-snug">{option.hint}</span>
                  </span>
                </button>
              ))}
            </motion.div>
          </>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

function UserMenu() {
  const { user, signOut, refresh } = useAuth();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  if (!user) return null;

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2 rounded-[2px] px-0.5 py-0.5"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Your account"
      >
        <Avatar name={user.name} color={user.avatarColor} size={22} />
      </button>

      <AnimatePresence>
        {open ? (
          <>
            <button
              className="fixed inset-0 z-40 cursor-default"
              onClick={() => setOpen(false)}
              aria-hidden
              tabIndex={-1}
            />
            <motion.div
              role="menu"
              className="bg-ink-150 border-line absolute right-0 z-50 mt-1 w-60 origin-top-right border"
              initial={OVERLAY.initial}
              animate={OVERLAY.animate}
              exit={OVERLAY.exit}
              transition={OVERLAY.transition}
            >
              <div className="border-line border-b p-3">
                <p className="display text-text-hi truncate text-[0.8125rem]">{user.name}</p>
                <p className="text-text-dim truncate text-[0.75rem]">{user.email}</p>
                <div className="mt-2 flex items-center gap-1.5">
                  <Badge tone={user.role === 'owner' || user.role === 'admin' ? 'human' : 'default'}>{user.role}</Badge>
                  {user.title ? <span className="text-text-dim truncate text-[0.6875rem]">{user.title}</span> : null}
                </div>
              </div>

              <div className="p-1">
                <MenuLink href="/settings" onClick={() => setOpen(false)}>
                  Your profile
                </MenuLink>
                <button
                  role="menuitem"
                  className="text-text-mid hover:bg-ink-200 hover:text-text-hi flex w-full items-center gap-2 rounded-[2px] px-2 py-1.5 text-left text-[0.8125rem] transition-colors"
                  onClick={async () => {
                    setBusy(true);
                    await refresh();
                    setBusy(false);
                    setOpen(false);
                  }}
                >
                  {busy ? <Spinner size={13} /> : <IconRefresh size={13} />}
                  Reload session
                </button>
              </div>

              <div className="border-line border-t p-1">
                <button
                  role="menuitem"
                  onClick={() => void signOut()}
                  className="text-text-mid hover:bg-ink-200 hover:text-crit flex w-full items-center gap-2 rounded-[2px] px-2 py-1.5 text-left text-[0.8125rem] transition-colors"
                >
                  <IconSignOut size={13} />
                  Sign out
                </button>
              </div>
            </motion.div>
          </>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

function MenuLink({ href, children, onClick }: { href: string; children: ReactNode; onClick?: () => void }) {
  return (
    <Link
      href={href}
      role="menuitem"
      onClick={onClick}
      className="text-text-mid hover:bg-ink-200 hover:text-text-hi flex items-center gap-2 rounded-[2px] px-2 py-1.5 text-[0.8125rem] transition-colors"
    >
      {children}
    </Link>
  );
}

/**
 * Standard page frame inside the shell: a title row with actions, then content.
 * Pages that own the whole viewport (the chat) skip this and lay out directly.
 */
export function Page({
  title,
  description,
  actions,
  children,
  scroll = true,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
  scroll?: boolean;
}) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-line flex flex-wrap items-end justify-between gap-3 border-b px-4 py-3">
        <div className="min-w-0">
          <h1 className="display text-text-hi text-[1rem] leading-tight">{title}</h1>
          {description ? <p className="text-text-lo mt-0.5 text-[0.8125rem]">{description}</p> : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-1.5">{actions}</div> : null}
      </div>
      <div className={cn('min-h-0 flex-1', scroll ? 'overflow-y-auto' : 'overflow-hidden')}>{children}</div>
    </div>
  );
}

export { Button, IconButton };
