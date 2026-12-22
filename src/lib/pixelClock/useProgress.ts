'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { sanitizeBuildDone } from './book';
import { EMPTY_XP, sanitizeXp, type XpState } from './missions';

export interface PixelProgress {
  buildDone: string[];
  xp: XpState;
  myAppCode: string | null;
}

const LOCAL_KEY = 'pixel-clock-progress-v1';
const EMPTY: PixelProgress = { buildDone: [], xp: EMPTY_XP, myAppCode: null };

function readLocal(): PixelProgress {
  try {
    const raw = JSON.parse(localStorage.getItem(LOCAL_KEY) || '{}');
    return {
      buildDone: sanitizeBuildDone(raw.buildDone),
      xp: sanitizeXp(raw.xp),
      myAppCode: typeof raw.myAppCode === 'string' ? raw.myAppCode : null,
    };
  } catch {
    return EMPTY;
  }
}

function writeLocal(progress: PixelProgress) {
  try { localStorage.setItem(LOCAL_KEY, JSON.stringify(progress)); } catch { /* storage full or private mode */ }
}

export type SaveState = 'idle' | 'saving' | 'saved' | 'error' | 'local';

/**
 * Pixel Clock progress. Signed in: saved to the player's account (bohdi_pixel_clock) a moment after
 * each change. Guest: kept on this device only.
 */
export function usePixelProgress() {
  const { isLoaded, isSignedIn, user } = useAuth();
  const [progress, setProgress] = useState<PixelProgress>(EMPTY);
  const [loaded, setLoaded] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const pending = useRef<Partial<PixelProgress>>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!isLoaded) return;
    let active = true;
    (async () => {
      if (!isSignedIn) {
        if (active) { setProgress(readLocal()); setLoaded(true); setSaveState('local'); }
        return;
      }
      try {
        const response = await fetch('/api/pixel-clock', { credentials: 'same-origin' });
        if (!response.ok) throw new Error(String(response.status));
        const data = await response.json();
        if (active) setProgress({ buildDone: sanitizeBuildDone(data.buildDone), xp: sanitizeXp(data.xp), myAppCode: data.myAppCode ?? null });
      } catch {
        if (active) { setProgress(readLocal()); setSaveState('error'); }
      } finally {
        if (active) setLoaded(true);
      }
    })();
    return () => { active = false; };
  }, [isLoaded, isSignedIn, user?.id]);

  const flush = useCallback(async () => {
    const body = pending.current;
    pending.current = {};
    if (Object.keys(body).length === 0) return;
    setSaveState('saving');
    try {
      const response = await fetch('/api/pixel-clock', {
        method: 'PUT', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      setSaveState(response.ok ? 'saved' : 'error');
    } catch {
      setSaveState('error');
    }
  }, []);

  const update = useCallback((change: Partial<PixelProgress>) => {
    setProgress((current) => {
      const next = { ...current, ...change };
      if (!isSignedIn) {
        writeLocal(next);
      } else {
        pending.current = { ...pending.current, ...change };
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => { void flush(); }, 600);
        setSaveState('saving');
      }
      return next;
    });
  }, [isSignedIn, flush]);

  useEffect(() => () => {
    if (timer.current) { clearTimeout(timer.current); void flush(); }
  }, [flush]);

  return { progress, loaded, update, saveState, signedIn: isSignedIn };
}
