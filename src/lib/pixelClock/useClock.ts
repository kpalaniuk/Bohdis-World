'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { takeEarly } from './early';
import { isOpen, type ClockJob, type ClockView, type JobKind } from './clock';

export interface Answer { ok: boolean; message: string; job?: ClockJob }

/** Talks to our own API. Errors come back as a sentence to show. */
export async function api<T>(url: string, method = 'GET', body?: unknown, keepalive = false): Promise<{ data: T | null; error: string | null }> {
  try {
    const response = await fetch(url, {
      method, credentials: 'same-origin', keepalive,
      ...(method === 'GET' ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) }),
    });
    const data = await response.json().catch(() => ({}));
    return response.ok ? { data, error: null } : { data: null, error: data.error || 'Something went wrong. Try again.' };
  } catch {
    return { data: null, error: "Can't reach the site. Check the Wi-Fi." };
  }
}

const IDLE_MS = 5 * 60_000;
/** A job that just left: look often, so the page knows it as soon as the clock did it. */
const HURRY_MS = 10_000;
/** A job is done: the clock's new list of apps and its status come with the helper's next question, 2 seconds later. */
const AFTER_MS = 5000;

/**
 * The live clock. Asks often while something happens, slowly when nothing does or nobody touched the
 * page for 5 minutes, and not at all while the tab is hidden.
 */
export function useClock(enabled: boolean) {
  const [view, setView] = useState<ClockView | null>(null);
  const [lost, setLost] = useState(false);
  const refreshRef = useRef<() => Promise<void>>(async () => {});
  const waiting = useRef(new Map<string, (job: ClockJob) => void>());

  useEffect(() => {
    if (!enabled) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    let asked = 0;
    let failures = 0;
    let touched = Date.now();
    let doneAt = 0;
    const seenAt = new Map<string, number>();          // open jobs: since when?
    const touch = () => { touched = Date.now(); };

    const ask = async () => {
      clearTimeout(timer);
      if (stopped || document.hidden) return;
      const turn = ++asked;
      const idle = Date.now() - touched > IDLE_MS;
      const data = await takeEarly<ClockView>('clock') ?? (await api<ClockView>(`/api/clock${idle ? '?idle=1' : ''}`)).data;
      if (stopped || turn !== asked) return;          // a newer question is on its way
      let next = 5000;
      if (data) {
        failures = 0;
        setLost(false);
        setView(data);
        for (const job of data.jobs) {
          if (isOpen(job)) {
            if (!seenAt.has(job.id)) seenAt.set(job.id, Date.now());
            next = Math.min(next, Date.now() - seenAt.get(job.id)! < HURRY_MS ? 500 : 1500);
          } else {
            if (seenAt.delete(job.id)) doneAt = Date.now();
            waiting.current.get(job.id)?.(job);
            waiting.current.delete(job.id);
          }
        }
        if (next > 1500) next = Date.now() - doneAt < AFTER_MS ? 1000 : idle ? 30_000 : data.paired && data.bridgeOnline ? 5000 : 12_000;
      } else {
        failures += 1;
        if (failures > 1) setLost(true);
        next = Math.min(60_000, 3000 * 2 ** failures);
      }
      timer = setTimeout(ask, next);
    };
    const seen = () => { if (document.hidden) clearTimeout(timer); else { touch(); void ask(); } };
    refreshRef.current = ask;
    void ask();
    document.addEventListener('visibilitychange', seen);
    window.addEventListener('pointerdown', touch);
    window.addEventListener('keydown', touch);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', seen);
      window.removeEventListener('pointerdown', touch);
      window.removeEventListener('keydown', touch);
    };
  }, [enabled]);

  const refresh = useCallback(() => refreshRef.current(), []);

  /** Sends a job. The answer is there as soon as the site has it, before the clock did anything. */
  const send = useCallback(async (kind: JobKind, payload: unknown): Promise<Answer> => {
    const { data, error } = await api<{ job: ClockJob }>('/api/clock/jobs', 'POST', { kind, payload });
    void refreshRef.current();
    return data ? { ok: true, message: '', job: data.job } : { ok: false, message: error! };
  }, []);

  /** Sends a job and waits until the clock is done with it. */
  const run = useCallback(async (kind: JobKind, payload: unknown): Promise<Answer> => {
    const sent = await send(kind, payload);
    if (!sent.job) return sent;
    const job = await new Promise<ClockJob>((resolve) => { waiting.current.set(sent.job!.id, resolve); });
    return { ok: job.state === 'done', job, message: job.result?.message || (job.state === 'done' ? 'Done!' : job.state === 'expired' ? "The clock didn't answer. Try again." : "That didn't work.") };
  }, [send]);

  return { view: enabled ? view : null, lost, refresh, send, run };
}
export type Clock = ReturnType<typeof useClock>;
