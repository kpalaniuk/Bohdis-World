'use client';

import Link from 'next/link';
import { BookOpen, Hammer, Gamepad2, Code2, Trophy, Wrench } from 'lucide-react';
import { PageTitle } from '@/components/pixelClock/PixelClockNav';
import { ALL_ITEM_IDS } from '@/lib/pixelClock/book';
import { rankFor, totalXp, XP_MAX } from '@/lib/pixelClock/missions';
import { usePixelProgress } from '@/lib/pixelClock/useProgress';

const CARDS = [
  { href: '/pixel-clock/build', icon: Hammer, title: 'BUILD TRACKER', text: 'Print it, solder it, build it, code it. Tick every step.', color: '#E0A800' },
  { href: '/pixel-clock/play', icon: Gamepad2, title: 'PLAY PIXELOS', text: 'The real clock software, running right here. Math Race with Dad!', color: '#7B3FBF' },
  { href: '/pixel-clock/guide', icon: BookOpen, title: 'THE GUIDE', text: 'Which button does what? Every app, every button. You can print it too.', color: '#4A90D9' },
  { href: '/pixel-clock/make', icon: Code2, title: 'MAKE YOUR OWN APP', text: 'Write Python, press RUN, play it on the screen.', color: '#00852B' },
  { href: '/pixel-clock/xp', icon: Trophy, title: 'XP & RANK', text: 'Log your PIXEL LAB missions and level up.', color: '#0055BF' },
  { href: '/pixel-clock/fix-it', icon: Wrench, title: 'FIX IT', text: 'Something not working? Check things in order, like an engineer.', color: '#888' },
];

export default function PixelClockHome() {
  const { progress, loaded } = usePixelProgress();
  const done = progress.buildDone.length;
  const xp = totalXp(progress.xp);
  const { rank } = rankFor(xp);
  return (
    <>
      <PageTitle title="BOHDI'S PIXEL CLOCK" sub="64 × 64 = 4,096 lights · 1 brain · 6 helper boards · 1 inventor" />
      <div className="grid sm:grid-cols-2 gap-4 mb-6">
        <Stat label="BUILD" value={loaded ? `${done} / ${ALL_ITEM_IDS.length}` : '...'} bar={done / ALL_ITEM_IDS.length} color="#E0A800" />
        <Stat label={loaded ? rank.name : 'RANK'} value={loaded ? `${xp.toLocaleString()} XP` : '...'} bar={xp / XP_MAX} color="#4A90D9" />
      </div>
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {CARDS.map(({ href, icon: Icon, title, text, color }) => (
          <Link key={href} href={href} className="block p-5 bg-pixel-black border-4 border-pixel-shadow hover:border-foamy-green transition-colors"
            style={{ boxShadow: `5px 5px 0 ${color}` }}>
            <Icon size={28} style={{ color }} />
            <h2 className="font-pixel text-white text-xs mt-3">{title}</h2>
            <p className="font-lcd text-gray-300 text-lg mt-2 leading-snug">{text}</p>
          </Link>
        ))}
      </div>
    </>
  );
}

function Stat({ label, value, bar, color }: { label: string; value: string; bar: number; color: string }) {
  return (
    <div className="p-4 bg-pixel-black border-4 border-pixel-shadow">
      <div className="flex justify-between font-pixel text-[10px] text-gray-300"><span>{label}</span><span className="text-white">{value}</span></div>
      <div className="mt-3 h-4 bg-[#222] border-2 border-pixel-shadow" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(bar * 100)} aria-label={label}>
        <div className="h-full" style={{ width: `${Math.round(Math.min(1, bar) * 100)}%`, background: color }} />
      </div>
    </div>
  );
}
