'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Play, Plus, Save } from 'lucide-react';
import { Btn, Note, Panel } from '@/components/pixelClock/bits';
import { CodeEditor, type CodeEditorHandle } from '@/components/pixelClock/CodeEditor';
import { NewApp } from '@/components/pixelClock/NewApp';
import { PageTitle } from '@/components/pixelClock/PixelClockNav';
import { PixelOSPlayer, type PixelOSPlayerHandle } from '@/components/pixelClock/PixelOSPlayer';
import { ToTheClock } from '@/components/pixelClock/ToTheClock';
import { useApps, type AppVersion, type MyApp } from '@/lib/pixelClock/useApps';
import { useClock } from '@/lib/pixelClock/useClock';

const SAVE_AFTER_MS = 1500;
const HEADER = `# YOUR OWN APP
# Move the star with the d-pad. Catch the sparkle! A = another color.
# Lines with # are notes for people. Python skips them.
# TRY THIS: change something small, press RUN, and see what happens.

`;

async function fetchExample(): Promise<string> {
  const manifest = await (await fetch('/pixelos/manifest.json')).json();
  const code = await (await fetch(`/pixelos/firmware/apps/_my_app.py?v=${manifest.version}`)).text();
  // Its first comment is about copying files to the clock. Here a button does that.
  return code.replace(/^(?:#.*\n|\s*\n)+/, HEADER);
}

export default function MakeYourOwnAppPage() {
  const [example, setExample] = useState<string | null>(null);
  const apps = useApps(example);
  const { app, names, signedIn, save: saveApp } = apps;
  const clock = useClock(signedIn);
  const player = useRef<PixelOSPlayerHandle>(null);
  const editor = useRef<CodeEditorHandle>(null);
  const [ready, setReady] = useState(false);
  const [log, setLog] = useState<string[]>([]);
  const [choosing, setChoosing] = useState(false);
  // What is in the box when it isn't saved yet. It belongs to one app.
  const [draft, setDraft] = useState<{ slug: string; code: string } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const unsaved = useRef<{ app: MyApp; code: string } | null>(null);

  useEffect(() => { fetchExample().then(setExample).catch(() => setExample('')); }, []);
  const code = app ? (draft?.slug === app.slug ? draft.code : app.code) : null;
  const dirty = Boolean(app && code !== app.code);

  const save = useCallback(async (keep: boolean): Promise<MyApp | null> => {
    clearTimeout(timer.current);
    if (!app || code === null) return null;
    unsaved.current = null;
    if (!code.trim()) return null;
    return saveApp(app.slug, app.title, code, keep);
  }, [app, code, saveApp]);

  const change = (next: string) => {
    if (!app) return;
    setDraft({ slug: app.slug, code: next });
    unsaved.current = { app, code: next };
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      unsaved.current = null;
      if (next.trim()) void saveApp(app.slug, app.title, next, false);
    }, SAVE_AFTER_MS);
  };
  // Leaving the page (or the iPad goes to sleep) with something unsaved: save it now.
  useEffect(() => {
    const flush = () => {
      const last = unsaved.current;
      if (!last || (document.visibilityState !== 'hidden' && document.body.contains(document.getElementById('my-app-code')))) return;
      clearTimeout(timer.current);
      unsaved.current = null;
      if (last.code.trim()) void saveApp(last.app.slug, last.app.title, last.code, false, true);
    };
    document.addEventListener('visibilitychange', flush);
    return () => { document.removeEventListener('visibilitychange', flush); flush(); };
  }, [saveApp]);

  const onLog = useCallback((text: string) => {
    if (/^(app: |I2C found|time synced|controller found)/.test(text)) return;
    setLog((lines) => [...lines.slice(-60), text]);
  }, []);

  const run = async () => {
    if (!app || code === null) return;
    void save(true);
    const ok = player.current?.runApp(code, `my_${app.slug}`);
    setLog([ok ? 'Running your app! START = pause. SELECT twice = back to the menu.' : 'PixelOS is still loading. Try RUN again in a moment.']);
    if (ok && window.innerWidth < 1024) document.getElementById('player')?.scrollIntoView({ behavior: 'smooth' });
  };
  const switchTo = async (slug: string) => {
    if (dirty) await save(false);
    setChoosing(false);
    setLog([]);
    await apps.open(slug);
  };
  const goBack = async (version: AppVersion) => {
    if (!app) return;
    await save(true);          // what he has now stays in the list
    setDraft(null);
    await saveApp(app.slug, app.title, version.code, true);
  };

  // An error from Python says which line of his file it was.
  const crashed = app && log.join('\n').match(new RegExp(`my_${app.slug}\\.py", line (\\d+)`, 'g'))?.at(-1)?.match(/(\d+)$/)?.[1];
  const badLine = crashed ? Number(crashed) : undefined;

  return (
    <div data-no-jump>
      <PageTitle title="MAKE AN APP" sub="Change the code. RUN it here. Then put it on your real clock!" />
      <div className="flex flex-wrap gap-2 mb-5" role="group" aria-label="My apps">
        {(names?.length ? names : app ? [app] : []).map(({ slug, title }) => (
          <Btn key={slug} tone={app?.slug === slug && !choosing ? 'blue' : 'dark'} aria-pressed={app?.slug === slug} className="uppercase" onClick={() => void switchTo(slug)}>{title}</Btn>
        ))}
        <Btn tone="green" aria-expanded={choosing} onClick={() => setChoosing(!choosing)}><Plus size={16} /> NEW APP</Btn>
      </div>
      {apps.error && <Note tone="bad" className="mb-4">{apps.error}</Note>}
      {choosing && example !== null && (
        <NewApp example={example} onClose={() => setChoosing(false)} onCreate={async (title, source) => {
          if (dirty) await save(false);
          const ok = await apps.create(title, source);
          if (ok) { setDraft(null); setChoosing(false); setLog([]); }
          return ok;
        }} />
      )}

      <div className="grid lg:grid-cols-2 gap-6 items-start">
        <div className="space-y-5 min-w-0">
          <div>
            <div className="flex flex-wrap items-center gap-3 mb-3">
              <Btn tone="green" disabled={!ready || code === null} onClick={() => void run()}><Play size={16} /> 1. RUN</Btn>
              <Btn disabled={code === null || !dirty} onClick={() => void save(true)}><Save size={16} /> SAVE</Btn>
              <span className="font-lcd text-lg text-gray-200 bg-pixel-black px-2" role="status">
                {dirty ? 'Saving soon...' : signedIn ? 'Saved ✓' : 'Saved on this device'}
              </span>
            </div>
            <CodeEditor ref={editor} value={code} badLine={badLine} onChange={change} onRun={() => void run()} onSave={() => void save(true)} />
          </div>
          <div className="p-3 bg-black border-4 border-pixel-shadow font-mono text-sm text-gray-200 max-h-56 min-h-24 overflow-auto whitespace-pre-wrap break-words" aria-live="polite" data-testid="my-app-log">
            <div className="font-pixel text-[9px] text-foamy-green mb-2">MESSAGES</div>
            {log.length === 0 ? <span className="text-gray-400">Errors and print() messages show up here.</span> : log.join('\n')}
            {badLine && <div className="mt-2"><Btn tone="orange" onClick={() => editor.current?.goToLine(badLine)}>SHOW ME LINE {badLine}</Btn></div>}
          </div>
        </div>
        <div id="player" className="scroll-mt-20 min-w-0 lg:col-start-2 lg:row-start-1 lg:row-span-2">
          <PixelOSPlayer ref={player} onLog={onLog} onReady={() => setReady(true)} showAppButtons={false} />
        </div>
        <div className="space-y-5 min-w-0">
          {app && <ToTheClock key={app.slug} clock={clock} signedIn={signedIn} app={app} codeHash={dirty ? null : app.codeHash} save={() => save(true)} goToLine={(line) => editor.current?.goToLine(line)} />}
          {app && <Versions app={app} current={code} onBack={(v) => void goBack(v)} onDelete={() => { setDraft(null); clearTimeout(timer.current); unsaved.current = null; void apps.remove(app.slug); }} saved={Boolean(names?.some((n) => n.slug === app.slug))} />}
        </div>
      </div>
    </div>
  );
}

