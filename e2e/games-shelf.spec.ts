import { expect, test, type Page } from '@playwright/test';
import list from '../src/lib/gamesShelf/list.json';

async function enterSite(page: Page) {
  await page.addInitScript(() => {
    // This also runs inside the game's closed frame, where storage is shut on purpose: skip it there.
    try {
      if (!localStorage.getItem('bohdi-game')) {
        localStorage.setItem('bohdi-game', JSON.stringify({ state: { hasCompletedGateEver: true }, version: 0 }));
      }
    } catch {}
  });
}

test('the games shelf opens Four in a Row in a closed frame', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  // A visitor who is not signed in gets one 401 from /api/auth/me on every page of the site; that is not this page's.
  page.on('console', (message) => { if (message.type() === 'error' && !/401 \(Unauthorized\)/.test(message.text())) errors.push(message.text()); });
  await enterSite(page);
  await page.goto('/games');
  await expect(page.getByRole('link', { name: /Four in a Row/ })).toBeVisible();
  await expect(page.locator('a[href^="/games/"]')).toHaveCount(list.length);
  await page.getByRole('link', { name: /Four in a Row/ }).click();
  const frame = page.locator('iframe[title="Four in a Row"]');
  await expect(frame).toHaveAttribute('sandbox', 'allow-scripts');
  const gameFrame = page.frameLocator('iframe[title="Four in a Row"]');
  await expect(gameFrame.locator('.ch-gameroot canvas')).toBeVisible();
  await gameFrame.locator('.ch-gameroot canvas').click({ position: { x: 20, y: 20 } });
  await page.getByRole('button', { name: '1 player', exact: true }).click();
  await expect(frame).toHaveAttribute('srcdoc', /players=1/);
  await expect(gameFrame.locator('.ch-gameroot canvas')).toBeVisible();
  const sound = page.getByRole('button', { name: 'Sound' });
  await expect(sound).toHaveAttribute('aria-pressed', 'true');
  await sound.click();
  await expect(sound).toHaveAttribute('aria-pressed', 'false');
  expect(errors).toEqual([]);
});

test('a game brought here by the shelf opens with no network at all', async ({ page, context }) => {
  await enterSite(page);
  await page.goto('/games');
  const card = page.getByRole('link', { name: /Mini-Golf/ });
  await card.hover();
  await page.waitForLoadState('networkidle');
  const asked: string[] = [];
  page.on('request', (request) => { if (request.url().includes('/games-shelf/')) asked.push(request.url()); });
  await card.click();
  await expect(page.frameLocator('iframe[title="Mini-Golf"]').locator('.ch-gameroot canvas')).toBeVisible();
  expect(asked).toEqual([]);
  // nothing in the frame may reach out, not even to this site
  const blocked = await page.frames()[1].evaluate(() => fetch('/api/auth/me').then(() => 'reached', () => 'blocked'));
  expect(blocked).toBe('blocked');
  await context.close();
});
