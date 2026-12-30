import { validSlug, validTitle, cleanCode } from '@/lib/pixelClock/clock';
import { sha256 } from './clock';

export interface AppRow {
  slug: string; title: string; code: string; updated_at: string;
  versions: Array<{ n: number; savedAt: string; code: string }>;
}

export const shapeApp = (row: AppRow) => ({
  slug: row.slug, title: row.title, code: row.code, codeHash: sha256(row.code), updatedAt: row.updated_at, versions: row.versions,
});

/** { title, code, keep? } from a request, or null. */
export function readApp(slug: unknown, body: Record<string, unknown>) {
  const code = cleanCode(body.code);
  if (!validSlug(slug) || !validTitle(body.title) || code === null) return null;
  return { p_slug: slug, p_title: body.title, p_code: code, p_keep: body.keep === true };
}
