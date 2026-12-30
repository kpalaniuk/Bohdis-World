'use client';

import { useState, useCallback, useEffect } from 'react';
import dynamic from 'next/dynamic';
import { usePathname } from 'next/navigation';
import { useGameStore } from '@/stores/gameStore';
import { NavBar } from './NavBar';

const RunnerGame = dynamic(() => import('./game/RunnerGame'), { ssr: false });
const GateOverlay = dynamic(() => import('./game/GateOverlay').then((m) => m.GateOverlay), { ssr: false });

interface GameWrapperProps {
  children: React.ReactNode;
}

export function GameWrapper({ children }: GameWrapperProps) {
  const { isUnlocked, jumpCount, incrementJumpCount, hasCompletedGateEver } = useGameStore();
  const [siteUnlocked, setSiteUnlocked] = useState(false);
  const [isClient, setIsClient] = useState(false);
  // The Pixel Clock pages have their own background, and come ready-made from the server: you see them before any script runs.
  const pathname = usePathname() ?? '';
  const clockPage = pathname === '/pixel-clock' || pathname.startsWith('/pixel-clock/');

  // Hydration fix
  useEffect(() => {
    setIsClient(true);
    // Check if already unlocked from localStorage
    // (straight from the store: during hydration the hook still has the server's answer, and the page would be taken away and built again)
    if (hasCompletedGateEver || useGameStore.getState().hasCompletedGateEver) {
      setSiteUnlocked(true);
    }
  }, [hasCompletedGateEver]);

  const handleObstacleCleared = useCallback(() => {
    // This is called from RunnerGame when an obstacle is passed
    // Only increment if gate is still active (not unlocked)
    if (!siteUnlocked && !isUnlocked) {
      incrementJumpCount();
    }
  }, [siteUnlocked, isUnlocked, incrementJumpCount]);

  // GateOverlay now controls the unlock flow (including login screen)
  // No automatic unlock here - let GateOverlay handle it via onUnlock callback

  const handleUnlock = useCallback(() => {
    setSiteUnlocked(true);
  }, []);

  // Check if already unlocked (from store)
  const showContent = isUnlocked || siteUnlocked;

  // Prevent hydration mismatch
  if (!isClient && !clockPage) {
    return (
      <div className="min-h-screen bg-pixel-black flex flex-col items-center justify-center gap-4 px-4 text-center">
        <h1 className="font-pixel text-foamy-green text-lg">BOHDI&apos;S WORLD</h1>
        <p className="font-lcd text-white text-xl max-w-md">
          A student learning project: learning to code and use AI by building math games.
        </p>
        <div className="font-pixel text-foamy-green animate-pulse">LOADING...</div>
      </div>
    );
  }

  return (
    <>
      {/* Background Game (silent). Not behind the Pixel Clock pages: it kept a slow iPad busy. */}
      {/* Canvas handles its own pointer-events based on enableGlobalTouch prop */}
      {isClient && !(clockPage && showContent) && (
        <RunnerGame
          onObstacleCleared={handleObstacleCleared}
          disableSounds={true}
          enableGlobalTouch={!showContent} // Only enable document-level touch during gate phase
        />
      )}

      {/* Gate Overlay - shown until unlocked */}
      {isClient && !showContent && <GateOverlay onUnlock={handleUnlock} />}

      {/* Main Content - only shown after unlock */}
      {(showContent || !isClient) && (
        <div data-before-gate={isClient ? undefined : ''}>
          <NavBar />
          <main className="relative z-10 pt-16 min-h-screen overflow-y-auto">
            {children}
          </main>
        </div>
      )}
    </>
  );
}

export default GameWrapper;

