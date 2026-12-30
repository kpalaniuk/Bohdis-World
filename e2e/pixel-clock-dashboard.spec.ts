// Bohdi's dashboard from the first login to his own app on the clock, with the pretend clock
// (scripts/pixel-clock/fake-bridge.mjs, started by playwright.config.ts). SHOTS=folder saves pictures.
import { expect, test, type Page } from '@playwright/test';

test.skip(Boolean(process.env.BASE_URL), 'needs the pretend clock');
test.describe.configure({ timeout: 180_000 });

const CLOCK = 'http://localhost:3231';
const SIZES = [{ width: 390, height: 844 }, { width: 820, height: 1180 }, { width: 1180, height: 820 }];

const doIt = async (page: Page, what: string) => { expect((await page.request.post(`${CLOCK}/do/${what}`)).ok()).toBe(true); };
const pretend = async (page: Page) => (await page.request.get(`${CLOCK}/clock`)).json();
const shot = async (page: Page, name: string, fullPage = true) => {
  if (!process.env.SHOTS) return;
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${process.env.SHOTS}/${page.viewportSize()!.width}-${name}.png`, fullPage });
};
/** Nothing wider than the screen, and no input that makes the iPad zoom in. */
async function fits(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), 'page is wider than the screen').toBeLessThanOrEqual(0);
  const small = await page.$$eval('input:not([type=checkbox]):not([type=radio]), textarea, select', (all) => all.filter((el) => parseFloat(getComputedStyle(el).fontSize) < 16).map((el) => el.outerHTML.slice(0, 80)));
  expect(small, 'iPad Safari zooms in on these').toEqual([]);
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('bohdi-game')) localStorage.setItem('bohdi-game', JSON.stringify({ state: { hasCompletedGateEver: true }, version: 0 }));
  });
  page.on('dialog', (dialog) => void dialog.accept());
  await page.request.get('/pixel-clock');
  await doIt(page, 'reset');
});

async function claim(page: Page) {
  await page.goto('/pixel-clock');
  await page.getByRole('link', { name: 'BOHDI, LOG IN' }).click();
  await page.getByRole('textbox').fill('apple pie');
  await page.getByRole('button', { name: 'CHECK' }).click();
  await page.getByLabel('USERNAME').fill('bohdi');
  await page.getByLabel('PASSWORD', { exact: true }).fill('clock-lights');
  await page.getByLabel('CONFIRM PASSWORD').fill('clock-lights');
  await page.getByRole('button', { name: 'CREATE MY ACCOUNT' }).click();
  await expect(page).toHaveURL(/\/pixel-clock$/);
}
async function pair(page: Page) {
  await page.getByRole('button', { name: 'SHOW THE NUMBER' }).click();
  await expect.poll(async () => (await pretend(page)).screen?.kind).toBe('pair');
  await page.locator('#pair-code').fill((await pretend(page)).screen.text);
  await expect(page.getByRole('heading', { name: 'MY CLOCK', exact: true })).toBeVisible();
}

for (const size of SIZES) {
  test(`first login, pairing, dashboard at ${size.width} px`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.goto('/pixel-clock');
    await expect(page.getByRole('link', { name: 'BOHDI, LOG IN' })).toBeVisible();
    await fits(page);
    await shot(page, '1-landing');
    await page.getByRole('link', { name: 'BOHDI, LOG IN' }).click();
    await expect(page.getByText('HEY BOHDI!')).toBeVisible();
    await fits(page);
    await shot(page, '2-claim');
    await claim(page);

    // Not paired: a wrong code, then the right one.
    await page.getByRole('button', { name: 'SHOW THE NUMBER' }).click();
    await expect.poll(async () => (await pretend(page)).screen?.kind).toBe('pair');
    const code: string = (await pretend(page)).screen.text;
    await page.locator('#pair-code').fill(code === '123456' ? '654321' : '123456');
    await expect(page.getByText(/Not that one/)).toBeVisible();
    await page.locator('#pair-code').fill(code.slice(0, 3));
    await fits(page);
    await shot(page, '3-pairing');
    await page.locator('#pair-code').fill(code);
    await expect(page.getByTestId('clock-mood')).toHaveText('ONLINE');
    await expect(page.getByTestId('tile-snake')).toContainText('BEST 23');
    await expect(page.getByTestId('tile-math_climb')).toContainText('LEVEL 7');
    await expect(page.getByText('YELLOW ✓')).toBeVisible();

    // A setting arrives on the clock, and the page says so.
    await page.getByRole('button', { name: 'Volume up' }).click();
    await page.getByRole('button', { name: 'Volume up' }).click();
    await expect(page.getByTestId('settings-note')).toContainText('SAVED ON THE CLOCK ✓');
    expect((await pretend(page)).set.volume).toBe(5);
    await page.getByLabel('Alarm time').fill('06:45');
    await expect.poll(async () => (await pretend(page)).set.alarm_min).toBe(45);
    await page.getByLabel('Name on the clock').fill('bo 9');
    await page.getByRole('button', { name: 'SAVE', exact: true }).click();
    await expect.poll(async () => (await pretend(page)).set.name).toBe('BO 9');

    await page.getByLabel('It shows on the clock for 10 seconds.').fill('Hi mom!');
    await page.getByRole('button', { name: 'SEND IT' }).click();
    await expect(page.getByText('Your message is on the clock.')).toBeVisible();
    expect((await pretend(page)).screen.text).toBe('HI MOM!');

    await page.getByTestId('tile-snake').getByRole('button', { name: 'OPEN ON CLOCK' }).click();
    await expect.poll(async () => (await pretend(page)).app).toBe('snake');
    await fits(page);
    await shot(page, '4-dashboard');

    // He stays logged in for half a year.
    const cookie = (await page.context().cookies()).find((c) => c.name === 'bw_session')!;
    expect(cookie.httpOnly).toBe(true);
    expect(cookie.expires - Date.now() / 1000).toBeGreaterThan(179 * 86400);
  });

  test(`make an app, check, dad's code, on the clock at ${size.width} px`, async ({ page }) => {
    await page.setViewportSize(size);
    await claim(page);
    await pair(page);
    await page.getByRole('link', { name: 'MAKE AN APP' }).last().click();
    await page.getByRole('button', { name: 'NEW APP' }).click();
    await expect(page.getByRole('radio')).toHaveCount(5);
    await fits(page);
    await shot(page, '5-new-app');
    await page.getByRole('radio', { name: /BOUNCING BALL/ }).click();
    await page.getByRole('button', { name: 'MAKE IT' }).click();
    const editor = page.getByTestId('my-app-editor');
    await expect(editor).toHaveValue(/NAME = "MY BALL"/);

    await expect(page.getByRole('button', { name: '1. RUN' })).toBeEnabled({ timeout: 120_000 });
    await page.getByRole('button', { name: '1. RUN' }).click();
    await expect.poll(() => page.evaluate(() => window.__pixelos?.app)).toBe('my_my_ball');

    const verdict = page.getByTestId('verdict');
    const put = page.getByRole('button', { name: '3. PUT IT ON MY CLOCK' });
    await expect(put).toBeDisabled();
    await page.getByRole('button', { name: '2. CHECK IT' }).click();
    await expect(verdict).toContainText('GREEN! IT WORKS');
    await fits(page);
    await shot(page, '6-checked');

    // Changed code must be checked again. A typo: which line?
    const code = await editor.inputValue();
    await editor.fill(code.replace('def start(self, ctx):', 'def start(self, ctx)'));
    await expect(put).toBeDisabled();
    await expect(verdict).toContainText('must be checked again');
    await page.getByRole('button', { name: '2. CHECK IT' }).click();
    await expect(verdict).toContainText('FIX THIS');
    await page.getByRole('button', { name: /SHOW ME LINE/ }).click();
    expect(await editor.evaluate((el: HTMLTextAreaElement) => el.value.slice(el.selectionStart, el.selectionEnd))).toContain('def start');
    await shot(page, '7-fix-this');

    // Something Dad must allow.
    await editor.fill(`import json\n${code}`);
    await page.getByRole('button', { name: '2. CHECK IT' }).click();
    await expect(verdict).toContainText("DAD'S CODE NEEDED");
    await put.click();
    const pad = page.getByRole('dialog', { name: "DAD'S CODE NEEDED" });
    await expect(pad).toContainText('json');
    for (const n of '1111') await pad.getByRole('button', { name: n, exact: true }).click();
    await pad.getByRole('button', { name: 'OK, DO IT' }).click();
    await expect(pad).toContainText("That's not Dad's code");
    await shot(page, '8-dads-code', false);
    for (const n of '2468') await pad.getByRole('button', { name: n, exact: true }).click();
    await pad.getByRole('button', { name: 'OK, DO IT' }).click();
    await expect(verdict).toContainText("IT'S ON YOUR CLOCK!");
    await expect(page.getByText('This app is on your clock ✓')).toBeVisible();
    await fits(page);
    await shot(page, '9-on-the-clock');

    // An older version comes back, and the clock's copy is then an older one.
    await page.getByRole('button', { name: 'GO BACK TO THIS' }).last().click();
    await expect(editor).toHaveValue(code);
    await expect(page.getByText('An older one is on your clock')).toBeVisible();
    await page.reload();
    await expect(editor).toHaveValue(code);

    await page.getByRole('link', { name: 'MY CLOCK', exact: true }).click();
    await expect(page.getByText('On your clock. You changed it since then!')).toBeVisible();
    await page.getByRole('button', { name: 'REMOVE FROM CLOCK' }).click();
    await expect(page.getByText('Not on the clock yet').first()).toBeVisible();
    expect((await pretend(page)).apps.map(([slug]: [string]) => slug)).not.toContain('my_my_ball');
  });
}

