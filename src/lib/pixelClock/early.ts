// What the Pixel Clock pages ask the site before any of our JavaScript is there. Saves a slow iPad two round trips.

const PLAYER = 'pixel-clock-player';
interface Early { at: number; me?: Promise<unknown>; clock?: Promise<unknown> }
declare global { interface Window { __early?: Early } }

/**
 * Runs in <head>. On a Pixel Clock page: asks who is logged in, and (his dashboard, logged in last time) for the clock.
 * Also tells the CSS what to show first: data-player = the dashboard's shadow, data-gate = nothing until he jumped.
 */
export const EARLY_SCRIPT = `(function(){try{
if(!/^\\/pixel-clock(\\/|$)/.test(location.pathname))return;
var d=document.documentElement.dataset,s=localStorage,g=JSON.parse(s.getItem('bohdi-game')||'{}').state||{};
if(!g.hasCompletedGateEver){d.gate='new';}
var e=window.__early={at:Date.now()},f=function(u,no){return fetch(u,{credentials:'same-origin'}).then(function(r){return r.ok||r.status===no?r.json():null}).catch(function(){return null})};
e.me=f('/api/auth/me',401);
if(s.getItem('${PLAYER}')){d.player='1';}
if(/^\\/pixel-clock\\/?$/.test(location.pathname))e.clock=d.player?f('/api/clock'):e.me.then(function(m){return m&&m.user?f('/api/clock'):null});
}catch(x){}})()`;

/** The early answer, once, and only while it is fresh. Null: ask yourself. */
export async function takeEarly<T>(what: 'me' | 'clock'): Promise<T | null> {
  const early = typeof window === 'undefined' ? undefined : window.__early;
  const answer = early?.[what];
  if (!early || !answer) return null;
  delete early[what];
  return Date.now() - early.at < 10_000 ? (await answer) as T | null : null;
}

/** Was somebody logged in here? Only yes or no; who it is stays in the cookie. */
export function rememberPlayer(yes: boolean) {
  try { if (yes) localStorage.setItem(PLAYER, '1'); else localStorage.removeItem(PLAYER); } catch { /* private mode */ }
}
