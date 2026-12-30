'use client';

import { useState } from 'react';
import { validTitle } from '@/lib/pixelClock/clock';
import { Btn, Note, Panel } from './bits';
import { LedIcon } from './GuideParts';

/** Starters live in public/pixelos/starters. try_starters.py plays them all. */
const STARTERS = [
  { file: 'bouncing_ball', title: 'BOUNCING BALL', does: 'A ball that bounces. The easiest one.', color: 0xff004d },
  { file: 'catch_apple', title: 'CATCH THE APPLE', does: 'A real game with a score and 3 lives.', color: 0xff004d },
  { file: 'button_counter', title: 'BUTTON COUNTER', does: 'How fast can you press A?', color: 0x0060ff },
  { file: 'math_flower', title: 'MATH FLOWER', does: 'One line of math draws a flower.', color: 0xff77a8 },
] as const;
const NAMES: Record<string, string> = { bouncing_ball: 'MY BALL', catch_apple: 'APPLE GAME', button_counter: 'FAST FINGERS', math_flower: 'MY FLOWER', example: 'MY STAR' };

/** The picture from the app's own ICON = [...] */
const iconOf = (code: string) => (code.match(/ICON = \[[\s\S]*?\]/)?.[0].match(/"[0-9A-Fa-f.]{16}"/g) ?? []).map((row) => row.slice(1, -1));

export function NewApp({ example, onCreate, onClose }: { example: string; onCreate: (title: string, code: string) => Promise<boolean>; onClose: () => void }) {
  const [picked, setPicked] = useState<string>('bouncing_ball');
  const [title, setTitle] = useState<string | null>(null);
  const [icons, setIcons] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const name = title ?? NAMES[picked];

  const load = async (file: string) => {
    if (file === 'example') return example;
    if (icons[file]) return icons[file];
    const response = await fetch(`/pixelos/starters/${file}.py`);
    if (!response.ok) throw new Error(String(response.status));
    const code = await response.text();
    setIcons((now) => ({ ...now, [file]: code }));
    return code;
  };
  const create = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!validTitle(name.trim())) { setError('Pick a name with 1 to 16 letters or numbers.'); return; }
    setBusy(true);
    setError(null);
    try {
      await onCreate(name.trim(), await load(picked));
    } catch {
      setError("Couldn't get the starter. Check the Wi-Fi.");
    }
    setBusy(false);
  };
  const tiles = [...STARTERS, { file: 'example', title: 'MOVING STAR', does: 'The example that came with the clock.', color: 0xffec27 }];
  return (
    <Panel title="A NEW APP" className="mb-6">
      <form onSubmit={(event) => void create(event)}>
        <p className="font-lcd text-xl text-gray-200 mb-2">Pick one to start with. They all work, and you can change everything.</p>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 mb-4" role="radiogroup" aria-label="Start with">
          {tiles.map((s) => {
            const source = s.file === 'example' ? example : icons[s.file];
            return (
              <button key={s.file} type="button" role="radio" aria-checked={picked === s.file} onClick={() => setPicked(s.file)}
                className={`flex items-center gap-3 text-left p-3 border-4 min-h-24 bg-[#1c1c1c] ${picked === s.file ? 'border-foamy-green' : 'border-pixel-shadow'}`}>
                <span className="w-16 shrink-0" ref={source ? undefined : (el) => { if (el) void load(s.file).catch(() => {}); }}>
                  {source && <LedIcon rows={iconOf(source)} label="" />}
                </span>
                <span><span className="block font-pixel text-[10px] text-white leading-relaxed">{s.title}</span><span className="block font-lcd text-lg text-gray-300 leading-tight mt-1">{s.does}</span></span>
              </button>
            );
          })}
        </div>
        <label className="block font-pixel text-[10px] text-gray-200" htmlFor="app-name">WHAT IS IT CALLED?</label>
        <div className="flex flex-wrap gap-3 mt-2">
          <input id="app-name" value={name} maxLength={16} autoComplete="off" spellCheck={false} autoCapitalize="characters"
            onChange={(event) => setTitle(event.target.value.toUpperCase().replace(/[^A-Z0-9 !-]/g, ''))}
            className="h-12 flex-1 min-w-48 px-3 bg-black border-4 border-pixel-shadow text-white font-lcd text-2xl" />
          <Btn type="submit" tone="green" disabled={busy || !name.trim()}>{busy ? 'WAIT...' : 'MAKE IT'}</Btn>
          <Btn onClick={onClose}>CANCEL</Btn>
        </div>
        {error && <Note tone="bad" className="mt-3">{error}</Note>}
      </form>
    </Panel>
  );
}
