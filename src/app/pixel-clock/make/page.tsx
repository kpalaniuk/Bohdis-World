'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Play, RotateCcw, Save } from 'lucide-react';
import { PageTitle } from '@/components/pixelClock/PixelClockNav';
import { PixelOSPlayer, type PixelOSPlayerHandle } from '@/components/pixelClock/PixelOSPlayer';
import { SaveNote } from '@/components/pixelClock/SaveNote';
import { usePixelProgress } from '@/lib/pixelClock/useProgress';

const MAX = 30_000;

async function fetchTemplate(): Promise<string> {
  const manifest = await (await fetch('/pixelos/manifest.json')).json();
  return (await fetch(`/pixelos/firmware/apps/_my_app.py?v=${manifest.version}`)).text();
}

export default function MakeYourOwnAppPage() {
  const { progress, loaded, update, saveState, signedIn } = usePixelProgress();
  const player = useRef<PixelOSPlayerHandle>(null);
  const [edited, setCode] = useState<string | null>(null);
  const [template, setTemplate] = useState<string>('');
  const [log, setLog] = useState<string[]>([]);
  const [ready, setReady] = useState(false);
  const [dirty, setDirty] = useState(false);
  const editor = useRef<HTMLTextAreaElement>(null);
  const gutter = useRef<HTMLDivElement>(null);

  useEffect(() => { fetchTemplate().then(setTemplate).catch(() => setTemplate('')); }, []);
  // Until he types: his saved app, else the example from the clock (apps/_my_app.py).
  const code = edited ?? (loaded ? (progress.myAppCode ?? (template || null)) : null);

  const onLog = useCallback((line: string) => {
    if (/^app: /.test(line) || /^I2C found|^time synced/.test(line)) return;
    setLog((lines) => [...lines.slice(-60), line]);
  }, []);

  const save = () => {
    if (code === null) return;
    update({ myAppCode: code });
    setDirty(false);
  };

  const run = () => {
    if (code === null) return;
    setLog([]);
    save();
    const ok = player.current?.runApp(code);
    if (!ok) setLog(['PixelOS is still loading. Try RUN again in a moment.']);
    else setLog(['Running your app! START = pause. SELECT twice = back to the menu.']);
  };

  const reset = () => {
    if (!template) return;
    if (!window.confirm('Start over from the example app? Your changes will be replaced.')) return;
    setCode(template);
    setDirty(true);
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const el = event.currentTarget;
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') { event.preventDefault(); run(); return; }
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') { event.preventDefault(); save(); return; }
    if (event.key !== 'Tab') return;
    event.preventDefault();
    const { selectionStart: start, selectionEnd: end, value } = el;
    const lineStart = value.lastIndexOf('\n', start - 1) + 1;
    if (event.shiftKey) {
      const remove = value.slice(lineStart, lineStart + 4).match(/^ {1,4}/)?.[0].length ?? 0;
      const next = value.slice(0, lineStart) + value.slice(lineStart + remove);
      setCode(next);
      requestAnimationFrame(() => el.setSelectionRange(Math.max(lineStart, start - remove), Math.max(lineStart, end - remove)));
    } else {
      const next = value.slice(0, start) + '    ' + value.slice(end);
      setCode(next);
      requestAnimationFrame(() => el.setSelectionRange(start + 4, start + 4));
    }
    setDirty(true);
  };

  const lines = (code ?? '').split('\n').length;

  return (
    <>
      <PageTitle title="MAKE YOUR OWN APP" sub="This is apps/_my_app.py from the clock. Change it, press RUN, and play it on the screen." />
      <SaveNote state={saveState} signedIn={signedIn} />
      <div className="grid lg:grid-cols-2 gap-6 items-start">
        <div>
          <div className="flex flex-wrap gap-2 mb-2">
            <button type="button" onClick={run} disabled={!ready || code === null}
              className="flex items-center gap-2 px-4 py-3 bg-foamy-green text-pixel-black border-4 border-pixel-black font-pixel text-xs disabled:opacity-50" style={{ boxShadow: '3px 3px 0 #000' }}>
              <Play size={16} /> RUN
            </button>
            <button type="button" onClick={save} disabled={code === null}
              className="flex items-center gap-2 px-4 py-3 bg-ocean-blue text-white border-4 border-pixel-black font-pixel text-xs disabled:opacity-50" style={{ boxShadow: '3px 3px 0 #000' }}>
              <Save size={16} /> SAVE{dirty ? '*' : ''}
            </button>
            <button type="button" onClick={reset} disabled={!template}
              className="flex items-center gap-2 px-4 py-3 bg-[#333] text-white border-4 border-pixel-black font-pixel text-xs disabled:opacity-50" style={{ boxShadow: '3px 3px 0 #000' }}>
              <RotateCcw size={16} /> START OVER
            </button>
          </div>
          <div className="flex border-4 border-pixel-shadow bg-[#0d1117] h-[560px]">
            <div ref={gutter} aria-hidden className="select-none overflow-hidden py-3 px-2 text-right font-mono text-xs leading-5 text-gray-600 bg-[#0a0d12] min-w-[3rem]">
              {Array.from({ length: lines }, (_, i) => <div key={i}>{i + 1}</div>)}
            </div>
            <label htmlFor="my-app-code" className="sr-only">Your app&apos;s Python code</label>
            <textarea
              id="my-app-code"
              ref={editor}
              value={code ?? 'Loading the example app...'}
              readOnly={code === null}
              onChange={(event) => { setCode(event.target.value.slice(0, MAX)); setDirty(true); }}
              onKeyDown={onKeyDown}
              onScroll={(event) => { if (gutter.current) gutter.current.scrollTop = event.currentTarget.scrollTop; }}
              spellCheck={false}
              autoCapitalize="none"
              autoCorrect="off"
              autoComplete="off"
              wrap="off"
              className="flex-1 resize-none bg-transparent text-[#e6edf3] font-mono text-xs leading-5 p-3 outline-none overflow-auto"
              data-testid="my-app-editor"
            />
          </div>
          <p className="font-lcd text-gray-300 text-sm mt-2 inline-block bg-pixel-black px-2">Tab = 4 spaces (Python cares about spaces!). Ctrl/⌘ + Enter = RUN. Ctrl/⌘ + S = SAVE.</p>
          <div className="mt-3 p-3 bg-black border-4 border-pixel-shadow font-mono text-xs text-gray-200 h-40 overflow-auto whitespace-pre-wrap" aria-live="polite" data-testid="my-app-log">
            <div className="font-pixel text-[9px] text-foamy-green mb-1">MESSAGES</div>
            {log.length === 0 ? <span className="text-gray-500">Errors and print() messages show up here.</span> : log.join('\n')}
          </div>
        </div>
        <div>
          <PixelOSPlayer ref={player} onLog={onLog} onReady={() => setReady(true)} showAppButtons />
        </div>
      </div>
      <div className="mt-6 p-4 bg-pixel-black border-4 border-pixel-shadow font-lcd text-lg text-gray-200">
        <h2 className="font-pixel text-[10px] text-foamy-green mb-2">PUT IT ON THE REAL CLOCK</h2>
        When it works here, save the same code on the clock&apos;s CIRCUITPY drive as <code className="text-white">apps/my_app.py</code>{" "}
        (no <code>_</code> at the front). The clock restarts and your app is in the menu.
      </div>
    </>
  );
}
