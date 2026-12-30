'use client';

import { useEffect, useState } from 'react';
import { Lock } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useClock } from '@/lib/pixelClock/useClock';
import { Btn, Note, Panel } from './bits';

export interface Release { version: string; releasedAt: string; files: Array<{ path: string; sha256: string }> }

const when = (iso: string) => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString([], { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' });
};

export function LiveCopy({ release, readable }: { release: Release | null; readable: string[] }) {
  const { isLoaded, isSignedIn } = useAuth();
  const { view } = useClock(isLoaded && isSignedIn);
  const [open, setOpen] = useState<string | null>(null);
  const manifest = view?.manifest;
  const paths = release ? release.files.map((f) => f.path) : readable;
  const wrong = manifest?.files.filter((f) => !f.ok) ?? [];
  const same = Boolean(release && manifest && manifest.release === release.version);
  return (
    <div className="space-y-6">
      <Panel className="!border-[#FFA300]">
        <div className="flex gap-4 items-center">
          <Lock size={48} className="shrink-0 text-[#FFA300]" aria-hidden />
          <p className="font-lcd text-2xl text-white leading-snug">This is locked. Only Dad and Claude can change it, so your clock can&apos;t break.</p>
        </div>
      </Panel>

      <Panel title="THE PROGRAM ON YOUR CLOCK">
        {release ? (
          <dl className="font-lcd text-2xl text-white space-y-3">
            <div><dt className="font-pixel text-[9px] text-gray-400 mb-1">VERSION</dt><dd data-testid="release">{release.version}</dd></div>
            <div><dt className="font-pixel text-[9px] text-gray-400 mb-1">PUT ON THE CLOCK</dt><dd suppressHydrationWarning>{when(release.releasedAt)}</dd></div>
          </dl>
        ) : <Note>Waiting for the first release. These are the newest files. The version and the date show up here after the next update.</Note>}
        <div className="mt-4">
          {!manifest ? (release && <Note>{isSignedIn && view?.paired ? 'Your clock has not told us about its files yet.' : 'Log in and pair your clock to see if the clock has the same files.'}</Note>)
            : wrong.length ? <Note tone="bad">Tell Dad: {wrong.length === 1 ? 'a file on the clock is' : `${wrong.length} files on the clock are`} different ({wrong.slice(0, 4).map((f) => f.path).join(', ')}{wrong.length > 4 ? '...' : ''}).</Note>
              : manifest.files.length === 0 ? <Note>Your clock has not told us about its files yet.</Note>
                : same || !release ? <Note tone="ok" data-testid="match">Checked on the clock: all {manifest.files.length} files match ✓ <span className="block text-lg text-gray-300" suppressHydrationWarning>{when(manifest.checkedAt)}</span></Note>
                  : <Note tone="bad">Your clock has version {manifest.release || '?'}. This page shows {release.version}. Tell Dad.</Note>}
        </div>
      </Panel>

      <Panel title={`THE FILES (${paths.length})`}>
        <p className="font-lcd text-xl text-gray-200 mb-3">Look inside! This is real Python. You can read it, but not change it.</p>
        <ul className="grid sm:grid-cols-2 gap-2">
          {paths.map((path) => {
            const file = release?.files.find((f) => f.path === path);
            const canRead = readable.includes(path);
            return (
              <li key={path}>
                <button type="button" disabled={!canRead} aria-pressed={open === path} onClick={() => setOpen(open === path ? null : path)}
                  className={`w-full min-h-12 flex items-center justify-between gap-2 px-3 py-2 text-left border-4 ${open === path ? 'border-foamy-green' : 'border-pixel-shadow'} bg-[#1c1c1c]`}>
                  <span className="font-mono text-base text-white break-all">{path}</span>
                  {file && <span className="font-mono text-xs text-gray-500" title={`sha256 ${file.sha256}`}>{file.sha256.slice(0, 7)}</span>}
                </button>
              </li>
            );
          })}
        </ul>
      </Panel>
      {open && <Viewer key={open} path={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

function Viewer({ path, onClose }: { path: string; onClose: () => void }) {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    fetch(`/pixelos/firmware/${path}`).then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status))))).then((t) => { if (active) setText(t); }).catch(() => { if (active) setText("# Couldn't load this file. Check the Wi-Fi."); });
    return () => { active = false; };
  }, [path]);
  return (
    <section ref={(el) => { el?.scrollIntoView({ block: 'start', behavior: 'smooth' }); }} aria-label={path} className="scroll-mt-20 bg-pixel-black border-4 border-foamy-green">
      <div className="flex items-center justify-between gap-3 p-3 border-b-4 border-pixel-shadow">
        <h2 className="flex items-center gap-2 font-mono text-base text-foamy-green break-all"><Lock size={16} className="shrink-0 text-[#FFA300]" /> {path}</h2>
        <Btn onClick={onClose}>CLOSE</Btn>
      </div>
      <pre tabIndex={0} data-testid="viewer" className="max-h-[70vh] overflow-auto p-3 font-mono text-sm leading-6 text-[#e6edf3] bg-[#0d1117]">{text ?? 'Loading...'}</pre>
    </section>
  );
}
