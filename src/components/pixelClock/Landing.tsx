'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { BookOpen, Code2, Hammer, Lock, Play, Trophy, Wrench } from 'lucide-react';
import { GAMES } from '@/lib/pixelClock/games';
import { SHELF, clockFace } from '@/lib/pixelClock/ledFace';
import { BtnLink, Panel } from './bits';
import { ClockBody } from './ClockCard';
import { GameTile, SHELF_GRID } from './GameTile';
import { LedScreen, ShelfPicture, useCalm, useShelf } from './LedScreen';

const CARDS = [
  { href: '/pixel-clock/guide', icon: BookOpen, title: 'THE GUIDE', text: 'Which button does what?', color: '#7DB2FF' },
  { href: '/pixel-clock/make', icon: Code2, title: 'MAKE AN APP', text: 'Write Python, press RUN.', color: '#3DDC68' },
  { href: '/pixel-clock/build', icon: Hammer, title: 'BUILD TRACKER', text: 'Print, solder, build, code.', color: '#E0A800' },
  { href: '/pixel-clock/xp', icon: Trophy, title: 'XP & RANK', text: 'The PIXEL LAB missions.', color: '#FF77A8' },
  { href: '/pixel-clock/live', icon: Lock, title: "WHAT'S LIVE", text: 'Look inside the clock.', color: '#FFA300' },
  { href: '/pixel-clock/fix-it', icon: Wrench, title: 'FIX IT', text: 'Not working? Start here.', color: '#C2C3C7' },
];
const FACE = { name: 'BOHDI', digit_color: 0x0060ff, name_color: 0xffa300, hour12: true, alarm_on: true, alarm_hour: 7, alarm_min: 30 };
/** The time first, then one game after the other. */
const SHOW = SHELF.filter((app) => app !== 'settings');

export function Landing() {
  return (
    <div className="space-y-5">
      <section className="grid md:grid-cols-[296px_1fr] gap-6 items-center p-5 md:p-6 bg-pixel-black border-4 border-foamy-green" style={{ boxShadow: '6px 6px 0 #1a1a1a' }}>
        <ClockBody><Demo /></ClockBody>
        <div className="text-center">
          <p className="font-lcd text-2xl text-white mb-5 leading-snug">Set the alarm, send messages, open games and make your own apps. All on a real clock!</p>
          <div className="grid gap-3 max-w-md mx-auto">
            <BtnLink tone="green" big href="/sign-in?bohdi=1&next=/pixel-clock">BOHDI, LOG IN</BtnLink>
            <BtnLink tone="blue" big href="/pixel-clock/play"><Play size={18} aria-hidden /> PLAY IT HERE</BtnLink>
          </div>
          <p className="font-lcd text-xl text-gray-300 mt-4 leading-snug">First time? Answer one secret question, then pick a name and a password.</p>
        </div>
      </section>
      <Panel title="EVERYBODY CAN PLAY">
        <ul className={SHELF_GRID}>{GAMES.map((game) => <GameTile key={game.app} game={game} />)}</ul>
      </Panel>
      <div className="grid grid-cols-2 min-[700px]:grid-cols-3 gap-3">
        {CARDS.map(({ href, icon: Icon, title, text, color }) => (
          <Link key={href} href={href} className="flex gap-3 items-center p-3 bg-pixel-black border-4 border-pixel-shadow hover:border-foamy-green active:translate-y-[2px]" style={{ boxShadow: '4px 4px 0 #000' }}>
            <Icon size={28} aria-hidden className="shrink-0" style={{ color }} />
            <span className="min-w-0"><span className="block font-pixel text-white text-[10px] leading-relaxed">{title}</span><span className="hidden sm:block font-lcd text-gray-300 text-lg leading-tight">{text}</span></span>
          </Link>
        ))}
      </div>
    </div>
  );
}

function Demo() {
  const calm = useCalm();
  const shelf = useShelf();
  const [step, setStep] = useState(0);
  const app = SHOW[calm ? 0 : step % SHOW.length];
  useEffect(() => {
    if (calm) return;
    const timer = setTimeout(() => { if (!document.hidden) setStep(step + 1); }, app === 'clock' ? 6000 : 3000);
    return () => clearTimeout(timer);
  }, [calm, step, app]);
  const picture = app === 'clock' ? null : shelf(app);
  const draw = useCallback(() => picture ?? clockFace({ set: FACE, at: new Date(), blink: !calm }), [picture, calm]);
  return (
    <LedScreen draw={draw} scene={picture ? app : 'clock'} every={500} label="The Pixel Clock and its games" className="w-64 h-64">
      <ShelfPicture app="clock" className="absolute inset-0" />
    </LedScreen>
  );
}
