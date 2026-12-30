'use client';

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useRef, useState } from 'react';
import { COLORS, SAY_MAX, alarmText, sayText, type ClockSettings, type ClockView } from '@/lib/pixelClock/clock';
import { GAMES, highText, type Game } from '@/lib/pixelClock/games';
import { api, useClock, type Clock } from '@/lib/pixelClock/useClock';
import { warmUpPython } from '@/lib/pixelClock/warmUp';
import { useAuth } from '@/contexts/AuthContext';
import { Btn, BtnLink, hex, Note, Panel, type Said } from './bits';
import { ClockBody, ClockCard, type Stage } from './ClockCard';
import { GameTile, SHELF_GRID } from './GameTile';
import { PairBox } from './PairBox';
import { RemoveButton } from './RemoveButton';

const ProgressBars = dynamic(() => import('./ProgressBars').then((m) => m.ProgressBars), { ssr: false, loading: () => <div className="h-14" /> });

export function Dashboard() {
  const clock = useClock(true);
  const { lost } = clock;
  const { user, signOut } = useAuth();
  const [stage, setStage] = useState<Stage>(null);
  // The clock said "it is open", but its next status comes seconds later. Until then we go by its answer:
  // otherwise the app before still says ON NOW, and its button is dead.
  const app = clock.view?.status?.app;
  const view = stage?.kind === 'opened' && clock.view?.status ? { ...clock.view, status: { ...clock.view.status, app: stage.app } } : clock.view;
  const settings = useSettings(clock, view);
  useEffect(() => warmUpPython(), []);
  // The clock tells it itself now, or the time is over: back to the real picture.
  useEffect(() => {
    if (!stage) return;
    const timer = setTimeout(() => setStage(null), stage.kind === 'message' ? 10_000 : app === stage.app ? 0 : stage.kind === 'opened' ? 10_000 : 25_000);
    return () => clearTimeout(timer);
  }, [stage, app]);

  if (!view) return lost ? <Note tone="bad">Can&apos;t reach the site. Check the Wi-Fi. Trying again...</Note> : <DashboardShadow />;
  return (
    <div className="space-y-5">
      {view.paired
        ? <ClockCard view={view} set={settings.set} stage={stage} lost={lost}><Daily settings={settings} off={!canUse(view)} /></ClockCard>
        : <PairBox view={view} onPaired={clock.refresh} />}
      <Games clock={clock} view={view} onStage={setStage} />
      {view.paired && (
        <div className="grid md:grid-cols-2 gap-5 items-stretch">
          <Looks settings={settings} off={!canUse(view)} />
          <SayBox clock={clock} view={view} onStage={setStage} />
        </div>
      )}
      <MyApps clock={clock} view={view} onStage={setStage} />
      <ProgressBars />
      <div className="flex flex-wrap justify-center items-center gap-3 pt-1">
        <span className="font-lcd text-lg text-gray-200 bg-pixel-black px-3 py-2">Logged in as {user?.displayName ?? 'you'}</span>
        {view.paired && <Unpair onDone={clock.refresh} />}
        <Btn onClick={() => { if (window.confirm('Log out on this device?')) void signOut(); }}>LOG OUT</Btn>
      </div>
    </div>
  );
}

/** The same shapes, while the answer is on its way: nothing jumps when it is there. */
export function DashboardShadow() {
  return (
    <div className="space-y-5" aria-busy>
      <Panel title="MY CLOCK" right={<span className="font-pixel text-[10px] text-gray-300 motion-safe:animate-pulse">LOOKING FOR YOUR CLOCK...</span>}>
        <div className="grid md:grid-cols-[296px_1fr] gap-5 md:gap-6 items-center">
          <div className="pb-[54px]"><ClockBody><div className="w-64 h-64 bg-[#050505]" /></ClockBody></div>
          <div className="h-[300px] bg-[#222]" />
        </div>
      </Panel>
      <Panel title="GAMES AND APPS">
        <div className={SHELF_GRID}>{GAMES.map((game) => <div key={game.app} className="h-[312px] bg-[#1c1c1c] border-4 border-pixel-shadow" />)}</div>
      </Panel>
    </div>
  );
}

