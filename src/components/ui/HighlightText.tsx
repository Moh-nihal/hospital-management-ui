import type { ReactNode } from 'react';

interface HighlightTextProps {
  /** The full text to render. */
  text?: string | number | null;
  /** The substring to highlight (case-insensitive). When empty, renders `text` as-is. */
  highlight?: string | number | null;
  /** Class name applied to the `<mark>` wrapper. Defaults to a yellow background. */
  markClassName?: string;
}

/**
 * Renders `text` with every occurrence of `highlight` wrapped in a `<mark>` tag.
 * Matching is case-insensitive. When `highlight` is empty/undefined, simply returns the text.
 */
export default function HighlightText({
  text,
  highlight,
  markClassName = 'bg-yellow-200 text-inherit rounded-sm px-0.5',
}: HighlightTextProps): ReactNode {
  const strText = text === undefined || text === null ? '' : String(text);
  if (!strText) {
    return null;
  }

  const query = highlight === undefined || highlight === null ? '' : String(highlight).trim();
  if (!query) {
    return <>{strText}</>;
  }

  const words = query.split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    return <>{strText}</>;
  }

  try {
    // Escape special regex characters for each word and sort longest first
    const escapedWords = words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    escapedWords.sort((a, b) => b.length - a.length);
    const regex = new RegExp(`(${escapedWords.join('|')})`, 'gi');
    const parts = strText.split(regex);

    if (parts.length === 1) {
      // No match found
      return <>{strText}</>;
    }

    return (
      <>
        {parts.map((part, i) =>
          regex.test(part) ? (
            <mark key={i} className={markClassName}>
              {part}
            </mark>
          ) : (
            <span key={i}>{part}</span>
          ),
        )}
      </>
    );
  } catch {
    return <>{strText}</>;
  }
}