function Versions({ app, current, saved, onBack, onDelete }: { app: MyApp; current: string | null; saved: boolean; onBack: (version: AppVersion) => void; onDelete: () => void }) {
  return (
    <Panel title="OLDER VERSIONS">
      <p className="font-lcd text-lg text-gray-300 mb-3 leading-snug">Broke something? Go back. Every RUN and every CHECK keeps a version.</p>
      <ul className="space-y-2 max-h-72 overflow-y-auto">
        {app.versions.map((v) => (
          <li key={v.n} className="flex items-center justify-between gap-3 bg-[#1c1c1c] p-2">
            <span className="font-lcd text-xl text-white">Version {v.n} <span className="block sm:inline text-gray-400 text-lg">{new Date(v.savedAt).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</span></span>
            {v.code === current ? <span className="font-pixel text-[9px] text-foamy-green px-2">THIS ONE</span> : <Btn onClick={() => onBack(v)}>GO BACK TO THIS</Btn>}
          </li>
        ))}
        {app.versions.length === 0 && <li className="font-lcd text-xl text-gray-400">None yet. Press RUN!</li>}
      </ul>
      {saved && <button type="button" className="mt-4 min-h-11 font-lcd text-lg text-gray-400 underline" onClick={() => { if (window.confirm(`Delete ${app.title} and all its versions here? You can't undo this.`)) onDelete(); }}>Delete this app</button>}
    </Panel>
  );
}
