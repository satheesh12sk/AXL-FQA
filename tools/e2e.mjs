#!/usr/bin/env node
/**
 * End-to-end checks for the Help Center, run in a real browser engine with Playwright.
 *
 * Setup (once, outside this folder is fine — the site itself has no dependencies):
 *     npm install --no-save playwright && npx playwright install chromium webkit firefox
 * Run, with the site served on port 8099:
 *     python3 -m http.server 8099 &
 *     node tools/e2e.mjs chromium      # or webkit (Safari engine) / firefox
 * Another address:  BASE=http://localhost:8080/ node tools/e2e.mjs
 * The content-sheet checks (section 6) need python3 with openpyxl, to build the sheet from data/*.json.
 */
import * as pw from 'playwright';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const engine = process.argv[2] || 'chromium';
const BASE = process.env.BASE || 'http://localhost:8099/';
const LANGS = ['en', 'te', 'kn', 'ta', 'hi'];
const IDS = Array.from({ length: 11 }, (_, i) => 'FAQ_' + String(i + 1).padStart(3, '0'));
const VPS = { phone: { width: 360, height: 740 }, tablet: { width: 768, height: 1024 }, desktop: { width: 1366, height: 900 } };

let pass = 0, fail = 0;
const failures = [];
function check(name, ok, extra) {
  if (ok) pass++; else { fail++; failures.push(name + (extra ? ' — ' + extra : '')); }
}

const browser = await pw[engine].launch();

async function newPage(vp, lang) {
  const ctx = await browser.newContext({ viewport: vp });
  const page = await ctx.newPage();
  page._errors = [];
  page.on('pageerror', (e) => page._errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') page._errors.push(m.text()); });
  page.on('requestfailed', (r) => page._errors.push('request failed: ' + r.url()));
  await page.goto(BASE + '?lang=' + lang + '#/');
  await page.waitForSelector('#content .section');
  return { ctx, page };
}
async function go(page, hash) {
  await page.evaluate((h) => { location.hash = h; }, hash);
  await page.waitForFunction(() => document.querySelector('#content').children.length > 0);
  await page.waitForTimeout(30);
}
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

// 1. Every page in every language at every size: renders, no overflow, no errors
for (const [vpName, vp] of Object.entries(VPS)) {
  for (const lang of LANGS) {
    const { ctx, page } = await newPage(vp, lang);
    const tag = `${engine}/${vpName}/${lang}`;
    check(`${tag} html lang`, (await page.getAttribute('html', 'lang')) === lang);
    check(`${tag} home sections`, (await page.locator('#content .section').count()) === 2);
    check(`${tag} see all button`, (await page.locator('.see-all a[href="#/all"]').count()) === 1);
    check(`${tag} picture cards`, (await page.locator('.picture-card').count()) === 9);
    check(`${tag} language chips`, (await page.locator('.lang-chip').count()) === 5);
    check(`${tag} home no overflow`, (await overflow(page)) <= 0, String(await overflow(page)));
    for (const id of IDS) {
      await go(page, '#/faq/' + id);
      const title = (await page.textContent('.answer-title')).trim();
      check(`${tag} ${id} title`, title.length > 3);
      check(`${tag} ${id} reference shown`, (await page.textContent('.answer-foot')).includes(id));
      check(`${tag} ${id} no overflow`, (await overflow(page)) <= 0, String(await overflow(page)));
    }
    for (const r of ['#/all', '#/category/microphone', '#/category/connectivity']) {
      await go(page, r);
      check(`${tag} ${r} list`, (await page.locator('.problem-row').count()) > 0);
      check(`${tag} ${r} no overflow`, (await overflow(page)) <= 0);
    }
    // load every image once so broken images show up
    const broken = await page.evaluate(async () => {
      const srcs = ['faq-001-microphone-permission.png', 'faq-002-fallback-screen.png', 'faq-003-microphone-not-detected.png',
        'faq-005-screen-resolution.png', 'faq-006-something-went-wrong.png', 'faq-007-couldnt-connect.jpg',
        'faq-008-blank-screen.jpg', 'faq-009-screen-resolution.jpg', 'faq-011-security-verification.png'];
      const res = await Promise.all(srcs.map((s) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i.naturalWidth > 0 ? '' : s); i.onerror = () => ok(s); i.src = 'assets/images/' + s; })));
      return res.filter(Boolean);
    });
    check(`${tag} images load`, broken.length === 0, broken.join(','));
    check(`${tag} no console errors`, page._errors.length === 0, page._errors.join(' | '));
    await ctx.close();
  }
}

