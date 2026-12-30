This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## Games shelf (`/games`)

Small touch games for one or two players on one screen, shown as arcade cabinets that play a little scene of their game. A game runs in a closed frame (`sandbox="allow-scripts"` plus a Content-Security-Policy that lets it reach no address at all): it keeps no scores, sends nothing anywhere and needs no account.

- `vendor/games-shelf/` holds the untouched originals. `public/games-shelf/play/` holds what the site serves: each game packed into one small file, and one file with what they share (lettering, look, sound, effects). The shelf fetches a game when its cabinet comes into view, so a tap opens it with no network.
- Bring the games up to date, or bring in a new one: `npm run games:sync -- path/to/source-repo` (or set `GAMES_SOURCE`; add `--ref name` for another branch). It copies the originals, changing nothing but the source project's name in comments, rewrites `src/lib/gamesShelf/list.json` and `scripts/games-shelf/manifest.json`, and packs everything again.
- Change the look, sound or art: edit `scripts/games-shelf/site-theme.css`, `scripts/games-shelf/kit/` or `src/lib/gamesShelf/scenes.mjs`, then run `npm run games:build`. `scripts/games-shelf/hooks.mjs` lists the few drawing lines where a game calls this site's art; the build refuses a change inside a game's rules.
- Do not edit anything under `vendor/games-shelf/` or `public/games-shelf/` directly: a test fails if a copied file was touched or a packed file is out of date.

Credits: these games are adapted from [Chogan](https://github.com/choganhq/chogan), © 2026 Chogan (choganhq), used under the [MIT License](public/games-shelf/LICENSE). Chess puzzles come from the Lichess puzzle database (CC0). Brick Tumble was written for this collection. [What was changed](public/games-shelf/SOURCE.md).
