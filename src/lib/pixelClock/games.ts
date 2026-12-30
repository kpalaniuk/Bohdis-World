import type { ClockStatus } from './clock';

const shot = (name: string) => `/pixel-clock/guide/${name}.webp`;

export interface Game { app: string; name: string; does: string; shot: string | null; guide: string }
/** What is on the clock. A new app that isn't in this list still gets a tile, from the clock's own list. */
export const GAMES: readonly Game[] = [
  { app: 'math_climb', name: 'MATH CLIMB', does: 'Answer fast. Climb high!', shot: shot('math-climb-play'), guide: 'math-climb' },
  { app: 'math_race', name: 'MATH RACE', does: 'You against Dad. 2 players.', shot: shot('math-race-play'), guide: 'math-race' },
  { app: 'snake', name: 'SNAKE', does: 'Eat, grow, don\'t crash.', shot: shot('snake-play'), guide: 'snake' },
  { app: 'penalty', name: 'PENALTY', does: 'Shoot! Or be the keeper.', shot: shot('penalty-play'), guide: 'penalty' },
  { app: 'paint', name: 'PIXEL PAINT', does: 'Make pictures out of lights.', shot: shot('paint-play'), guide: 'paint' },
  { app: 'synth', name: 'SYNTH', does: 'Play music with the buttons.', shot: null, guide: 'synth' },
  { app: 'clock', name: 'CLOCK', does: 'The time, your name, the alarm.', shot: shot('clock'), guide: 'clock' },
  { app: 'settings', name: 'SETTINGS', does: 'All the settings, on the clock.', shot: shot('settings'), guide: 'settings' },
];

export function nameOfApp(status: Pick<ClockStatus, 'apps'>, app: string): string {
  return GAMES.find((g) => g.app === app)?.name ?? status.apps.find(([slug]) => slug === app)?.[1] ?? (app ? app.replace(/^my_/, '').replace(/_/g, ' ').toUpperCase() : '-');
}

/** "BEST 1,840 · LEVEL 7" */
export function highText(high: Record<string, number> | undefined): string | null {
  const words: Record<string, string> = { score: 'BEST', wins: 'WINS' };
  const parts = Object.entries(high ?? {}).filter(([, v]) => v > 0).map(([key, v]) => `${words[key] ?? key.replace(/_/g, ' ').toUpperCase()} ${v.toLocaleString('en-US')}`);
  return parts.length ? parts.join(' · ') : null;
}
