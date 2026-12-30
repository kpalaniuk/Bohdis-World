'use client';

import { useEffect, useState } from 'react';
import type { ClockView } from '@/lib/pixelClock/clock';
import { api } from '@/lib/pixelClock/useClock';
import { Btn, Note, Panel } from './bits';
import { useNow } from './ClockCard';

const LENGTH = 6;

export function PairBox({ view, onPaired }: { view: ClockView; onPaired: () => void }) {
  const [until, setUntil] = useState<number | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [asked, setAsked] = useState<ClockView | null>(null);          // what we knew when he asked for a number
  const now = useNow(1000);
  const left = until === null ? 0 : Math.max(0, Math.round((until - now) / 1000));
  const failed = until !== null && view !== asked ? view.pairError : null;
  const waiting = until !== null && left > 0 && !failed;

  // Did the number really get onto the screen? Ask a bit more often than the page does.
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(onPaired, 3000);
    return () => clearInterval(timer);
  }, [waiting, onPaired]);

  const start = async () => {
    setBusy(true);
    setError(null);
    setCode('');
    const { data, error: problem } = await api<{ expiresAt: string }>('/api/clock/pair/start', 'POST');
    setBusy(false);
    setError(problem);
    setAsked(view);
    if (data) onPaired();
    setUntil(data ? new Date(data.expiresAt).getTime() : null);
  };
  const confirm = async (value: string) => {
    setBusy(true);
    setError(null);
    const { data, error: problem } = await api<{ paired: boolean }>('/api/clock/pair/confirm', 'POST', { code: value });
    setBusy(false);
    if (data) { onPaired(); return; }
    setCode('');
    setError(problem);
    if (problem?.includes('new code') || problem?.includes('new one')) setUntil(null);
  };
  const type = (value: string) => {
    const digits = value.replace(/\D/g, '').slice(0, LENGTH);
    setCode(digits);
    if (digits.length === LENGTH && !busy) void confirm(digits);
  };

  return (
    <Panel title="PAIR MY CLOCK" className="!border-foamy-green">
      {view.takenByOther ? <Note tone="bad">This clock belongs to another player. They can unpair it on their own page.</Note> : !waiting ? (
        <div className="text-center py-2">
          <p className="font-lcd text-2xl text-white mb-4 leading-snug">{until !== null && left === 0 && !failed ? 'That code is too old. Get a new one!' : 'Go to your real clock. A secret number will show on its screen.'}</p>
          <Btn tone="green" big disabled={busy} onClick={() => void start()}>{busy ? 'WAIT...' : 'SHOW THE NUMBER'}</Btn>
        </div>
      ) : (
        <div className="text-center">
          <label htmlFor="pair-code" className="block font-lcd text-2xl text-white mb-4">Look at your clock. Type the 6 numbers here:</label>
          <div className="relative mx-auto w-full max-w-[456px]">
            <div className="grid grid-cols-6 gap-2" aria-hidden>
              {Array.from({ length: LENGTH }, (_, i) => (
                <span key={i} className={`flex items-center justify-center aspect-[3/4] bg-black border-4 font-pixel text-2xl sm:text-4xl text-[#FFEC27] ${i === code.length ? 'border-foamy-green' : 'border-pixel-shadow'}`}>{code[i] ?? ''}</span>
              ))}
            </div>
            <input id="pair-code" autoFocus inputMode="numeric" pattern="[0-9]*" autoComplete="off" value={code} disabled={busy} onChange={(event) => type(event.target.value)}
              className="absolute inset-0 w-full h-full opacity-0 text-2xl cursor-pointer" />
          </div>
          <p className="font-lcd text-xl text-gray-300 my-4">{busy ? 'Checking...' : `This number works for ${left} more seconds.`}</p>
          <Btn disabled={busy} onClick={() => void start()}>GET A NEW NUMBER</Btn>
        </div>
      )}
      {(error ?? failed) && <Note tone="bad" className="mt-4 text-left">{error ?? failed}</Note>}
    </Panel>
  );
}
