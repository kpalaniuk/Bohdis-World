'use client';

import { useState } from 'react';
import { PageTitle } from '@/components/pixelClock/PixelClockNav';
import { FIX, boldParts, type FixSymptom } from '@/lib/pixelClock/book';

function Rich({ html }: { html: string }) {
  return <>{boldParts(html).map((part, i) => part.bold ? <b key={i} className="text-white">{part.text}</b> : <span key={i}>{part.text}</span>)}</>;
}

export default function FixItPage() {
  const [areaIndex, setAreaIndex] = useState<number | null>(null);
  const [symptom, setSymptom] = useState<FixSymptom | null>(null);
  const [step, setStep] = useState(0);
  const [fixed, setFixed] = useState(false);
  const area = areaIndex === null ? null : FIX.areas[areaIndex];

  const start = (s: FixSymptom) => { setSymptom(s); setStep(0); setFixed(false); };
  const restart = () => { setAreaIndex(null); setSymptom(null); setStep(0); setFixed(false); };

  return (
    <>
      <PageTitle title="FIX IT" sub="Something isn't working? That's normal. Engineers call it debugging." />
      <section className="p-4 mb-6 bg-pixel-black border-4 border-ocean-blue">
        <h2 className="font-pixel text-[10px] text-ocean-blue mb-2">HOW ENGINEERS DEBUG</h2>
        <ol className="list-decimal pl-6 font-lcd text-lg text-gray-200 space-y-1">{FIX.rules.map((r, i) => <li key={i}><Rich html={r} /></li>)}</ol>
      </section>

      {!symptom && (
        <>
          <h2 className="font-pixel text-xs text-white mb-3">{area ? '2. WHAT DO YOU SEE?' : '1. WHERE IS THE PROBLEM?'}</h2>
          {!area ? (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {FIX.areas.map((a, i) => (
                <button key={a.area} type="button" onClick={() => setAreaIndex(i)}
                  className="p-4 text-left bg-pixel-black border-4 border-pixel-shadow hover:border-foamy-green" style={{ boxShadow: '4px 4px 0 #444' }}>
                  <div className="font-pixel text-[10px] text-foamy-green">{a.area}</div>
                  <div className="font-lcd text-gray-300 text-base mt-1">{a.symptoms.map((s) => s.title.replace(/<[^>]+>/g, '')).slice(0, 2).join(' · ')}{a.symptoms.length > 2 ? ' ...' : ''}</div>
                </button>
              ))}
            </div>
          ) : (
            <div className="space-y-2">
              {area.symptoms.map((s) => (
                <button key={s.id} type="button" onClick={() => start(s)}
                  className="w-full p-3 text-left bg-pixel-black border-4 border-pixel-shadow hover:border-foamy-green font-lcd text-xl text-white">
                  {s.title.replace(/<[^>]+>/g, '')}
                </button>
              ))}
              <button type="button" onClick={restart} className="font-lcd text-gray-400 underline mt-2">← pick another area</button>
            </div>
          )}
        </>
      )}

      {symptom && (
        <section className="p-5 bg-pixel-black border-4 border-foamy-green" style={{ boxShadow: '6px 6px 0 #2d2d2d' }} aria-live="polite">
          <div className="font-pixel text-[9px] text-gray-400">{area?.area}</div>
          <h2 className="font-lcd text-2xl text-white mt-1">{symptom.title.replace(/<[^>]+>/g, '')}</h2>
          {fixed ? (
            <div className="text-center py-6">
              <div className="font-pixel text-foamy-green text-lg">YOU FIXED IT!</div>
              <p className="font-lcd text-gray-200 text-xl mt-2">Write down what it was on the Inventor&apos;s page. Real engineers keep notes.</p>
            </div>
          ) : step < symptom.steps.length ? (
            <>
              <div className="flex gap-1 my-3" aria-label={`Check ${step + 1} of ${symptom.steps.length}`}>
                {symptom.steps.map((_, i) => <span key={i} className={`h-3 flex-1 ${i <= step ? 'bg-foamy-green' : 'bg-[#333]'}`} />)}
              </div>
              <div className="font-pixel text-[10px] text-sunset-orange">CHECK {step + 1} OF {symptom.steps.length}</div>
              <p className="font-lcd text-2xl text-gray-100 mt-2 leading-snug" data-testid="fix-step"><Rich html={symptom.steps[step]} /></p>
              <div className="grid sm:grid-cols-2 gap-3 mt-5">
                <button type="button" onClick={() => setFixed(true)} className="py-3 bg-foamy-green text-pixel-black border-4 border-pixel-black font-pixel text-xs">THAT FIXED IT!</button>
                <button type="button" onClick={() => setStep(step + 1)} className="py-3 bg-[#333] text-white border-4 border-pixel-black font-pixel text-xs">STILL BROKEN → NEXT CHECK</button>
              </div>
              {step > 0 && <button type="button" onClick={() => setStep(step - 1)} className="font-lcd text-gray-400 underline mt-3">← back one check</button>}
            </>
          ) : (
            <div className="py-4">
              <div className="font-pixel text-sunset-orange text-sm">STILL STUCK?</div>
              <p className="font-lcd text-gray-200 text-xl mt-2">You checked everything on the list. Write down what you saw and what you tried, then get Dad. Some bugs need two engineers!</p>
            </div>
          )}
          {symptom.tip && <p className="font-lcd text-ocean-blue text-lg mt-4">💡 {symptom.tip}</p>}
          <button type="button" onClick={restart} className="mt-5 font-pixel text-[10px] text-gray-300 border-2 border-pixel-shadow px-3 py-2">START OVER</button>
        </section>
      )}
    </>
  );
}
