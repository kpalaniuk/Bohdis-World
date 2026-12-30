'use client';

import { useEffect, useState } from 'react';
import { ago, alarmText, moodOf, type ClockView, type Mood } from '@/lib/pixelClock/clock';
import { GAMES, nameOfApp } from '@/lib/pixelClock/games';
import { hex, Note, Panel } from './bits';

const SAY: Record<Mood, { light: string; word: string; help?: string }> = {
  ok: { light: '#00E436', word: 'ONLINE' },
  playing: { light: '#29ADFF', word: 'SOMEBODY IS PLAYING' },
  ringing: { light: '#FFA300', word: 'ALARM IS RINGING!', help: 'Get up! The clock listens again when the alarm is off.' },
  snoozing: { light: '#FFA300', word: 'SNOOZING', help: 'The alarm rings again soon. New apps wait until it is off.' },
  'clock-off': { light: '#FF2020', word: 'CLOCK IS OFF', help: 'Is it plugged in? After you plug it in, it needs about a minute.' },
  'bridge-off': { light: '#888888', word: 'HELPER IS ASLEEP', help: "The Mac at home talks to your clock. It isn't answering. Ask Dad to wake it up." },
};

export function useNow(every = 5000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), every);
    return () => clearInterval(timer);
  }, [every]);
  return now;
}

export function ClockCard({ view, lost }: { view: ClockView; lost: boolean }) {
  const now = useNow();
  const { status } = view;
  const mood = moodOf(view);
  const { light, word, help } = SAY[mood];
  const live = mood !== 'bridge-off' && mood !== 'clock-off';
  return (
    <Panel title="MY CLOCK" right={(
      <span className="flex items-center gap-2 font-pixel text-[10px] text-white" data-testid="clock-mood">
        <span className="w-4 h-4 border-2 border-black" style={{ background: light, boxShadow: `0 0 10px ${light}` }} />{word}
      </span>
    )}>
      <div className="grid sm:grid-cols-[200px_1fr] gap-5 items-center">
        <Screen view={view} live={live} now={now} mood={mood} />
        <div className="min-w-0">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 font-lcd text-2xl text-white">
            <Fact label="ON THE SCREEN">{live && status ? nameOfApp(status, status.app) : '-'}</Fact>
            <Fact label="ALARM">{status ? (status.set.alarm_on ? alarmText(status.set) : 'OFF') : '-'}</Fact>
            <Fact label="CONTROLLERS">
              {live && status ? ['BLUE', 'YELLOW'].map((name, i) => (
                <span key={name} className="mr-3 whitespace-nowrap text-xl" style={{ color: status.pads[i] ? ['#5EA0FF', '#FFC000'][i] : '#777' }}>{name} {status.pads[i] ? '✓' : '✗'}</span>
              )) : '-'}
            </Fact>
            <Fact label="LAST SEEN">{live ? 'now' : ago(view.lastSeenAt, now)}</Fact>
          </dl>
        </div>
      </div>
      {lost && <Note tone="bad" className="mt-4">Can&apos;t reach the site. Check the Wi-Fi. Trying again...</Note>}
      {!lost && help && <Note tone="bad" className="mt-4">{help}</Note>}
      {!lost && live && status?.safe && <Note tone="bad" className="mt-4">Your clock froze and started again by itself. It left out your own apps to be safe. Take the last one off, or fix it.</Note>}
    </Panel>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return <div><dt className="font-pixel text-[9px] text-gray-400 mb-1">{label}</dt><dd className="leading-tight">{children}</dd></div>;
}

/** A small picture of what is on: the time for the clock, a photo for a game. */
function Screen({ view, live, now, mood }: { view: ClockView; live: boolean; now: number; mood: Mood }) {
  const { status } = view;
  const game = GAMES.find((g) => g.app === status?.app);
  const date = new Date(now);
  const h = date.getHours();
  const time = `${status?.set.hour12 === false ? String(h).padStart(2, '0') : h % 12 || 12}:${String(date.getMinutes()).padStart(2, '0')}`;
  return (
    <div className="w-[200px] h-[200px] mx-auto bg-black border-8 border-[#444] flex flex-col items-center justify-center gap-4 overflow-hidden" aria-hidden>
      {!live ? <span className="font-pixel text-[10px] text-[#555]">{mood === 'clock-off' ? 'OFF' : '?'}</span>
        : mood === 'ringing' ? <span className="font-pixel text-lg text-[#FFEC27] text-center leading-loose">WAKE<br />UP!</span>
          : status?.app !== 'clock' && game?.shot ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={game.shot} alt="" className="w-full h-full object-contain" style={{ imageRendering: 'pixelated' }} />
          ) : status?.app !== 'clock' ? <span className="font-pixel text-xs text-white text-center leading-relaxed px-2">{status ? nameOfApp(status, status.app) : ''}</span> : (
            <>
              {status?.set.name && <span className="font-pixel text-xs" style={{ color: hex(status.set.name_color ?? 0xff8000) }}>{status.set.name}</span>}
              <span className="font-pixel text-3xl" style={{ color: hex(status?.set.digit_color ?? 0x0060ff) }} suppressHydrationWarning>{time}</span>
            </>
          )}
    </div>
  );
}
