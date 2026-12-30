'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';

const TONES = {
  green: 'bg-foamy-green text-pixel-black',
  blue: 'bg-[#2B6CB8] text-white',
  dark: 'bg-[#333] text-white',
  orange: 'bg-[#FFA300] text-pixel-black',
  red: 'bg-[#B3261E] text-white',
};
export type Tone = keyof typeof TONES;
const look = (tone: Tone, big?: boolean) => `inline-flex items-center justify-center gap-2 text-center border-4 border-pixel-black font-pixel leading-relaxed
  ${big ? 'min-h-16 px-6 py-4 text-sm' : 'min-h-12 px-3 py-2 text-[10px]'} ${TONES[tone]} active:translate-y-[2px] disabled:opacity-45 disabled:cursor-not-allowed`;
const shadow = { boxShadow: '3px 3px 0 #000' };

export function Btn({ tone = 'dark', big, className = '', ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { tone?: Tone; big?: boolean }) {
  return <button type="button" className={`${look(tone, big)} ${className}`} style={shadow} {...rest} />;
}
export function BtnLink({ tone = 'dark', big, className = '', ...rest }: React.ComponentProps<typeof Link> & { tone?: Tone; big?: boolean }) {
  return <Link className={`${look(tone, big)} ${className}`} style={shadow} {...rest} />;
}

export function Panel({ title, children, className = '', id, right }: { title?: React.ReactNode; children: React.ReactNode; className?: string; id?: string; right?: React.ReactNode }) {
  return (
    <section id={id} className={`p-4 md:p-5 bg-pixel-black border-4 border-pixel-shadow ${className}`} style={{ boxShadow: '5px 5px 0 #1a1a1a' }}>
      {title && (
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <h2 className="font-pixel text-foamy-green text-xs md:text-sm leading-relaxed">{title}</h2>
          {right}
        </div>
      )}
      {children}
    </section>
  );
}

export type NoteTone = 'ok' | 'busy' | 'bad' | 'info';
/** What happened with something he tapped. */
export type Said = { tone: NoteTone; text: string } | null;
const NOTE = { ok: 'border-foamy-green text-foamy-green', busy: 'border-ocean-blue text-white', bad: 'border-[#FFA300] text-[#FFD08A]', info: 'border-pixel-shadow text-gray-200' };
export function Note({ tone = 'info', children, className = '', ...rest }: { tone?: NoteTone; children: React.ReactNode; className?: string } & React.HTMLAttributes<HTMLDivElement>) {
  return <div role="status" className={`font-lcd text-xl leading-snug border-l-8 bg-black/50 px-3 py-2 ${NOTE[tone]} ${className}`} {...rest}>{children}</div>;
}

export const hex = (color: number) => `#${color.toString(16).padStart(6, '0')}`;

export function useNow(every = 5000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), every);
    return () => clearInterval(timer);
  }, [every]);
  return now;
}
