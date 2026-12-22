// Pulls the Pixel Clock build book into data the site can use.
//
//   node scripts/pixel-clock/extract-book.mjs [path/to/bohdi-pixel-clock]
//
// Reads book/build-book.html from the Pixel Clock repo (default ~/dev/bohdi-pixel-clock), then writes:
//   src/lib/pixelClock/bookData.json    chapters -> checklist items (text only, no personal paths)
//   src/lib/pixelClock/fixData.json     FIX IT symptoms -> ordered checks
//   public/pixel-clock/book/*.webp      one small picture per item, screenshotted from the book
// Re-run it whenever the book changes. Nothing from the PIXEL LAB answer key is read.
import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, existsSync, rmSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

const repo = resolve(process.argv[2] || join(homedir(), 'dev/bohdi-pixel-clock'));
const bookHtml = join(repo, 'book/build-book.html');
if (!existsSync(bookHtml)) throw new Error(`No book at ${bookHtml}`);
const site = resolve(new URL('../..', import.meta.url).pathname);
const imgDir = join(site, 'public/pixel-clock/book');
rmSync(imgDir, { recursive: true, force: true });
mkdirSync(imgDir, { recursive: true });
mkdirSync(join(site, 'src/lib/pixelClock'), { recursive: true });

// Strip anything personal or machine-specific before it reaches a public repo.
const SCRUB = [
  [/[A-Z]:\\\\?Users\\\\?[^\s<"]+/g, 'the kit folder'],
  [/~\/dev\/[^\s<"]+/g, 'the kit folder'],
  [/\bkpala\b/gi, ''],
];
const who = (html) => html.replace(/<span class="who"[^>]*>(.*?)<\/span>\s*/g, '$1: ');
const scrub = (text) => SCRUB.reduce((out, [re, rep]) => out.replace(re, rep), text).replace(/\s+/g, ' ').trim();

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 900, height: 1200 }, deviceScaleFactor: 1 });
await page.goto('file://' + bookHtml);
await page.waitForLoadState('networkidle');

const sections = await page.$$eval('section.page', (pages) => pages.map((section) => {
  const chip = section.querySelector('.band .chip')?.textContent?.trim() || '';
  const title = section.querySelector('.band h1')?.textContent?.trim() || '';
  const sub = section.querySelector('.band .sub')?.textContent?.trim() || '';
  return { id: section.id, chip, title, sub };
}));

const CHAPTERS = [
  { key: 'print', chip: 'PRINT IT', color: '#FF7A00', blurb: 'Print the deck, box and lid on Dingus, then melt in the brass inserts.' },
  { key: 'solder', chip: 'SOLDER IT', color: '#D01012', blurb: 'Three small solder jobs and the no-solder prep jobs.' },
  { key: 'build', chip: 'BUILD IT', color: '#E0A800', blurb: 'The 20 build steps, from dark window to IT\'S ALIVE!' },
  { key: 'code', chip: 'CODE IT', color: '#00852B', blurb: 'Put CircuitPython and PixelOS on the Portal.' },
];

const chapters = [];
let shot = 0;
async function snap(handle, name) {
  if (!handle) return null;
  const box = await handle.boundingBox();
  if (!box || box.width < 60 || box.height < 40) return null;
  const png = join(imgDir, `${name}.png`);
  await handle.screenshot({ path: png });
  shot++;
  // Downscale to 560 px wide WebP (needs `cwebp`, e.g. brew install webp). Falls back to the PNG.
  try {
    execFileSync('cwebp', ['-quiet', '-q', '72', '-resize', String(Math.min(560, Math.round(box.width))), '0', png, '-o', join(imgDir, `${name}.webp`)]);
    rmSync(png);
    return `/pixel-clock/book/${name}.webp`;
  } catch {
    return `/pixel-clock/book/${name}.png`;
  }
}

for (const chapter of CHAPTERS) {
  const items = [];
  const pages = sections.filter((s) => s.chip === chapter.chip);
  for (const meta of pages) {
    const section = await page.$(`section#${meta.id}`);
    if (chapter.key === 'build') {
      const steps = await section.$$('.step');
      for (const step of steps) {
        const data = await step.evaluate((el) => ({
          n: Number(el.querySelector('.num')?.textContent || 0),
          title: el.querySelector('.sh h2')?.textContent || '',
          who: el.querySelector('.who')?.textContent || '',
          need: [...el.querySelectorAll('.strip .si')].map((x) => x.textContent || ''),
          doo: [...el.querySelectorAll('.sc ol li')].map((x) => x.innerHTML),
          check: [...el.querySelectorAll('.check .cbx')].map((x) => x.textContent || ''),
          stuck: el.querySelector('.stuck')?.textContent || '',
          note: el.querySelector('.note')?.textContent || '',
        }));
        const img = await snap(await step.$('.sp'), `step-${String(data.n).padStart(2, '0')}`);
        items.push({
          id: `build-${String(data.n).padStart(2, '0')}`,
          label: `STEP ${data.n}`,
          title: scrub(data.title),
          who: scrub(data.who),
          need: data.need.map(scrub).filter(Boolean),
          do: data.doo.map((h) => scrub(who(h).replace(/<(?!\/?b>)[^>]+>/g, ''))).filter(Boolean),
          check: data.check.map(scrub).filter(Boolean),
          stuck: scrub(data.stuck.replace(/^Stuck\?/, '')).replace(/FIX IT page __P:\w+__/g, 'FIX IT'),
          note: scrub(data.note),
          img,
        });
      }
      continue;
    }
    if (/QUEST|BEFORE/.test(meta.title)) continue;
    const data = await section.evaluate((el) => ({
      doo: [...el.querySelectorAll('.body ol.big > li, .body ol > li')].slice(0, 8).map((x) => x.innerHTML),
      check: [...el.querySelectorAll('.cbx')].map((x) => x.textContent || ''),
    }));
    const picture = await section.$('.body figure, .body .pic, .body .phwrap, .body .g3 figure, .body svg, .body img');
    const img = await snap(picture, `${chapter.key}-${meta.id}`);
    const doList = data.doo.map((h) => scrub(who(h).replace(/<(?!\/?b>)[^>]+>/g, '')))
      .filter((t) => t && !/Users|kit folder on|__P:/.test(t));
    const checks = data.check.map(scrub).filter((t) => t && !/__P:/.test(t));
    if (!doList.length && !checks.length) continue;
    items.push({
      id: `${chapter.key}-${meta.id}`,
      label: chapter.chip,
      title: scrub(meta.title),
      who: '',
      need: [],
      do: doList,
      check: checks,
      stuck: '',
      note: scrub(meta.sub),
      img,
    });
  }
  chapters.push({ key: chapter.key, title: chapter.chip, color: chapter.color, blurb: chapter.blurb, items });
}

// Drop pictures for pages that turned out to have no checklist.
const used = new Set(chapters.flatMap((c) => c.items.map((i) => i.img)).filter(Boolean).map((u) => u.split('/').pop()));
for (const file of readdirSync(imgDir)) if (!used.has(file)) rmSync(join(imgDir, file));

// FIX IT: every symptom block in book order, grouped by page.
const fixPages = sections.filter((s) => s.chip === 'FIX IT');
const fix = [];
for (const meta of fixPages) {
  const blocks = await page.$$eval(`section#${meta.id} .fx`, (els) => els.map((el) => ({
    title: el.querySelector('h3')?.textContent || '',
    steps: [...el.querySelectorAll('ol li')].map((li) => li.innerHTML),
    tip: el.querySelector('.ftip')?.textContent || '',
  })));
  if (!blocks.length) continue;
  const area = meta.title.replace(/^FIX IT( · )?/, '') || 'START HERE';
  fix.push({
    area,
    symptoms: blocks.map((b, i) => ({
      id: `${meta.id}-${i}`,
      title: scrub(b.title),
      steps: b.steps.map((h) => scrub(h.replace(/<(?!\/?b>)[^>]+>/g, '').replace(/(?:CODE IT )?page __P:\w+__/g, 'the book').replace(/\(Slot fixes: the book\.\)/, '(See PRINTS + FIT.)'))),
      tip: scrub(b.tip),
    })),
  });
}
const rules = await page.$$eval('section#fix0 .rules2 li', (els) => els.map((li) => li.innerHTML));

writeFileSync(join(site, 'src/lib/pixelClock/bookData.json'), JSON.stringify({ chapters }, null, 1) + '\n');
writeFileSync(join(site, 'src/lib/pixelClock/fixData.json'), JSON.stringify({
  rules: rules.map((h) => scrub(h.replace(/<(?!\/?b>)[^>]+>/g, ''))), areas: fix,
}, null, 1) + '\n');
console.log(`chapters: ${chapters.map((c) => `${c.key}=${c.items.length}`).join(' ')}; fix areas: ${fix.length}; pictures: ${shot}`);
await browser.close();
