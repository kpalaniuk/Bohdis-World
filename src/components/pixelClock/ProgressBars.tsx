'use client';

import Link from 'next/link';
import { Lock } from 'lucide-react';
import { ALL_ITEM_IDS } from '@/lib/pixelClock/book';
import { rankFor, totalXp, XP_MAX } from '@/lib/pixelClock/missions';
import { usePixelProgress } from '@/lib/pixelClock/useProgress';

/** Build and XP in one look. In a file of its own: it needs the whole build book, and the buttons shouldn't wait for that. */
export function ProgressBars() {
  const { progress, loaded } = usePixelProgress();
  const done = progress.buildDone.length;
  const xp = totalXp(progress.xp);
  const bars = [
    { href: '/pixel-clock/build', label: 'BUILD', value: `${done} / ${ALL_ITEM_IDS.length}`, part: done / ALL_ITEM_IDS.length, color: '#E0A800' },
    { href: '/pixel-clock/xp', label: rankFor(xp).rank.name, value: `${xp.toLocaleString('en-US')} XP`, part: xp / XP_MAX, color: '#4A90D9' },
  ];
  return (
    <div className="grid sm:grid-cols-3 gap-4">
      {bars.map((bar) => (
        <Link key={bar.href} href={bar.href} className="block p-3 bg-pixel-black border-4 border-pixel-shadow">
          <span className="flex justify-between gap-2 font-pixel text-[9px] text-gray-200"><span>{loaded ? bar.label : '...'}</span><span>{loaded ? bar.value : ''}</span></span>
          <span className="block mt-3 h-3 bg-[#222]"><span className="block h-full" style={{ width: `${Math.min(100, Math.round(bar.part * 100))}%`, background: bar.color }} /></span>
        </Link>
      ))}
      <Link href="/pixel-clock/live" className="flex items-center justify-center gap-3 p-3 bg-pixel-black border-4 border-pixel-shadow font-pixel text-[9px] leading-relaxed text-gray-200">
        <Lock size={18} className="shrink-0 text-[#FFA300]" /> WHAT&apos;S LIVE ON MY CLOCK
      </Link>
    </div>
  );
}
