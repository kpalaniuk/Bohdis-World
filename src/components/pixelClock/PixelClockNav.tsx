'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

export const SECTIONS = [
  { href: '/pixel-clock', label: 'MY CLOCK' },
  { href: '/pixel-clock/play', label: 'PLAY' },
  { href: '/pixel-clock/guide', label: 'GUIDE' },
  { href: '/pixel-clock/make', label: 'MAKE AN APP' },
  { href: '/pixel-clock/live', label: "WHAT'S LIVE" },
  { href: '/pixel-clock/build', label: 'BUILD' },
  { href: '/pixel-clock/xp', label: 'XP & RANK' },
  { href: '/pixel-clock/fix-it', label: 'FIX IT' },
] as const;

export function PixelClockNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Pixel Clock" className="flex flex-wrap justify-center gap-2 mb-6">
      {SECTIONS.map(({ href, label }) => {
        const active = pathname === href;
        return (
          <Link key={href} href={href} aria-current={active ? 'page' : undefined}
            className={`inline-flex items-center min-h-11 px-3 py-2 border-4 font-pixel text-[10px] transition-colors ${active
              ? 'bg-foamy-green border-pixel-black text-pixel-black'
              : 'bg-pixel-black/90 border-pixel-shadow text-gray-300 hover:border-foamy-green hover:text-foamy-green'}`}
            style={{ boxShadow: '3px 3px 0 #1a1a1a' }}>
            {label}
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
