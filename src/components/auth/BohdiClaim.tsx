'use client';

import { FormEvent, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { PixelButton } from '@/components/ui/PixelButton';
import { AUTH_MESSAGES, friendlyAuthError, normalizeUsername } from '@/lib/authMessages';
import { PasswordInput, RememberMe } from './PasswordInput';

interface BohdiClaimProps {
  available: boolean;
  onSuccess?: () => void;
  onClaimed?: () => void;
  /** Tells the parent when the claim is open so it can hide the normal sign-in form (one login form at a time). */
  onActiveChange?: (active: boolean) => void;
}

export function BohdiClaim({ available, onSuccess, onClaimed, onActiveChange }: BohdiClaimProps) {
  const { verifyBohdi, claimBohdi } = useAuth();
  const [step, setStep] = useState<'closed' | 'answer' | 'account'>('closed');
  const [answer, setAnswer] = useState('');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('Bohdi');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [unavailable, setUnavailable] = useState(false);

  if (!available) return null;
  if (unavailable) {
    return <div className="mb-5 p-3 bg-red-900/50 border-2 border-red-500 text-red-300 font-lcd text-sm">⚠ {error}</div>;
  }

  const goBack = () => {
    setStep('closed');
    onActiveChange?.(false);
    setAnswer('');
    setError(null);
  };

  const checkAnswer = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setLoading(true);
    const result = await verifyBohdi(answer);
    setLoading(false);
    if (result.error) {
      setError(friendlyAuthError(result.error));
      if (result.error.includes('already set up')) setUnavailable(true);
      return;
    }
    setStep('account');
  };

  const createAccount = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    const cleanName = normalizeUsername(username);
    if (!cleanName) {
      setError(AUTH_MESSAGES.usernameRules);
      return;
    }
    if (password.length < 6) {
      setError(AUTH_MESSAGES.passwordShort);
      return;
    }
    if (password !== confirmPassword) {
      setError(AUTH_MESSAGES.passwordsDiffer);
      return;
    }
    setLoading(true);
    const result = await claimBohdi(cleanName, password, displayName || undefined, remember);
    setLoading(false);
    if (result.error) {
      setError(friendlyAuthError(result.error));
      return;
    }
    onClaimed?.();
    onSuccess?.();
  };

  if (step === 'closed') {
    return (
      <div className="mb-5 w-full">
        <PixelButton type="button" variant="success" size="lg" className="w-full" onClick={() => { setStep('answer'); onActiveChange?.(true); }}>
          I&apos;M BOHDI
        </PixelButton>
        <div className="border-t-2 border-pixel-shadow mt-5" />
      </div>
    );
  }

  const inputClasses = 'w-full px-4 py-3 bg-pixel-black border-4 border-pixel-shadow text-white font-lcd text-lg focus:border-foamy-green focus:outline-none placeholder:text-gray-500';

  // Two separate forms: the secret-question form must never look like a login to a password manager,
  // and the account form must look exactly like a sign-up so the browser offers to save the new login.
  if (step === 'answer') {
    return (
      <form id="bohdi-question-form" name="bohdi-question" onSubmit={checkAnswer} className="mb-5 w-full space-y-4 border-4 border-foamy-green p-4" autoComplete="off">
        <h2 className="text-center font-pixel text-foamy-green text-lg">HEY BOHDI!</h2>
        <label htmlFor="bohdi-answer" className="block font-lcd text-white text-center">What is your dad&apos;s favorite kind of dessert?</label>
        <input
          id="bohdi-answer"
          name="bohdi-answer"
          type="text"
          value={answer}
          onChange={(event) => setAnswer(event.target.value)}
          className={inputClasses}
          maxLength={100}
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          data-bwignore
          data-lpignore="true"
          data-1p-ignore
          required
          autoFocus
        />
        <PixelButton type="submit" variant="success" className="w-full" isLoading={loading}>CHECK</PixelButton>
        {error && <div role="alert" className="p-3 bg-red-900/50 border-2 border-red-500 text-red-300 font-lcd text-base">⚠ {error}</div>}
        <button type="button" onClick={goBack} className="w-full font-lcd text-gray-400 hover:text-foamy-green text-sm">
          Not Bohdi? Go back
        </button>
      </form>
    );
  }

  return (
    <form id="bohdi-claim-form" name="signup" method="post" action="/sign-up" onSubmit={createAccount} noValidate className="mb-5 w-full space-y-4 border-4 border-foamy-green p-4">
      <h2 className="text-center font-pixel text-foamy-green text-lg">YOU GOT IT!</h2>
      <p className="font-lcd text-white text-center">Now pick your own username and password. You&apos;ll use them every time you sign in.</p>
      <div>
        <label htmlFor="claim-username" className="block font-lcd text-gray-300 text-sm mb-2">USERNAME</label>
        <input
          id="claim-username"
          name="username"
          type="text"
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          className={inputClasses}
          minLength={3}
          maxLength={20}
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          required
          autoFocus
        />
        <p className="mt-1 font-lcd text-gray-500 text-xs">3 to 20 letters, numbers or _. Capitals don&apos;t matter.</p>
      </div>
      <div>
        <label htmlFor="claim-display-name" className="block font-lcd text-gray-300 text-sm mb-2">DISPLAY NAME</label>
        <input id="claim-display-name" name="nickname" type="text" value={displayName} onChange={(event) => setDisplayName(event.target.value)} className={inputClasses} maxLength={30} autoComplete="nickname" />
      </div>
      <PasswordInput name="new-password" label="PASSWORD" value={password} onChange={setPassword} autoComplete="new-password" className={inputClasses} minLength={6} hint="At least 6 characters" />
      <PasswordInput name="confirm-password" label="TYPE IT AGAIN" value={confirmPassword} onChange={setConfirmPassword} autoComplete="new-password" className={inputClasses} minLength={6} />
      <RememberMe checked={remember} onChange={setRemember} />
      <PixelButton type="submit" variant="success" className="w-full" isLoading={loading}>CREATE MY ACCOUNT</PixelButton>
      {error && <div role="alert" className="p-3 bg-red-900/50 border-2 border-red-500 text-red-300 font-lcd text-base">⚠ {error}</div>}
      <button type="button" onClick={goBack} className="w-full font-lcd text-gray-400 hover:text-foamy-green text-sm">
        Not Bohdi? Go back
      </button>
    </form>
  );
}