const canUse = (view: ClockView) => view.paired && view.bridgeOnline && Boolean(view.status?.online);
type SetStage = (stage: Stage) => void;

/** OPEN ON CLOCK, with what happened. If a game is on, he can still say: open anyway. */
function OpenButton({ clock, view, app, className = '', onStage }: { clock: Clock; view: ClockView; app: string; className?: string; onStage: SetStage }) {
  const [said, setSaid] = useState<Said>(null);
  const [force, setForce] = useState(false);
  const there = view.status?.app === app;
  const open = async () => {
    setSaid({ tone: 'busy', text: 'Asking the clock...' });
    onStage({ kind: 'opening', app });
    const answer = await clock.run('open', force ? { app, force: true } : { app });
    onStage(answer.ok ? { kind: 'opened', app } : null);
    setForce(!answer.ok && answer.job?.state === 'failed' && !view.status?.ringing && !view.status?.snoozing && !force);
    setSaid({ tone: answer.ok ? 'ok' : 'bad', text: answer.message });
    if (answer.ok) setTimeout(() => setSaid(null), 5000);
  };
  const busy = said?.tone === 'busy';
  return (
    <>
      <Btn tone={force ? 'orange' : 'green'} className={className} disabled={!canUse(view) || busy || (there && !said)} aria-busy={busy} onClick={() => void open()}>
        {busy ? <span className="pc-dots">OPENING</span> : there && !said ? 'IT IS ON NOW' : force ? 'OPEN ANYWAY' : 'OPEN ON CLOCK'}
      </Btn>
      {said && !busy && <Note tone={said.tone} className="w-full col-span-full text-left !text-lg">{said.text}</Note>}
    </>
  );
}

function Games({ clock, view, onStage }: { clock: Clock; view: ClockView; onStage: SetStage }) {
  const known = new Set(GAMES.map((g) => g.app));
  const extra: Game[] = (view.status?.apps ?? []).filter(([app]) => !known.has(app) && !app.startsWith('my_') && !app.startsWith('_') && app !== 'menu')
    .map(([app, name]) => ({ app, name, does: 'New on your clock!', guide: '' }));
  const ready = canUse(view);
  return (
    <Panel title="GAMES AND APPS" id="games">
      {view.paired && !ready && <Note tone="info" className="mb-4">Your clock is not here right now. You can still play in the browser!</Note>}
      <ul className={SHELF_GRID}>
        {[...GAMES.slice(0, 6), ...extra, ...GAMES.slice(6)].map((game) => (
          <GameTile key={game.app} game={game} here={known.has(game.app)} best={highText(view.status?.high[game.app])} on={ready && view.status?.app === game.app}>
            {view.paired && <OpenButton clock={clock} view={view} app={game.app} onStage={onStage} className="w-full !px-0 !text-[9px]" />}
          </GameTile>
        ))}
      </ul>
    </Panel>
  );
}

interface Settings { set: Partial<ClockSettings>; said: Said; change: (part: Partial<ClockSettings>, calmDown?: number) => void }
const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/**
 * Settings. The page shows his choice at once and the first tap goes to the clock right away. What he taps while
 * that one is on its way goes together as the next one. The site takes 30 jobs a minute, so a lot of taps wait a bit.
 */
