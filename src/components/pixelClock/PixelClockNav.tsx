'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BookOpen, Clock, Code2, Gamepad2, Hammer, Lock, Trophy, Wrench } from 'lucide-react';

export const SECTIONS = [
  { href: '/pixel-clock', icon: Clock, label: 'MY CLOCK' },
  { href: '/pixel-clock/play', icon: Gamepad2, label: 'PLAY' },
  { href: '/pixel-clock/guide', icon: BookOpen, label: 'GUIDE' },
  { href: '/pixel-clock/make', icon: Code2, label: 'MAKE AN APP' },
  { href: '/pixel-clock/live', icon: Lock, label: "WHAT'S LIVE" },
  { href: '/pixel-clock/build', icon: Hammer, label: 'BUILD' },
  { href: '/pixel-clock/xp', icon: Trophy, label: 'XP & RANK' },
  { href: '/pixel-clock/fix-it', icon: Wrench, label: 'FIX IT' },
] as const;

/** One row on an iPad, two on a phone. */
export function PixelClockNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Pixel Clock" className="grid grid-cols-4 min-[700px]:grid-cols-8 gap-1.5 mb-4">
      {SECTIONS.map(({ href, label, icon: Icon }) => {
        const active = pathname === href;
        return (
          <Link key={href} href={href} aria-current={active ? 'page' : undefined}
            className={`flex flex-col items-center justify-center gap-0.5 min-h-14 px-0.5 border-4 font-lcd text-base min-[700px]:text-lg leading-none whitespace-nowrap active:translate-y-[2px] ${active
              ? 'bg-foamy-green border-pixel-black text-pixel-black'
              : 'bg-pixel-black border-pixel-shadow text-gray-200 hover:border-foamy-green hover:text-foamy-green'}`}
            style={{ boxShadow: '3px 3px 0 #000' }}>
            <Icon size={20} aria-hidden /><span>{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

export function PageTitle({ title, sub }: { title: string; sub?: string }) {
  return (
    <div className="text-center mb-6">
      <h1 className="font-pixel text-foamy-green text-xl md:text-2xl mb-2" style={{ textShadow: '3px 3px 0px #2d2d2d' }}>{title}</h1>
      {sub && <p className="font-lcd text-gray-200 text-lg" style={{ textShadow: '2px 2px 0px #2d2d2d' }}>{sub}</p>}
    </div>
  );
}
