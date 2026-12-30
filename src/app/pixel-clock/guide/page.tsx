import type { Metadata } from 'next';
import { PageTitle } from '@/components/pixelClock/PixelClockNav';
import { PixelGuide } from '@/components/pixelClock/PixelGuide';

export const metadata: Metadata = {
  title: "The Guide - Bohdi's Pixel Clock",
  description: 'Every button in every app of the Pixel Clock: search it, tap the controller, or print it.',
};

export default function GuidePage() {
  return (
    <>
      <PageTitle title="THE GUIDE" sub="Which button does what? Search it, tap the controller, or pick an app." />
      <PixelGuide />
    </>
  );
}
