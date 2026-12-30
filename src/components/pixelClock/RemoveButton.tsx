'use client';

import { useState } from 'react';
import type { Clock } from '@/lib/pixelClock/useClock';
import { Btn, Note, type Said } from './bits';

export function RemoveButton({ clock, slug, disabled }: { clock: Clock; slug: string; disabled: boolean }) {
  const [said, setSaid] = useState<Said>(null);
  const remove = async () => {
    if (!window.confirm('Take this app off the clock? Your code stays saved here.')) return;
    setSaid({ tone: 'busy', text: 'Taking it off...' });
    const answer = await clock.run('remove', { slug });
    setSaid({ tone: answer.ok ? 'ok' : 'bad', text: answer.message });
  };
  return (
    <>
      <Btn tone="red" disabled={disabled || said?.tone === 'busy'} onClick={() => void remove()}>REMOVE FROM CLOCK</Btn>
      {said && <Note tone={said.tone} className="col-span-2">{said.text}</Note>}
    </>
  );
}