function useSettings(clock: Clock, view: ClockView | null): Settings {
  const { run, send } = clock;
  const [draft, setDraft] = useState<Partial<ClockSettings>>({});
  const [said, setSaid] = useState<Said>(null);
  const line = useRef({ unsent: {} as Partial<ClockSettings>, busy: false, turn: 0, sent: [] as number[], timer: undefined as ReturnType<typeof setTimeout> | undefined });

  const go = useCallback(async () => {
    const now = line.current;
    if (now.busy) return;
    now.busy = true;
    while (Object.keys(now.unsent).length) {
      now.sent = now.sent.filter((at) => Date.now() - at < 60_000);
      if (now.sent.length >= 8) await wait(Math.max(0, now.sent.at(-1)! + 3000 - Date.now()));
      now.sent.push(Date.now());
      const part = now.unsent;
      const mine = now.turn;
      now.unsent = {};
      const answered = run('set', part).then((answer) => {
        if (mine !== now.turn) return;          // he changed something else in the meantime
        setSaid(answer.ok ? { tone: 'ok', text: 'SAVED ON THE CLOCK ✓' } : { tone: 'bad', text: `Not saved. ${answer.message}` });
        // The clock tells its settings again a moment later. Until then we show what he picked.
        if (!answer.ok) setDraft({});
        else setTimeout(() => { if (mine === now.turn) setDraft({}); }, 8000);
      });
      await Promise.race([answered, wait(20_000)]);
    }
    now.busy = false;
  }, [run]);

  const change = useCallback((part: Partial<ClockSettings>, calmDown = 0) => {
    const now = line.current;
    now.turn++;
    now.unsent = { ...now.unsent, ...part };
    setDraft((old) => ({ ...old, ...part }));
    setSaid({ tone: 'busy', text: 'Sending to the clock...' });
    clearTimeout(now.timer);
    now.timer = setTimeout(() => void go(), calmDown);
  }, [go]);

  // Leaving with something unsent: send it now.
  useEffect(() => {
    const now = line.current;
    return () => {
      clearTimeout(now.timer);
      if (Object.keys(now.unsent).length) void send('set', now.unsent);
      now.unsent = {};
    };
  }, [send]);
  return { set: { ...view?.status?.set, ...draft }, said, change };
}

/** What he needs every day, next to the clock. */
function Daily({ settings: { set, said, change }, off }: { settings: Settings; off: boolean }) {
  const time = `${String(set.alarm_hour ?? 7).padStart(2, '0')}:${String(set.alarm_min ?? 0).padStart(2, '0')}`;
  return (
    <>
      <fieldset disabled={off} className={`space-y-4 ${off ? 'opacity-50' : ''}`}>
        <legend className="sr-only">Quick settings</legend>
        <Row label={<>ALARM <span className={set.alarm_on ? 'text-[#FFEC27]' : 'text-gray-300'}>{set.alarm_on ? alarmText(set) : 'OFF'}</span></>}>
          <Switch on={Boolean(set.alarm_on)} label="Alarm" onChange={(alarm_on) => change({ alarm_on })} />
          <input type="time" aria-label="Alarm time" value={time} className="h-12 px-2 bg-black border-4 border-pixel-shadow text-white font-lcd text-2xl"
            onChange={(event) => {
              const [h, m] = event.target.value.split(':').map(Number);
              // Hours, then minutes: wait until he is done, or the clock could ring at a half-typed time.
              if (Number.isInteger(h) && Number.isInteger(m)) change({ alarm_hour: h, alarm_min: m, alarm_on: true }, 700);
            }} />
        </Row>
        <Row label="VOLUME"><Steps label="Volume" value={set.volume ?? 3} from={0} to={5} onChange={(volume) => change({ volume })} /></Row>
        <Row label="BRIGHTNESS"><Steps label="Brightness" value={set.brightness ?? 3} from={1} to={5} onChange={(brightness) => change({ brightness })} /></Row>
        <Row label="DIM AT NIGHT"><Switch on={Boolean(set.night_mode)} label="Dim at night" onChange={(night_mode) => change({ night_mode })} /></Row>
      </fieldset>
      <div className="mt-4" data-testid="settings-note">
        {said ? <Note tone={said.tone}>{said.text}</Note> : <Note>{off ? 'You can change these when your clock is on.' : 'Tap something. It changes on the real clock!'}</Note>}
      </div>
    </>
  );
}

