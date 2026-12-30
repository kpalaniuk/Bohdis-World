'use client';

import { useCallback } from 'react';
import { ago, moodOf, type ClockSettings, type ClockView, type Mood } from '@/lib/pixelClock/clock';
import { nameOfApp } from '@/lib/pixelClock/games';
import { blank, clockFace, offFace, sleepFace, wordsFace } from '@/lib/pixelClock/ledFace';
import { Note, Panel, useNow } from './bits';
import { LedScreen, useCalm, useShelf } from './LedScreen';

const SAY: Record<Mood, { light: string; word: string; help?: string }> = {
  ok: { light: '#00E436', word: 'ONLINE' },
  playing: { light: '#29ADFF', word: 'SOMEBODY IS PLAYING' },
  ringing: { light: '#FFA300', word: 'ALARM IS RINGING!', help: 'Get up! The clock listens again when the alarm is off.' },
  snoozing: { light: '#FFA300', word: 'SNOOZING', help: 'The alarm rings again soon. New apps wait until it is off.' },
  'clock-off': { light: '#FF2020', word: 'CLOCK IS OFF', help: 'Is it plugged in? After you plug it in, it needs about a minute.' },
  'bridge-off': { light: '#888888', word: 'HELPER IS ASLEEP', help: "The Mac at home talks to your clock. It isn't answering. Ask Dad to wake it up." },
};

/** What he just asked for. The picture shows it before the clock answers. */
export type Stage = { kind: 'opening' | 'opened'; app: string } | { kind: 'message'; text: string } | null;

/** The hero: the clock itself, with the buttons he needs every day next to it (children). */
export function ClockCard({ view, set, stage, lost, children }: { view: ClockView; set: Partial<ClockSettings>; stage: Stage; lost: boolean; children: React.ReactNode }) {
  const now = useNow(30_000);
  const { status } = view;
  const mood = moodOf(view);
  const { light, word, help } = SAY[mood];
  const live = mood !== 'bridge-off' && mood !== 'clock-off';
  const app = stage?.kind === 'opening' ? stage.app : status?.app ?? '';
  return (
    <Panel title="MY CLOCK" right={(
      <span className="flex items-center gap-2 font-pixel text-[10px] text-white" data-testid="clock-mood">
        <span className={`w-4 h-4 border-2 border-black ${mood === 'ok' || mood === 'playing' ? '' : 'motion-safe:animate-pulse'}`} style={{ background: light, boxShadow: `0 0 10px ${light}` }} />{word}
      </span>
    )}>
      <div className="grid md:grid-cols-[296px_1fr] gap-5 md:gap-6 items-center">
        <div>
          <ClockBody lit={mood === 'ringing'}><Screen mood={mood} set={set} app={app} name={status ? nameOfApp(status, app) : ''} stage={stage} /></ClockBody>
          <p className="mt-3 text-center font-lcd text-xl leading-tight text-white" aria-live="polite">
            {!live ? <>Last seen {ago(view.lastSeenAt, now)}</>
              : stage?.kind === 'opening' ? <span className="text-[#FFEC27]">Opening {status ? nameOfApp(status, app) : app}...</span>
                : stage?.kind === 'message' ? <span className="text-[#FFEC27]">Your message is on now!</span>
                  : <>On now: <b className="text-foamy-green font-normal">{status ? nameOfApp(status, status.app) : '-'}</b></>}
          </p>
          {live && status && (
            <p className="flex justify-center gap-4 font-lcd text-lg leading-tight">
              <span className="sr-only">Controllers: </span>
              {['BLUE', 'YELLOW'].map((name, i) => (
                <span key={name} className="whitespace-nowrap" style={{ color: status.pads[i] ? ['#7DB2FF', '#FFC000'][i] : '#9a9a9a' }}>{name} {status.pads[i] ? '✓' : '✗'}</span>
              ))}
            </p>
          )}
        </div>
        <div className="min-w-0">{children}</div>
      </div>
      {lost && <Note tone="bad" className="mt-4">Can&apos;t reach the site. Check the Wi-Fi. Trying again...</Note>}
      {!lost && help && <Note tone="bad" className="mt-4">{help}</Note>}
      {!lost && live && status?.safe && <Note tone="bad" className="mt-4">Your clock froze and started again by itself. It left out your own apps to be safe. Take the last one off, or fix it.</Note>}
    </Panel>
  );
}

/** The case, with its two big green buttons on top. */
export function ClockBody({ lit = false, children }: { lit?: boolean; children: React.ReactNode }) {
  return (
    <div className="w-[288px] mx-auto">
      <div className="flex justify-between px-9" aria-hidden>
        {[0, 1].map((i) => (
          <span key={i} className={`w-16 h-5 border-4 border-b-0 border-black bg-[#22c55e] ${lit && i === 0 ? 'motion-safe:animate-pulse' : ''}`}
            style={{ boxShadow: lit && i === 0 ? '0 0 24px #6dff8d' : 'inset 0 4px 0 #6dff8d' }} />
        ))}
      </div>
      <div className="p-3 bg-[#3a3a46] border-4 border-black" style={{ boxShadow: 'inset 0 4px 0 #5a5a6a, inset 0 -4px 0 #24242c, 6px 6px 0 #000' }}>{children}</div>
      <div className="flex justify-between px-6" aria-hidden>{[0, 1].map((i) => <span key={i} className="w-10 h-2 bg-black" />)}</div>
    </div>
  );
}

function Screen({ mood, set, app, name, stage }: { mood: Mood; set: Partial<ClockSettings>; app: string; name: string; stage: Stage }) {
  const calm = useCalm();
  const shelf = useShelf();
  const message = stage?.kind === 'message' ? stage.text : null;
  const picture = app && app !== 'clock' ? shelf(app) : null;
  const scene = message !== null && mood !== 'bridge-off' && mood !== 'clock-off' ? 'message' : mood === 'ok' || mood === 'playing' ? app : mood;
  const settings = JSON.stringify(set);
  const draw = useCallback(() => {
    const at = new Date();
    if (scene === 'bridge-off') return sleepFace(calm ? 2 : Math.floor(at.getTime() / 1000));
    if (scene === 'clock-off') return offFace(calm || at.getSeconds() % 2 === 0);
    if (scene === 'message') return wordsFace(message ?? '', { foot: 'ANY BUTTON=OK' });
    if (scene === 'clock' || scene === 'ringing' || scene === 'snoozing') return clockFace({ set: JSON.parse(settings), at, ringing: scene === 'ringing', snoozing: scene === 'snoozing', blink: !calm });
    return picture ?? (name ? wordsFace(name, { color: 0xffec27 }) : blank());
  }, [scene, message, settings, picture, name, calm]);
  const label = { 'bridge-off': 'The helper is asleep', 'clock-off': 'The clock is off', ringing: 'The clock says: wake up!', message: `The clock says: ${message}`, clock: 'The clock shows the time', snoozing: 'The clock shows the time' }[scene] ?? `The clock shows ${name}`;
  return <LedScreen draw={draw} scene={calm ? undefined : scene} every={scene === 'ringing' ? 250 : 500} label={label} className="w-64 h-64" />;
}
