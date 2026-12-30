/** Where to go after signing in: only a page of this site. "/\\evil.example" and "//evil.example" are not. */
export function safeNext(value: string | null | undefined): string {
  if (!value || !/^\/(?![/\\])[\w\-./?=&#%]*$/.test(value)) return '/';
  return new URL(value, 'http://here').host === 'here' ? value : '/';
}
