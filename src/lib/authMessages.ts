// Kid-readable messages shared by the auth API routes and the sign-in forms.
// Keep them friendly, short, and never say whether a username exists.
export const AUTH_MESSAGES = {
  badLogin: "Hmm, that username and password don't match. Check the spelling and try again!",
  locked: "Whoa, that's a lot of tries! Take a 5-minute break, then try again.",
  usernameRules: 'Usernames are 3 to 20 letters, numbers, or _ (no spaces).',
  passwordShort: 'Your password needs at least 6 characters.',
  passwordsDiffer: "The two passwords don't match. Try typing them again.",
  usernameTaken: 'Someone already has that username. Try adding a number to make it yours!',
  displayName: 'Your display name can be 1 to 30 characters.',
  signupCode: "That signup code isn't right. Ask Dad for the code.",
  network: "Can't reach Bohdi's World right now. Check the Wi-Fi and try again.",
  generic: 'Oops, something went wrong. Try again in a moment.',
} as const;

/** Maps any error text from the server (including older wording) to a friendly sentence. */
export function friendlyAuthError(message: string | null | undefined): string {
  if (!message) return AUTH_MESSAGES.generic;
  const text = message.toLowerCase();
  if ((Object.values(AUTH_MESSAGES) as string[]).includes(message)) return message;
  if (text.includes('invalid username or password')) return AUTH_MESSAGES.badLogin;
  if (text.includes('too many')) return AUTH_MESSAGES.locked;
  if (text.includes('already taken')) return AUTH_MESSAGES.usernameTaken;
  if (text.includes('username must')) return AUTH_MESSAGES.usernameRules;
  if (text.includes('at least 6')) return AUTH_MESSAGES.passwordShort;
  if (text.includes('signup code')) return AUTH_MESSAGES.signupCode;
  if (text.includes('failed to fetch') || text.includes('network')) return AUTH_MESSAGES.network;
  if (text === 'something went wrong') return AUTH_MESSAGES.generic;
  return message;
}

/** Same rule as the server: trims, lowercases, 3-20 of a-z 0-9 _. Returns null if not allowed. */
export function normalizeUsername(value: string): string | null {
  const username = value.trim().toLowerCase();
  return /^[a-z0-9_]{3,20}$/.test(username) ? username : null;
}
