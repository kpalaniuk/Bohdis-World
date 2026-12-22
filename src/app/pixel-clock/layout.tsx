import type { Metadata } from 'next';
import { PixelClockNav } from '@/components/pixelClock/PixelClockNav';

export const metadata: Metadata = {
  title: "Pixel Clock - Bohdi's World",
  description: 'Build tracker, PixelOS in the browser, make your own app, XP and the FIX IT helper for Bohdi\'s Pixel Clock.',
};

export default function PixelClockLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen p-4 md:p-8">
      <div className="max-w-5xl mx-auto">
        <PixelClockNav />
        {children}
      </div>
    </div>
  );
}