test('says what is wrong: busy game, alarm, clock off, helper asleep, another player', async ({ page, browser }) => {
  await page.setViewportSize(SIZES[1]);
  await claim(page);
  await pair(page);
  const mood = page.getByTestId('clock-mood');
  const paint = page.getByTestId('tile-paint');

  await doIt(page, 'play');
  await expect(mood).toHaveText('SOMEBODY IS PLAYING', { timeout: 15_000 });
  await paint.getByRole('button', { name: 'OPEN ON CLOCK' }).click();
  await expect(paint).toContainText('middle of a game');
  await paint.getByRole('button', { name: 'OPEN ANYWAY' }).click();
  await expect.poll(async () => (await pretend(page)).app).toBe('paint');

  await doIt(page, 'ring');
  await expect(mood).toHaveText('ALARM IS RINGING!', { timeout: 15_000 });
  await shot(page, 'ringing');
  await page.getByRole('link', { name: 'MAKE AN APP' }).last().click();
  await page.getByRole('button', { name: '2. CHECK IT' }).click();
  await expect(page.getByTestId('verdict')).toContainText('GREEN!');
  await page.getByRole('button', { name: '3. PUT IT ON MY CLOCK' }).click();
  await expect(page.getByTestId('verdict')).toContainText('WAITING FOR THE ALARM');
  await shot(page, 'waiting');
  await page.getByRole('link', { name: 'MY CLOCK', exact: true }).click();
  await doIt(page, 'quiet');

  await doIt(page, 'unplug');
  await expect(mood).toHaveText('CLOCK IS OFF', { timeout: 15_000 });
  await expect(paint.getByRole('button', { name: 'OPEN ON CLOCK' })).toBeDisabled();
  await shot(page, 'clock-off');
  await doIt(page, 'plug');
  await doIt(page, 'sleep');
  await expect(mood).toHaveText('HELPER IS ASLEEP', { timeout: 20_000 });
  await doIt(page, 'wake');
  await expect(mood).toHaveText('ONLINE', { timeout: 20_000 });

  // A new player sees no clock, only that it is taken.
  const context = await browser.newContext();
  const other = await context.newPage();
  await other.addInitScript(() => localStorage.setItem('bohdi-game', JSON.stringify({ state: { hasCompletedGateEver: true }, version: 0 })));
  await other.goto('/sign-in?next=/pixel-clock');
  await other.getByRole('button', { name: /Create account/ }).click();
  await other.getByLabel('USERNAME').fill('friend');
  await other.getByLabel('PASSWORD').fill('friend-pass');
  await other.getByRole('button', { name: 'CREATE ACCOUNT' }).click();
  await expect(other.getByText('This clock belongs to another player.')).toBeVisible();
  expect((await other.request.post('/api/clock/jobs', { data: { kind: 'open', payload: { app: 'snake' } } })).status()).toBe(403);
  await context.close();

  await page.getByRole('button', { name: 'UNPAIR MY CLOCK' }).click();
  await expect(page.getByRole('button', { name: 'SHOW THE NUMBER' })).toBeVisible();
});

