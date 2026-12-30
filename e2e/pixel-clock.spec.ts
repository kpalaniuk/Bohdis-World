// Playwright smoke test: PixelOS really runs in the browser.
//   npx playwright test            (needs `npm run build`; starts the site with a pretend clock and database on :3230 unless BASE_URL is set)
//   BASE_URL=https://<preview>.vercel.app npx playwright test
import { expect, test, type Page } from '@playwright/test';

async function enterSite(page: Page) {
  // Skip the jump-over-3-obstacles gate (it is its own feature, tested elsewhere).
  await page.addInitScript(() => {
    if (!localStorage.getItem('bohdi-game')) {
      localStorage.setItem('bohdi-game', JSON.stringify({ state: { hasCompletedGateEver: true }, version: 0 }));
    }
  });
}

async function screenHash(page: Page): Promise<string> {
  return page.$eval('[data-testid=pixelos-screen]', (canvas) => {
    const c = canvas as HTMLCanvasElement;
    const data = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    let hash = 0;
    for (let i = 0; i < data.length; i += 4 * 7) hash = (hash * 31 + data[i] + data[i + 1] * 3 + data[i + 2] * 7) | 0;
    return String(hash);
  });
}

async function litLeds(page: Page): Promise<number> {
  return page.$eval('[data-testid=pixelos-screen]', (canvas) => {
    const c = canvas as HTMLCanvasElement;
    const ctx = c.getContext('2d')!;
    let lit = 0;
    for (let y = 0; y < 64; y++) {
      for (let x = 0; x < 64; x++) {
        const [r, g, b] = ctx.getImageData(x * 10 + 5, y * 10 + 5, 1, 1).data;
        if (r + g + b > 80) lit++;
      }
    }
    return lit;
  });
}

async function waitForPixelOS(page: Page) {
  await page.waitForFunction(() => window.__pixelos?.ready === true || Boolean(window.__pixelos?.error), null, { timeout: 120_000 });
  const error = await page.evaluate(() => window.__pixelos?.error);
  expect(error, 'PixelOS failed to start').toBeFalsy();
  await page.waitForFunction(() => (window.__pixelos?.frames ?? 0) > 10);
}

async function hold(page: Page, key: string, ms = 150) {
  await page.keyboard.down(key);
  await page.waitForTimeout(ms);
  await page.keyboard.up(key);
  await page.waitForTimeout(250);
}

test('home page links to the Pixel Clock', async ({ page }) => {
  await enterSite(page);
  await page.goto('/');
  // The top bar is on every page (the home dashboard also has a big PIXEL CLOCK button once signed in).
  await page.getByRole('link', { name: /Clock/ }).first().click();
  await expect(page).toHaveURL(/\/pixel-clock$/);
  await expect(page.getByRole('heading', { name: "BOHDI'S PIXEL CLOCK" })).toBeVisible();
});

test('PLAY PIXELOS boots the real firmware, takes keys, and runs the games', async ({ page }) => {
  test.setTimeout(180_000);
  await enterSite(page);
  await page.goto('/pixel-clock/play');
  await waitForPixelOS(page);
  expect(await page.evaluate(() => window.__pixelos?.app)).toBe('clock');
  expect(await litLeds(page)).toBeGreaterThan(40);          // the clock face is lit

  // B = OK: on the clock it opens the menu. G is P1's B button.
  const clock = await screenHash(page);
  await hold(page, 'KeyG');
  await expect.poll(() => page.evaluate(() => window.__pixelos?.app)).toBe('menu');
  const menu = await screenHash(page);
  expect(menu).not.toBe(clock);

  // D = P1 RIGHT scrolls the menu carousel: the picture changes.
  await hold(page, 'KeyD');
  await page.waitForTimeout(600);
  expect(await screenHash(page)).not.toBe(menu);

  // Every required app launches and draws without crashing.
  for (const [app, label] of [['math_climb', 'MATH CLIMB'], ['math_race', 'MATH RACE'], ['snake', 'SNAKE'], ['penalty', 'PENALTY'], ['paint', 'PAINT'], ['synth', 'SYNTH'], ['settings', 'SETTINGS'], ['clock', 'CLOCK']]) {
    await page.getByRole('button', { name: label, exact: true }).click();
    await expect.poll(() => page.evaluate(() => window.__pixelos?.app)).toBe(app);
    const before = await screenHash(page);
    if (app !== 'clock') {      // (on the clock B opens the menu, which is right)
      const lines = app === 'settings' || app === 'math_race';      // (a list: go down; down + up = no change)
      await hold(page, lines ? 'KeyS' : 'KeyG');
      if (!lines) await hold(page, 'KeyW');
    }
    await page.waitForTimeout(700);
    expect(await page.evaluate(() => window.__pixelos?.app), `${app} crashed`).toBe(app);
    if (app !== 'clock') expect(await screenHash(page), `${app} never changed`).not.toBe(before);
  }

  // 2 players: P2's arrows move the yellow snake independently.
  await page.getByRole('button', { name: '2 PLAYERS' }).click();
  await page.getByRole('button', { name: 'SNAKE', exact: true }).click();
  await hold(page, 'Enter');
  await hold(page, 'ArrowUp');
  expect(await page.evaluate(() => window.__pixelos?.app)).toBe('snake');

  // START pauses, SELECT on the pause panel leaves.
  await hold(page, 'Digit2');
  expect(await page.evaluate(() => window.__pixelos?.app)).toBe('snake');
  await hold(page, 'Digit1');
  await expect.poll(() => page.evaluate(() => window.__pixelos?.app)).toBe('menu');

  // On-screen gamepad works with taps too.
  await page.getByRole('button', { name: 'MENU', exact: true }).click();
  const beforeTap = await screenHash(page);
  const right = page.getByRole('button', { name: 'RIGHT' }).first();
  await right.dispatchEvent('pointerdown', { pointerId: 7 });
  await page.waitForTimeout(200);
  await right.dispatchEvent('pointerup', { pointerId: 7 });
  await page.waitForTimeout(700);
  expect(await screenHash(page)).not.toBe(beforeTap);
});

