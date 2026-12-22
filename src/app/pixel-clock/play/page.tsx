'use client';

import { PageTitle } from '@/components/pixelClock/PixelClockNav';
import { PixelOSPlayer } from '@/components/pixelClock/PixelOSPlayer';

export default function PlayPixelOSPage() {
  return (
    <>
      <PageTitle title="PLAY PIXELOS" sub="The real Pixel Clock software, running in your browser. Same code as the clock!" />
      <PixelOSPlayer />
      <div className="mt-6 grid md:grid-cols-2 gap-4 font-lcd text-lg text-gray-200">
        <div className="p-4 bg-pixel-black border-4 border-pixel-shadow">
          <h2 className="font-pixel text-[10px] text-foamy-green mb-2">MATH RACE: DAD VS BOHDI</h2>
          Pick <b>2 PLAYERS</b>. Player 1 answers with T F G H, player 2 with I J K L, in the same spot as the answer on the screen.
          First right answer scores. A wrong answer locks you out for that round!
        </div>
        <div className="p-4 bg-pixel-black border-4 border-pixel-shadow">
          <h2 className="font-pixel text-[10px] text-foamy-green mb-2">HOW IT WORKS</h2>
          The clock&apos;s Python code runs here with pretend parts: a pretend screen (the dots above), pretend controllers
          (your keys and taps) and a pretend speaker. High scores and your Paint picture stay on this device.
        </div>
      </div>
    </>
  );
}
