// PIXEL LAB missions, XP and ranks (from the Pixel Clock course). Names and point values only:
// no quiz questions, answers or vault content belong on the site.
export const QUIZ_XP = 100;
export const PUZZLE_XP = 50;
export const RACE_XP = 25;

export const MISSIONS = [
  { name: 'YOU ARE AN INVENTOR', badge: 'SPARK' },
  { name: 'PIXELS & COLOR', badge: 'COLOR MIXER' },
  { name: 'THE SCREEN TRICK', badge: 'SCAN MASTER' },
  { name: 'POWER', badge: 'POWER SAFE' },
  { name: 'THE BRAIN', badge: 'LOOP RUNNER' },
  { name: 'TALKING WIRES', badge: 'BUS CAPTAIN' },
  { name: 'KEEPING TIME', badge: 'TIME LORD' },
  { name: 'BUTTONS', badge: 'BIT FLIPPER' },
  { name: 'SOUND', badge: 'WAVE MAKER' },
  { name: 'GAME CONTROLLERS', badge: 'PLAYER TWO' },
  { name: '3D PRINTING', badge: 'LAYER BUILDER' },
  { name: 'CODE MISSIONS', badge: 'CODER' },
  { name: "INVENTOR'S NOTEBOOK", badge: 'INVENTOR' },
] as const;

export const RACES = [
  { key: 'hex', name: 'HEX DUEL' },
  { key: 'bin', name: 'BINARY BLITZ' },
  { key: 'combo', name: 'COMBO CLASH' },
] as const;
export type RaceKey = (typeof RACES)[number]['key'];

export const RANKS = [
  { xp: 0, name: 'PIXEL ROOKIE' },
  { xp: 250, name: 'BIT BUILDER' },
  { xp: 500, name: 'CIRCUIT SCOUT' },
  { xp: 800, name: 'WIRE WIZARD' },
  { xp: 1100, name: 'CODE CAPTAIN' },
  { xp: 1400, name: 'HEX HERO' },
  { xp: 1700, name: 'MASTER INVENTOR' },
] as const;

export const XP_MAX = MISSIONS.length * (QUIZ_XP + PUZZLE_XP) + RACES.length * RACE_XP; // 2,025

export interface MissionScore { quiz: number; puzzle: boolean }
export interface XpState {
  missions: Record<string, MissionScore>;
  races: Partial<Record<RaceKey, boolean>>;
}

export const EMPTY_XP: XpState = { missions: {}, races: {} };

/** Accepts anything (client input, old rows) and returns a clean XpState. */
export function sanitizeXp(value: unknown): XpState {
  const out: XpState = { missions: {}, races: {} };
  if (!value || typeof value !== 'object' || Array.isArray(value)) return out;
  const raw = value as Record<string, unknown>;
  const missions = raw.missions && typeof raw.missions === 'object' && !Array.isArray(raw.missions)
    ? raw.missions as Record<string, unknown> : {};
  for (let index = 0; index < MISSIONS.length; index++) {
    const entry = missions[String(index)];
    if (!entry || typeof entry !== 'object') continue;
    const { quiz, puzzle } = entry as Record<string, unknown>;
    const score = typeof quiz === 'number' && Number.isFinite(quiz) ? Math.round(Math.min(QUIZ_XP, Math.max(0, quiz))) : 0;
    const solved = puzzle === true;
    if (score > 0 || solved) out.missions[String(index)] = { quiz: score, puzzle: solved };
  }
  const races = raw.races && typeof raw.races === 'object' && !Array.isArray(raw.races)
    ? raw.races as Record<string, unknown> : {};
  for (const race of RACES) if (races[race.key] === true) out.races[race.key] = true;
  return out;
}

export function totalXp(state: XpState): number {
  let total = 0;
  for (const score of Object.values(state.missions)) total += score.quiz + (score.puzzle ? PUZZLE_XP : 0);
  for (const race of RACES) if (state.races[race.key]) total += RACE_XP;
  return Math.min(XP_MAX, total);
}

export function rankFor(xp: number) {
  let index = 0;
  for (let i = 0; i < RANKS.length; i++) if (xp >= RANKS[i].xp) index = i;
  const next = RANKS[index + 1] ?? null;
  const from = RANKS[index].xp;
  const progress = next ? (xp - from) / (next.xp - from) : 1;
  return { index, rank: RANKS[index], next, toNext: next ? next.xp - xp : 0, progress: Math.max(0, Math.min(1, progress)) };
}

/** Missions with a quiz score or a solved puzzle count as started; 100 + puzzle = complete. */
export function missionsDone(state: XpState): number {
  return Object.values(state.missions).filter((m) => m.quiz > 0 && m.puzzle).length;
}
