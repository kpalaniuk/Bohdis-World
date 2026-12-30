'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';
import { Lock } from 'lucide-react';
import { ALL_ITEM_IDS } from '@/lib/pixelClock/book';
import { COLORS, SAY_MAX, alarmText, sayText, type ClockSettings, type ClockView } from '@/lib/pixelClock/clock';
import { GAMES, highText, type Game } from '@/lib/pixelClock/games';
import { iconFor } from '@/lib/pixelClock/guide';
import { rankFor, totalXp, XP_MAX } from '@/lib/pixelClock/missions';
import { api, useClock, type Clock } from '@/lib/pixelClock/useClock';
import { usePixelProgress } from '@/lib/pixelClock/useProgress';
import { useAuth } from '@/contexts/AuthContext';
import { Btn, BtnLink, hex, Note, Panel, type NoteTone } from './bits';
import { ClockCard } from './ClockCard';
import { PairBox } from './PairBox';
import { LedIcon } from './GuideParts';

type Said = { tone: NoteTone; text: string } | null;

export function Dashboard() {
  const clock = useClock(true);
  const { view, lost } = clock;
  const { user, signOut } = useAuth();
  if (!view) {
    return lost
      ? <Note tone="bad">Can&apos;t reach the site. Check the Wi-Fi. Trying again...</Note>
      : <p className="text-center font-pixel text-foamy-green text-xs animate-pulse py-16">LOOKING FOR YOUR CLOCK...</p>;
  }
  return (
    <div className="space-y-6">
      {view.paired ? <ClockCard view={view} lost={lost} /> : <PairBox view={view} onPaired={clock.refresh} />}
      <Games clock={clock} view={view} />
      {view.paired && (
        <div className="grid lg:grid-cols-2 gap-6 items-start">
          <QuickSettings clock={clock} view={view} />
          <SayBox clock={clock} view={view} />
        </div>
      )}
      <MyApps clock={clock} view={view} />
      <Small />
      <div className="flex flex-wrap justify-center items-center gap-3 pt-2">
        <span className="font-lcd text-lg text-gray-200 bg-pixel-black px-3 py-2">Logged in as {user?.displayName ?? 'you'}</span>
        {view.paired && <Unpair onDone={clock.refresh} />}
        <Btn onClick={() => { if (window.confirm('Log out on this device?')) void signOut(); }}>LOG OUT</Btn>
      </div>
    </div>
  );
}

const canUse = (view: ClockView) => view.paired && view.bridgeOnline && Boolean(view.status?.online);

/** OPEN ON CLOCK, with what happened. If a game is on, he can still say: open anyway. */
function OpenButton({ clock, view, app, className }: { clock: Clock; view: ClockView; app: string; className?: string }) {
  const [said, setSaid] = useState<Said>(null);
  const [force, setForce] = useState(false);
  const there = view.status?.app === app;
  const open = async () => {
    setSaid({ tone: 'busy', text: 'Asking the clock...' });
    const answer = await clock.run('open', force ? { app, force: true } : { app });
    setForce(!answer.ok && answer.job?.state === 'failed' && !view.status?.ringing && !view.status?.snoozing && !force);
    setSaid({ tone: answer.ok ? 'ok' : 'bad', text: answer.message });
    if (answer.ok) setTimeout(() => setSaid(null), 5000);
  };
  return (
    <>
      <Btn tone={force ? 'orange' : 'green'} className={className} disabled={!canUse(view) || said?.tone === 'busy' || (there && !said)} onClick={() => void open()}>
        {there && !said ? 'IT IS ON NOW' : force ? 'OPEN ANYWAY' : 'OPEN ON CLOCK'}
      </Btn>
      {said && <Note tone={said.tone} className={className}>{said.text}</Note>}
    </>
  );
}

