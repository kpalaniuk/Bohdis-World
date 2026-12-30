'use client';

import { useState } from 'react';
import { MAX_CLOCK_APPS, dadReasons, isOpen, moodOf, verdictFor, type ClockJob } from '@/lib/pixelClock/clock';
import type { MyApp } from '@/lib/pixelClock/useApps';
import type { Clock } from '@/lib/pixelClock/useClock';
import { Btn, BtnLink, Note, Panel } from './bits';
import { DadPad } from './DadPad';
import { RemoveButton } from './RemoveButton';

const WHERE = '/sign-in?bohdi=1&next=/pixel-clock/make';

interface Props {
  clock: Clock;
  signedIn: boolean;
  app: MyApp;
  /** The saved code's hash, or null while the box holds something newer. */
  codeHash: string | null;
  save: () => Promise<MyApp | null>;
  goToLine: (line: number) => void;
}

/** Steps 2 and 3: CHECK IT, then PUT IT ON MY CLOCK. The answer is always about exactly this code. */
export function ToTheClock({ clock, signedIn, app, codeHash, save, goToLine }: Props) {
  const { view } = clock;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [later, setLater] = useState<string | null>(null);          // "NOT NOW" on this job

  const jobs = view?.jobs ?? [];
  const { verdict, job: check } = verdictFor(jobs, app.slug, codeHash);
  const newest = jobs.find((j) => j.kind === 'install' && j.slug === app.slug);
  // An install that is still busy is always shown, even when he typed something new.
  const install = newest && (isOpen(newest) || newest.codeHash === codeHash) && !(check && check.createdAt > newest.createdAt) ? newest : null;
  const onClock = view?.manifest?.myApps.find((a) => a.slug === app.slug);
  const live = Boolean(view?.paired && view.bridgeOnline);
  const clockOn = live && Boolean(view?.status?.online);
  const working = busy || verdict === 'working' || Boolean(install && isOpen(install));
  const wasChecked = jobs.some((j) => j.kind === 'check' && j.slug === app.slug);
  const passed = verdict === 'ok' || verdict === 'dad';

  const ask = async (kind: 'check' | 'install') => {
    if (kind === 'install' && view && moodOf(view) === 'playing' && !window.confirm('Somebody is playing on the clock! It will start again, and their game is over. Do it now?')) return;
    setBusy(true);
    setError(null);
    const saved = await save();
    if (saved) {
      const answer = await clock.send(kind, { slug: saved.slug, code: saved.code, ...(kind === 'install' ? { title: saved.title } : {}) });
      if (!answer.ok) setError(answer.message);
      await clock.refresh();
    }
    setBusy(false);
  };

  if (!signedIn) {
    return (
      <Panel title="PUT IT ON MY CLOCK">
        <p className="font-lcd text-xl text-gray-200 mb-3">Only Bohdi can change the real clock. Log in, then you can check your app and put it on.</p>
        <BtnLink tone="green" href={WHERE}>BOHDI, LOG IN</BtnLink>
      </Panel>
    );
  }
  if (!view) return <Panel title="PUT IT ON MY CLOCK"><p className="font-lcd text-xl text-gray-300">{clock.lost ? "Can't reach the site. Check the Wi-Fi." : 'Looking for your clock...'}</p></Panel>;
  if (!view.paired) {
    return (
      <Panel title="PUT IT ON MY CLOCK">
        <p className="font-lcd text-xl text-gray-200 mb-3">Pair your clock first. It takes one minute.</p>
        <BtnLink tone="green" href="/pixel-clock">PAIR MY CLOCK</BtnLink>
      </Panel>
    );
  }
  const shown = install ?? check;
  const line = shown?.state === 'failed' || shown?.state === 'needs_dad' ? shown.result?.line : undefined;
  return (
    <Panel title="PUT IT ON MY CLOCK">
      <div className="grid sm:grid-cols-2 gap-3">
        <Btn tone="blue" disabled={!live || working} onClick={() => void ask('check')}>2. CHECK IT</Btn>
        <Btn tone={verdict === 'dad' ? 'orange' : 'green'} disabled={!clockOn || working || !passed || install?.state === 'needs_dad'} onClick={() => { setLater(null); void ask('install'); }}>3. PUT IT ON MY CLOCK</Btn>
      </div>
      <div className="space-y-3 mt-4" data-testid="verdict">
        {error && <Note tone="bad">{error}</Note>}
        {!live && <Note tone="bad">The clock&apos;s helper is asleep. Ask Dad to wake up the Mac at home. RUN still works!</Note>}
        {live && !clockOn && <Note tone="bad">Your clock is off. You can check your app, but plug the clock in to put it on.</Note>}
        {busy && !shown && <Note tone="busy">Saving and sending...</Note>}
        {!shown && !busy && <Note>{wasChecked ? 'Your code changed, so it must be checked again.' : 'First CHECK IT: a computer at home tests your app, so it can not break the clock.'}</Note>}
        {shown && <Checks job={shown} />}
        {install ? <InstallNote job={install} /> : <Verdict verdict={verdict} job={check} />}
        {line && <Btn tone="orange" onClick={() => goToLine(line)}>SHOW ME LINE {line}</Btn>}
        {install?.state === 'needs_dad' && later === install.id && <Btn tone="orange" onClick={() => setLater(null)}>TYPE DAD&apos;S CODE</Btn>}
      </div>
      {onClock && (
        <div className="mt-4 pt-4 border-t-4 border-pixel-shadow">
          <p className="font-lcd text-xl text-foamy-green mb-2">{onClock.sha256 === codeHash ? 'This app is on your clock ✓' : 'An older one is on your clock. Check this one and put it on!'}</p>
          <div className="grid sm:grid-cols-2 gap-2">
            <Btn tone="green" disabled={!clockOn} onClick={() => void clock.run('open', { app: `my_${app.slug}` }).then((a) => setError(a.ok ? null : a.message))}>OPEN ON CLOCK</Btn>
            <RemoveButton clock={clock} slug={app.slug} disabled={!clockOn || working} />
          </div>
        </div>
      )}
      {!onClock && (view.manifest?.myApps.length ?? 0) >= MAX_CLOCK_APPS && <Note tone="bad" className="mt-4">Your clock has {MAX_CLOCK_APPS} of your apps. Remove one first.</Note>}
      {install?.state === 'needs_dad' && later !== install.id && (
        <DadPad jobId={install.id} title={app.title} why={dadReasons(install)} onDone={() => void clock.refresh()} onClose={() => setLater(install.id)} />
      )}
    </Panel>
  );
}

