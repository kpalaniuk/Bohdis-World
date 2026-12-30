'use client';

import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import Link from 'next/link';
import { Volume2, VolumeX } from 'lucide-react';
import { BUTTON_RULES, KEY_HELP, isTypingTarget, keyTarget } from '@/lib/pixelClock/keys';
import { LedPainter, SIZE, frameColors } from '@/lib/pixelClock/leds';
import type { ArcadeButton, HeldButtons, PadButton, PixelOSRuntime } from '@/lib/pixelClock/runtime';

const CELL = 10;
const FRAME_MS = 1000 / 30;
const APP_LABELS: Record<string, string> = {
  clock: 'CLOCK', math_climb: 'MATH CLIMB', math_race: 'MATH RACE', snake: 'SNAKE', penalty: 'PENALTY', paint: 'PAINT', synth: 'SYNTH', settings: 'SETTINGS',
};
// Standard-mapping USB/Bluetooth gamepads, by button position (bottom, right, left, top = B, A, Y, X).
const GAMEPAD_MAP: Record<number, PadButton> = { 0: 'B', 1: 'A', 2: 'Y', 3: 'X', 4: 'L', 5: 'R', 8: 'SELECT', 9: 'START', 12: 'UP', 13: 'DOWN', 14: 'LEFT', 15: 'RIGHT' };

export interface PixelOSPlayerHandle {
  /** Saves the code as apps/<name>.py ("my_ball") and opens it. */
  runApp: (source: string, name?: string) => boolean;
  template: () => string | null;
  ready: () => boolean;
}

interface PixelOSPlayerProps {
  onLog?: (line: string) => void;
  onReady?: () => void;
  showAppButtons?: boolean;
  defaultPlayers?: 1 | 2;
  /** Opens this app as soon as PixelOS has started ("PLAY IT HERE" in the guide). */
  startApp?: string;
}

type Pressed = { p1: Set<PadButton>; p2: Set<PadButton>; arcade: Set<ArcadeButton> };
const empty = (): Pressed => ({ p1: new Set(), p2: new Set(), arcade: new Set() });

