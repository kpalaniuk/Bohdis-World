'use client';

import { useState, useCallback, useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { useGameStore } from '@/stores/gameStore';
import { RunnerGame } from './game/RunnerGame';
import { GateOverlay } from './game/GateOverlay';
import { NavBar } from './NavBar';

interface GameWrapperProps {
  children: React.ReactNode;
}

export function GameWrapper({ children }: GameWrapperProps) {
  const { isUnlocked, jumpCount, incrementJumpCount, hasCompletedGateEver } = useGameStore();
  const [siteUnlocked, setSiteUnlocked] = useState(false);
  const [isClient, setIsClient] = useState(false);
  const pathname = usePathname();

  // Hydration fix
  useEffect(() => {
    setIsClient(true);
    // Check if already unlocked from localStorage
    if (hasCompletedGateEver) {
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
  // An open game covers the whole screen: the runner behind it would only use up the battery.
  const covered = showContent && /^\/games\/[^/]+/.test(pathname ?? '');

  // Prevent hydration mismatch
  if (!isClient) {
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
      {/* Background Game - always running (silent) */}
      {/* Canvas handles its own pointer-events based on enableGlobalTouch prop */}
      {!covered && <RunnerGame 
        onObstacleCleared={handleObstacleCleared} 
        disableSounds={true} 
        enableGlobalTouch={!showContent} // Only enable document-level touch during gate phase
      />}

      {/* Gate Overlay - shown until unlocked */}
      {!showContent && <GateOverlay onUnlock={handleUnlock} />}

      {/* Main Content - only shown after unlock */}
      {showContent && (
        <>
          <NavBar />
          <main className="relative z-10 pt-16 min-h-screen overflow-y-auto">
            {children}
          </main>
        </>
      )}
    </>
  );
}

export default GameWrapper;

