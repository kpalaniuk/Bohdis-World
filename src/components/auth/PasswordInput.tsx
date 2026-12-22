'use client';

import { useId, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

interface PasswordInputProps {
  /** Form field name and id. Password managers look at these, so keep them stable. */
  name: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: 'current-password' | 'new-password';
  className: string;
  minLength?: number;
  hint?: string;
  autoFocus?: boolean;
}

/** A password box with a big SHOW / HIDE button so a kid can check what he typed. */
export function PasswordInput({ name, label, value, onChange, autoComplete, className, minLength, hint, autoFocus }: PasswordInputProps) {
  const [visible, setVisible] = useState(false);
  const generated = useId();
  const id = `${name}-${generated.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  return (
    <div>
      <label htmlFor={id} className="block font-lcd text-gray-300 mb-2 text-sm">{label}</label>
      <div className="relative">
        <input
          id={id}
          name={name}
          type={visible ? 'text' : 'password'}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className={`${className} pr-24`}
          required
          minLength={minLength}
          maxLength={200}
          autoComplete={autoComplete}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          autoFocus={autoFocus}
          aria-describedby={hint ? `${id}-hint` : undefined}
        />
        <button
          type="button"
          onClick={() => setVisible((shown) => !shown)}
          aria-pressed={visible}
          aria-controls={id}
          aria-label={visible ? 'Hide password' : 'Show password'}
          className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1 px-2 py-1 font-pixel text-[10px] text-foamy-green border-2 border-pixel-shadow bg-pixel-black hover:border-foamy-green"
          data-no-jump
        >
          {visible ? <EyeOff size={14} /> : <Eye size={14} />}
          {visible ? 'HIDE' : 'SHOW'}
        </button>
      </div>
      {hint && <p id={`${id}-hint`} className="mt-1 font-lcd text-gray-500 text-xs">{hint}</p>}
    </div>
  );
}

/** The "Keep me signed in on this device" checkbox. */
export function RememberMe({ checked, onChange }: { checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <label className="flex items-start gap-3 font-lcd text-gray-300 text-sm cursor-pointer select-none" data-no-jump>
      <input
        type="checkbox"
        name="remember"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-1 h-5 w-5 accent-[#98D8AA]"
      />
      <span>
        Keep me signed in on this device
        <span className="block text-gray-500 text-xs">Only tick this on your own iPad or computer.</span>
      </span>
    </label>
  );
}
