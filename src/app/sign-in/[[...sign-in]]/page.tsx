'use client';

import { Suspense, useState, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { SimpleAuthForm } from '@/components/auth/SimpleAuthForm';
import { useAuth } from '@/contexts/AuthContext';
import { safeNext } from '@/lib/nextPath';

/** /sign-in?next=/pixel-clock returns there. &bohdi=1 opens Bohdi's first login, as long as it wasn't used. */
export default function SignInPage() {
  return <Suspense><SignIn /></Suspense>;
}

function SignIn() {
  const router = useRouter();
  const search = useSearchParams();
  const next = safeNext(search.get('next'));
  const forBohdi = search.get('bohdi') === '1';
  const { isLoaded, isSignedIn } = useAuth();
  const [simpleMode, setSimpleMode] = useState<'signin' | 'signup'>('signin');

  // Redirect if already signed in
  useEffect(() => {
    if (isLoaded && isSignedIn) {
      router.replace(next);
    }
  }, [isLoaded, isSignedIn, router, next]);

  const handleSuccess = () => {
    router.replace(next);
  };

  if (!isLoaded) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-pixel-black">
        <div className="font-pixel text-foamy-green animate-pulse">LOADING...</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-pixel-black p-4">
      <div className="relative">
        {/* Pixel frame decoration */}
        <div className="absolute -inset-4 border-4 border-foamy-green bg-pixel-black/50" 
          style={{ boxShadow: '8px 8px 0px #2d2d2d' }} 
        />
        
        {/* Content */}
        <div className="relative z-10 w-[min(24rem,82vw)] p-4">
          <h1 className="font-pixel text-foamy-green text-center text-lg mb-2">
            PLAYER LOGIN
          </h1>
          
          <p className="font-lcd text-gray-400 text-center text-sm mb-6">
            {simpleMode === 'signin' 
              ? (forBohdi ? "This is the door to your clock." : 'Welcome back! Enter your username to continue.')
              : 'No email needed! Just pick a username and password.'
            }
          </p>

          <SimpleAuthForm 
            mode={simpleMode} 
            onModeChange={setSimpleMode}
            onSuccess={handleSuccess}
            forBohdi={forBohdi}
          />
          <details className="mt-4 border-t-2 border-pixel-shadow pt-3 font-lcd text-lg text-gray-200 leading-snug">
            <summary className="font-pixel text-[10px] text-foamy-green cursor-pointer min-h-11 flex items-center">HOW DO I LOG IN?</summary>
            <p className="mt-2"><b>Bohdi, the first time:</b> tap I&apos;M BOHDI and answer the secret question. Then pick a username and a password. This works only once.</p>
            <p className="mt-2"><b>After that:</b> type your username and password. Say yes when the iPad asks to save it. You stay logged in.</p>
            <p className="mt-2"><b>Forgot it?</b> Dad can give you a new password from his Mac.</p>
          </details>
        </div>
        
        {/* Corner decorations */}
        <div className="absolute -top-2 -left-2 w-4 h-4 bg-foamy-green" />
        <div className="absolute -top-2 -right-2 w-4 h-4 bg-foamy-green" />
        <div className="absolute -bottom-2 -left-2 w-4 h-4 bg-foamy-green" />
        <div className="absolute -bottom-2 -right-2 w-4 h-4 bg-foamy-green" />
      </div>
    </div>
  );
}
