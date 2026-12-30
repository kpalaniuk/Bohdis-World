import type { Metadata } from 'next';
import { games } from '@/lib/gamesShelf/games';
import { Cabinet } from './Cabinet';

export const metadata: Metadata = {
  title: 'Play Together | Bohdi\'s World',
  description: 'Two-player and solo touch games to play on one screen.',
};

function CreditBlock() {
  return (
    <p className="border-4 border-pixel-shadow bg-pixel-black p-4 font-lcd text-lg leading-tight text-gray-300">
      These games are adapted from Chogan (<a className="text-foamy-green underline" href="https://github.com/choganhq/chogan">https://github.com/choganhq/chogan</a>), © 2026 Chogan (choganhq), used under the <a className="text-foamy-green underline" href="/games-shelf/LICENSE">MIT licence</a>. Chess puzzles come from the Lichess puzzle database (CC0). Brick Tumble was written for this collection. Each game runs by itself in a closed frame: it keeps no scores, sends nothing anywhere and needs no account. See <a className="text-foamy-green underline" href="/games-shelf/SOURCE.md">what was changed</a>. The lettering inside the games is VT323 and Press Start 2P (<a className="text-foamy-green underline" href="/games-shelf/FONTS.txt">Open Font License</a>).
    </p>
  );
}

export default function GamesPage() {
  const together = games.filter((game) => game.group === 'together');
  const alone = games.filter((game) => game.group === 'alone');
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 md:px-8">
      <header className="mb-10 text-center">
        <h1 className="font-pixel text-xl text-foamy-green md:text-2xl" style={{ textShadow: '4px 4px 0px #2d2d2d' }}>PLAY TOGETHER</h1>
        <p className="mt-4 font-lcd text-2xl text-sand-beige" style={{ textShadow: '2px 2px 0px #2d2d2d' }}>Two players, one screen. Pass it back and forth or sit side by side.</p>
      </header>
      <section aria-labelledby="for-two">
        <h2 id="for-two" className="mb-5 inline-block border-4 border-pixel-shadow bg-pixel-black px-3 py-2 font-pixel text-xs text-foamy-green">FOR TWO</h2>
        <div className="grid grid-cols-2 gap-x-4 gap-y-8 sm:gap-x-6 lg:grid-cols-3">{together.map((game) => <Cabinet key={game.key} game={game} />)}</div>
      </section>
      <section aria-labelledby="on-your-own" className="mt-12">
        <h2 id="on-your-own" className="mb-5 inline-block border-4 border-pixel-shadow bg-pixel-black px-3 py-2 font-pixel text-xs text-foamy-green">ON YOUR OWN</h2>
        <div className="grid grid-cols-2 gap-x-4 gap-y-8 sm:gap-x-6 lg:grid-cols-3">{alone.map((game) => <Cabinet key={game.key} game={game} />)}</div>
      </section>
      <div className="mt-12"><CreditBlock /></div>
    </div>
  );
}
