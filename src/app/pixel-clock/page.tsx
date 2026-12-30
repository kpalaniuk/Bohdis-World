'use client';

import { useEffect } from 'react';
import { Dashboard, DashboardShadow } from '@/components/pixelClock/Dashboard';
import { Landing } from '@/components/pixelClock/Landing';
import { useAuth } from '@/contexts/AuthContext';
import { rememberPlayer } from '@/lib/pixelClock/early';

/**
 * The server doesn't know who is looking, so its page holds both: the open page, and the shadow of the dashboard.
 * A line of script in <head> (EARLY_SCRIPT) knows if somebody was logged in here last time and shows the right one.
 */
export default function PixelClockHome() {
  const { isLoaded, isSignedIn } = useAuth();
  useEffect(() => { if (isLoaded) rememberPlayer(isSignedIn); }, [isLoaded, isSignedIn]);
  return (
    <div data-no-jump>
      <h1 className="mb-4 text-center font-pixel text-foamy-green text-base md:text-xl leading-relaxed" style={{ textShadow: '3px 3px 0px #000' }}>BOHDI&apos;S PIXEL CLOCK</h1>
      <div data-when={isLoaded ? undefined : 'guest'}>{(!isLoaded || !isSignedIn) && <Landing />}</div>
      {!isLoaded ? <div data-when="player"><DashboardShadow /></div> : isSignedIn && <Dashboard />}
    </div>
  );
}
