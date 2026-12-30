import type { Metadata } from 'next';
import { PixelClockNav } from '@/components/pixelClock/PixelClockNav';

export const metadata: Metadata = {
  title: "Pixel Clock - Bohdi's World",
  description: 'Bohdi\'s Pixel Clock: play its games in the browser, read the guide, make your own app and put it on the real clock.',
};

export default function PixelClockLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen p-4 md:px-8">
      <div className="pc-sky fixed inset-0 print:hidden" aria-hidden />
      <div className="relative max-w-5xl mx-auto">
        <PixelClockNav />
        {children}
      </div>
    </div>
  );
}
