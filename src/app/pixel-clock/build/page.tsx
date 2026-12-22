'use client';

import { useState } from 'react';
import { Check } from 'lucide-react';
import { PageTitle } from '@/components/pixelClock/PixelClockNav';
import { SaveNote } from '@/components/pixelClock/SaveNote';
import { CHAPTERS, boldParts, type BookItem } from '@/lib/pixelClock/book';
import { usePixelProgress } from '@/lib/pixelClock/useProgress';

function Rich({ html }: { html: string }) {
  return <>{boldParts(html).map((part, i) => part.bold ? <b key={i} className="text-white">{part.text}</b> : <span key={i}>{part.text}</span>)}</>;
}

export default function BuildTrackerPage() {
  const { progress, loaded, update, saveState, signedIn } = usePixelProgress();
  const [chapterKey, setChapterKey] = useState('build');
  const done = new Set(progress.buildDone);
  const chapter = CHAPTERS.find((c) => c.key === chapterKey) ?? CHAPTERS[0];
  const total = CHAPTERS.reduce((n, c) => n + c.items.length, 0);

  const toggle = (id: string) => {
    const next = new Set(done);
    if (next.has(id)) next.delete(id); else next.add(id);
    update({ buildDone: [...next] });
  };

  return (
    <>
      <PageTitle title="BUILD TRACKER" sub={`${done.size} of ${total} done. Tick a step when every CHECK IT box is true.`} />
      <SaveNote state={saveState} signedIn={signedIn} />
      <div className="flex flex-wrap justify-center gap-2 mb-6" role="tablist" aria-label="Chapters">
        {CHAPTERS.map((c) => {
          const count = c.items.filter((i) => done.has(i.id)).length;
          const active = c.key === chapter.key;
          return (
            <button key={c.key} type="button" role="tab" aria-selected={active} onClick={() => setChapterKey(c.key)}
              className={`px-3 py-2 border-4 border-pixel-black font-pixel text-[10px] ${active ? 'text-pixel-black' : 'text-white opacity-80'}`}
              style={{ background: active ? c.color : '#2d2d2d', boxShadow: '3px 3px 0 #000' }}>
              {c.title} {count}/{c.items.length}
            </button>
          );
        })}
      </div>
      <p className="font-lcd text-gray-300 text-lg text-center mb-4">{chapter.blurb}</p>
      <div className="h-4 mb-6 bg-[#222] border-2 border-pixel-shadow" aria-hidden>
        <div className="h-full transition-all" style={{ width: `${(chapter.items.filter((i) => done.has(i.id)).length / chapter.items.length) * 100}%`, background: chapter.color }} />
      </div>
      <ol className="space-y-5">
        {chapter.items.map((item) => (
          <StepCard key={item.id} item={item} color={chapter.color} done={done.has(item.id)} disabled={!loaded} onToggle={() => toggle(item.id)} />
        ))}
      </ol>
    </>
  );
}

function StepCard({ item, color, done, disabled, onToggle }: { item: BookItem; color: string; done: boolean; disabled: boolean; onToggle: () => void }) {
  return (
    <li className={`bg-pixel-black border-4 ${done ? 'border-foamy-green' : 'border-pixel-shadow'}`} style={{ boxShadow: `5px 5px 0 ${done ? '#98D8AA' : color}` }}>
      <div className="flex items-center gap-3 p-3 border-b-4 border-pixel-shadow">
        <span className="font-pixel text-[10px] px-2 py-1 text-pixel-black" style={{ background: color }}>{item.label}</span>
        <h2 className="font-pixel text-white text-xs md:text-sm flex-1">{item.title}</h2>
        {item.who && <span className="font-pixel text-[8px] text-gray-300 border-2 border-pixel-shadow px-2 py-1">{item.who}</span>}
      </div>
      <div className="grid md:grid-cols-[minmax(0,240px)_1fr] gap-4 p-4">
        {item.img ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={item.img} alt={`Picture for ${item.title}`} loading="lazy" className="w-full bg-white border-2 border-pixel-shadow" />
        ) : <div className="hidden md:block" />}
        <div className="font-lcd text-gray-200 text-lg leading-snug">
          {item.need.length > 0 && <p className="text-gray-400 mb-2"><span className="font-pixel text-[9px] text-sunset-orange mr-2">YOU NEED</span>{item.need.join(' · ')}</p>}
          {item.do.length > 0 && <ol className="list-decimal pl-6 space-y-1">{item.do.map((line, i) => <li key={i}><Rich html={line} /></li>)}</ol>}
          {item.note && <p className="mt-2 text-ocean-blue">{item.note}</p>}
          {item.check.length > 0 && (
            <div className="mt-3 p-2 border-2 border-dashed border-foamy-green/60">
              <div className="font-pixel text-[9px] text-foamy-green mb-1">CHECK IT</div>
              <ul className="space-y-1">{item.check.map((c, i) => <li key={i}>☐ {c}</li>)}</ul>
            </div>
          )}
          {item.stuck && <p className="mt-2 text-yellow-300"><b>Stuck?</b> {item.stuck}</p>}
        </div>
      </div>
      <div className="px-4 pb-4">
        <button type="button" onClick={onToggle} disabled={disabled} aria-pressed={done}
          className={`w-full py-3 border-4 border-pixel-black font-pixel text-xs flex items-center justify-center gap-2 disabled:opacity-50 ${done ? 'bg-foamy-green text-pixel-black' : 'bg-[#333] text-white hover:bg-[#444]'}`}>
          {done ? <><Check size={16} /> DONE!</> : 'TAP WHEN DONE'}
        </button>
      </div>
    </li>
  );
}
