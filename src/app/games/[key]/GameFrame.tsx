'use client';

import { useState } from 'react';
import Link from 'next/link';
import { gameFileSrc } from '@/lib/gamesShelf/games';

const SHORT_SCREEN = `@media (max-height: 480px) and (orientation: landscape) {
  body:has([data-game-frame]) nav.fixed { display: none; }
  body:has([data-game-frame]) main { padding-top: 0; }
  [data-game-frame] { height: 100dvh; }
  [data-game-bar] { min-height: 2.75rem; padding-top: 0; padding-bottom: 0; }
}`;

/** One bar (back, name, how many players) and the game in a closed frame that fills the rest of the screen. */
export function GameFrame({ keyName, name, players }: { keyName: string; name: string; players: '1' | '2' | 'both' }) {
  const [selectedPlayers, setSelectedPlayers] = useState<'1' | '2'>(players === 'both' ? '2' : '1');
  const src = gameFileSrc(keyName, players === 'both' ? selectedPlayers : undefined);
  return (
    <div data-game-frame className="flex h-[calc(100dvh-4rem)] min-h-0 flex-col overflow-hidden bg-pixel-black">
      {/* A phone held sideways is very short: the site's top bar steps aside so the game gets the height. */}
      <style>{SHORT_SCREEN}</style>
      <div data-game-bar className="flex min-h-12 shrink-0 items-center gap-3 px-2 py-1">
        <Link
          href="/games"
          className="flex min-h-11 shrink-0 items-center border-2 border-pixel-black bg-pixel-shadow px-3 font-pixel text-[10px] text-foamy-green hover:bg-ocean-blue hover:text-white"
          style={{ boxShadow: '3px 3px 0 #000' }}
        >
          ←<span className="ml-2 hidden sm:inline">GAMES</span>
          <span className="sr-only sm:hidden">Games</span>
        </Link>
        <h1 className="min-w-0 flex-1 truncate font-pixel text-[10px] leading-none text-white sm:text-xs">{name}</h1>
        {players === 'both' && (
          <div className="flex shrink-0 gap-1" role="group" aria-label="How many players">
            {(['2', '1'] as const).map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={selectedPlayers === option}
                aria-label={option === '2' ? '2 players' : '1 player'}
                onClick={() => setSelectedPlayers(option)}
                className={`min-h-11 border-2 border-pixel-black px-2 font-pixel text-[10px] sm:px-3 ${selectedPlayers === option ? 'bg-foamy-green text-pixel-black' : 'bg-pixel-shadow text-white hover:bg-ocean-blue'}`}
              >
                {option}<span className="sm:hidden">P</span>
                <span className="hidden sm:inline"> PLAYER{option === '2' ? 'S' : ''}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      <iframe
        key={src}
        title={name}
        src={src}
        sandbox="allow-scripts"
        referrerPolicy="no-referrer"
        allow=""
        loading="eager"
        className="min-h-0 w-full flex-1 border-y-4 border-pixel-shadow bg-pixel-black"
      />
    </div>
  );
}