export const PixelOSPlayer = forwardRef<PixelOSPlayerHandle, PixelOSPlayerProps>(function PixelOSPlayer(
  { onLog, onReady, showAppButtons = true, defaultPlayers = 1, startApp }, ref,
) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const runtimeRef = useRef<PixelOSRuntime | null>(null);
  const keys = useRef<Pressed>(empty());
  const touch = useRef<Pressed>(empty());
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [message, setMessage] = useState('Getting ready...');
  const [players, setPlayers] = useState<1 | 2>(defaultPlayers);
  const playersRef = useRef(players);
  const [muted, setMuted] = useState(false);
  const [app, setApp] = useState('clock');
  const [apps, setApps] = useState<Array<[string, string]>>([]);
  const [leds, setLeds] = useState<[number, number]>([0, 0]);
  const onLogRef = useRef(onLog);
  const onReadyRef = useRef(onReady);
  const startAppRef = useRef(startApp);

  useEffect(() => { playersRef.current = players; }, [players]);
  useEffect(() => { onLogRef.current = onLog; onReadyRef.current = onReady; }, [onLog, onReady]);

  useImperativeHandle(ref, () => ({
    runApp: (source: string, name = 'my_app') => {
      const runtime = runtimeRef.current;
      if (!runtime) return false;
      runtime.installApp(name, source);
      setApps(runtime.apps());
      try {
        runtime.launch(name);
      } catch (error) {
        onLogRef.current?.(String(error));
        return false;
      }
      return true;
    },
    template: () => runtimeRef.current?.readFile('apps/_my_app.py') ?? null,
    ready: () => runtimeRef.current !== null,
  }), []);

  // Boot PixelOS once, then run ~30 frames a second.
  useEffect(() => {
    let cancelled = false;
    let raf = 0;
    let unsubscribe: (() => void) | undefined;
    const hook = { ready: false, frames: 0, app: '' } as NonNullable<Window['__pixelos']>;
    window.__pixelos = hook;
    (async () => {
      try {
        const { PixelOSRuntime } = await import('@/lib/pixelClock/runtime');
        const runtime = await PixelOSRuntime.start((text) => !cancelled && setMessage(text));
        if (cancelled) return;
        runtimeRef.current = runtime;
        unsubscribe = runtime.onLog((line) => onLogRef.current?.(line));
        runtime.beeper.muted = false;
        setApps(runtime.apps());
        const first = startAppRef.current;
        if (first && (first === 'menu' || runtime.apps().some(([name]) => name === first))) runtime.launch(first);
        setStatus('ready');
        onReadyRef.current?.();
        const ctx = canvasRef.current!.getContext('2d')!;
        const painter = new LedPainter(ctx, CELL);
        let last = 0;
        let shownApp = '';
        let shownLeds = '';
        const loop = (time: number) => {
          raf = requestAnimationFrame(loop);
          if (time - last < FRAME_MS - 2) return;
          last = time;
          const held: HeldButtons = {
            p1: new Set([...keys.current.p1, ...touch.current.p1]),
            p2: new Set([...keys.current.p2, ...touch.current.p2]),
            arcade: new Set([...keys.current.arcade, ...touch.current.arcade]),
            pad2: playersRef.current === 2,
          };
          for (const pad of navigator.getGamepads?.() ?? []) {
            if (!pad || pad.index > 1) continue;
            const target = pad.index === 0 || playersRef.current === 1 ? held.p1 : held.p2;
            pad.buttons.forEach((button, index) => { if (button.pressed && GAMEPAD_MAP[index]) target.add(GAMEPAD_MAP[index]); });
          }
          const frame = runtime.tick(held);
          painter.draw(frameColors(frame.pixels, frame.palette));
          hook.frames += 1;
          hook.app = frame.app;
          if (frame.app !== shownApp) {
            shownApp = frame.app;
            setApp(frame.app);
            if (frame.app === 'math_race') setPlayers(2);      // a race needs two controllers
          }
          const ledKey = frame.leds.join(',');
          if (ledKey !== shownLeds) { shownLeds = ledKey; setLeds(frame.leds); }
        };
        raf = requestAnimationFrame(loop);
        hook.ready = true;
      } catch (error) {
        if (cancelled) return;
        const text = error instanceof Error ? error.message : String(error);
        hook.error = text;
        setStatus('error');
        setMessage(text);
      }
    })();
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      unsubscribe?.();
      runtimeRef.current?.beeper.stop();
      runtimeRef.current = null;
    };
  }, []);

  // Keyboard: P1 on the left (WASD + TFGH), P2 on the right (arrows + IJKL).
  useEffect(() => {
    const set = (event: KeyboardEvent, down: boolean) => {
      if (isTypingTarget(event.target) || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = keyTarget(event.code, playersRef.current);
      if (!target) return;
      event.preventDefault();
      runtimeRef.current?.beeper.unlock();
      const bucket = 'arcade' in target ? keys.current.arcade : (target.pad === 1 ? keys.current.p1 : keys.current.p2);
      const button = 'arcade' in target ? target.arcade : target.button;
      if (down) (bucket as Set<string>).add(button); else (bucket as Set<string>).delete(button);
    };
    const down = (event: KeyboardEvent) => set(event, true);
    const up = (event: KeyboardEvent) => set(event, false);
    const clear = () => { keys.current = empty(); };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', clear);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', clear);
    };
  }, []);

  const press = useCallback((pad: 'p1' | 'p2' | 'arcade', button: string, down: boolean) => {
    runtimeRef.current?.beeper.unlock();
    const bucket = touch.current[pad] as Set<string>;
    if (down) bucket.add(button); else bucket.delete(button);
  }, []);

  const launch = (name: string) => {
    runtimeRef.current?.beeper.unlock();
    runtimeRef.current?.launch(name);
  };

  const toggleMute = () => {
    const runtime = runtimeRef.current;
    const next = !muted;
    setMuted(next);
    if (runtime) {
      runtime.beeper.muted = next;
      if (next) runtime.beeper.stop(); else runtime.beeper.unlock();
    }
  };

  return (
    <div className="w-full" data-no-jump>
      {showAppButtons && status === 'ready' && (
        <div className="flex flex-wrap gap-2 justify-center mb-3">
          <AppChip label="MENU" active={app === 'menu'} onClick={() => launch('menu')} />
          {apps.map(([name, label]) => (
            <AppChip key={name} label={APP_LABELS[name] ?? label} active={app === name} onClick={() => launch(name)} />
          ))}
        </div>
      )}

      <div className="relative mx-auto w-full max-w-[512px]">
        <div className="p-3 bg-[#111] border-4 border-pixel-shadow" style={{ boxShadow: '6px 6px 0 #000' }}>
          <canvas
            ref={canvasRef}
            width={SIZE * CELL}
            height={SIZE * CELL}
            data-testid="pixelos-screen"
            aria-label={`PixelOS screen, showing ${APP_LABELS[app] ?? app}`}
            role="img"
            className="block w-full h-auto bg-black"
            style={{ imageRendering: 'pixelated', touchAction: 'none' }}
            onPointerDown={() => runtimeRef.current?.beeper.unlock()}
          />
        </div>
        {status !== 'ready' && (
          <div className="absolute inset-3 flex flex-col items-center justify-center bg-black/85 text-center p-6" role="status">
            <div className={`font-pixel text-sm ${status === 'error' ? 'text-red-400' : 'text-foamy-green animate-pulse'}`}>
              {status === 'error' ? 'UH OH' : 'LOADING PIXELOS'}
            </div>
            <p className="font-lcd text-white text-lg mt-3">{message}</p>
            {status === 'loading' && <p className="font-lcd text-gray-400 text-sm mt-2">The first time takes a little while: it downloads a whole Python.</p>}
            {status === 'error' && <button type="button" className="mt-4 font-pixel text-xs text-pixel-black bg-foamy-green px-3 py-2" onClick={() => window.location.reload()}>TRY AGAIN</button>}
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-center gap-3 mt-4">
        <div className="flex border-4 border-pixel-shadow" role="group" aria-label="Players">
          {[1, 2].map((n) => (
            <button key={n} type="button" aria-pressed={players === n} onClick={() => setPlayers(n as 1 | 2)}
              className={`px-3 py-2 font-pixel text-[10px] ${players === n ? 'bg-foamy-green text-pixel-black' : 'bg-pixel-black text-gray-300'}`}>
              {n} PLAYER{n === 2 ? 'S' : ''}
            </button>
          ))}
        </div>
        <button type="button" onClick={toggleMute} aria-pressed={muted}
          className="flex items-center gap-2 px-3 py-2 border-4 border-pixel-shadow font-pixel text-[10px] text-gray-200 bg-pixel-black">
          {muted ? <VolumeX size={14} /> : <Volume2 size={14} />} {muted ? 'SOUND OFF' : 'SOUND ON'}
        </button>
      </div>

      <div className={`mt-4 grid gap-4 ${players === 2 ? 'md:grid-cols-2' : ''} justify-items-center`}>
        <Gamepad label={players === 2 ? 'PLAYER 1 · BLUE' : 'CONTROLLER'} color="#0060FF" onPress={(b, d) => press('p1', b, d)} />
        {players === 2 && <Gamepad label="PLAYER 2 · YELLOW" color="#FFC000" onPress={(b, d) => press('p2', b, d)} />}
      </div>
      <div className="flex justify-center gap-6 mt-4">
        {(['B1', 'B2'] as const).map((b, i) => (
          <HoldButton key={b} label={i === 0 ? 'BIG 1' : 'BIG 2'} onPress={(d) => press('arcade', b, d)}
            className="w-20 h-20 rounded-full border-4 border-pixel-black font-pixel text-[10px] text-pixel-black"
            style={{ background: '#22c55e', boxShadow: leds[i] > 1000 ? `0 0 ${8 + 24 * leds[i] / 65535}px #6dff8d` : '3px 3px 0 #000' }} />
        ))}
      </div>

      <p className="mt-4 text-center font-lcd text-lg text-gray-200">
        <span className="inline-block bg-pixel-black px-3 py-1">
          {BUTTON_RULES.map(({ button, does }, i) => <span key={button}>{i > 0 && ' · '}<b className="text-foamy-green">{button}</b> {does}</span>)}
          {' · '}<Link href="/pixel-clock/guide" className="underline text-foamy-green">All the buttons: THE GUIDE</Link>
        </span>
      </p>

      <details className="mt-3 max-w-xl mx-auto bg-pixel-black/70 border-2 border-pixel-shadow p-3">
        <summary className="font-pixel text-[10px] text-foamy-green cursor-pointer">KEYBOARD KEYS</summary>
        <table className="mt-2 w-full font-lcd text-sm text-gray-200">
          <tbody>
            {KEY_HELP.map((row) => (
              <tr key={row.who} className="border-t border-pixel-shadow"><td className="pr-3 py-1 text-gray-400 whitespace-nowrap">{row.who}</td><td>{row.keys}</td></tr>
            ))}
          </tbody>
        </table>
        <p className="font-lcd text-gray-400 text-sm mt-2">
          1 PLAYER: the arrow keys, Enter and I J K L also work for player 1. To leave a game: SELECT twice, hold START + SELECT for
          1 second, hold M for 2 seconds, or tap MENU. A USB game controller works too. Tilting only works on the real clock.
        </p>
      </details>
    </div>
  );
});

