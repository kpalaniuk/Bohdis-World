'use client';

// The small pieces of THE GUIDE: key caps, rows, pictures.
import { useEffect, useRef, useState } from 'react';
import { PAL16 } from '@/lib/pixelClock/leds';
import { iconFor, keyName, markParts, picturesFor, rowName, type GuideGroup, type GuideKey, type GuideRow, type GuideSection, type GuideShot } from '@/lib/pixelClock/guide';

export const KEY_COLORS: Partial<Record<GuideKey, string>> = { A: '#FF4B4B', B: '#FFD000', X: '#4C9BFF', Y: '#00D040', '1': '#22c55e', '2': '#22c55e' };
const FACE: Partial<Record<GuideKey, string>> = { UP: '▲', DOWN: '▼', LEFT: '◀', RIGHT: '▶', DPAD: '✚ D-PAD', TILT: 'TILT' };

export function KeyCap({ k }: { k: GuideKey }) {
  const round = k in KEY_COLORS;
  return (
    <span data-keycap title={keyName(k)}
      className={`inline-flex items-center justify-center border-2 border-black font-pixel text-[11px] leading-none ${round ? 'w-9 h-9 rounded-full text-black' : 'h-8 min-w-8 px-2 rounded text-white bg-[#55555f]'}`}
      style={round ? { background: KEY_COLORS[k] } : undefined}>
      {FACE[k] ?? k}
    </span>
  );
}

export function RowKeys({ row, words = [] }: { row: GuideRow; words?: string[] }) {
  if (row.label) return <Marked text={row.label} words={words} />;
  return (
    <>
      <span className="sr-only">{rowName(row)}</span>
      <span aria-hidden className="flex flex-wrap items-center gap-x-1 gap-y-1">
        {row.how && <span data-how className="basis-full font-pixel text-[9px] leading-relaxed text-[#FFD37A]">{row.how}</span>}
        {row.keys?.map((k, i) => (
          <span key={k} className="inline-flex items-center gap-1">
            {i > 0 && <span className="font-lcd text-base text-gray-300">{row.join ?? 'or'}</span>}
            <KeyCap k={k} />
          </span>
        ))}
      </span>
    </>
  );
}

export function Marked({ text, words }: { text: string; words: string[] }) {
  return <>{markParts(text, words).map((part, i) => (part.hit ? <mark key={i} className="bg-[#FFD000] text-black px-0.5">{part.text}</mark> : part.text))}</>;
}

/** One place ("TITLE SCREEN", "PLAYING") and its buttons. */
export function GroupTable({ group, words = [], label }: { group: GuideGroup; words?: string[]; label: string }) {
  return (
    <table data-group aria-label={label} className="w-full border-collapse font-lcd text-xl leading-snug text-gray-100">
      <caption className="text-left font-pixel text-[10px] leading-relaxed text-foamy-green pb-2 caption-top">{group.when}</caption>
      <thead className="sr-only"><tr><th scope="col">Button</th><th scope="col">What it does</th></tr></thead>
      <tbody>
        {group.rows.map((row, i) => (
          <tr key={i} data-row className="border-t-2 border-pixel-shadow">
            <th scope="row" className={`${row.label ? 'text-white' : ''} w-[42%] sm:w-[34%] py-2 pr-3 text-left align-middle font-normal`}><RowKeys row={row} words={words} /></th>
            <td className="py-2 align-middle"><Marked text={row.does} words={words} /></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** A 16x16 PixelOS icon as LEDs: the stand-in when there is no picture. */
export function LedIcon({ rows, label }: { rows: string[]; label: string }) {
  return (
    <svg viewBox="-3 -3 22 22" role={label ? 'img' : undefined} aria-hidden={!label} aria-label={label || undefined} className="block w-full bg-black border-4 border-pixel-shadow">
      {rows.flatMap((line, y) => [...line].map((c, x) => (c === '.' ? null : <circle key={`${x}-${y}`} cx={x + 0.5} cy={y + 0.5} r={0.42} fill={PAL16[parseInt(c, 16)]} />)))}
    </svg>
  );
}

function Shot({ shot, onMissing }: { shot: GuideShot; onMissing: () => void }) {
  const img = useRef<HTMLImageElement>(null);
  // It can fail before our JavaScript is there, and then onError never hears of it: ask once more.
  useEffect(() => { const { current } = img; if (current?.complete && !current.naturalWidth) current.src = shot.src; }, [shot.src]);
  return (
    <figure data-shot>
      {/* eslint-disable-next-line @next/next/no-img-element -- small pixel art: must stay lossless and sharp */}
      <img ref={img} src={shot.src} loading="lazy" width={320} height={320} alt={`The clock's screen. ${shot.caption}`} onError={onMissing} className="block w-full h-auto bg-black border-4 border-pixel-shadow" />
      <figcaption className="mt-1 font-lcd text-base leading-tight text-gray-300">{shot.caption}</figcaption>
    </figure>
  );
}

const GRID = 'grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3';

export function Pictures({ section }: { section: GuideSection }) {
  const [missing, setMissing] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const there = (shots: GuideShot[]) => shots.filter((shot) => !missing.includes(shot.name));
  const all = picturesFor(section);
  const main = there(all.main);
  const more = there(all.more);
  const show = (shot: GuideShot) => <Shot key={shot.name} shot={shot} onMissing={() => setMissing((names) => [...names, shot.name])} />;
  if (!main.length) {
    const icon = iconFor(section.app);
    return icon && <div className="w-28 my-4"><LedIcon rows={icon} label={`The ${section.title} icon`} /></div>;
  }
  return (
    <div className="my-4" data-pictures>
      <div className={GRID}>{main.map(show)}</div>
      {more.length > 0 && (
        <div className="print:hidden mt-3">
          <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}
            className="min-h-11 px-3 border-2 border-pixel-shadow font-pixel text-[9px] text-gray-200 hover:border-foamy-green">
            {open ? 'FEWER PICTURES' : `${more.length} MORE PICTURE${more.length > 1 ? 'S' : ''}`}
          </button>
          {open && <div className={`${GRID} mt-3`}>{more.map(show)}</div>}
        </div>
      )}
    </div>
  );
}