function Games({ clock, view }: { clock: Clock; view: ClockView }) {
  const known = new Set(GAMES.map((g) => g.app));
  const extra: Game[] = (view.status?.apps ?? []).filter(([app]) => !known.has(app) && !app.startsWith('my_') && !app.startsWith('_') && app !== 'menu')
    .map(([app, name]) => ({ app, name, does: 'New on your clock!', shot: null, guide: '' }));
  return (
    <Panel title="GAMES AND APPS" id="games">
      {view.paired && !canUse(view) && <Note tone="info" className="mb-4">Your clock is not here right now. You can still play in the browser!</Note>}
      <ul className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[...GAMES.slice(0, 6), ...extra, ...GAMES.slice(6)].map((game) => {
          const best = highText(view.status?.high[game.app]);
          return (
            <li key={game.app} className="flex flex-col bg-[#1c1c1c] border-4 border-pixel-shadow p-3" data-testid={`tile-${game.app}`}>
              <div className="flex sm:block gap-3">
                <div className="shrink-0 w-28 h-28 sm:w-full sm:h-auto sm:aspect-square bg-black flex items-center justify-center overflow-hidden">
                  {game.shot
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={game.shot} alt="" loading="lazy" className="w-full h-full object-contain" style={{ imageRendering: 'pixelated' }} />
                    : iconFor(game.app) && <LedIcon rows={iconFor(game.app)!} label="" />}
                </div>
                <div className="sm:mt-3">
                  <h3 className="font-pixel text-white text-xs leading-relaxed">{game.name}</h3>
                  <p className="font-lcd text-lg text-gray-300 leading-tight">{game.does}</p>
                  <p className="font-lcd text-lg text-[#FFEC27] min-h-7">{best}</p>
                </div>
              </div>
              <div className="mt-auto grid grid-cols-2 gap-2 pt-2">
                {view.paired && <OpenButton clock={clock} view={view} app={game.app} className="col-span-2" />}
                {known.has(game.app) && <BtnLink tone="blue" href={`/pixel-clock/play?app=${game.app}`}>PLAY HERE</BtnLink>}
                {game.guide && <BtnLink href={`/pixel-clock/guide#${game.guide}`}>HOW TO PLAY</BtnLink>}
              </div>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

function QuickSettings({ clock, view }: { clock: Clock; view: ClockView }) {
  const [draft, setDraft] = useState<Partial<ClockSettings>>({});
  const [said, setSaid] = useState<Said>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const unsent = useRef<Partial<ClockSettings>>({});
  const turn = useRef(0);
  const off = !canUse(view);
  const set: Partial<ClockSettings> = { ...view.status?.set, ...draft };
  const [name, setName] = useState<string | null>(null);

  // Taps close together go to the clock as one change.
  const change = (part: Partial<ClockSettings>) => {
    setDraft((now) => ({ ...now, ...part }));
    unsent.current = { ...unsent.current, ...part };
    setSaid({ tone: 'busy', text: 'Sending to the clock...' });
    clearTimeout(timer.current);
    const mine = ++turn.current;
    timer.current = setTimeout(async () => {
      const send = unsent.current;
      unsent.current = {};
      const answer = await clock.run('set', send);
      if (mine !== turn.current) return;          // he changed something else in the meantime
      setSaid(answer.ok ? { tone: 'ok', text: 'SAVED ON THE CLOCK ✓' } : { tone: 'bad', text: `Not saved. ${answer.message}` });
      // The clock tells its settings again a moment later. Until then we show what he picked.
      if (!answer.ok) setDraft({});
      else setTimeout(() => { if (mine === turn.current) setDraft({}); }, 8000);
    }, 700);
  };

  const time = `${String(set.alarm_hour ?? 7).padStart(2, '0')}:${String(set.alarm_min ?? 0).padStart(2, '0')}`;
  const typed = name ?? set.name ?? '';
  return (
    <Panel title="QUICK SETTINGS">
      <fieldset disabled={off} className={`space-y-5 ${off ? 'opacity-50' : ''}`}>
        <Row label={`ALARM ${set.alarm_on ? alarmText(set) : 'OFF'}`}>
          <Switch on={Boolean(set.alarm_on)} label="Alarm" onChange={(alarm_on) => change({ alarm_on })} />
          <input type="time" aria-label="Alarm time" value={time} className="h-12 px-3 bg-black border-4 border-pixel-shadow text-white font-lcd text-2xl"
            onChange={(event) => {
              const [h, m] = event.target.value.split(':').map(Number);
              if (Number.isInteger(h) && Number.isInteger(m)) change({ alarm_hour: h, alarm_min: m, alarm_on: true });
            }} />
        </Row>
        <Row label="VOLUME"><Steps label="Volume" value={set.volume ?? 3} from={0} to={5} onChange={(volume) => change({ volume })} /></Row>
        <Row label="BRIGHTNESS"><Steps label="Brightness" value={set.brightness ?? 3} from={1} to={5} onChange={(brightness) => change({ brightness })} /></Row>
        <Row label="DIM AT NIGHT"><Switch on={Boolean(set.night_mode)} label="Dim at night" onChange={(night_mode) => change({ night_mode })} /></Row>
        <Row label="HOURS">
          {[true, false].map((is12) => (
            <Btn key={String(is12)} tone={set.hour12 === is12 ? 'green' : 'dark'} aria-pressed={set.hour12 === is12} onClick={() => change({ hour12: is12 })}>{is12 ? '12 H' : '24 H'}</Btn>
          ))}
        </Row>
        <Row label="NAME">
          <form className="flex gap-2 min-w-0" onSubmit={(event) => { event.preventDefault(); change({ name: typed.trim() }); setName(null); }}>
            <input aria-label="Name on the clock" value={typed} maxLength={10} autoComplete="off" autoCapitalize="characters" spellCheck={false}
              onChange={(event) => setName(event.target.value.toUpperCase().replace(/[^A-Z0-9 ]/g, ''))}
              className="h-12 w-40 min-w-0 px-3 bg-black border-4 border-pixel-shadow text-white font-lcd text-2xl" />
            <Btn type="submit" tone="blue" disabled={name === null || name.trim() === set.name}>SAVE</Btn>
          </form>
        </Row>
        <Colors label="NAME COLOR" value={set.name_color} onChange={(name_color) => change({ name_color })} />
        <Colors label="TIME COLOR" value={set.digit_color} onChange={(digit_color) => change({ digit_color })} />
      </fieldset>
      <div className="min-h-14 mt-4" data-testid="settings-note">
        {said ? <Note tone={said.tone}>{said.text}</Note> : off ? <Note>You can change these when your clock is on.</Note> : <Note>Tap something. It changes on the real clock!</Note>}
      </div>
    </Panel>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="flex flex-wrap items-center justify-between gap-2"><span className="font-pixel text-[10px] text-gray-200">{label}</span><div className="flex items-center gap-2 min-w-0">{children}</div></div>;
}

function Switch({ on, label, onChange }: { on: boolean; label: string; onChange: (on: boolean) => void }) {
  return <Btn role="switch" aria-checked={on} aria-label={label} tone={on ? 'green' : 'dark'} className="w-20" onClick={() => onChange(!on)}>{on ? 'ON' : 'OFF'}</Btn>;
}

function Steps({ label, value, from, to, onChange }: { label: string; value: number; from: number; to: number; onChange: (value: number) => void }) {
  const all = Array.from({ length: to - Math.max(1, from) + 1 }, (_, i) => Math.max(1, from) + i);
  return (
    <>
      <Btn className="w-12" aria-label={`${label} down`} disabled={value <= from} onClick={() => onChange(value - 1)}>-</Btn>
      <span className="flex items-end gap-1 h-10" role="img" aria-label={`${label} ${value} of ${to}`}>
        {all.map((n) => <span key={n} className="w-4 border-2 border-black" style={{ height: `${8 + n * 6}px`, background: n <= value ? '#98D8AA' : '#333' }} />)}
      </span>
      <Btn className="w-12" aria-label={`${label} up`} disabled={value >= to} onClick={() => onChange(value + 1)}>+</Btn>
    </>
  );
}

function Colors({ label, value, onChange }: { label: string; value: number | undefined; onChange: (value: number) => void }) {
  return (
    <div role="group" aria-label={label}>
      <span className="font-pixel text-[10px] text-gray-200">{label}</span>
      <div className="grid grid-cols-8 gap-1.5 mt-2">
        {COLORS.map((c) => (
          <button key={c.value} type="button" aria-label={c.name} aria-pressed={value === c.value} onClick={() => onChange(c.value)}
            className={`h-12 border-4 ${value === c.value ? 'border-white' : 'border-black'}`} style={{ background: hex(c.value), outline: value === c.value ? '3px solid #000' : undefined, outlineOffset: '-7px' }} />
        ))}
      </div>
    </div>
  );
}

const IDEAS = ['GOOD NIGHT!', 'DINNER TIME', 'I AM IN MY ROOM', 'HAPPY BIRTHDAY!'];
function SayBox({ clock, view }: { clock: Clock; view: ClockView }) {
  const [text, setText] = useState('');
  const [said, setSaid] = useState<Said>(null);
  const off = !canUse(view);
  const shown = sayText(text);
  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaid({ tone: 'busy', text: 'Sending...' });
    const answer = await clock.run('say', { text: shown, secs: 10 });
    setSaid({ tone: answer.ok ? 'ok' : 'bad', text: answer.message });
    if (answer.ok) setText('');
  };
  return (
    <Panel title="SEND A MESSAGE TO THE CLOCK">
      <form onSubmit={(event) => void send(event)}>
        <fieldset disabled={off} className={off ? 'opacity-50' : ''}>
          <label className="block font-lcd text-xl text-gray-200 mb-2" htmlFor="say">It shows on the clock for 10 seconds.</label>
          <textarea id="say" rows={2} value={text} maxLength={SAY_MAX} onChange={(event) => setText(event.target.value.replace(/\n/g, ' '))} placeholder="TYPE HERE"
            className="w-full p-3 bg-black border-4 border-pixel-shadow text-[#FFEC27] font-lcd text-3xl leading-tight uppercase resize-none placeholder:text-gray-600" />
          <div className="flex flex-wrap gap-2 my-3">
            {IDEAS.map((idea) => <Btn key={idea} onClick={() => setText(idea)}>{idea}</Btn>)}
          </div>
          <Btn type="submit" tone="green" className="w-full" disabled={off || !shown.trim() || said?.tone === 'busy'}>SEND IT</Btn>
        </fieldset>
      </form>
      <div className="mt-4">{said ? <Note tone={said.tone}>{said.text}</Note> : off && <Note>You can send one when your clock is on.</Note>}</div>
    </Panel>
  );
}

function MyApps({ clock, view }: { clock: Clock; view: ClockView }) {
  const there = view.manifest?.myApps ?? [];
  const all = [...view.apps, ...there.filter((t) => !view.apps.some((a) => a.slug === t.slug)).map((t) => ({ slug: t.slug, title: t.slug.replace(/_/g, ' '), codeHash: '' }))];
  return (
    <Panel title="MY OWN APPS" right={<BtnLink tone="green" href="/pixel-clock/make">MAKE AN APP</BtnLink>}>
      {all.length === 0 && <p className="font-lcd text-xl text-gray-200">You can make your own game! Start with a bouncing ball, change it, and put it on your clock.</p>}
      <ul className="grid sm:grid-cols-2 gap-4">
        {all.map((app) => {
          const on = there.find((t) => t.slug === app.slug);
          return (
            <li key={app.slug} className="bg-[#1c1c1c] border-4 border-pixel-shadow p-3">
              <h3 className="font-pixel text-white text-xs leading-relaxed uppercase">{app.title}</h3>
              <p className={`font-lcd text-lg mb-2 ${on ? 'text-foamy-green' : 'text-gray-400'}`}>
                {!on ? 'Not on the clock yet' : on.sha256 === app.codeHash || !app.codeHash ? 'On your clock ✓' : 'On your clock. You changed it since then!'}
              </p>
              <div className="grid grid-cols-2 gap-2">
                <BtnLink tone="blue" href={`/pixel-clock/make?app=${app.slug}`} className={on ? '' : 'col-span-2'}>CHANGE IT</BtnLink>
                {on && <RemoveButton clock={clock} slug={app.slug} disabled={!canUse(view)} />}
                {on && <OpenButton clock={clock} view={view} app={`my_${app.slug}`} className="col-span-2" />}
              </div>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

export function RemoveButton({ clock, slug, disabled }: { clock: Clock; slug: string; disabled: boolean }) {
  const [said, setSaid] = useState<Said>(null);
  const remove = async () => {
    if (!window.confirm('Take this app off the clock? Your code stays saved here.')) return;
    setSaid({ tone: 'busy', text: 'Taking it off...' });
    const answer = await clock.run('remove', { slug });
    setSaid({ tone: answer.ok ? 'ok' : 'bad', text: answer.message });
  };
  return (
    <>
      <Btn tone="red" disabled={disabled || said?.tone === 'busy'} onClick={() => void remove()}>REMOVE FROM CLOCK</Btn>
      {said && <Note tone={said.tone} className="col-span-2">{said.text}</Note>}
    </>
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

function Small() {
  const { progress, loaded } = usePixelProgress();
  const done = progress.buildDone.length;
  const xp = totalXp(progress.xp);
  const bars = [
    { href: '/pixel-clock/build', label: 'BUILD', value: `${done} / ${ALL_ITEM_IDS.length}`, part: done / ALL_ITEM_IDS.length, color: '#E0A800' },
    { href: '/pixel-clock/xp', label: rankFor(xp).rank.name, value: `${xp.toLocaleString('en-US')} XP`, part: xp / XP_MAX, color: '#4A90D9' },
  ];
  return (
    <div className="grid sm:grid-cols-3 gap-4">
      {bars.map((bar) => (
        <Link key={bar.href} href={bar.href} className="block p-3 bg-pixel-black border-4 border-pixel-shadow">
          <span className="flex justify-between gap-2 font-pixel text-[9px] text-gray-200"><span>{loaded ? bar.label : '...'}</span><span>{loaded ? bar.value : ''}</span></span>
          <span className="block mt-3 h-3 bg-[#222]"><span className="block h-full" style={{ width: `${Math.min(100, Math.round(bar.part * 100))}%`, background: bar.color }} /></span>
        </Link>
      ))}
      <Link href="/pixel-clock/live" className="flex items-center justify-center gap-3 p-3 bg-pixel-black border-4 border-pixel-shadow font-pixel text-[9px] text-gray-200">
        <Lock size={18} className="text-[#FFA300]" /> WHAT&apos;S LIVE ON MY CLOCK
      </Link>
    </div>
  );
}