function AppChip({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={active}
      className={`px-2 py-1 border-2 font-pixel text-[9px] ${active ? 'bg-ocean-blue border-ocean-blue text-white' : 'bg-pixel-black border-pixel-shadow text-gray-300 hover:border-foamy-green'}`}>
      {label}
    </button>
  );
}

function HoldButton({ label, name, onPress, className, style }: {
  label: string; name?: string; onPress: (down: boolean) => void; className?: string; style?: React.CSSProperties;
}) {
  const [down, setDown] = useState(false);
  const change = (value: boolean) => { setDown(value); onPress(value); };
  return (
    <button
      type="button"
      aria-label={name ?? label}
      className={`${className ?? ''} select-none ${down ? 'translate-y-[2px] brightness-125' : ''}`}
      style={{ touchAction: 'none', ...style }}
      onPointerDown={(event) => {
        event.preventDefault();
        change(true);
        try { event.currentTarget.setPointerCapture?.(event.pointerId); } catch { /* the finger is already gone */ }
      }}
      onPointerUp={() => change(false)}
      onPointerCancel={() => change(false)}
      onLostPointerCapture={() => down && change(false)}
      onContextMenu={(event) => event.preventDefault()}
    >
      {label}
    </button>
  );
}

const FACE: Array<{ b: PadButton; color: string; pos: string }> = [
  { b: 'X', color: '#2080FF', pos: 'col-start-2 row-start-1' },
  { b: 'Y', color: '#00D040', pos: 'col-start-1 row-start-2' },
  { b: 'A', color: '#FF2020', pos: 'col-start-3 row-start-2' },
  { b: 'B', color: '#FFD000', pos: 'col-start-2 row-start-3' },
];
const DPAD: Array<{ b: PadButton; label: string; pos: string }> = [
  { b: 'UP', label: '▲', pos: 'col-start-2 row-start-1' },
  { b: 'LEFT', label: '◀', pos: 'col-start-1 row-start-2' },
  { b: 'RIGHT', label: '▶', pos: 'col-start-3 row-start-2' },
  { b: 'DOWN', label: '▼', pos: 'col-start-2 row-start-3' },
];

