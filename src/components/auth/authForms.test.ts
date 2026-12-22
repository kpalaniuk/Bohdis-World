import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    signInWithUsername: vi.fn(), signUpWithUsername: vi.fn(), verifyBohdi: vi.fn(), claimBohdi: vi.fn(),
  }),
}));

import { SimpleAuthForm } from './SimpleAuthForm';
import { PasswordInput } from './PasswordInput';

function inputs(html: string) {
  return [...html.matchAll(/<input[^>]*>/g)].map(match => match[0]);
}
function attr(tag: string, name: string) {
  return tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1] ?? null;
}

describe('password-manager friendly forms', () => {
  it('sign-in form: named form, username + current-password, remember box', () => {
    const html = renderToStaticMarkup(createElement(SimpleAuthForm, { mode: 'signin' }));
    expect(html).toMatch(/<form[^>]*id="login-form"[^>]*name="login"[^>]*method="post"/);
    const fields = inputs(html);
    const user = fields.find(tag => attr(tag, 'name') === 'username')!;
    expect(attr(user, 'autoComplete') ?? attr(user, 'autocomplete')).toBe('username');
    expect(attr(user, 'autoCapitalize') ?? attr(user, 'autocapitalize')).toBe('none');
    const pass = fields.find(tag => attr(tag, 'type') === 'password')!;
    expect(attr(pass, 'name')).toBe('password');
    expect(attr(pass, 'autoComplete') ?? attr(pass, 'autocomplete')).toBe('current-password');
    const remember = fields.find(tag => attr(tag, 'name') === 'remember')!;
    expect(attr(remember, 'type')).toBe('checkbox');
    expect(remember).toMatch(/checked/);
    expect(html).toContain('Keep me signed in on this device');
    expect(html).toMatch(/aria-label="Show password"/);
    // every visible field has a label pointing at it
    for (const tag of fields.filter(tag => attr(tag, 'type') !== 'checkbox')) {
      expect(html).toContain(`for="${attr(tag, 'id')}"`);
    }
  });

  it('sign-up form: username + new-password', () => {
    const html = renderToStaticMarkup(createElement(SimpleAuthForm, { mode: 'signup' }));
    expect(html).toMatch(/<form[^>]*name="signup"/);
    const pass = inputs(html).find(tag => attr(tag, 'type') === 'password')!;
    expect(attr(pass, 'autoComplete') ?? attr(pass, 'autocomplete')).toBe('new-password');
    expect(attr(pass, 'name')).toBe('new-password');
  });

  it('password box starts hidden and the toggle is a non-submitting button', () => {
    const html = renderToStaticMarkup(createElement(PasswordInput, {
      name: 'password', label: 'PASSWORD', value: '', onChange: () => {}, autoComplete: 'current-password', className: '',
    }));
    expect(html).toMatch(/<input[^>]*type="password"/);
    expect(html).toMatch(/<button[^>]*type="button"[^>]*aria-pressed="false"/);
  });
});
