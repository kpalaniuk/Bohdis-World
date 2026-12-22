import bookData from './bookData.json';
import fixData from './fixData.json';

export interface BookItem {
  id: string;
  label: string;
  title: string;
  who: string;
  need: string[];
  do: string[];
  check: string[];
  stuck: string;
  note: string;
  img: string | null;
}
export interface BookChapter { key: string; title: string; color: string; blurb: string; items: BookItem[] }
export interface FixSymptom { id: string; title: string; steps: string[]; tip: string }
export interface FixArea { area: string; symptoms: FixSymptom[] }

// Generated from the Pixel Clock build book by scripts/pixel-clock/extract-book.mjs.
export const CHAPTERS = (bookData as { chapters: BookChapter[] }).chapters;
export const FIX = fixData as { rules: string[]; areas: FixArea[] };
export const ALL_ITEM_IDS: readonly string[] = CHAPTERS.flatMap((chapter) => chapter.items.map((item) => item.id));
const KNOWN = new Set(ALL_ITEM_IDS);

/** Keeps only real checklist ids, once each, in book order. */
export function sanitizeBuildDone(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const picked = new Set(value.filter((id): id is string => typeof id === 'string' && KNOWN.has(id)));
  return ALL_ITEM_IDS.filter((id) => picked.has(id));
}

/** Book text keeps only <b> for emphasis; everything else is plain text. */
export function boldParts(html: string): Array<{ text: string; bold: boolean }> {
  const parts: Array<{ text: string; bold: boolean }> = [];
  const re = /<b>(.*?)<\/b>/g;
  let last = 0;
  for (const match of html.matchAll(re)) {
    if (match.index! > last) parts.push({ text: decode(html.slice(last, match.index)), bold: false });
    parts.push({ text: decode(match[1]), bold: true });
    last = match.index! + match[0].length;
  }
  if (last < html.length) parts.push({ text: decode(html.slice(last)), bold: false });
  return parts.map((part) => ({ ...part, text: part.text.replace(/<[^>]*>/g, '') }));
}

function decode(text: string): string {
  return text.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ');
}
