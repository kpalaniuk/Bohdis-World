'use client';

// The drawn controller and the two big buttons: tap a part to see everything it does.
import { useState } from 'react';
import { jobsOf, keyName, usualJob, type GuideKey } from '@/lib/pixelClock/guide';
import { KEY_COLORS, KeyCap } from './GuideParts';

export function ControllerMap() {
  const [picked, setPicked] = useState<GuideKey | null>(null);
  const part = (k: GuideKey, className: string, text: string = k) => (
    <button type="button" aria-label={keyName(k)} aria-pressed={picked === k} aria-controls="button-jobs" onClick={() => setPicked(picked === k ? null : k)}
      className={`${className} font-pixel text-[10px] leading-none border-[3px] transition-transform ${picked === k ? 'relative z-10 scale-110 border-white outline outline-4 outline-[#ff6b4a]' : 'border-pixel-black hover:brightness-110'}`}
      style={KEY_COLORS[k] ? { background: KEY_COLORS[k] } : undefined}>
      {text}
    </button>
  );
  const pad = 'w-9 h-9 min-[380px]:w-10 min-[380px]:h-10 sm:w-11 sm:h-11 bg-[#333] text-white text-base';
  const face = 'w-9 h-9 min-[380px]:w-10 min-[380px]:h-10 sm:w-11 sm:h-11 rounded-full text-black';
  const small = 'min-h-10 w-12 sm:w-16 rounded-full bg-[#5d5d68] text-white !text-[6px] sm:!text-[8px]';
  const jobs = picked ? jobsOf(picked) : [];
  const usual = picked && usualJob(picked);
  return (
    <div data-map className="print:hidden my-4 grid gap-5 lg:grid-cols-[390px_minmax(0,1fr)] items-start">
      <div>
        <div className="flex justify-center gap-10 mb-2" role="group" aria-label="The two big buttons on top of the clock">
          {(['1', '2'] as const).map((k) => (
            <div key={k} className="text-center">
              {part(k, 'w-16 h-16 rounded-full text-black !text-lg shadow-[0_5px_0_#0b6b2d]')}
              <div aria-hidden className="mt-3 font-pixel text-[8px] text-gray-300">BIG BUTTON {k}</div>
            </div>
          ))}
        </div>
        <div role="group" aria-label="The controller" className="mx-auto max-w-[400px] pt-3">
          <div className="flex justify-between px-4 sm:px-6">
            {part('L', 'w-24 h-11 rounded-t-2xl bg-[#9a9aa8] text-black')}
            {part('R', 'w-24 h-11 rounded-t-2xl bg-[#9a9aa8] text-black')}
          </div>
          <div className="flex items-center justify-between gap-1 px-1.5 sm:px-4 py-5 bg-[#d8d8e0] border-4 border-pixel-black rounded-[56px]" style={{ boxShadow: '5px 5px 0 #000' }}>
            <div className="grid grid-cols-3 shrink-0">
              <span /> {part('UP', `${pad} rounded-t-md`, '▲')} <span />
              {part('LEFT', `${pad} rounded-l-md`, '◀')} <span aria-hidden className="bg-[#333]" /> {part('RIGHT', `${pad} rounded-r-md`, '▶')}
              <span /> {part('DOWN', `${pad} rounded-b-md`, '▼')} <span />
            </div>
            <div className="flex flex-col gap-2">
              {part('SELECT', small)}
              {part('START', small)}
            </div>
            <div className="grid grid-cols-3 shrink-0">
              <span /> {part('X', face)} <span />
              {part('Y', face)} <span /> {part('A', face)}
              <span /> {part('B', face)} <span />
            </div>
          </div>
        </div>
        <div className="mt-4 text-center">{part('TILT', 'min-h-11 px-4 rounded bg-[#55555f] text-white', 'TILT THE CLOCK')}</div>
      </div>
      <div id="button-jobs" data-testid="button-jobs" className="p-4 bg-black/60 border-4 border-pixel-shadow lg:max-h-[440px] overflow-y-auto" tabIndex={0} role="region" aria-label="What this button does">
        <div aria-live="polite">
          {picked ? (
            <div className="flex items-center gap-3">
              <span aria-hidden><KeyCap k={picked} /></span>
              <p className="font-lcd text-xl leading-snug text-white"><span className="sr-only">{keyName(picked)}: </span>{usual ?? 'It depends on where you are:'}</p>
            </div>
          ) : <p className="font-pixel text-[11px] leading-loose text-foamy-green">TAP ANY BUTTON ON THE PICTURE. You see what it does in every app.</p>}
        </div>
        {jobs.map(({ section, groups }) => (
          <div key={section.id} className="mt-3 pt-3 border-t-2 border-pixel-shadow">
            <a href={`#${section.id}`} className="font-pixel text-[10px] text-foamy-green underline underline-offset-4">{section.title}</a>
            <ul className="mt-1 font-lcd text-lg leading-snug text-gray-200">
              {groups.flatMap((group) => group.rows.map((row, i) => (
                <li key={`${group.when}-${i}`} className="mt-1">
                  <span className="text-gray-400">{group.when.toLowerCase()}{row.how ? `, ${row.how.toLowerCase()}` : ''}{row.join === '+' && row.keys ? `, ${row.keys.map(keyName).join(' + ')}` : ''}:</span> {row.does}
                </li>
              )))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}