// 2. Behaviour (phone size, the main target)
{
  const { ctx, page } = await newPage(VPS.phone, 'en');
  await go(page, '#/all');
  check('all problems = 11', (await page.locator('.problem-row').count()) === 11);
  check('no video tags in lists', (await page.locator('.tag-video').count()) === 0);
  // tapping a picture card opens that problem
  await go(page, '#/');
  check('no video tags on home', (await page.locator('.tag-video').count()) === 0);
  await page.locator('.picture-card').first().click();
  await page.waitForSelector('.answer');
  check('picture card opens FAQ_001', page.url().endsWith('#/faq/FAQ_001'));
  // Back returns to home
  await page.click('.back-btn');
  await page.waitForSelector('.picture-card');
  check('back returns home', /#\/$/.test(page.url()));
  // steps: tick all, completion message appears; untick removes it
  await go(page, '#/faq/FAQ_002');
  const steps = page.locator('.step');
  const n = await steps.count();
  check('FAQ_002 has 3 steps', n === 3);
  for (let i = 0; i < n; i++) await steps.nth(i).click();
  check('all steps done message', (await page.textContent('#all-done')).includes('All steps done'));
  check('ticked step aria-pressed', (await steps.first().getAttribute('aria-pressed')) === 'true');
  await steps.first().click();
  check('untick clears message', (await page.textContent('#all-done')) === '');
  // substeps of FAQ_004 kept
  await go(page, '#/faq/FAQ_004');
  check('FAQ_004 substeps', (await page.locator('.substeps li').count()) === 4);
  // FAQ_006 extra hard-refresh steps + error message + video buttons
  await go(page, '#/faq/FAQ_006');
  check('FAQ_006 additional steps', (await page.locator('.additional li').count()) === 2);
  check('FAQ_006 error message', (await page.textContent('.error-callout')).includes('Something went wrong.'));
  check('FAQ_006 video card', (await page.locator('.ref-btn.is-video').count()) === 1);
  check('video opens in new tab', (await page.getAttribute('.ref-btn', 'target')) === '_blank');
  check('FAQ_006 video button at top', (await page.locator('.answer-actions .top-video-btn').count()) === 1);
  check('top video = reference video', (await page.getAttribute('.top-video-btn', 'href')) === (await page.getAttribute('.ref-btn.is-video', 'href')));
  check('top video new tab', (await page.getAttribute('.top-video-btn', 'target')) === '_blank');
  await go(page, '#/faq/FAQ_008');
  check('no video → no top video button', (await page.locator('.top-video-btn').count()) === 0);
  // FAQ_010 only a guide link
  await go(page, '#/faq/FAQ_010');
  check('FAQ_010 guide button', (await page.locator('.ref-btn:not(.is-video)').count()) === 1);
  check('FAQ_010 no steps', (await page.locator('.step').count()) === 0);
  // original question kept as subtitle
  await go(page, '#/faq/FAQ_001');
  check('original question shown', (await page.textContent('.answer-orig')).includes('Microphone Diagnostic Not Working'));
  // lightbox
  await page.click('.shot-btn');
  check('lightbox opens', await page.evaluate(() => document.getElementById('lightbox').open));
  check('lightbox full image', (await page.getAttribute('#lightbox-img', 'src')).includes('faq-001'));
  await page.click('#lightbox-close');
  check('lightbox closes', !(await page.evaluate(() => document.getElementById('lightbox').open)));
  // search
  await page.fill('#search-input', 'blank');
  await page.waitForFunction(() => location.hash.startsWith('#/search/'));
  await page.waitForSelector('.problem-row');
  check('search blank → FAQ_008 first', (await page.getAttribute('.problem-row >> nth=0', 'href')) === '#/faq/FAQ_008');
  await page.fill('#search-input', 'couldnt connect');
  await page.waitForTimeout(400);
  check('search ignores apostrophe', (await page.getAttribute('.problem-row >> nth=0', 'href')) === '#/faq/FAQ_007');
  await page.fill('#search-input', 'Ctrl + Shift + R');
  await page.waitForTimeout(400);
  check('search error/shortcut text', (await page.getAttribute('.problem-row >> nth=0', 'href')) === '#/faq/FAQ_006');
  check('search highlight', (await page.locator('mark').count()) > 0);
  await page.fill('#search-input', 'zzzqqq');
  await page.waitForTimeout(400);
  check('no results message', (await page.locator('.empty').count()) === 1);
  check('no results offers topics', (await page.locator('.topic-chips .chip').count()) === 6);
  await page.fill('#search-input', '');
  await page.waitForTimeout(400);
  check('clearing search leaves results', !page.url().includes('#/search/'));
  // language buttons switch language and are remembered
  await go(page, '#/');
  await page.click('.lang-chip[data-lang="ta"]');
  await page.waitForFunction(() => document.documentElement.lang === 'ta');
  check('chip switches to Tamil', (await page.textContent('.hero-title')) !== 'How can we help you?');
  check('chip pressed state', (await page.getAttribute('.lang-chip[data-lang="ta"]', 'aria-pressed')) === 'true');
  check('no header dropdown', (await page.locator('#lang-select').count()) === 0);
  await go(page, '#/faq/FAQ_003');
  check('language buttons on problem page', await page.isVisible('.lang-chip[data-lang="hi"]'));
  await page.click('.lang-chip[data-lang="hi"]');
  await page.waitForFunction(() => document.documentElement.lang === 'hi');
  check('switch language on problem page keeps page', page.url().endsWith('#/faq/FAQ_003'));
  await page.click('.lang-chip[data-lang="ta"]');
  await page.waitForFunction(() => document.documentElement.lang === 'ta');
  await page.goto(BASE + '#/');
  await page.waitForSelector('.picture-card');
  check('language remembered', (await page.getAttribute('html', 'lang')) === 'ta');
  // Tamil search in Tamil script and in English
  await page.fill('#search-input', 'மைக்ரோஃபோன்');
  await page.waitForTimeout(400);
  check('Tamil-script search', (await page.locator('.problem-row').count()) >= 2);
  await page.fill('#search-input', 'UDISE');
  await page.waitForTimeout(400);
  check('English term search in Tamil', (await page.getAttribute('.problem-row >> nth=0', 'href')) === '#/faq/FAQ_004');
  // shared link opened directly in a new tab: Back goes home
  {
    const p2 = await ctx.newPage();
    await p2.goto(BASE + '#/faq/FAQ_005');
    await p2.waitForSelector('.answer');
    await p2.click('.back-btn');
    await p2.waitForSelector('.picture-card');
    check('back from shared link goes home', /#\/$/.test(p2.url()));
    await p2.close();
  }
  // unknown page
  await go(page, '#/faq/FAQ_999');
  check('unknown FAQ → not found', (await page.locator('.empty').count()) === 1);
  check('no console errors (behaviour)', page._errors.length === 0, page._errors.join(' | '));
  await ctx.close();
}

// 3. Fallback: a missing translation shows English and is marked
{
  const ctx = await browser.newContext({ viewport: VPS.phone });
  const page = await ctx.newPage();
  await page.route('**/data/hi.json', async (route) => {
    const res = await route.fetch(); const d = await res.json();
    delete d.faqs[2].simple_title; delete d.faqs[2].resolution; d.faqs.splice(10, 1);
    await route.fulfill({ response: res, json: d });
  });
  await page.goto(BASE + '?lang=hi#/faq/FAQ_003');
  await page.waitForSelector('.answer');
  check('fallback title English', (await page.textContent('.answer-title')).includes('Microphone does not work'));
  check('fallback badge', (await page.locator('.badge-untranslated').count()) === 1);
  await go(page, '#/faq/FAQ_011');
  check('missing FAQ shown in English', (await page.textContent('.answer-title')).includes('Security verification'));
  await go(page, '#/category/connectivity');
  check('EN tag in list', (await page.locator('.problem-row .tag-en').count()) === 1);
  await ctx.close();
}
{
  const ctx = await browser.newContext({ viewport: VPS.phone });
  const page = await ctx.newPage();
  await page.route('**/data/kn.json', (route) => route.fulfill({ status: 404, body: 'nope' }));
  await page.goto(BASE + '?lang=kn#/');
  await page.waitForSelector('.picture-card');
  check('missing language file falls back to English', (await page.textContent('.hero-title')) === 'How can we help you?');
  await ctx.close();
}

// 4. Per-step screenshots (test data injected; the real files contain none yet)
{
  const ctx = await browser.newContext({ viewport: VPS.phone });
  await ctx.route('**/data/en.json', async (route) => {
    const res = await route.fetch(); const d = await res.json();
    d.faqs[0].step_images = { '2': { src: 'assets/images/faq-002-fallback-screen.png', caption: 'TEST step picture' } };
    await route.fulfill({ response: res, json: d });
  });
  const page = await ctx.newPage();
  for (const lang of ['en', 'te']) {
    await page.goto(BASE + '?lang=' + lang + '#/faq/FAQ_001');
    await page.waitForSelector('.answer');
    check(`step image only under step 2 (${lang})`, (await page.locator('.steps > li').nth(1).locator('.step-shot img').count()) === 1 && (await page.locator('.step-shot').count()) === 1);
  }
  await page.locator('.step-shot img').scrollIntoViewIfNeeded();
  await page.waitForFunction(() => document.querySelector('.step-shot img').naturalWidth > 0);
  await page.click('.step-shot .shot-btn');
  check('step image opens viewer', await page.evaluate(() => document.getElementById('lightbox').open));
  await page.click('#lightbox-close');
  check('tapping step image does not tick step', (await page.locator('.step').nth(1).getAttribute('aria-pressed')) === 'false');
  check('step image no overflow', (await overflow(page)) <= 0);
  await ctx.close();
}

// 5. Listen (read aloud) with a simulated speech engine — real voices can't be checked headlessly
{
  async function listenCase(name, { voices, android, engineWorks }, expect) {
    const ctx = await browser.newContext({ viewport: VPS.phone,
      userAgent: android ? 'Mozilla/5.0 (Linux; Android 13; Pixel 6) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36' : undefined });
    await ctx.addInitScript(([voices, engineWorks]) => {
      const spoken = []; window.__spoken = spoken; let speaking = false;
      Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: {
        getVoices: () => voices, cancel() { speaking = false; }, get speaking() { return speaking; }, pending: false, addEventListener() {},
        speak(u) { spoken.push(u.lang); if (engineWorks || u.voice) { speaking = true; setTimeout(() => u.onstart && u.onstart(), 10); } } } });
      window.SpeechSynthesisUtterance = function (t) { this.text = t; };
    }, [voices, engineWorks]);
    const page = await ctx.newPage();
    await page.goto(BASE + '?lang=te#/faq/FAQ_001');
    await page.waitForSelector('.answer');
    check(`listen ${name}: button visible`, await page.isVisible('#listen-btn'));
    await page.click('#listen-btn');
    await page.waitForTimeout(expect.help && android ? 3300 : 300);
    const spoken = await page.evaluate(() => window.__spoken.length);
    check(`listen ${name}: speaks`, expect.speaks ? spoken > 0 : true, String(spoken));
    check(`listen ${name}: help shown`, (await page.isVisible('#listen-help')) === expect.help);
    await ctx.close();
  }
  await listenCase('voice installed', { voices: [{ lang: 'te-IN', name: 'Telugu' }] }, { speaks: true, help: false });
  await listenCase('computer without voice', { voices: [{ lang: 'en-US', name: 'En' }] }, { speaks: false, help: true });
  await listenCase('android engine speaks', { voices: [], android: true, engineWorks: true }, { speaks: true, help: false });
  await listenCase('android engine cannot', { voices: [], android: true, engineWorks: false }, { speaks: false, help: true });
}

