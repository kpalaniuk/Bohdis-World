/**
 * The packed games are read by the games page and joined into a closed frame there; nobody needs to open one directly.
 * Opened by itself such a file is only text: no script in it runs and it reaches no address.
 */
export function gameShelfHeaders() {
  return [
    {
      source: '/games-shelf/play/:file*',
      headers: [
        { key: 'Content-Security-Policy', value: "sandbox; default-src 'none'; frame-ancestors 'none'" },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'X-Robots-Tag', value: 'noindex' },
        // the address carries a mark of the content (?v=…), so a copy never goes stale
        { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' },
      ],
    },
  ];
}
