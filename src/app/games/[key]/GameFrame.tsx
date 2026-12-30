'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { Volume2, VolumeX } from 'lucide-react';
import { bring, gameDocument } from '@/lib/gamesShelf/open';
import { useGameStore } from '@/stores/gameStore';

const SHORT_SCREEN = `@media (max-height: 480px) and (orientation: landscape) {
  body:has([data-game-frame]) nav.fixed { display: none; }
  body:has([data-game-frame]) main { padding-top: 0; }
  [data-game-frame] { height: 100dvh; }
  [data-game-bar] { min-height: 2.75rem; padding-top: 0; padding-bottom: 0; }
}`;

/** One bar (back, name, how many players, sound) and the game in a closed frame that fills the rest of the screen. */
export function GameFrame({ keyName, name, players }: { keyName: string; name: string; players: '1' | '2' | 'both' }) {
  const [selectedPlayers, setSelectedPlayers] = useState<'1' | '2'>(players === 'both' ? '2' : '1');
  const [tries, setTries] = useState(0);
  const [state, setState] = useState<'coming' | 'here' | 'failed'>('coming');
  const { soundEnabled, setSoundEnabled } = useGameStore();
  const [firstSound] = useState(soundEnabled);
  const frame = useRef<HTMLIFrameElement>(null);
  const seats = players === 'both' ? selectedPlayers : undefined;

  useEffect(() => {
    let gone = false;
    bring(keyName).then(() => { if (!gone) setState('here'); }, () => { if (!gone) setState('failed'); });
    return () => { gone = true; };
  }, [keyName, tries]);

  // A game that was already brought here by the shelf is in the frame on the very first paint.
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `state` says when the text has arrived
  const page = useMemo(() => gameDocument(keyName, { players: seats, sound: firstSound }), [keyName, seats, firstSound, state]);
  const tell = (sound: boolean) => frame.current?.contentWindow?.postMessage({ sound }, '*');
  const toggleSound = () => { setSoundEnabled(!soundEnabled); tell(!soundEnabled); };

  return (
    <div data-game-frame className="flex h-[calc(100dvh-4rem)] min-h-0 flex-col overflow-hidden bg-pixel-black">
      {/* A phone held sideways is very short: the site's top bar steps aside so the game gets the height. */}
      <style>{SHORT_SCREEN}</style>
      <div data-game-bar className="flex min-h-12 shrink-0 items-center gap-2 px-2 py-1 sm:gap-3">
        <Link
          href="/games"
          className="flex min-h-11 min-w-11 shrink-0 items-center justify-center border-2 border-pixel-black bg-pixel-shadow px-3 font-pixel text-[10px] text-foamy-green hover:bg-ocean-blue hover:text-white"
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
                className={`min-h-11 min-w-11 border-2 border-pixel-black px-2 font-pixel text-[10px] sm:px-3 ${selectedPlayers === option ? 'bg-foamy-green text-pixel-black' : 'bg-pixel-shadow text-white hover:bg-ocean-blue'}`}
              >
                {option}<span className="sm:hidden">P</span>
                <span className="hidden sm:inline"> PLAYER{option === '2' ? 'S' : ''}</span>
              </button>
            ))}
          </div>
        )}
        <button
          type="button"
          aria-pressed={soundEnabled}
          aria-label="Sound"
          onClick={toggleSound}
          className="flex min-h-11 min-w-11 shrink-0 items-center justify-center border-2 border-pixel-black bg-pixel-shadow text-foamy-green hover:bg-ocean-blue hover:text-white"
        >
          {soundEnabled ? <Volume2 size={20} aria-hidden /> : <VolumeX size={20} aria-hidden />}
        </button>
      </div>
      {page ? (
        <iframe
          key={`${keyName}-${seats ?? ''}`}
          ref={frame}
          title={name}
          srcDoc={page}
          sandbox="allow-scripts"
          referrerPolicy="no-referrer"
          allow="autoplay"
          onLoad={() => tell(soundEnabled)}
          className="min-h-0 w-full flex-1 border-y-4 border-pixel-shadow bg-pixel-black"
        />
      ) : (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-5 border-y-4 border-pixel-shadow bg-pixel-black" role="status">
          {state === 'failed' ? (
            <>
              <p className="font-lcd text-2xl text-white">The game did not arrive. Check the connection.</p>
              <button type="button" onClick={() => { setState('coming'); setTries(tries + 1); }} className="min-h-11 border-2 border-pixel-black bg-foamy-green px-4 font-pixel text-xs text-pixel-black" style={{ boxShadow: '3px 3px 0 #000' }}>TRY AGAIN</button>
            </>
          ) : <p className="animate-pulse font-pixel text-xs text-foamy-green">LOADING...</p>}
        </div>
      )}
    </div>
  );
}
