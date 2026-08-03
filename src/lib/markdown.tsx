import type { ReactNode } from 'react';

/*
  A small Markdown renderer for knowledge base articles.

  Deliberately not a library. Article bodies are authored inside this app by
  staff, the supported subset is small and known, and pulling in a parser plus a
  sanitiser to render six constructs would be more code than this and more
  surface area to keep patched.

  What is supported: headings, ordered and unordered lists, paragraphs, fenced
  code blocks, and inline bold, italic and code. Raw HTML is not — everything is
  emitted as React elements, so a `<script>` in an article body is text, not
  markup. That is the property that makes this safe rather than the subset being
  small.
*/

type Block =
  | { kind: 'heading'; level: 1 | 2 | 3; text: string }
  | { kind: 'paragraph'; text: string }
  | { kind: 'ul'; items: string[] }
  | { kind: 'ol'; items: string[] }
  | { kind: 'code'; text: string };

function parse(markdown: string): Block[] {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const blocks: Block[] = [];

  let paragraph: string[] = [];
  let list: { kind: 'ul' | 'ol'; items: string[] } | null = null;
  let code: string[] | null = null;

  const flushParagraph = () => {
    if (paragraph.length) {
      blocks.push({ kind: 'paragraph', text: paragraph.join(' ').trim() });
      paragraph = [];
    }
  };
  const flushList = () => {
    if (list) {
      blocks.push({ kind: list.kind, items: list.items });
      list = null;
    }
  };

  for (const line of lines) {
    // Fenced code swallows everything until the closing fence, including what
    // would otherwise look like markup.
    if (line.trimStart().startsWith('```')) {
      if (code) {
        blocks.push({ kind: 'code', text: code.join('\n') });
        code = null;
      } else {
        flushParagraph();
        flushList();
        code = [];
      }
      continue;
    }
    if (code) {
      code.push(line);
      continue;
    }

    const trimmed = line.trim();

    if (!trimmed) {
      flushParagraph();
      flushList();
      continue;
    }

    const heading = /^(#{1,3})\s+(.*)$/.exec(trimmed);
    if (heading) {
      flushParagraph();
      flushList();
      blocks.push({ kind: 'heading', level: heading[1].length as 1 | 2 | 3, text: heading[2] });
      continue;
    }

    const ordered = /^\d+[.)]\s+(.*)$/.exec(trimmed);
    if (ordered) {
      flushParagraph();
      if (list?.kind !== 'ol') {
        flushList();
        list = { kind: 'ol', items: [] };
      }
      list.items.push(ordered[1]);
      continue;
    }

    const bullet = /^[-*+]\s+(.*)$/.exec(trimmed);
    if (bullet) {
      flushParagraph();
      if (list?.kind !== 'ul') {
        flushList();
        list = { kind: 'ul', items: [] };
      }
      list.items.push(bullet[1]);
      continue;
    }

    flushList();
    paragraph.push(trimmed);
  }

  flushParagraph();
  flushList();
  if (code) blocks.push({ kind: 'code', text: code.join('\n') });

  return blocks;
}

/** Inline formatting. Tokenised rather than regex-replaced into a string, so
 *  nothing user-authored ever becomes markup. */
function inline(text: string, keyPrefix = ''): ReactNode[] {
  const nodes: ReactNode[] = [];
  const pattern = /(`[^`]+`)|(\*\*[^*]+\*\*)|(\*[^*]+\*)|(_[^_]+_)/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let i = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) nodes.push(text.slice(lastIndex, match.index));
    const token = match[0];
    const key = `${keyPrefix}i${i++}`;

    if (token.startsWith('`')) {
      nodes.push(<code key={key}>{token.slice(1, -1)}</code>);
    } else if (token.startsWith('**')) {
      nodes.push(<strong key={key}>{token.slice(2, -2)}</strong>);
    } else {
      nodes.push(<em key={key}>{token.slice(1, -1)}</em>);
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) nodes.push(text.slice(lastIndex));
  return nodes;
}

export function Markdown({ children, className }: { children: string; className?: string }) {
  const blocks = parse(children ?? '');

  return (
    <div className={className ? `prose-helix ${className}` : 'prose-helix'}>
      {blocks.map((block, i) => {
        switch (block.kind) {
          case 'heading': {
            const Tag = (['h1', 'h2', 'h3'] as const)[block.level - 1];
            return <Tag key={i}>{inline(block.text, `h${i}`)}</Tag>;
          }
          case 'ul':
            return (
              <ul key={i}>
                {block.items.map((item, j) => (
                  <li key={j}>{inline(item, `u${i}${j}`)}</li>
                ))}
              </ul>
            );
          case 'ol':
            return (
              <ol key={i}>
                {block.items.map((item, j) => (
                  <li key={j}>{inline(item, `o${i}${j}`)}</li>
                ))}
              </ol>
            );
          case 'code':
            return (
              <pre key={i}>
                <code>{block.text}</code>
              </pre>
            );
          default:
            return <p key={i}>{inline(block.text, `p${i}`)}</p>;
        }
      })}
    </div>
  );
}

/** Plain-text excerpt, for list rows and search results. */
export function excerpt(markdown: string, chars = 160): string {
  const text = parse(markdown)
    .map((block) =>
      block.kind === 'ul' || block.kind === 'ol' ? block.items.join(' ') : block.kind === 'code' ? '' : block.text,
    )
    .filter(Boolean)
    .join(' ')
    .replace(/[*_`#]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length <= chars ? text : `${text.slice(0, chars - 1).trimEnd()}…`;
}

export function wordCount(markdown: string): number {
  return (markdown.trim().match(/\S+/g) ?? []).length;
}