/** How the clock looks: his name and the colors. The clock on top of the page shows it at once. */
function Looks({ settings: { set, said, change }, off }: { settings: Settings; off: boolean }) {
  const [name, setName] = useState<string | null>(null);
  const typed = name ?? set.name ?? '';
  return (
    <Panel title="NAME AND COLORS">
      <fieldset disabled={off} className={`space-y-4 ${off ? 'opacity-50' : ''}`}>
        <form className="flex gap-2" onSubmit={(event) => { event.preventDefault(); change({ name: typed.trim() }); setName(null); }}>
          <input aria-label="Name on the clock" value={typed} maxLength={10} autoComplete="off" autoCapitalize="characters" spellCheck={false}
            onChange={(event) => setName(event.target.value.toUpperCase().replace(/[^A-Z0-9 ]/g, ''))}
            className="h-12 flex-1 min-w-0 px-3 bg-black border-4 border-pixel-shadow font-lcd text-2xl" style={{ color: hex(set.name_color ?? 0xffffff) }} />
          <Btn type="submit" tone="blue" disabled={name === null || name.trim() === set.name}>SAVE</Btn>
        </form>
        <Colors label="NAME COLOR" value={set.name_color} onChange={(name_color) => change({ name_color })} />
        <Colors label="TIME COLOR" value={set.digit_color} onChange={(digit_color) => change({ digit_color })} />
        <Row label="HOURS">
          {[true, false].map((is12) => (
            <Btn key={String(is12)} tone={set.hour12 === is12 ? 'green' : 'dark'} aria-pressed={set.hour12 === is12} onClick={() => change({ hour12: is12 })}>{is12 ? '12 H' : '24 H'}</Btn>
          ))}
        </Row>
      </fieldset>
      {said && <Note tone={said.tone} className="mt-4">{said.text}</Note>}
    </Panel>
  );
}

function Row({ label, children }: { label: React.ReactNode; children: React.ReactNode }) {
  return <div className="flex flex-wrap items-center justify-between gap-2"><span className="font-pixel text-[10px] text-gray-200">{label}</span><div className="flex items-center gap-2 min-w-0">{children}</div></div>;
}

function Switch({ on, label, onChange }: { on: boolean; label: string; onChange: (on: boolean) => void }) {
  return <Btn role="switch" aria-checked={on} aria-label={label} tone={on ? 'green' : 'dark'} className="w-16" onClick={() => onChange(!on)}>{on ? 'ON' : 'OFF'}</Btn>;
}

function Steps({ label, value, from, to, onChange }: { label: string; value: number; from: number; to: number; onChange: (value: number) => void }) {
  const all = Array.from({ length: to - Math.max(1, from) + 1 }, (_, i) => Math.max(1, from) + i);
  return (
    <>
      <Btn className="w-12 !text-base" aria-label={`${label} down`} disabled={value <= from} onClick={() => onChange(value - 1)}>-</Btn>
      <span className="flex items-end gap-1 h-10" role="img" aria-label={`${label} ${value} of ${to}`}>
        {all.map((n) => <span key={n} className="w-4 border-2 border-black" style={{ height: `${8 + n * 6}px`, background: n <= value ? '#98D8AA' : '#3a3a3a' }} />)}
      </span>
      <Btn className="w-12 !text-base" aria-label={`${label} up`} disabled={value >= to} onClick={() => onChange(value + 1)}>+</Btn>
    </>
  );
}

function Colors({ label, value, onChange }: { label: string; value: number | undefined; onChange: (value: number) => void }) {
  return (
    <div role="group" aria-label={label}>
      <span className="font-pixel text-[10px] text-gray-200">{label}</span>
      <div className="grid grid-cols-4 gap-1.5 mt-2">
        {COLORS.map((c) => (
          <button key={c.value} type="button" aria-label={c.name} aria-pressed={value === c.value} onClick={() => onChange(c.value)}
            className={`h-11 border-4 ${value === c.value ? 'border-white' : 'border-black'}`} style={{ background: hex(c.value), outline: value === c.value ? '3px solid #000' : undefined, outlineOffset: '-7px' }} />
        ))}
      </div>
    </div>
  );
}

