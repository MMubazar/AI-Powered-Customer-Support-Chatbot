'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { motion } from 'framer-motion';
import { useAuth } from '@/lib/auth';
import { cn } from '@/lib/format';
import { SPRING } from '@/lib/motion';
import { EmptyState, Panel } from '@/components/ui';

const TABS = [
  { href: '/admin', label: 'Model', hint: 'Which model answers, how it behaves, what it may spend' },
  { href: '/admin/prompts', label: 'Prompts', hint: 'The wording behind every AI feature' },
  { href: '/admin/departments', label: 'Departments', hint: 'Routing groups and their SLAs' },
  { href: '/admin/workspace', label: 'Workspace', hint: 'Name, categories, SLA, branding, widget key' },
];

/**
 * Admin. Gated to admin and owner — the pages here change how the assistant
 * behaves for every customer, so a supervisor seeing a read-only version would be
 * more confusing than not seeing it at all.
 */
export default function AdminLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { can, loading } = useAuth();

  if (loading) return null;

  if (!can('admin')) {
    return (
      <Panel className="h-full">
        <EmptyState
          title="Admin only"
          detail="These settings change how the assistant answers every customer, so they are limited to admins and owners. Ask an admin if you need something changed here."
        />
      </Panel>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <nav className="border-line flex gap-px overflow-x-auto border-b px-2" aria-label="Admin sections">
        {TABS.map((tab) => {
          const active = pathname === tab.href;
          return (
            <Link
              key={tab.href}
              href={tab.href}
              title={tab.hint}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'display relative px-3 py-2.5 text-[0.8125rem] whitespace-nowrap transition-colors',
                active ? 'text-text-hi' : 'text-text-lo hover:text-text-mid',
              )}
            >
              {tab.label}
              {/* Underline on the active tab rather than a filled pill — the tab
                  bar sits on a hairline already. One shared element, so it slides
                  along the bar to the tab you picked; these four pages are variants
                  of one settings screen and the underline moving says so. */}
              {active ? (
                <motion.span
                  layoutId="admin-tab"
                  className="bg-ai absolute inset-x-2 bottom-0 h-[2px]"
                  transition={SPRING.snap}
                  aria-hidden
                />
              ) : null}
            </Link>
          );
        })}
      </nav>
      <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
    </div>
  );
}
