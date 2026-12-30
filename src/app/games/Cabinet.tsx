'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import type { GameEntry } from '@/lib/gamesShelf/games';
import { warm } from '@/lib/gamesShelf/open';
import { drawScene, H, W } from '@/lib/gamesShelf/scenes.mjs';

/* One clock for all the screens, 15 pictures a second, and only for the cabinets in view. */
type Screen = { g: CanvasRenderingContext2D; key: string; shift: number };
const lit = new Set<Screen>();
let clock = 0;
function run() {
  if (clock || !lit.size) return;
  clock = window.setInterval(() => {
    if (document.hidden) return;
    const now = performance.now() / 1000;
    lit.forEach((s) => drawScene(s.g, s.key, now + s.shift));
  }, 66);
}
function rest() {
  if (!lit.size && clock) { clearInterval(clock); clock = 0; }
}

function playerLabel(players: GameEntry['players']) {
  if (players === 'both') return '1-2 PLAYERS';
  return players === '2' ? '2 PLAYERS' : '1 PLAYER';
}

/** One game as an arcade cabinet: its name lit up on top, the game playing itself on the screen, a button to press. */
export function Cabinet({ game }: { game: GameEntry }) {
  const screen = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = screen.current;
    const g = canvas?.getContext('2d');
    if (!canvas || !g) return;
    const me: Screen = { g, key: game.key, shift: game.key.length * 1.7 };
    drawScene(g, game.key, 1.4);
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    // Coming into view starts the picture and quietly brings the game here, so a tap opens it at once.
    const eye = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) { warm(game.key); if (!still) { lit.add(me); run(); } } else { lit.delete(me); rest(); }
    }, { rootMargin: '60px' });
    eye.observe(canvas);
    return () => { eye.disconnect(); lit.delete(me); rest(); };
  }, [game.key]);

  return (
    <Link
      href={`/games/${game.key}`}
      onPointerEnter={() => warm(game.key)}
      onPointerDown={() => warm(game.key)}
      className="group flex h-full flex-col border-4 border-black bg-pixel-shadow transition-transform duration-150 hover:-translate-y-1 focus-visible:-translate-y-1 active:translate-y-0.5 motion-reduce:transform-none"
      style={{ boxShadow: `inset 4px 0 0 ${game.accent}, inset -4px 0 0 ${game.accent}, 6px 6px 0 #000` }}
    >
      <h3
        className="flex min-h-12 items-center justify-center border-b-4 border-black px-3 py-2 text-center font-pixel text-[10px] leading-relaxed text-pixel-black sm:text-xs"
        style={{ backgroundColor: game.accent, backgroundImage: 'linear-gradient(rgba(255,255,255,.45), rgba(255,255,255,0) 60%)' }}
      >
        {game.name}
      </h3>
      <div className="relative mx-3 mt-3 border-4 border-black bg-black sm:mx-4">
        <canvas ref={screen} width={W} height={H} aria-hidden className="block w-full" style={{ imageRendering: 'pixelated', aspectRatio: `${W} / ${H}` }} />
        <span aria-hidden className="pointer-events-none absolute inset-0" style={{ background: 'repeating-linear-gradient(rgba(0,0,0,.2) 0 1px, transparent 1px 3px), linear-gradient(135deg, rgba(255,255,255,.16), transparent 32%)' }} />
      </div>
      <p className="mx-4 mt-3 flex-1 font-lcd text-lg leading-tight text-white sm:text-xl">{game.blurb}</p>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t-4 border-black bg-pixel-black px-4 py-3">
        <span className="font-lcd text-lg leading-none text-gray-300">{playerLabel(game.players)}</span>
        <span className="border-2 border-black px-3 py-2 font-pixel text-[10px] text-pixel-black group-hover:brightness-125" style={{ backgroundColor: game.accent, boxShadow: '2px 2px 0 #000' }}>PLAY</span>
      </div>
    </Link>
  );
}
