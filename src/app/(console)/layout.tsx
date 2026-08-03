'use client';

import type { ReactNode } from 'react';
import { AuthProvider } from '@/lib/auth';
import { SocketProvider } from '@/lib/socket';
import { Shell } from '@/components/Shell';

/**
 * Everything behind a sign-in shares one staff session, one socket and one shell.
 * Both providers are mounted here rather than in the root layout so the widget
 * route — where the principal is a customer — never opens a staff session or a
 * connection it has no use for.
 */
export default function ConsoleLayout({ children }: { children: ReactNode }) {
  return (
    <AuthProvider>
      <SocketProvider>
        <Shell>{children}</Shell>
      </SocketProvider>
    </AuthProvider>
  );
}
