'use client';

import { PageTitle } from '@/components/pixelClock/PixelClockNav';
import { SaveNote } from '@/components/pixelClock/SaveNote';
import { MISSIONS, PUZZLE_XP, QUIZ_XP, RACES, RACE_XP, RANKS, XP_MAX, missionsDone, rankFor, totalXp, type XpState } from '@/lib/pixelClock/missions';
import { usePixelProgress } from '@/lib/pixelClock/useProgress';

export default function XpPage() {
  const { progress, loaded, update, saveState, signedIn } = usePixelProgress();
  const xp = progress.xp;
  const total = totalXp(xp);
  const { rank, next, toNext, progress: toward, index } = rankFor(total);

  const setMission = (i: number, change: Partial<{ quiz: number; puzzle: boolean }>) => {
    const current = xp.missions[String(i)] ?? { quiz: 0, puzzle: false };
    const nextXp: XpState = { ...xp, missions: { ...xp.missions, [String(i)]: { ...current, ...change } } };
    update({ xp: nextXp });
  };
  const setRace = (key: string, won: boolean) => update({ xp: { ...xp, races: { ...xp.races, [key]: won } } });

  return (
    <>
      <PageTitle title="XP & RANK" sub="PIXEL LAB: enter each Boss Quiz score and tick the puzzle when it's solved. Dad checks!" />
      <SaveNote state={saveState} signedIn={signedIn} />

      <section className="p-5 mb-6 bg-pixel-black border-4 border-ocean-blue text-center" style={{ boxShadow: '6px 6px 0 #2d2d2d' }} aria-live="polite">
        <div className="font-pixel text-[10px] text-gray-400">RANK {index + 1} OF {RANKS.length}</div>
        <div className="font-pixel text-foamy-green text-lg md:text-2xl my-2" data-testid="rank-name">{rank.name}</div>
        <div className="font-lcd text-white text-2xl">{total.toLocaleString()} / {XP_MAX.toLocaleString()} XP</div>
        <div className="mt-3 h-5 bg-[#222] border-2 border-pixel-shadow" role="progressbar" aria-label="Progress to next rank" aria-valuenow={Math.round(toward * 100)} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full bg-ocean-blue transition-all" style={{ width: `${toward * 100}%` }} />
        </div>
        <p className="font-lcd text-gray-300 text-lg mt-2">{next ? `${toNext} XP to ${next.name}` : 'Top rank! You are a MASTER INVENTOR.'}</p>
        <div className="flex flex-wrap justify-center gap-1 mt-3">
          {RANKS.map((r, i) => (
            <span key={r.name} className={`px-2 py-1 font-pixel text-[8px] border-2 ${i <= index ? 'bg-foamy-green text-pixel-black border-pixel-black' : 'text-gray-500 border-pixel-shadow'}`}>
              {r.name} {r.xp}
            </span>
          ))}
        </div>
        <p className="font-lcd text-gray-400 mt-2">{missionsDone(xp)} of {MISSIONS.length} missions complete</p>
      </section>

      <div className="overflow-x-auto">
        <table className="w-full font-lcd text-lg text-gray-200 border-4 border-pixel-shadow bg-pixel-black">
          <thead>
            <tr className="font-pixel text-[9px] text-gray-400 text-left">
              <th className="p-2">#</th><th className="p-2">MISSION</th><th className="p-2">BOSS QUIZ (0-{QUIZ_XP})</th><th className="p-2">PUZZLE +{PUZZLE_XP}</th><th className="p-2">BADGE</th>
            </tr>
          </thead>
          <tbody>
            {MISSIONS.map((m, i) => {
              const score = xp.missions[String(i)] ?? { quiz: 0, puzzle: false };
              const earned = score.quiz > 0 && score.puzzle;
              return (
                <tr key={m.name} className="border-t-2 border-pixel-shadow">
                  <td className="p-2 font-pixel text-[10px]">{i}</td>
                  <td className="p-2">{m.name}</td>
                  <td className="p-2">
                    <div className="flex items-center gap-1">
                      <button type="button" aria-label={`Mission ${i} quiz minus 5`} disabled={!loaded} onClick={() => setMission(i, { quiz: Math.max(0, score.quiz - 5) })} className="w-8 h-8 bg-[#333] border-2 border-pixel-black font-pixel text-xs">-</button>
                      <input type="number" inputMode="numeric" min={0} max={QUIZ_XP} step={5} value={score.quiz} disabled={!loaded}
                        aria-label={`Mission ${i} ${m.name} boss quiz score`}
                        onChange={(e) => setMission(i, { quiz: Math.max(0, Math.min(QUIZ_XP, Math.round(Number(e.target.value) || 0))) })}
                        className="w-16 px-1 py-1 bg-black border-2 border-pixel-shadow text-white text-center font-lcd text-lg" />
                      <button type="button" aria-label={`Mission ${i} quiz plus 5`} disabled={!loaded} onClick={() => setMission(i, { quiz: Math.min(QUIZ_XP, score.quiz + 5) })} className="w-8 h-8 bg-[#333] border-2 border-pixel-black font-pixel text-xs">+</button>
                    </div>
                  </td>
                  <td className="p-2">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input type="checkbox" className="w-6 h-6 accent-[#98D8AA]" checked={score.puzzle} disabled={!loaded}
                        onChange={(e) => setMission(i, { puzzle: e.target.checked })} aria-label={`Mission ${i} puzzle solved`} />
                      solved
                    </label>
                  </td>
                  <td className={`p-2 font-pixel text-[9px] ${earned ? 'text-yellow-300' : 'text-gray-600'}`}>{earned ? '★ ' : ''}{m.badge}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <section className="mt-6 p-4 bg-pixel-black border-4 border-pixel-shadow">
        <h2 className="font-pixel text-[10px] text-foamy-green mb-3">DAD VS BOHDI RACES · winner +{RACE_XP} XP</h2>
        <div className="grid sm:grid-cols-3 gap-3">
          {RACES.map((race) => (
            <label key={race.key} className="flex items-center gap-3 p-3 border-2 border-pixel-shadow cursor-pointer font-lcd text-lg text-gray-200">
              <input type="checkbox" className="w-6 h-6 accent-[#98D8AA]" checked={xp.races[race.key] === true} disabled={!loaded}
                onChange={(e) => setRace(race.key, e.target.checked)} />
              <span><b className="text-white">{race.name}</b><br /><span className="text-gray-400 text-base">Bohdi won</span></span>
            </label>
          ))}
        </div>
      </section>
      <p className="font-lcd text-gray-500 text-center mt-4">Answers stay in the book. This page only keeps score.</p>
    </>
  );
}
