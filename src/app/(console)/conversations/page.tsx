'use client';

import { ConversationList } from '@/components/ConversationList';
import { Panel } from '@/components/ui';

/**
 * Nothing selected. On a narrow screen the list has nowhere else to live, so it
 * takes over this pane; on a wide one it is already beside us and this reads as a
 * legend for the queue.
 */
export default function ConversationsIndex() {
  return (
    <>
      <div className="h-full min-h-0 md:hidden">
        <ConversationList />
      </div>

      <Panel className="hidden h-full items-center justify-center md:flex">
        <div className="max-w-sm px-6 text-center">
          <div className="mb-5 flex justify-center">
            {/* The custody legend, standing in for an illustration. */}
            <span className="flex flex-col gap-1.5">
              <span className="flex gap-[3px]">
                <span className="bg-ai block h-1 w-16" />
                <span className="bg-human block h-1 w-9" />
              </span>
              <span className="flex gap-[3px]">
                <span className="bg-ai block h-1 w-6" />
                <span className="bg-human block h-1 w-19" />
              </span>
              <span className="flex gap-[3px]">
                <span className="bg-ai block h-1 w-25" />
              </span>
            </span>
          </div>

          <h2 className="display text-text-mid text-[0.9375rem]">Pick a conversation</h2>
          <p className="text-text-dim mt-2 text-[0.8125rem] leading-relaxed">
            The rail under each row is its custody track. Aqua is the stretch the assistant held, indigo is a person, and
            the tick between them is the handoff.
          </p>
          <dl className="mt-6 flex flex-col gap-2 text-left">
            <Row tone="ai" term="Assistant" detail="Answering from the knowledge base" />
            <Row tone="human" term="With an agent" detail="A person has taken it on" />
            <Row tone="crit" term="Unclaimed" detail="Handed off and waiting for someone" />
            <Row tone="warn" term="Awaiting customer" detail="We replied, they have not" />
          </dl>
        </div>
      </Panel>
    </>
  );
}

function Row({ tone, term, detail }: { tone: 'ai' | 'human' | 'crit' | 'warn'; term: string; detail: string }) {
  const bg = { ai: 'bg-ai', human: 'bg-human', crit: 'bg-crit', warn: 'bg-warn' }[tone];
  return (
    <div className="flex items-start gap-2.5">
      <span className={`mt-[6px] size-1.5 shrink-0 rounded-[1px] ${bg}`} aria-hidden />
      <div className="min-w-0">
        <dt className="text-text-mid text-[0.8125rem] leading-tight">{term}</dt>
        <dd className="text-text-dim text-[0.75rem] leading-snug">{detail}</dd>
      </div>
    </div>
  );
}
