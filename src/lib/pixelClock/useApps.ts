'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { MAX_SAVED_APPS, cleanCode, slugFor, validSlug, validTitle } from './clock';
import { api } from './useClock';

export interface AppVersion { n: number; savedAt: string; code: string }
export interface MyApp { slug: string; title: string; code: string; codeHash: string | null; versions: AppVersion[] }
export interface AppName { slug: string; title: string }

const LOCAL = 'pixel-clock-apps-v1';
const KEEP = 12;

function readLocal(): MyApp[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(LOCAL) || '[]');
    return Array.isArray(list) ? list.filter((a) => validSlug(a?.slug) && validTitle(a.title) && typeof a.code === 'string' && Array.isArray(a.versions)) : [];
  } catch {
    return [];
  }
}
const writeLocal = (apps: MyApp[]) => { try { localStorage.setItem(LOCAL, JSON.stringify(apps)); } catch { /* storage full or private mode */ } };

/** The code of a starter or the example app, made his: its own name and its own high score. */
export function personalize(code: string, slug: string, title: string): string {
  return code.replace(/"my_app"/g, `"my_${slug}"`).replace(/^( {4}NAME = )"[^"\n]*"/m, `$1"${title.toUpperCase()}"`);
}

/**
 * His apps. Signed in: in his account, with versions. Guest: on this device only, and moved into the
 * account when he logs in here for the first time.
 */
export function useApps(example: string | null) {
  const { isLoaded, isSignedIn } = useAuth();
  const [names, setNames] = useState<AppName[] | null>(null);
  const [app, setApp] = useState<MyApp | null>(null);
  const [error, setError] = useState<string | null>(null);
  const line = useRef<Promise<unknown>>(Promise.resolve());          // saves go one after the other

  const put = useCallback(async (slug: string, title: string, code: string, keep: boolean, leaving = false): Promise<MyApp | null> => {
    if (!isSignedIn) {
      const all = readLocal();
      const old = all.find((a) => a.slug === slug);
      if (!old && all.length >= MAX_SAVED_APPS) { setError(`You have ${MAX_SAVED_APPS} apps. Delete one first.`); return null; }
      const versions = old?.versions ?? [];
      const next: MyApp = {
        slug, title, code, codeHash: null,
        versions: keep && versions[0]?.code !== code ? [{ n: (versions[0]?.n ?? 0) + 1, savedAt: new Date().toISOString(), code }, ...versions].slice(0, KEEP) : versions,
      };
      writeLocal(old ? all.map((a) => (a.slug === slug ? next : a)) : [...all, next]);
      setError(null);
      return next;
    }
    const { data, error: problem } = await api<{ app: MyApp }>(`/api/clock/apps/${slug}`, 'PUT', { title, code, keep }, leaving && code.length < 15_000);
    setError(problem);
    return data?.app ?? null;
  }, [isSignedIn]);

  const open = useCallback(async (slug: string) => {
    await line.current;
    if (!isSignedIn) { setApp(readLocal().find((a) => a.slug === slug) ?? null); return; }
    const { data, error: problem } = await api<{ app: MyApp }>(`/api/clock/apps/${slug}`);
    setError(problem);
    if (data) setApp(data.app);
  }, [isSignedIn]);

  /** Saves, and answers the saved app (with its code hash when signed in). keep = also a version. */
  const save = useCallback((slug: string, title: string, code: string, keep: boolean, leaving = false): Promise<MyApp | null> => {
    const job = line.current.then(() => put(slug, title, cleanCode(code) ?? code, keep, leaving)).then((saved) => {
      if (saved) {
        setApp((now) => (now === null || now.slug === slug ? saved : now));
        setNames((now) => (now?.some((a) => a.slug === slug) ? now : [...(now ?? []), { slug, title }]));
      }
      return saved;
    });
    line.current = job.catch(() => null);
    return job;
  }, [put]);

  const create = useCallback(async (title: string, code: string): Promise<boolean> => {
    const slug = slugFor(title, (names ?? []).map((a) => a.slug));
    const saved = await save(slug, title, personalize(code, slug, title), true);
    if (saved) setApp(saved);
    return Boolean(saved);
  }, [names, save]);

  const remove = useCallback(async (slug: string) => {
    await line.current;
    if (!isSignedIn) writeLocal(readLocal().filter((a) => a.slug !== slug));
    else {
      const { error: problem } = await api(`/api/clock/apps/${slug}`, 'DELETE');
      if (problem) { setError(problem); return; }
    }
    const left = (names ?? []).filter((a) => a.slug !== slug);
    setNames(left);
    setApp(null);
    if (left[0]) await open(left[0].slug);
  }, [isSignedIn, names, open]);

  // The first list: his apps, else what he made here before (or in the old editor), else the example.
  useEffect(() => {
    if (!isLoaded || example === null) return;
    let active = true;
    (async () => {
      let list: AppName[] = [];
      const local = readLocal();
      if (isSignedIn) {
        const { data, error: problem } = await api<{ apps: AppName[] }>('/api/clock/apps');
        if (!active) return;
        if (!data) { setError(problem); return; }
        list = data.apps;
        for (const mine of local) {
          if (list.length >= MAX_SAVED_APPS || !active) break;
          const slug = slugFor(mine.title, list.map((a) => a.slug));
          const code = mine.code.replaceAll(`"my_${mine.slug}"`, `"my_${slug}"`);
          if (await put(slug, mine.title, code, true)) list = [...list, { slug, title: mine.title }];
        }
        if (local.length) writeLocal([]);
      } else {
        list = local;
      }
      if (!list.length) {
        const old = (await api<{ myAppCode?: string }>('/api/pixel-clock')).data?.myAppCode ?? localProgressCode();
        if (old && active && await put('app', 'MY APP', old, true)) list = [{ slug: 'app', title: 'MY APP' }];
      }
      if (!active) return;
      setNames(list.map(({ slug, title }) => ({ slug, title })));
      const wanted = new URLSearchParams(window.location.search).get('app');
      const first = list.find((a) => a.slug === wanted) ?? list[0];
      if (first) await open(first.slug);
      else setApp({ slug: 'app', title: 'MY APP', code: example, codeHash: null, versions: [] });          // saved when he changes or runs it
    })();
    return () => { active = false; };
  }, [isLoaded, isSignedIn, example, put, open]);

  return { names, app, error, open, save, create, remove, signedIn: isSignedIn };
}

function localProgressCode(): string | null {
  try {
    const code = JSON.parse(localStorage.getItem('pixel-clock-progress-v1') || '{}').myAppCode;
    return typeof code === 'string' && code.trim() ? code : null;
  } catch {
    return null;
  }
}
