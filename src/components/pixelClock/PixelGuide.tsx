'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { List, Play, Printer, Search, X } from 'lucide-react';
import { GUIDE, NEWS_ID, countRows, playHref, searchGuide, searchWords, type GuideSection } from '@/lib/pixelClock/guide';
import { ControllerMap } from './ControllerMap';
import { GroupTable, KeyCap, Pictures } from './GuideParts';
import './guide.css';

const CARD = 'p-4 sm:p-5 bg-pixel-black border-4 border-pixel-shadow';
const INDEX = [...GUIDE.sections.map(({ id, title, icon }) => ({ id, title, icon })), { id: NEWS_ID, title: "WHAT'S NEW", icon: '✨' }];
const IDEAS = ['volume', 'undo', 'snooze', 'alarm', 'quit', 'pause', 'help'];

const niceDate = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });

export function PixelGuide() {
  const [query, setQuery] = useState('');
  const [menu, setMenu] = useState(false);
  const [here, setHere] = useState(INDEX[0].id);
  // The pictures you see come first. The others follow, so that printing has them all.
  useEffect(() => {
    const timer = setTimeout(() => document.querySelectorAll<HTMLImageElement>('[data-shot] img').forEach((img) => { img.loading = 'eager'; }), 3000);
    return () => clearTimeout(timer);
  }, []);
  // He can type before our JavaScript is there: take that word over.
  useEffect(() => {
    const timer = setTimeout(() => { if (box.current?.value) setQuery(box.current.value); });
    return () => clearTimeout(timer);
  }, []);
  const box = useRef<HTMLInputElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const words = searchWords(query);
  const searching = words.length > 0;
  const hits = searching ? searchGuide(query) : [];
  const count = countRows(hits);

  // The page is drawn after the site's front gate, so the browser can't jump to #snake by itself.
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (id) document.getElementById(id)?.scrollIntoView();
  }, []);

  // Which section are you reading? (Marked in the index.)
  useEffect(() => {
    if (searching) return;
    const look = () => {
      const passed = INDEX.filter(({ id }) => (document.getElementById(id)?.getBoundingClientRect().top ?? Infinity) < 220);
      setHere(passed.at(-1)?.id ?? INDEX[0].id);
    };
    look();
    window.addEventListener('scroll', look, { passive: true });
    return () => window.removeEventListener('scroll', look);
  }, [searching]);

  /** Every link to a section: close the index, forget the search, then jump. */
  const go = (event: React.MouseEvent) => {
    const link = (event.target as Element).closest<HTMLAnchorElement>('a[href^="#"]');
    if (!link || event.metaKey || event.ctrlKey) return;
    event.preventDefault();
    const id = link.hash.slice(1);
    flushSync(() => { setQuery(''); setMenu(false); });
    const target = document.getElementById(id);
    target?.scrollIntoView();
    target?.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
    window.history.replaceState(window.history.state, '', `#${id}`);
  };

  const print = () => {
    flushSync(() => { setQuery(''); setMenu(false); });
    window.print();
  };

  const index = (label: string, columns = '') => (
    <nav aria-label={label}>
      <ol className={columns}>
        {INDEX.map(({ id, title, icon }) => (
          <li key={id} className="break-inside-avoid">
            <a href={`#${id}`} aria-current={here === id && !searching ? 'location' : undefined}
              className={`flex items-center gap-2 min-h-11 lg:min-h-9 px-2 font-pixel text-[10px] leading-snug border-l-4 ${here === id && !searching ? 'border-foamy-green text-foamy-green' : 'border-transparent text-gray-200 hover:text-foamy-green'}`}>
              <span aria-hidden className="w-6 text-center text-base">{icon}</span>{title}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );

  return (
    <div data-guide data-no-jump onClick={go} className="lg:grid lg:grid-cols-[230px_minmax(0,1fr)] lg:gap-6 lg:items-start">
      <div data-toolbar className="sticky top-16 z-30 -mx-4 px-4 py-2 mb-4 bg-pixel-black border-b-4 border-pixel-shadow lg:mx-0 lg:top-20 lg:p-3 lg:border-4 lg:mb-0 lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto"
        onKeyDown={(event) => { if (event.key === 'Escape' && menu) { setMenu(false); menuButton.current?.focus(); } }}>
        <div className="flex gap-2">
          <div role="search" className="relative flex-1 min-w-0">
            <Search size={18} aria-hidden className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input ref={box} type="search" value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Search the guide" placeholder="Search"
              autoCapitalize="none" autoCorrect="off" enterKeyHint="search"
              className="w-full h-11 pl-10 pr-10 bg-black border-4 border-pixel-shadow focus:border-foamy-green font-lcd text-xl text-white placeholder:text-gray-400 [&::-webkit-search-cancel-button]:hidden" />
            {query && (
              <button type="button" aria-label="Clear the search" onClick={() => { setQuery(''); box.current?.focus(); }} className="absolute right-0 top-0 h-11 w-11 flex items-center justify-center text-gray-200">
                <X size={18} />
              </button>
            )}
          </div>
          <button ref={menuButton} type="button" aria-expanded={menu} aria-controls="guide-menu" onClick={() => setMenu(!menu)}
            className="lg:hidden flex items-center gap-2 h-11 px-3 bg-foamy-green text-pixel-black font-pixel text-[10px]">
            {menu ? <X size={16} /> : <List size={16} />} INDEX
          </button>
        </div>
        <div id="guide-menu" className={`${menu ? 'block' : 'hidden'} lg:block mt-2 max-h-[65vh] lg:max-h-none overflow-y-auto`}>
          {index('Guide index', 'grid grid-cols-2 lg:grid-cols-1')}
        </div>
      </div>

      <div className="min-w-0">
        <p role="status" className="sr-only">{searching ? `${count} found` : ''}</p>
        {searching ? (
          <div data-testid="guide-results" className={CARD}>
            <h2 className="font-pixel text-xs text-white mb-3">{count ? `${count} FOUND` : 'NOTHING FOUND'}</h2>
            {!count && <p className="font-lcd text-xl text-gray-200">Try one short word, like <Ideas onPick={setQuery} /></p>}
            {hits.map(({ section, groups }) => (
              <div key={section.id} className="mb-6">
                <h3 className="font-pixel text-[11px] mb-2"><a href={`#${section.id}`} className="text-[#7db8f0] underline underline-offset-4"><span aria-hidden>{section.icon} </span>{section.title}</a></h3>
                <div className="space-y-4">{groups.map((group) => <GroupTable key={group.when} group={group} words={words} label={`${section.title}: ${group.when}`} />)}</div>
              </div>
            ))}
          </div>
        ) : (
          <>
            <div data-print-index className={`${CARD} mb-6 lg:hidden`}>
              <h2 className="font-pixel text-xs text-white mb-2">INDEX</h2>
              {index('All sections', 'grid grid-cols-2 sm:grid-cols-3')}
            </div>
            <div data-tools className="print:hidden flex flex-wrap items-center justify-between gap-3 mb-6 font-lcd text-xl text-gray-100">
              <p className="bg-pixel-black px-3 py-1">Try searching: <Ideas onPick={setQuery} /></p>
              <button type="button" onClick={print} className="flex items-center gap-2 min-h-11 px-3 bg-pixel-black border-4 border-pixel-shadow font-pixel text-[10px] text-gray-200 hover:border-foamy-green">
                <Printer size={16} /> PRINT
              </button>
            </div>
            {GUIDE.sections.map((section) => <Section key={section.id} section={section} />)}
            <section id={NEWS_ID} aria-labelledby={`${NEWS_ID}-title`} className={`${CARD} mb-6 scroll-mt-36 lg:scroll-mt-20`}>
              <h2 id={`${NEWS_ID}-title`} tabIndex={-1} className="font-pixel text-sm text-white outline-none"><span aria-hidden>✨ </span>WHAT&apos;S NEW</h2>
              {GUIDE.whatsNew.map((news) => (
                <div key={news.date} className="mt-4">
                  <h3 className="font-pixel text-[10px] text-foamy-green"><time dateTime={news.date}>{niceDate(news.date)}</time>: {news.title}</h3>
                  <ul className="mt-2 pl-6 list-disc font-lcd text-xl leading-snug text-gray-100">{news.items.map((item) => <li key={item}>{item}</li>)}</ul>
                </div>
              ))}
            </section>
          </>
        )}
      </div>
    </div>
  );
}

function Ideas({ onPick }: { onPick: (word: string) => void }) {
  return <>{IDEAS.map((word) => <button key={word} type="button" onClick={() => onPick(word)} className="min-h-9 px-2 underline underline-offset-4 text-foamy-green">{word}</button>)}</>;
}

function Section({ section }: { section: GuideSection }) {
  const play = playHref(section);
  const quick = section.id === 'quick-start';
  return (
    <section id={section.id} aria-labelledby={`${section.id}-title`} className={`${CARD} mb-6 scroll-mt-36 lg:scroll-mt-20`} style={quick ? { borderColor: '#98D8AA' } : undefined}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id={`${section.id}-title`} tabIndex={-1} className="font-pixel text-sm text-white outline-none"><span aria-hidden>{section.icon} </span>{section.title}</h2>
        {play && (
          <Link href={play} className="print:hidden flex items-center gap-2 min-h-11 px-3 bg-ocean-blue border-4 border-pixel-black font-pixel text-[9px] text-white" style={{ boxShadow: '3px 3px 0 #000' }}>
            <Play size={14} aria-hidden /> TRY IT HERE<span className="sr-only">: {section.title}</span>
          </Link>
        )}
      </div>
      <p className="mt-2 font-lcd text-xl leading-snug text-gray-200">{section.blurb}</p>
      {section.id === 'controller' && <ControllerMap />}
      <Pictures section={section} />
      {section.steps && <ol className="my-4 pl-7 list-decimal space-y-1 font-lcd text-xl leading-snug text-gray-100">{section.steps.map((step) => <li key={step}>{step}</li>)}</ol>}
      {quick ? <QuickRules section={section} /> : (
        <div data-groups className="mt-4 space-y-6">{section.groups.map((group) => <GroupTable key={group.when} group={group} label={`${section.title}: ${group.when}`} />)}</div>
      )}
      {section.tips && (
        <ul data-tips aria-label="Tips" className="mt-5 p-3 bg-black/50 border-l-4 border-[#FFD000] space-y-2 font-lcd text-xl leading-snug text-gray-100">
          {section.tips.map((tip) => <li key={tip}><span aria-hidden>💡 </span>{tip}</li>)}
        </ul>
      )}
      {section.links?.map((link) => (
        <Link key={link.href} href={link.href} className="print:hidden inline-flex items-center min-h-11 mt-4 px-3 bg-foamy-green text-pixel-black font-pixel text-[10px] leading-relaxed">{link.text}</Link>
      ))}
    </section>
  );
}

/** The six rules, big: this is what you need 90% of the time. */
function QuickRules({ section }: { section: GuideSection }) {
  const [rules, rest] = section.groups;
  return (
    <>
      <ul data-quick className="mt-4 grid grid-cols-1 min-[480px]:grid-cols-2 xl:grid-cols-3 gap-3">
        {rules.rows.map((row) => (
          <li key={row.does} className="flex items-center gap-3 p-3 bg-black/50 border-2 border-pixel-shadow">
            <span className="shrink-0 w-[84px] flex justify-center">{row.keys?.map((k) => <KeyCap key={k} k={k} />)}</span>
            <span className="font-lcd text-xl leading-tight text-white">{row.does}</span>
          </li>
        ))}
      </ul>
      <div className="mt-5"><GroupTable group={rest} label={`${section.title}: ${rest.when}`} /></div>
    </>
  );
}