const IDEAS = ['GOOD NIGHT!', 'DINNER TIME', 'I AM IN MY ROOM', 'HAPPY BIRTHDAY!'];
function SayBox({ clock, view, onStage }: { clock: Clock; view: ClockView; onStage: SetStage }) {
  const [text, setText] = useState('');
  const [said, setSaid] = useState<Said>(null);
  const off = !canUse(view);
  const shown = sayText(text);
  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaid({ tone: 'busy', text: 'Sending...' });
    const answer = await clock.run('say', { text: shown, secs: 10 });
    setSaid({ tone: answer.ok ? 'ok' : 'bad', text: answer.message });
    if (answer.ok) { setText(''); onStage({ kind: 'message', text: shown.trim() }); }
  };
  return (
    <Panel title="SEND A MESSAGE">
      <form onSubmit={(event) => void send(event)}>
        <fieldset disabled={off} className={off ? 'opacity-50' : ''}>
          <label className="block font-lcd text-xl leading-tight text-gray-200 mb-2" htmlFor="say">It shows on the clock for 10 seconds.</label>
          <textarea id="say" rows={3} value={text} maxLength={SAY_MAX} onChange={(event) => setText(event.target.value.replace(/\n/g, ' '))} placeholder="TYPE HERE"
            className="w-full p-3 bg-black border-4 border-pixel-shadow text-[#FFEC27] font-lcd text-3xl leading-tight uppercase resize-none placeholder:text-gray-500" />
          <div className="grid grid-cols-2 gap-2 my-3">
            {IDEAS.map((idea) => <Btn key={idea} className="!px-1 !text-[9px]" onClick={() => setText(idea)}>{idea}</Btn>)}
          </div>
          <Btn type="submit" tone="green" className="w-full" disabled={off || !shown.trim() || said?.tone === 'busy'}>SEND IT</Btn>
        </fieldset>
      </form>
      {(said || off) && <div className="mt-4">{said ? <Note tone={said.tone}>{said.text}</Note> : <Note>You can send one when your clock is on.</Note>}</div>}
    </Panel>
  );
}

function MyApps({ clock, view, onStage }: { clock: Clock; view: ClockView; onStage: SetStage }) {
  const there = view.manifest?.myApps ?? [];
  const all = [...view.apps, ...there.filter((t) => !view.apps.some((a) => a.slug === t.slug)).map((t) => ({ slug: t.slug, title: t.slug.replace(/_/g, ' '), codeHash: '' }))];
  return (
    <Panel title="MY OWN APPS" right={<BtnLink tone="green" href="/pixel-clock/make">MAKE AN APP</BtnLink>}>
      {all.length === 0 && <p className="font-lcd text-xl leading-snug text-gray-200">You can make your own game! Start with a bouncing ball, change it, and put it on your clock.</p>}
      <ul className="grid sm:grid-cols-2 gap-3">
        {all.map((app) => {
          const on = there.find((t) => t.slug === app.slug);
          return (
            <li key={app.slug} className="bg-[#1c1c1c] border-4 border-pixel-shadow p-3">
              <h3 className="font-pixel text-white text-xs leading-relaxed uppercase">{app.title}</h3>
              <p className={`font-lcd text-lg leading-tight mb-2 ${on ? 'text-foamy-green' : 'text-gray-300'}`}>
                {!on ? 'Not on the clock yet' : on.sha256 === app.codeHash || !app.codeHash ? 'On your clock ✓' : 'On your clock. You changed it since then!'}
              </p>
              <div className="grid grid-cols-2 gap-2">
                <BtnLink tone="blue" href={`/pixel-clock/make?app=${app.slug}`} className={on ? '' : 'col-span-2'}>CHANGE IT</BtnLink>
                {on && <RemoveButton clock={clock} slug={app.slug} disabled={!canUse(view)} />}
                {on && <OpenButton clock={clock} view={view} app={`my_${app.slug}`} onStage={onStage} className="col-span-2" />}
              </div>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

function Unpair({ onDone }: { onDone: () => void }) {
  const unpair = async () => {
    if (!window.confirm('Unpair the clock? Then this account can not change it any more, until you pair again.')) return;
    const { error } = await api('/api/clock/pair/unpair', 'POST');
    if (error) window.alert(error);
    onDone();
  };
  return <Btn onClick={() => void unpair()}>UNPAIR MY CLOCK</Btn>;
}
