import type { SVGProps } from 'react';

/*
  Icons.

  Drawn on a 16px grid with a 1.3px stroke and square caps, to sit beside a
  hairline without looking softer than it. No filled shapes and no rounded joins
  — the same restraint as the rest of the interface.
*/

type IconProps = SVGProps<SVGSVGElement> & { size?: number };

function Icon({ size = 16, children, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.3}
      strokeLinecap="square"
      strokeLinejoin="miter"
      aria-hidden
      {...rest}
    >
      {children}
    </svg>
  );
}

/** Dashboard: a gauge needle over a scale. */
export const IconGauge = (p: IconProps) => (
  <Icon {...p}>
    <path d="M2 11a6 6 0 1 1 12 0" />
    <path d="M8 11 11 6.5" />
    <path d="M2 11h2M12 11h2M8 3.5v1.5" />
  </Icon>
);

/** Conversations: two overlapping transcript panes. */
export const IconChat = (p: IconProps) => (
  <Icon {...p}>
    <path d="M2 3h9v6H5.5L2 11.5V3Z" />
    <path d="M6 5.5h3M6 7h1.5" />
    <path d="M11.5 6H14v5l-2.5-2H8.5" />
  </Icon>
);

/** Tickets: a numbered stub. */
export const IconTicket = (p: IconProps) => (
  <Icon {...p}>
    <path d="M2 4.5h12v7H2z" />
    <path d="M5.5 4.5v7" strokeDasharray="1.5 1.5" />
    <path d="M8 7h4M8 9h2.5" />
  </Icon>
);

/** Knowledge base: an open spread. */
export const IconBook = (p: IconProps) => (
  <Icon {...p}>
    <path d="M8 4.2C6.8 3.4 5.4 3 3.5 3H2v9h1.5c1.9 0 3.3.4 4.5 1.2" />
    <path d="M8 4.2C9.2 3.4 10.6 3 12.5 3H14v9h-1.5c-1.9 0-3.3.4-4.5 1.2" />
    <path d="M8 4.2v9" />
  </Icon>
);

/** FAQ: a question stack. */
export const IconQuestion = (p: IconProps) => (
  <Icon {...p}>
    <path d="M2 3h12v8H6l-4 3V3Z" />
    <path d="M6.6 6.1a1.5 1.5 0 0 1 2.9.5c0 1-1.5 1.2-1.5 2.1" />
    <path d="M8 10.4h.01" strokeWidth={1.6} />
  </Icon>
);

/** Customers. */
export const IconUsers = (p: IconProps) => (
  <Icon {...p}>
    <path d="M6 7.5a2.25 2.25 0 1 0 0-4.5 2.25 2.25 0 0 0 0 4.5Z" />
    <path d="M1.5 13.5c0-2.2 2-3.5 4.5-3.5s4.5 1.3 4.5 3.5" />
    <path d="M11 3.4a2.2 2.2 0 0 1 0 4.2M12 10.2c1.5.4 2.5 1.4 2.5 3.3" />
  </Icon>
);

/** Team / agents: a person with a rank bar. */
export const IconTeam = (p: IconProps) => (
  <Icon {...p}>
    <path d="M8 7.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z" />
    <path d="M2.5 13.5c0-2.4 2.5-3.8 5.5-3.8s5.5 1.4 5.5 3.8" />
    <path d="M5.5 11.8h5" />
  </Icon>
);

/** Analytics: columns. */
export const IconChart = (p: IconProps) => (
  <Icon {...p}>
    <path d="M2 13.5V9M6 13.5V4.5M10 13.5V7M14 13.5v-9" />
  </Icon>
);

/** Admin: sliders. */
export const IconSliders = (p: IconProps) => (
  <Icon {...p}>
    <path d="M2 4.5h12M2 8h12M2 11.5h12" />
    <path d="M5.5 3v3M10.5 6.5v3M7 10v3" strokeWidth={2.2} />
  </Icon>
);

/** The assistant. A four-point spark, not a star — closer to a signal marker. */
export const IconSpark = (p: IconProps) => (
  <Icon {...p}>
    <path d="M8 2 9.2 6.3 13.5 7.5 9.2 8.7 8 13 6.8 8.7 2.5 7.5 6.8 6.3 8 2Z" />
  </Icon>
);

export const IconSend = (p: IconProps) => (
  <Icon {...p}>
    <path d="M2 8h11M9 4l4 4-4 4" />
  </Icon>
);

export const IconPlus = (p: IconProps) => (
  <Icon {...p}>
    <path d="M8 3v10M3 8h10" />
  </Icon>
);