function Checks({ job }: { job: ClockJob }) {
  const checks = job.result?.checks ?? [];
  if (!checks.length) return isOpen(job) ? <Note tone="busy"><span className="animate-pulse">Waiting for the helper...</span></Note> : null;
  const running = isOpen(job);
  return (
    <ol className="space-y-1">
      {checks.map((c, i) => {
        const now = running && c.ok === null && i === checks.length - 1;
        return (
          <li key={i} className="flex gap-3 items-start font-lcd text-xl text-white leading-snug">
            <span aria-hidden className={`shrink-0 w-7 h-7 flex items-center justify-center font-pixel text-[11px] text-black ${now ? 'animate-pulse' : ''}`}
              style={{ background: now ? '#4A90D9' : c.ok === null ? '#FFA300' : c.ok ? '#98D8AA' : '#FF6B6B' }}>{now ? '…' : c.ok === null ? '!' : c.ok ? '✓' : '✗'}</span>
            <span>{c.name}<span className="sr-only">{now ? ' (now)' : c.ok === null ? ' (Dad)' : c.ok ? ' (good)' : ' (wrong)'}</span>{c.info && <span className="block text-lg text-gray-400">{c.info}</span>}</span>
          </li>
        );
      })}
    </ol>
  );
}

function Verdict({ verdict, job }: { verdict: ReturnType<typeof verdictFor>['verdict']; job: ClockJob | null }) {
  const text = job?.result?.message;
  if (verdict === 'ok') return <Big color="#98D8AA" title="GREEN! IT WORKS">Now you can put it on your clock.</Big>;
  if (verdict === 'dad') return <Big color="#FFA300" title="DAD'S CODE NEEDED">{text} Press PUT IT ON MY CLOCK, then Dad types his code.</Big>;
  if (verdict === 'no') return <Big color="#FF6B6B" title="FIX THIS">{text}</Big>;
  if (verdict === 'late') return <Note tone="bad">The helper didn&apos;t answer. Press CHECK IT again.</Note>;
  return null;
}

function InstallNote({ job }: { job: ClockJob }) {
  const text = job.result?.message;
  if (job.state === 'done') return <Big color="#98D8AA" title="IT'S ON YOUR CLOCK!">{text}</Big>;
  if (job.state === 'waiting') return <Big color="#4A90D9" title={/alarm/i.test(text ?? '') ? 'WAITING FOR THE ALARM' : 'WAITING FOR THE CLOCK'}>{text} You can leave this page.</Big>;
  if (job.state === 'needs_dad') return <Big color="#FFA300" title="DAD'S CODE NEEDED">{text}</Big>;
  if (job.state === 'failed') return <Big color="#FF6B6B" title="NOT ON THE CLOCK">{text}</Big>;
  if (job.state === 'expired') return <Note tone="bad">{text || "That took too long. Press PUT IT ON MY CLOCK again."}</Note>;
  return null;
}

function Big({ color, title, children }: { color: string; title: string; children: React.ReactNode }) {
  return (
    <div role="status" className="p-3 border-4 bg-black/50" style={{ borderColor: color }}>
      <p className="font-pixel text-xs leading-relaxed" style={{ color }}>{title}</p>
      <p className="font-lcd text-xl text-white leading-snug mt-1">{children}</p>
    </div>
  );
}