test('a Pixel Paint picture survives a reload', async ({ page }) => {
  test.setTimeout(180_000);
  await enterSite(page);
  await page.goto('/pixel-clock/play?app=paint');
  await waitForPixelOS(page);
  expect(await page.evaluate(() => window.__pixelos?.app)).toBe('paint');
  await hold(page, 'KeyH');
  await hold(page, 'KeyD');
  await hold(page, 'KeyH');
  await hold(page, 'Digit1');
  await hold(page, 'Digit1');
  await expect.poll(() => page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('pixelos-paint-v1') || '{}')))).toContain('/paint/1.bin');
  const saved = await page.evaluate(() => localStorage.getItem('pixelos-paint-v1'));
  await page.reload();
  await waitForPixelOS(page);
  expect(await page.evaluate(() => localStorage.getItem('pixelos-paint-v1'))).toBe(saved);
});

test('the synth worklet plays the right note', async ({ page }) => {
  await enterSite(page);
  await page.goto('/pixel-clock');
  // One second of a 440 Hz sine, sent the way webfakes.py sends it, recorded offline.
  const heard = await page.evaluate(async () => {
    const context = new OfflineAudioContext(1, 48000, 48000);
    await context.audioWorklet.addModule('/pixelos/synth-worklet.js');
    const node = new AudioWorkletNode(context, 'pixel-synth', { numberOfInputs: 0, outputChannelCount: [1] });
    node.port.postMessage({ id: 0, wave: Int16Array.from({ length: 256 }, (_, i) => 30000 * Math.sin((2 * Math.PI * i) / 256)) });
    const nums = Array.from({ length: 30 }, () => [1, 0, 1, 0, 0, 256, 440, 0.8, -1, 0, 0, 0]).flat();
    node.port.postMessage({ rate: 32000, nums: new Float32Array(nums) });
    node.connect(context.destination);
    await new Promise((resolve) => setTimeout(resolve, 100));
    const data = (await context.startRendering()).getChannelData(0);
    let up = 0;
    for (let i = 2400; i < 7200; i++) if (data[i - 1] < 0 && data[i] >= 0) up++;
    return { hz: up * 10, peak: Math.max(...data.slice(2400, 7200)), tail: Math.max(...data.slice(24000)) };
  });
  expect(heard.hz).toBeGreaterThan(420);
  expect(heard.hz).toBeLessThan(460);
  expect(heard.peak).toBeGreaterThan(0.1);
  expect(heard.tail).toBeLessThan(0.001);          // the notes ran out: silence, no buzzing
});

test('MAKE YOUR OWN APP runs edited Python on the screen', async ({ page }) => {
  test.setTimeout(180_000);
  await enterSite(page);
  await page.goto('/pixel-clock/make');
  await waitForPixelOS(page);
  const editor = page.getByTestId('my-app-editor');
  await expect(editor).toHaveValue(/class App:/);
  const code = await editor.inputValue();
  await editor.fill(code.replace('NAME = "MY APP"', 'NAME = "SMOKE"'));
  await page.getByRole('button', { name: 'RUN' }).click();
  await expect.poll(() => page.evaluate(() => window.__pixelos?.app)).toBe('my_app');
  const before = await screenHash(page);
  await hold(page, 'KeyA', 400);
  await page.waitForTimeout(500);
  expect(await screenHash(page)).not.toBe(before);

  // A bug shows APP CRASHED and the error in MESSAGES, not a dead page.
  await editor.fill(code.replace('def draw(self, ctx):', 'def draw(self, ctx):\n        oops_not_defined()'));
  await page.getByRole('button', { name: 'RUN' }).click();
  await expect.poll(() => page.evaluate(() => window.__pixelos?.app)).toBe('error');
  await expect(page.getByTestId('my-app-log')).toContainText('oops_not_defined');
});

test('build tracker, XP and FIX IT pages work as a guest', async ({ page }) => {
  await enterSite(page);
  await page.goto('/pixel-clock/build');
  await expect(page.getByText('STEP 20', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'TAP WHEN DONE' }).first().click();
  await expect(page.getByRole('button', { name: 'DONE!' }).first()).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'DONE!' }).first()).toBeVisible();

  await page.goto('/pixel-clock/xp');
  await expect(page.getByTestId('rank-name')).toHaveText('PIXEL ROOKIE');
  await page.getByLabel('Mission 0 YOU ARE AN INVENTOR boss quiz score').fill('100');
  await page.getByLabel('Mission 0 puzzle solved').check();
  await page.getByLabel('Mission 1 PIXELS & COLOR boss quiz score').fill('100');
  await expect(page.getByTestId('rank-name')).toHaveText('BIT BUILDER');

  await page.goto('/pixel-clock/fix-it');
  await page.getByRole('button', { name: /START HERE/ }).click();
  await page.getByRole('button', { name: 'The screen stays completely dark' }).click();
  await expect(page.getByTestId('fix-step')).toContainText('power supply');
  await page.getByRole('button', { name: /NEXT CHECK/ }).click();
  await expect(page.getByText('CHECK 2 OF 7')).toBeVisible();
});