export const IconClose = (p: IconProps) => (
  <Icon {...p}>
    <path d="M4 4l8 8M12 4l-8 8" />
  </Icon>
);

export const IconCheck = (p: IconProps) => (
  <Icon {...p}>
    <path d="M3 8.5 6.5 12 13 4.5" />
  </Icon>
);

export const IconPaperclip = (p: IconProps) => (
  <Icon {...p}>
    <path d="M11 5.5 6.2 10.3a1.7 1.7 0 0 0 2.4 2.4l4.9-4.9a3.2 3.2 0 0 0-4.5-4.5L4 8.3a4.7 4.7 0 0 0 6.6 6.6" />
  </Icon>
);

export const IconImage = (p: IconProps) => (
  <Icon {...p}>
    <path d="M2 3h12v10H2z" />
    <path d="M2 10.5 5.5 7l3 3L11 8l3 3" />
    <path d="M10.5 5.5h.01" strokeWidth={1.8} />
  </Icon>
);

export const IconMic = (p: IconProps) => (
  <Icon {...p}>
    <path d="M8 2.5a1.8 1.8 0 0 1 1.8 1.8v3.4a1.8 1.8 0 0 1-3.6 0V4.3A1.8 1.8 0 0 1 8 2.5Z" />
    <path d="M4.5 7.5a3.5 3.5 0 0 0 7 0M8 11v2.5M6 13.5h4" />
  </Icon>
);

export const IconRefresh = (p: IconProps) => (
  <Icon {...p}>
    <path d="M13.5 8a5.5 5.5 0 1 1-1.9-4.2" />
    <path d="M13.5 2v3.2h-3.2" />
  </Icon>
);

export const IconSignOut = (p: IconProps) => (
  <Icon {...p}>
    <path d="M6 2.5H2.5v11H6" />
    <path d="M9 8h5.5M12 5.5 14.5 8 12 10.5" />
  </Icon>
);

export const IconCopy = (p: IconProps) => (
  <Icon {...p}>
    <path d="M5.5 5.5h8v8h-8z" />
    <path d="M10.5 3H2.5v8" />
  </Icon>
);

export const IconChevron = (p: IconProps) => (
  <Icon {...p}>
    <path d="M4 6.5 8 10.5l4-4" />
  </Icon>
);

export const IconArrowUp = (p: IconProps) => (
  <Icon {...p}>
    <path d="M8 13V3M4 7l4-4 4 4" />
  </Icon>
);

export const IconFilter = (p: IconProps) => (
  <Icon {...p}>
    <path d="M2 4h12L9.5 8.5v4.5l-3-1.5V8.5L2 4Z" />
  </Icon>
);

/** Escalation: the handoff arrow. */
export const IconHandoff = (p: IconProps) => (
  <Icon {...p}>
    <path d="M2 5.5h7M6.5 3 9 5.5 6.5 8" />
    <path d="M14 10.5H7M9.5 8 7 10.5 9.5 13" />
  </Icon>
);

/** SLA / time pressure. */
export const IconClock = (p: IconProps) => (
  <Icon {...p}>
    <path d="M8 14A6 6 0 1 0 8 2a6 6 0 0 0 0 12Z" />
    <path d="M8 4.8V8l2.4 1.6" />
  </Icon>
);

export const IconTag = (p: IconProps) => (
  <Icon {...p}>
    <path d="M8.5 2H14v5.5L7.5 14 2 8.5 8.5 2Z" />
    <path d="M11 5h.01" strokeWidth={1.8} />
  </Icon>
);

export const IconExternal = (p: IconProps) => (
  <Icon {...p}>
    <path d="M7 3H3v10h10V9" />
    <path d="M9.5 2.5H14V7M14 2.5 8 8.5" />
  </Icon>
);

export const IconThumbUp = (p: IconProps) => (
  <Icon {...p}>
    <path d="M5 7.5 8 2.5c1.2 0 1.8.8 1.5 2L9 6.5h3.2c1 0 1.6.8 1.4 1.7l-.9 4c-.15.7-.75 1.3-1.5 1.3H5" />
    <path d="M5 7v6.5H2.5V7H5Z" />
  </Icon>
);

export const IconThumbDown = (p: IconProps) => (
  <Icon {...p}>
    <path d="M5 8.5 8 13.5c1.2 0 1.8-.8 1.5-2L9 9.5h3.2c1 0 1.6-.8 1.4-1.7l-.9-4C12.55 3.1 11.95 2.5 11.2 2.5H5" />
    <path d="M5 9V2.5H2.5V9H5Z" />
  </Icon>
);