test('log out, then in again with username and password, back to the clock', async ({ page }) => {
  await claim(page);
  await page.getByRole('button', { name: 'LOG OUT' }).click();
  await page.getByRole('link', { name: 'BOHDI, LOG IN' }).click();
  await expect(page.getByRole('button', { name: "I'M BOHDI" })).toHaveCount(0);          // the claim is used
  await expect(page.getByLabel('USERNAME')).toHaveAttribute('autocomplete', 'username');
  await expect(page.getByLabel('PASSWORD')).toHaveAttribute('autocomplete', 'current-password');
  await shot(page, 'login');
  await page.getByLabel('USERNAME').fill('bohdi');
  await page.getByLabel('PASSWORD').fill('clock-lights');
  await page.getByRole('button', { name: 'START PLAYING' }).click();
  await expect(page).toHaveURL(/\/pixel-clock$/);
  await expect(page.getByRole('button', { name: 'SHOW THE NUMBER' })).toBeVisible();
});

test('stops asking while the tab is hidden', async ({ page }) => {
  await claim(page);
  await pair(page);
  let asked = 0;
  page.on('request', (request) => { if (request.url().includes('/api/clock')) asked++; });
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForTimeout(1000);
  asked = 0;
  await page.waitForTimeout(7000);
  expect(asked).toBe(0);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect.poll(() => asked).toBeGreaterThan(0);
});

for (const size of SIZES) {
  test(`WHAT'S LIVE is read-only at ${size.width} px`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.goto('/pixel-clock/live');
    await expect(page.getByText('Only Dad and Claude can change it')).toBeVisible();
    await page.getByRole('button', { name: /^code\.py/ }).click();
    await expect(page.getByTestId('viewer')).toContainText('import');
    await expect(page.locator('textarea, [contenteditable=true]')).toHaveCount(0);
    await fits(page);
    await shot(page, 'live');
  });
}