// 6. Content sheet: the site reads problems from the published sheet (CSV), built here from data/*.json
{
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const dir = mkdtempSync(join(tmpdir(), 'faq-sheet-'));
  const mk = spawnSync('python3', [join(root, 'tools/make-sheet.py'), join(dir, 'sheet.xlsx'), '--csv', dir], { encoding: 'utf8' });
  if (mk.status !== 0) { check('content sheet: make-sheet.py ran (needs openpyxl)', false, mk.stderr.slice(-300)); }
  else {
    const PROBLEMS = readFileSync(join(dir, 'Problems.csv'), 'utf8');
    const TOPICS = readFileSync(join(dir, 'Topics.csv'), 'utf8');
    const cell = (v) => /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
    const HEAD = PROBLEMS.split('\n')[0].split(',');
    const row = (o) => HEAD.map((h) => cell(o[h] || '')).join(',');
    const config = JSON.parse(readFileSync(join(root, 'data/config.json'), 'utf8'));
    config.sheet = { problems_csv: 'sheet/problems.csv', topics_csv: 'sheet/topics.csv', timeout_ms: 4000 };

    async function sheetCtx(problems, opts = {}) {
      const ctx = await browser.newContext({ viewport: VPS.phone });
      await ctx.route('**/data/config.json', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(config) }));
      await ctx.route('**/sheet/problems.csv', (r) => problems === null ? r.fulfill({ status: 500, body: 'down' }) : r.fulfill({ contentType: 'text/csv', body: problems }));
      await ctx.route('**/sheet/topics.csv', (r) => r.fulfill({ contentType: 'text/csv', body: opts.topics ?? TOPICS }));
      return ctx;
    }
    async function open(ctx, url) {
      const page = await ctx.newPage();
      page._errors = [];
      page.on('pageerror', (e) => page._errors.push(e.message));
      await page.goto(BASE + url);
      await page.waitForFunction(() => document.querySelector('#content').children.length > 0);
      return page;
    }
    const titles = (page) => page.$$eval('.problem-row .pr-title', (a) => a.map((x) => x.textContent.trim()));

    // a) The sheet built from today's content shows exactly what the JSON files show
    {
      const plain = await browser.newContext({ viewport: VPS.phone });
      const ctx = await sheetCtx(PROBLEMS);
      for (const lang of LANGS) {
        const p1 = await open(plain, `?lang=${lang}#/all`), p2 = await open(ctx, `?lang=${lang}#/all`);
        const a = await titles(p1), b = await titles(p2);
        check(`sheet ${lang}: same problem list as files`, a.length === 11 && JSON.stringify(a) === JSON.stringify(b), JSON.stringify(b).slice(0, 200));
        await go(p1, '#/'); await go(p2, '#/');
        check(`sheet ${lang}: same home page`, (await p1.innerHTML('#content')) === (await p2.innerHTML('#content')));
        for (const id of ['FAQ_004', 'FAQ_006', 'FAQ_010']) {
          await go(p1, '#/faq/' + id); await go(p2, '#/faq/' + id);
          check(`sheet ${lang} ${id}: same problem page`, (await p1.innerHTML('#content')) === (await p2.innerHTML('#content')));
        }
        check(`sheet ${lang}: no errors`, p2._errors.length === 0, p2._errors.join(' | '));
        await p1.close(); await p2.close();
      }
      const pc = await open(ctx, '#/sheet-check');
      check('sheet-check: live and no warnings', /Loaded live/.test(await pc.textContent('#content')) && (await pc.locator('.sheet-ok').count()) === 1);
      await plain.close(); await ctx.close();
    }

    // b) Staff add a problem, hide one, and make two mistakes
    {
      const added = PROBLEMS.replace(/^FAQ_003,English,Yes,/m, 'FAQ_003,English,No,').trimEnd() + '\n' + [
        row({ ID: 'FAQ_012', Language: 'English', 'Show on site': 'Yes', 'Most common': '1', Topic: 'Microphone problems',
          'Plain title': 'Test new problem from sheet', Problem: 'Something new happens.',
          Steps: '1. Open Chrome.\n2. Click Settings:\n- first point\n- second point\n3. Reload the page.',
          'Video link': 'https://drive.google.com/file/d/abcdefghijk123/view?usp=sharing', 'Video name': 'New video',
          'Screenshot links': 'https://drive.google.com/file/d/IMG_abcdefghijk/view?usp=sharing', 'Screenshot captions': 'New screen' }),
        row({ ID: 'FAQ_012', Language: 'Telugu', 'Plain title': 'తెలుగు శీర్షిక' }),
        row({ ID: 'FAQ_013', Language: 'English', Topic: 'No such topic', 'Plain title': 'Bad topic', Steps: 'One' }),
        row({ ID: 'FAQ_014', Language: 'English', Topic: 'display', 'Plain title': 'Bad link', Steps: 'One', 'Guide link': 'javascript:alert(1)' }),
      ].join('\n') + '\n';
      const ctx = await sheetCtx(added);
      const page = await open(ctx, '?lang=en#/');
      const common = await page.$$eval('#pop-h + .problem-list .pr-title, .section:first-of-type .problem-list .pr-title', (a) => a.map((x) => x.textContent.trim()));
      check('sheet add: new problem in Most common, after the other number 1 (ties keep sheet order)', common.length === 6 && common[1] === 'Test new problem from sheet', JSON.stringify(common));
      await go(page, '#/all');
      const all = await titles(page);
      check('sheet add: 12 shown (one hidden, one bad topic skipped, one new, one with bad link)', all.length === 12, String(all.length));
      check('sheet hide: FAQ_003 not shown', !all.includes('Microphone does not work on the computer'));
      await go(page, '#/faq/FAQ_012');
      check('sheet add: 3 steps', (await page.locator('.step').count()) === 3);
      check('sheet add: typed numbers removed', (await page.locator('.step-text').first().textContent()).includes('Open Chrome.') && !(await page.locator('.step-text').first().textContent()).includes('1.'));
      check('sheet add: sub-points', (await page.locator('.substeps li').count()) === 2);
      check('sheet add: video button', (await page.getAttribute('.top-video-btn', 'href')).includes('abcdefghijk123'));
      check('sheet add: Drive picture link converted', (await page.getAttribute('.shot-btn', 'data-src')) === 'https://drive.google.com/thumbnail?id=IMG_abcdefghijk&sz=w2000');
      await go(page, '#/faq/FAQ_014');
      check('sheet: unsafe link dropped', (await page.locator('a[href^="javascript"]').count()) === 0 && (await page.locator('.step').count()) === 1);
      await go(page, '#/faq/FAQ_003');
      check('sheet hide: hidden problem link shows not found', (await page.locator('.answer').count()) === 0);
      await page.close();
      const te = await open(ctx, '?lang=te#/faq/FAQ_012');
      check('sheet translation: title translated', (await te.textContent('.answer-title')).trim() === 'తెలుగు శీర్షిక');
      check('sheet translation: rest marked as English', (await te.locator('.untranslated-badge, .badge-untranslated, [class*="untrans"]').count()) > 0);
      const kn = await open(ctx, '?lang=kn#/faq/FAQ_012');
      check('sheet no translation yet: English shown', (await kn.textContent('.answer-title')).trim() === 'Test new problem from sheet');
      const pc = await open(ctx, '#/sheet-check');
      const txt = await pc.textContent('#content');
      check('sheet-check lists the bad topic', /FAQ_013.*No such topic/.test(txt));
      check('sheet-check lists the bad link', /FAQ_014.*guide link/.test(txt));
      // c) the sheet goes down: this device's saved copy is used
      await ctx.unroute('**/sheet/problems.csv');
      await ctx.route('**/sheet/problems.csv', (r) => r.fulfill({ status: 500, body: 'down' }));
      const off = await open(ctx, '#/all');
      check('sheet down: saved copy still shows the new problem', (await titles(off)).includes('Test new problem from sheet'));
      await go(off, '#/sheet-check');
      check('sheet down: check page says saved copy', /saved on this device/.test(await off.textContent('#content')));
      await ctx.close();
    }

    // d) Sheet down on a device that never loaded it: the files shipped with the site are shown
    {
      const ctx = await sheetCtx(null);
      const page = await open(ctx, '#/all');
      check('sheet down, no copy: files shown', (await titles(page)).length === 11);
      await go(page, '#/sheet-check');
      check('sheet down, no copy: check page explains', /could not be loaded/.test(await page.textContent('#content')));
      await ctx.close();
    }

    // e) A sheet with no usable rows never blanks the site
    {
      const ctx = await sheetCtx(PROBLEMS.split('\n')[0] + '\n');
      const page = await open(ctx, '#/all');
      check('empty sheet: files shown instead', (await titles(page)).length === 11);
      await ctx.close();
    }
  }
}

await browser.close();
console.log(`${engine}: ${pass} passed, ${fail} failed`);
if (fail) { console.log(failures.slice(0, 40).join('\n')); process.exit(1); }
