import type { Game } from '@/lib/pixelClock/games';
import { BtnLink } from './bits';
import { ShelfPicture, onShelf } from './LedScreen';

export const SHELF_GRID = 'grid grid-cols-2 min-[700px]:grid-cols-4 gap-3';

/** One game on the shelf. `children` = OPEN ON CLOCK, on his own page. */
export function GameTile({ game, best = null, on = false, here = true, children }: { game: Game; best?: string | null; on?: boolean; here?: boolean; children?: React.ReactNode }) {
  return (
    <li data-testid={`tile-${game.app}`} title={game.does}
      className={`pc-tile relative flex flex-col items-center gap-2 p-2 text-center bg-[#1c1c1c] border-4 ${on ? 'border-foamy-green' : 'border-pixel-shadow'}`}>
      {on && <span aria-hidden className="absolute -top-1 -right-1 z-10 px-1.5 py-1 bg-foamy-green font-pixel text-[8px] leading-none text-black motion-safe:animate-pulse">ON</span>}
      {onShelf(game.app) ? <ShelfPicture app={game.app} className="w-32 h-32" /> : <span aria-hidden className="flex items-center justify-center w-32 h-32 bg-black font-pixel text-4xl text-[#FFEC27]">!</span>}
      <h3 className="font-pixel text-white text-[10px] leading-snug">{game.name}</h3>
      <p className="-mt-1 min-h-5 font-lcd text-lg leading-tight text-[#FFEC27]">{best}</p>
      <div className="mt-auto w-full flex flex-wrap gap-2">
        {children}
        {here && <BtnLink tone="blue" href={`/pixel-clock/play?app=${game.app}`} className="flex-1 !px-0 !font-lcd !text-lg min-[700px]:!text-xl !leading-none whitespace-nowrap" aria-label={`PLAY ${game.name} HERE`}>PLAY HERE</BtnLink>}
        {game.guide && <BtnLink href={`/pixel-clock/guide#${game.guide}`} className="w-11 !px-0 !text-sm" aria-label={`HOW TO PLAY ${game.name}`}>?</BtnLink>}
      </div>
    </li>
  );
}
