'use client';

import Link from 'next/link';
import { BookOpen, Code2, Gamepad2, Hammer, Lock, Trophy, Wrench } from 'lucide-react';
import { BtnLink } from '@/components/pixelClock/bits';
import { Dashboard } from '@/components/pixelClock/Dashboard';
import { PageTitle } from '@/components/pixelClock/PixelClockNav';
import { useAuth } from '@/contexts/AuthContext';

const CARDS = [
  { href: '/pixel-clock/play', icon: Gamepad2, title: 'PLAY IT HERE', text: 'The real clock program, in your browser.', color: '#7B3FBF' },
  { href: '/pixel-clock/guide', icon: BookOpen, title: 'THE GUIDE', text: 'Which button does what? Every game, every button.', color: '#4A90D9' },
  { href: '/pixel-clock/make', icon: Code2, title: 'MAKE AN APP', text: 'Write Python, press RUN, play it.', color: '#00852B' },
  { href: '/pixel-clock/build', icon: Hammer, title: 'BUILD TRACKER', text: 'Print it, solder it, build it, code it.', color: '#E0A800' },
  { href: '/pixel-clock/xp', icon: Trophy, title: 'XP & RANK', text: 'Your PIXEL LAB missions.', color: '#0055BF' },
  { href: '/pixel-clock/live', icon: Lock, title: "WHAT'S LIVE", text: 'Look inside the program on the clock.', color: '#FFA300' },
  { href: '/pixel-clock/fix-it', icon: Wrench, title: 'FIX IT', text: 'Something not working? Start here.', color: '#888888' },
];

export default function PixelClockHome() {
  const { isLoaded, isSignedIn } = useAuth();
  return (
    <div data-no-jump>
      <PageTitle title="BOHDI'S PIXEL CLOCK" sub="4,096 lights and 1 inventor" />
      {!isLoaded ? <p className="text-center font-pixel text-foamy-green text-xs animate-pulse py-16">LOADING...</p> : isSignedIn ? <Dashboard /> : <Landing />}
    </div>
  );
}

function Landing() {
  return (
    <>
      <section className="grid md:grid-cols-[260px_1fr] gap-6 items-center p-5 md:p-8 mb-6 bg-pixel-black border-4 border-foamy-green" style={{ boxShadow: '6px 6px 0 #1a1a1a' }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/pixel-clock/guide/clock.webp" alt="The Pixel Clock" width={260} height={260} className="mx-auto w-52 md:w-full bg-black border-8 border-[#444]" style={{ imageRendering: 'pixelated' }} />
        <div className="text-center">
          <p className="font-lcd text-2xl text-white mb-5 leading-snug">Change your alarm, send messages, open games and make your own apps. All on your real clock!</p>
          <BtnLink tone="green" big className="w-full max-w-md" href="/sign-in?bohdi=1&next=/pixel-clock">BOHDI, LOG IN</BtnLink>
          <p className="font-lcd text-xl text-gray-300 mt-5 leading-snug">First time? You answer one secret question, then pick a name and a password. After that this iPad remembers you.</p>
        </div>
      </section>
      <h2 className="font-pixel text-white text-xs text-center mb-4" style={{ textShadow: '2px 2px 0 #2d2d2d' }}>EVERYBODY CAN LOOK AROUND</h2>
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {CARDS.map(({ href, icon: Icon, title, text, color }) => (
          <Link key={href} href={href} className="flex gap-4 items-center p-4 bg-pixel-black border-4 border-pixel-shadow hover:border-foamy-green" style={{ boxShadow: `5px 5px 0 ${color}` }}>
            <Icon size={32} className="shrink-0" style={{ color }} />
            <span><span className="block font-pixel text-white text-xs leading-relaxed">{title}</span><span className="block font-lcd text-gray-300 text-lg mt-1 leading-snug">{text}</span></span>
          </Link>
        ))}
      </div>
    </>
  );
}
