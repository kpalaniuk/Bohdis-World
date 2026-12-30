import type { ArcadeButton, PadButton } from './runtime';

export type KeyTarget = { pad: 1 | 2; button: PadButton } | { arcade: ArcadeButton };

/** Player 1 sits on the left of the keyboard, player 2 on the right. Answer buttons form a diamond
 *  in the same spots as the controller (X top, Y left, A right, B bottom). */
export const P1_KEYS: Record<string, PadButton> = {
  KeyW: 'UP', KeyS: 'DOWN', KeyA: 'LEFT', KeyD: 'RIGHT',
  KeyT: 'X', KeyF: 'Y', KeyH: 'A', KeyG: 'B',
  KeyQ: 'L', KeyE: 'R', Digit1: 'SELECT', Digit2: 'START',
};
export const P2_KEYS: Record<string, PadButton> = {
  ArrowUp: 'UP', ArrowDown: 'DOWN', ArrowLeft: 'LEFT', ArrowRight: 'RIGHT',
  KeyI: 'X', KeyJ: 'Y', KeyL: 'A', KeyK: 'B',
  KeyU: 'L', KeyO: 'R', Enter: 'START', ShiftRight: 'SELECT',
};
export const ARCADE_KEYS: Record<string, ArcadeButton> = { Space: 'B1', KeyM: 'B2' };

/** In 1-player mode every key drives controller 1, so arrows + Enter work for Snake or Math Climb. */
export function keyTarget(code: string, players: 1 | 2): KeyTarget | null {
  if (code in ARCADE_KEYS) return { arcade: ARCADE_KEYS[code] };
  if (code in P1_KEYS) return { pad: 1, button: P1_KEYS[code] };
  if (code in P2_KEYS) return { pad: players === 2 ? 2 : 1, button: P2_KEYS[code] };
  return null;
}

/** Keys typed into the code editor or a form must never move the game. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!target || typeof (target as Element).closest !== 'function') return false;
  return Boolean((target as Element).closest('input, textarea, select, [contenteditable="true"]'));
}

export const KEY_HELP: Array<{ who: string; keys: string }> = [
  { who: 'P1 move', keys: 'W A S D' },
  { who: 'P1 buttons', keys: 'G = B (OK) · F = Y (back) · H = A (go) · T = X (help)' },
  { who: 'P1 extra', keys: 'Q = L · E = R · 1 = SELECT · 2 = START' },
  { who: 'P2 move', keys: 'Arrow keys' },
  { who: 'P2 buttons', keys: 'K = B (OK) · J = Y (back) · L = A (go) · I = X (help)' },
  { who: 'P2 extra', keys: 'U = L · O = R · Enter = START · Right Shift = SELECT' },
  { who: 'Big buttons', keys: 'Space = button 1 · M = button 2. Tap, double tap or hold.' },
];

/** What the buttons mean, the same in every app (the whole story: /pixel-clock/guide). */
export const BUTTON_RULES: Array<{ button: string; does: string }> = [
  { button: 'B', does: 'OK' },
  { button: 'Y', does: 'back' },
  { button: 'A', does: 'go / change' },
  { button: 'X', does: 'help' },
  { button: 'START', does: 'pause' },
  { button: 'SELECT', does: 'out' },
];
