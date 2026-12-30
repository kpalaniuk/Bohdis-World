// THE GUIDE: search, the drawn controller, the index, missing pictures, print, small screens.
import { expect, test, type Page } from '@playwright/test';

async function openGuide(page: Page, hash = '') {
  await page.addInitScript(() => {
    localStorage.setItem('bohdi-game', JSON.stringify({ state: { hasCompletedGateEver: true }, version: 0 }));
  });
  await page.goto(`/pixel-clock/guide${hash}`);
  await expect(page.getByRole('heading', { name: 'THE GUIDE', exact: true })).toBeVisible();
}

/** How far a section's title is from the top of the window. */
const titleTop = (page: Page, id: string) => page.locator(`#${id} h2`).evaluate((el) => el.getBoundingClientRect().top);

test('the nav and the hub lead to the guide', async ({ page }) => {
  await openGuide(page);
  await page.goto('/pixel-clock');
  await expect(page.getByRole('link', { name: /THE GUIDE/ })).toBeVisible();
  await page.getByRole('navigation', { name: 'Pixel Clock' }).getByRole('link', { name: 'GUIDE', exact: true }).click();
  await expect(page).toHaveURL(/\/pixel-clock\/guide$/);
});

test('search shows only the rows that fit', async ({ page }) => {
  await openGuide(page);
  const box = page.getByRole('searchbox', { name: 'Search the guide' });
  const results = page.getByTestId('guide-results');
  for (const [word, answer] of [['volume', /Volume down \/ up/], ['undo', /Undo\. Hold it/], ['snooze', /rings again in 9 minutes/]] as const) {
    await box.fill(word);
    await expect(results).toContainText(answer);
  }
  await box.fill('zebra');
  await expect(results).toContainText('NOTHING FOUND');
  await page.getByRole('button', { name: 'Clear the search' }).click();
  await expect(results).toHaveCount(0);
  await expect(box).toBeFocused();
  await expect(page.locator('#snake')).toBeVisible();
});

test('tap a button on the controller: see what it does', async ({ page }) => {
  await openGuide(page);
  const jobs = page.getByTestId('button-jobs');
  const x = page.getByRole('button', { name: 'X', exact: true });
  await x.click();
  await expect(x).toHaveAttribute('aria-pressed', 'true');
  await expect(jobs).toContainText('Help');
  await expect(jobs).toContainText('PIXEL PAINT');
  await expect(jobs).toContainText('Undo');
  // With the keyboard too.
  await page.getByRole('button', { name: 'Big button 1', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(x).toHaveAttribute('aria-pressed', 'false');
  await expect(jobs).toContainText('Alarm on or off.');
  await jobs.getByRole('link', { name: 'SYNTH' }).click();
  await expect.poll(() => titleTop(page, 'synth')).toBeLessThan(260);
});

for (const [name, width, height] of [['phone', 390, 844], ['iPad', 820, 1180], ['desktop', 1280, 800]] as const) {
  test(`index and layout on a ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openGuide(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), 'wider than the screen').toBeLessThanOrEqual(0);
    // Every button sits inside the drawn controller.
    const spill = await page.getByRole('group', { name: 'The controller', exact: true }).evaluate((el) => {
      const edge = el.getBoundingClientRect();
      return [...el.querySelectorAll('button')].filter((b) => {
        const r = b.getBoundingClientRect();
        return r.left < edge.left + 4 || r.right > edge.right - 4;
      }).map((b) => b.textContent);
    });
    expect(spill).toEqual([]);
    const box = page.getByRole('searchbox', { name: 'Search the guide' });
    for (const [id, title] of [['stuck', "HELP, I'M STUCK"], ['snake', 'SNAKE']]) {
      const index = page.getByRole('navigation', { name: 'Guide index' });
      if (width < 1024) await page.getByRole('button', { name: 'INDEX' }).click();
      await index.getByRole('link', { name: title }).click();
      const top = await titleTop(page, id);
      expect(top).toBeGreaterThan(60);
      expect(top).toBeLessThan(300);
      // The search and the index stay in reach, and don't cover the title.
      await expect(box).toBeInViewport();
      const bar = (await box.boundingBox())!;
      if (width < 1024) expect(bar.y + bar.height).toBeLessThan(top);
    }
    await expect(page).toHaveURL(/#snake$/);
  });
}

test('a link to one section opens there, and TRY IT HERE opens the app', async ({ page }) => {
  await openGuide(page, '#penalty');
  await expect.poll(() => titleTop(page, 'penalty')).toBeLessThan(300);
  await page.getByRole('link', { name: /TRY IT HERE.*PENALTY/ }).click();
  await expect(page).toHaveURL(/\/pixel-clock\/play\?app=penalty$/);
  await page.waitForFunction(() => window.__pixelos?.ready === true, null, { timeout: 120_000 });
  await expect.poll(() => page.evaluate(() => window.__pixelos?.app)).toBe('penalty');
});

test('no pictures? The guide still works', async ({ page }) => {
  await page.route('**/pixel-clock/guide/*.webp', (route) => route.fulfill({ status: 404 }));
  await openGuide(page);
  const snake = page.locator('#snake');
  await snake.scrollIntoViewIfNeeded();
  await expect(snake.getByRole('img', { name: 'The SNAKE icon' })).toBeVisible();
  await expect(snake.locator('img')).toHaveCount(0);
});

test('print: the index first, no menus', async ({ page }) => {
  await openGuide(page);
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('[data-print-index]')).toBeVisible();
  await expect(page.locator('[data-toolbar]')).toBeHidden();
  await expect(page.locator('[data-map]')).toBeHidden();
  await expect(page.getByRole('navigation', { name: 'Pixel Clock' })).toBeHidden();
  const tops = await page.evaluate(() => ['[data-print-index]', '#quick-start'].map((s) => document.querySelector(s)!.getBoundingClientRect().top));
  expect(tops[0]).toBeLessThan(tops[1]);
});