function Gamepad({ label, color, onPress }: { label: string; color: string; onPress: (button: PadButton, down: boolean) => void }) {
  return (
    <div className="w-full max-w-[420px] p-3 bg-[#d8d8e0] border-4 border-pixel-black" style={{ boxShadow: `4px 4px 0 ${color}` }}>
      <div className="flex justify-between mb-2">
        <HoldButton label="L" onPress={(d) => onPress('L', d)} className="w-14 h-7 bg-[#9a9aa8] border-2 border-pixel-black font-pixel text-[9px]" />
        <span className="font-pixel text-[9px] text-pixel-black self-center">{label}</span>
        <HoldButton label="R" onPress={(d) => onPress('R', d)} className="w-14 h-7 bg-[#9a9aa8] border-2 border-pixel-black font-pixel text-[9px]" />
      </div>
      <div className="flex items-center justify-between gap-2">
        <div className="grid grid-cols-3 grid-rows-3 gap-1 w-32 h-32">
          {DPAD.map(({ b, label: text, pos }) => (
            <HoldButton key={b} label={text} name={b} onPress={(d) => onPress(b, d)} className={`${pos} bg-[#333] text-white text-lg border-2 border-pixel-black`} />
          ))}
        </div>
        <div className="flex flex-col gap-2 items-center">
          <HoldButton label="SELECT" onPress={(d) => onPress('SELECT', d)} className="px-2 py-1 bg-[#666] text-white font-pixel text-[8px] rounded" />
          <HoldButton label="START" onPress={(d) => onPress('START', d)} className="px-2 py-1 bg-[#666] text-white font-pixel text-[8px] rounded" />
        </div>
        <div className="grid grid-cols-3 grid-rows-3 gap-1 w-32 h-32">
          {FACE.map(({ b, color: c, pos }) => (
            <HoldButton key={b} label={b} onPress={(d) => onPress(b, d)}
              className={`${pos} rounded-full border-2 border-pixel-black font-pixel text-xs text-pixel-black`} style={{ background: c }} />
          ))}
        </div>
      </div>
    </div>
  );
}
