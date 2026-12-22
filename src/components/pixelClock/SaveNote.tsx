'use client';

import Link from 'next/link';
import type { SaveState } from '@/lib/pixelClock/useProgress';

export function SaveNote({ state, signedIn }: { state: SaveState; signedIn: boolean }) {
  if (!signedIn) {
    return (
      <p className="text-center mb-4">
        <span className="inline-block font-lcd text-yellow-300 bg-pixel-black px-3 py-1 border-2 border-pixel-shadow">
          Saved on this device only. <Link href="/sign-in" className="underline text-foamy-green">Sign in</Link> to keep it in your account.
        </span>
      </p>
    );
  }
  const text = { idle: 'Saved to your account', saving: 'Saving...', saved: 'Saved to your account ✓', error: "Couldn't save. Check the Wi-Fi.", local: 'Saved on this device' }[state];
  return (
    <p role="status" className="text-center mb-4">
      <span className={`inline-block font-lcd bg-pixel-black px-3 py-1 border-2 border-pixel-shadow ${state === 'error' ? 'text-red-300' : 'text-gray-300'}`}>{text}</span>
    </p>
  );
}
