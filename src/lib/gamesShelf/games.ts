import rawList from './list.json';

type ListGame = { key: string; name: string; group: 'together' | 'alone'; players: '1' | '2' | 'both' };
const list = rawList as ListGame[];
export type GameEntry = ListGame & { blurb: string; accent: string };

const details: Record<string, Pick<GameEntry, 'blurb' | 'accent'>> = {
  fourrow: { blurb: 'Drop your discs. First to line up four wins.', accent: '#98D8AA' },
  minigolf: { blurb: 'Take turns putting. Fewest strokes wins.', accent: '#4A90D9' },
  bowling: { blurb: 'Roll for strikes over ten frames.', accent: '#ff6b4a' },
  carrom: { blurb: 'Flick the striker and pocket your pieces.', accent: '#FFD700' },
  tanks: { blurb: 'Pick your angle and power, then fire across the hills.', accent: '#ff8fab' },
  chess: { blurb: 'The classic. Play a friend, the computer, or solve puzzles.', accent: '#f5e6c8' },
  motorush: { blurb: 'Ride the road and weave through the traffic.', accent: '#ff8fab' },
  blockdrop: { blurb: 'Fit the falling blocks and clear the lines.', accent: '#98D8AA' },
  bricktumble: { blurb: 'Slide the paddle, bounce the ball, break the bricks.', accent: '#4A90D9' },
  jigsaw: { blurb: 'Put the picture back together.', accent: '#ff6b4a' },
  piano: { blurb: 'A full keyboard to play tunes on.', accent: '#FFD700' },
};

export const games: GameEntry[] = list.map((game) => ({
  ...game,
  ...(details[game.key] ?? { blurb: 'A game to play.', accent: '#98D8AA' }),
}));

export const gameByKey = new Map(games.map((game) => [game.key, game]));

export function gameFileSrc(key: string, players?: '1' | '2') {
  if (!gameByKey.has(key)) throw new Error(`Unknown game: ${key}`);
  return `/games-shelf/games/${key}/index.html${players ? `?players=${players}` : ''}`;
}

export const CREDITS = 'These games are adapted from Chogan (https://github.com/choganhq/chogan), © 2026 Chogan (choganhq), used under the MIT License. Chess puzzles come from the Lichess puzzle database (CC0). Brick Tumble was written for this collection. Each game runs by itself in a closed frame: it keeps no scores, sends nothing anywhere and needs no account.';
