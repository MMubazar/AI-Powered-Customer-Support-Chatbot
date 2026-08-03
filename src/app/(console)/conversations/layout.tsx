import type { ReactNode } from 'react';
import { ConversationList } from '@/components/ConversationList';

/**
 * Two panes on a hairline: the queue on the left, the selected conversation
 * filling the rest. The list is part of the layout rather than the page so it
 * keeps its scroll position and its socket subscriptions when you move between
 * conversations — losing your place in the queue every time you answer someone
 * is the single most irritating thing a support tool can do.
 */
export default function ConversationsLayout({ children }: { children: ReactNode }) {
  return (
    <div className="bg-line grid h-full min-h-0 gap-px md:grid-cols-[19rem_1fr] xl:grid-cols-[21rem_1fr]">
      <div className="hidden min-h-0 md:block">
        <ConversationList />
      </div>
      <div className="min-h-0 min-w-0">{children}</div>
    </div>
  );
}
