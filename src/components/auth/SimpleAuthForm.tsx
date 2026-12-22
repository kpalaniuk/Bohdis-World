'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { AUTH_MESSAGES, friendlyAuthError, normalizeUsername } from '@/lib/authMessages';
import { getAuthConfig } from '@/lib/simpleAuth';
import { BohdiClaim } from './BohdiClaim';
import { PasswordInput, RememberMe } from './PasswordInput';

interface SimpleAuthFormProps {
  mode: 'signin' | 'signup';
  onModeChange?: (mode: 'signin' | 'signup') => void;
  onSuccess?: () => void;
}

export function SimpleAuthForm({ mode, onModeChange, onSuccess }: SimpleAuthFormProps) {
  const { signInWithUsername, signUpWithUsername } = useAuth();
  
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [signupCode, setSignupCode] = useState('');
  const [remember, setRemember] = useState(true);
  const [signupCodeRequired, setSignupCodeRequired] = useState(false);
  const [bohdiClaimAvailable, setBohdiClaimAvailable] = useState(false);
  const [claimOpen, setClaimOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    getAuthConfig().then(config => {
      setSignupCodeRequired(config.signupCodeRequired);
      setBohdiClaimAvailable(config.bohdiClaimAvailable);
    });
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    // Usernames are not case-sensitive: "Bohdi" and "bohdi" are the same player.
    const cleanName = normalizeUsername(username);
    if (!cleanName) {
      setError(mode === 'signin' ? AUTH_MESSAGES.badLogin : AUTH_MESSAGES.usernameRules);
      return;
    }
    if (mode === 'signup' && password.length < 6) {
      setError(AUTH_MESSAGES.passwordShort);
      return;
    }
    setIsLoading(true);

    try {
      const result = mode === 'signin'
        ? await signInWithUsername(cleanName, password, remember)
        : await signUpWithUsername(cleanName, password, displayName || undefined, signupCode || undefined, remember);
      if (result.error) {
        setError(friendlyAuthError(result.error));
      } else {
        onSuccess?.();
      }
    } catch {
      setError(AUTH_MESSAGES.generic);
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

  const formName = mode === 'signin' ? 'login' : 'signup';

  return (
    <div className="w-full max-w-sm">
      {mode === 'signin' && (
        <BohdiClaim
          available={bohdiClaimAvailable}
          onClaimed={() => { setBohdiClaimAvailable(false); setClaimOpen(false); }}
          onSuccess={onSuccess}
          onActiveChange={setClaimOpen}
        />
      )}
      {!(mode === 'signin' && claimOpen) && (<>
      {/* A real <form> with name/id/autocomplete so Chrome, Safari and Bitwarden offer to save and fill. */}
      <form
        id={`${formName}-form`}
        name={formName}
        method="post"
        action={mode === 'signin' ? '/sign-in' : '/sign-up'}
        onSubmit={handleSubmit}
        className="space-y-4 w-full"
        noValidate
      >
      {/* Username Input */}
      <div>
        <label htmlFor={`${formName}-username`} className="block font-lcd text-gray-300 mb-2 text-sm">
          USERNAME
        </label>
        <input
          id={`${formName}-username`}
          name="username"
          type="text"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          placeholder="enter username..."
          className={inputClasses}
          required
          minLength={3}
          maxLength={20}
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          inputMode="text"
        />
        <p className="mt-1 font-lcd text-gray-500 text-xs">Capital letters don&apos;t matter.</p>
      </div>

      {/* Display Name (signup only) */}
      {mode === 'signup' && (
        <div>
          <label htmlFor="signup-display-name" className="block font-lcd text-gray-300 mb-2 text-sm">
            DISPLAY NAME <span className="text-gray-500">(optional)</span>
          </label>
          <input
            id="signup-display-name"
            name="nickname"
            type="text"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="your character name..."
            className={inputClasses}
            maxLength={30}
            autoComplete="nickname"
          />
        </div>
      )}

      <PasswordInput
        name={mode === 'signin' ? 'password' : 'new-password'}
        label="PASSWORD"
        value={password}
        onChange={setPassword}
        autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
        className={inputClasses}
        minLength={mode === 'signup' ? 6 : undefined}
        hint={mode === 'signup' ? 'At least 6 characters' : undefined}
      />

      {mode === 'signup' && signupCodeRequired && (
        <div>
          <label htmlFor="signup-code" className="block font-lcd text-gray-300 mb-2 text-sm">SIGNUP CODE</label>
          <input
            id="signup-code"
            name="signup-code"
            type="password"
            value={signupCode}
            onChange={(event) => setSignupCode(event.target.value)}
            className={inputClasses}
            required
            autoComplete="off"
            data-bwignore
            data-lpignore="true"
          />
        </div>
      )}

      <RememberMe checked={remember} onChange={setRemember} />

      {/* Error Message */}
      {error && (
        <div role="alert" className="p-3 bg-red-900/50 border-2 border-red-500 text-red-300 font-lcd text-base">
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
          onClick={() => { setError(null); onModeChange?.(mode === 'signin' ? 'signup' : 'signin'); }}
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
      </>)}
    </div>
  );
}
