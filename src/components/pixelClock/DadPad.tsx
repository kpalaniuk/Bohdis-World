'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { api } from '@/lib/pixelClock/useClock';
import { Btn, Note } from './bits';

const MAX = 12;

/** Dad types his code here. It is checked on the site and counts for this one app, exactly as it is now. */
export function DadPad({ jobId, title, why, onDone, onClose }: { jobId: string; title: string; why: string; onDone: () => void; onClose: () => void }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { box.current?.focus(); }, []);

  const type = (digit: string) => { setError(null); setCode((now) => (now + digit).slice(0, MAX)); };
  const send = async () => {
    if (code.length < 4 || busy) return;
    setBusy(true);
    const { error: problem } = await api(`/api/clock/jobs/${jobId}/approve`, 'POST', { code });
    setBusy(false);
    setCode('');
    if (problem) setError(problem); else onDone();
  };
  const onKeyDown = (event: React.KeyboardEvent) => {
    if (/^\d$/.test(event.key)) type(event.key);
    else if (event.key === 'Backspace') setCode((now) => now.slice(0, -1));
    else if (event.key === 'Escape') onClose();
    else if (event.key === 'Enter' && event.target === box.current) void send();
  };
  const key = 'h-16 bg-[#333] text-white font-pixel text-xl border-4 border-black active:bg-foamy-green active:text-black';
  return createPortal(          // (above the site's top bar)
    <div className="fixed inset-0 z-50 bg-black/85 overflow-y-auto p-4 flex" data-no-jump>
      <div ref={box} role="dialog" aria-modal="true" aria-labelledby="dad-title" tabIndex={-1} onKeyDown={onKeyDown}
        className="m-auto w-full max-w-md bg-pixel-black border-4 border-[#FFA300] p-5 outline-none" style={{ boxShadow: '8px 8px 0 #000' }}>
        <h2 id="dad-title" className="font-pixel text-[#FFA300] text-base text-center leading-relaxed">DAD&apos;S CODE NEEDED</h2>
        <p className="font-lcd text-xl text-white mt-3 leading-snug"><b className="text-foamy-green uppercase">{title}</b> works. But look, Dad:</p>
        <Note tone="bad" className="my-3 whitespace-pre-line">{why || 'It does something that can change the clock.'}</Note>
        <p className="font-lcd text-lg text-gray-300 leading-snug">Dad: read the code. If you think it&apos;s OK, type your code. It counts only for this app, the way it is now.</p>
        <div className="h-12 my-4 bg-black border-4 border-pixel-shadow flex items-center justify-center gap-2 font-pixel text-[#FFEC27]" aria-label={`${code.length} numbers typed`} role="img">{'●'.repeat(code.length)}</div>
        <div className="grid grid-cols-3 gap-2">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((n) => <button key={n} type="button" className={key} onClick={() => type(n)}>{n}</button>)}
          <button type="button" className={`${key} !text-[10px]`} onClick={() => setCode('')}>CLEAR</button>
          <button type="button" className={key} onClick={() => type('0')}>0</button>
          <button type="button" className={`${key} !text-[10px]`} aria-label="Delete the last number" onClick={() => setCode((now) => now.slice(0, -1))}>←</button>
        </div>
        {error && <Note tone="bad" className="mt-3">{error}</Note>}
        <div className="grid grid-cols-2 gap-3 mt-4">
          <Btn onClick={onClose}>NOT NOW</Btn>
          <Btn tone="green" disabled={code.length < 4 || busy} onClick={() => void send()}>{busy ? 'CHECKING...' : 'OK, DO IT'}</Btn>
        </div>
      </div>
    </div>,
    document.body,
  );
}
