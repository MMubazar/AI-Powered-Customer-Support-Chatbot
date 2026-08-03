import type { ReactNode } from 'react';
import { AuthProvider } from '@/lib/auth';
import { AuthExplainer } from '@/components/AuthExplainer';

/*
  Auth pages are ordinary scrolling documents, unlike the console, so the body
  scroll lock is lifted here.

  The layout is a split: the form on the left at a fixed comfortable width, and a
  live explanation of what this thing does on the right. That right panel is not
  decoration — it is the one place in the product where the custody idea gets
  stated in words, and it is the first thing a new operator should understand. It
  lives in its own client component because it animates; see `AuthExplainer`.
*/

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    // Sign-in and registration both establish the staff session, so the provider
    // has to wrap them — it just does not belong any higher than this.
    <AuthProvider>
      <div className="bg-ink-000 min-h-screen">
        {/* Overriding the console's overflow lock for these routes only. */}
        <style>{`body { overflow: auto; }`}</style>
        {/* The pair is capped at the app measure and centred, so on a wide
            display the form and the explanation stay together as one block
            instead of being pushed to opposite edges of the monitor. */}
        <div className="bg-line border-line mx-auto grid min-h-screen w-full max-w-auth gap-px border-x lg:grid-cols-[minmax(0,26rem)_1fr]">
          <div className="bg-ink-100 flex flex-col justify-center px-7 py-10 sm:px-10">{children}</div>
          <AuthExplainer />
        </div>
      </div>
    </AuthProvider>
  );
}
