const productionOrigins = ['https://bohdi.palaniuk.net', 'https://bohdis-world.vercel.app'];

export function gameOrigins({ vercel = false, vercelUrl, vercelBranchUrl } = {}) {
  return [...new Set([
    ...productionOrigins,
    ...(vercelUrl ? [`https://${vercelUrl}`] : []),
    ...(vercelBranchUrl ? [`https://${vercelBranchUrl}`] : []),
    ...(!vercel ? ['http://localhost:*', 'http://127.0.0.1:*'] : []),
  ])];
}

/** @param {{ vercel?: boolean, vercelUrl?: string, vercelBranchUrl?: string }} options */
export function gameShelfHeaders({ vercel = false, vercelUrl, vercelBranchUrl } = {}) {
  const origins = gameOrigins({ vercel, vercelUrl, vercelBranchUrl });
  const originList = origins.join(' ');
  const csp = [
    'sandbox allow-scripts',
    "default-src 'none'",
    `script-src 'unsafe-inline' 'self' ${originList}`,
    `style-src 'unsafe-inline' 'self' ${originList} https://fonts.googleapis.com`,
    `img-src 'self' ${originList} data: blob:`,
    `font-src 'self' ${originList} data: https://fonts.gstatic.com`,
    `media-src 'self' ${originList} data: blob:`,
    "connect-src 'none'",
    "frame-src 'none'",
    "child-src 'none'",
    "worker-src 'none'",
    "form-action 'none'",
    "object-src 'none'",
    "base-uri 'none'",
    `frame-ancestors 'self' ${originList}`,
  ].join('; ');

  return [
    {
      source: '/games-shelf/:path*',
      headers: [
        { key: 'Access-Control-Allow-Origin', value: '*' },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
      ],
    },
    {
      source: '/games-shelf/games/:key/index.html',
      headers: [
        { key: 'Content-Security-Policy', value: csp },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'no-referrer' },
        { key: 'X-Robots-Tag', value: 'noindex' },
      ],
    },
  ];
}
