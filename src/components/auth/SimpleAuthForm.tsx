'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { getAuthConfig } from '@/lib/simpleAuth';
import { BohdiClaim } from './BohdiClaim';

interface SimpleAuthFormProps {
  mode: 'signin' | 'signup';
  onModeChange?: (mode: 'signin' | 'signup') => void;
  onSuccess?: () => void;
  /** Came from "BOHDI, LOG IN": show his first login right away if it is still there. */
  forBohdi?: boolean;
}

export function SimpleAuthForm({ mode, onModeChange, onSuccess, forBohdi = false }: SimpleAuthFormProps) {
  const { signInWithUsername, signUpWithUsername } = useAuth();
  
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [signupCode, setSignupCode] = useState('');
  const [signupCodeRequired, setSignupCodeRequired] = useState(false);
  const [bohdiClaimAvailable, setBohdiClaimAvailable] = useState(false);
  const [claiming, setClaiming] = useState(forBohdi);
  const [asked, setAsked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    getAuthConfig().then(config => {
      setSignupCodeRequired(config.signupCodeRequired);
      setBohdiClaimAvailable(config.bohdiClaimAvailable);
      if (!config.bohdiClaimAvailable) setClaiming(false);
      setAsked(true);
    });
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsLoading(true);

    try {
      if (mode === 'signin') {
        const result = await signInWithUsername(username, password);
        if (result.error) {
          setError(result.error);
        } else {
          onSuccess?.();
        }
      } else {
        const result = await signUpWithUsername(username, password, displayName || undefined, signupCode || undefined);
        if (result.error) {
          setError(result.error);
        } else {
          onSuccess?.();
        }
      }
    } catch {
      setError('Something went wrong');
    } finally {
      setIsLoading(false);
    }
  };

  const inputClasses = `
    w-full px-4 py-3
    bg-pixel-black
    border-4 border-pixel-shadow
    text-white font-lcd text-lg
    focus:border-foamy-green focus:outline-none
    placeholder:text-gray-500
    transition-colors
  `;

  const buttonClasses = `
    w-full py-3 px-6
    font-pixel text-sm
    border-4 border-pixel-black
    transition-all duration-100
    disabled:opacity-50 disabled:cursor-not-allowed
    hover:translate-y-[-2px] active:translate-y-[2px]
  `;

  if (claiming && !asked) return <p className="font-pixel text-foamy-green text-xs text-center animate-pulse py-8">ONE MOMENT...</p>;

  return (
    <div className="w-full max-w-sm">
      {mode === 'signin' && (
        <BohdiClaim
          key={String(asked)}
          startOpen={claiming}
          onClose={() => setClaiming(false)}
          available={bohdiClaimAvailable}
          onClaimed={() => setBohdiClaimAvailable(false)}
          onSuccess={onSuccess}
        />
      )}
      {!(claiming && bohdiClaimAvailable && mode === 'signin') && (
      <form onSubmit={handleSubmit} className="space-y-4 w-full">
      {/* Username Input */}
      <div>
        <label htmlFor="username" className="block font-lcd text-gray-300 mb-2 text-sm">
          USERNAME
        </label>
        <input
          id="username"
          name="username"
          type="text"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          placeholder="enter username..."
          className={inputClasses}
          required
          minLength={3}
          maxLength={20}
          pattern="[a-zA-Z0-9_]+"
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
        />
      </div>

      {/* Display Name (signup only) */}
      {mode === 'signup' && (
        <div>
          <label className="block font-lcd text-gray-300 mb-2 text-sm">
            DISPLAY NAME <span className="text-gray-500">(optional)</span>
          </label>
          <input
            type="text"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="your character name..."
            className={inputClasses}
            maxLength={30}
          />
        </div>
      )}

      {/* Password Input */}
      <div>
        <label htmlFor="password" className="block font-lcd text-gray-300 mb-2 text-sm">
          PASSWORD
        </label>
        <input
          id="password"
          name="password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="••••••••"
          className={inputClasses}
          required
          minLength={mode === 'signup' ? 6 : 4}
          autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
        />
        {mode === 'signup' && (
          <p className="mt-1 font-lcd text-gray-500 text-xs">
            At least 6 characters
          </p>
        )}
      </div>

      {mode === 'signup' && signupCodeRequired && (
        <div>
          <label className="block font-lcd text-gray-300 mb-2 text-sm">SIGNUP CODE</label>
          <input
            type="password"
            value={signupCode}
            onChange={(event) => setSignupCode(event.target.value)}
            className={inputClasses}
            required
            autoComplete="off"
          />
        </div>
      )}

      {/* Error Message */}
      {error && (
        <div className="p-3 bg-red-900/50 border-2 border-red-500 text-red-300 font-lcd text-sm animate-pulse">
          ⚠ {error}
        </div>
      )}

      {/* Submit Button */}
      <button
        type="submit"
        disabled={isLoading}
        className={`${buttonClasses} ${
          mode === 'signin' 
            ? 'bg-foamy-green text-pixel-black hover:bg-[#a8e8ba]'
            : 'bg-ocean-blue text-white hover:bg-[#5aa0e9]'
        }`}
        style={{ boxShadow: '4px 4px 0px #2d2d2d' }}
      >
        {isLoading ? (
          <span className="animate-pulse">LOADING...</span>
        ) : (
          mode === 'signin' ? 'START PLAYING' : 'CREATE ACCOUNT'
        )}
      </button>

      {/* Mode Switch */}
      <div className="text-center pt-2">
        <button
          type="button"
          onClick={() => onModeChange?.(mode === 'signin' ? 'signup' : 'signin')}
          className="font-lcd text-gray-400 hover:text-foamy-green transition-colors text-sm"
        >
          {mode === 'signin' ? (
            <>New player? <span className="text-foamy-green">Create account</span></>
          ) : (
            <>Already playing? <span className="text-ocean-blue">Sign in</span></>
          )}
        </button>
      </div>
      </form>
      )}
    </div>
  );
}
