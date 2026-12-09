/**
 * What a learner actually does, driven in a browser against the real Worker. Each journey is a
 * check with a verdict, so this can be run before a merge; see tools/journeys/README.md.
 *
 * These exist because 400-odd unit tests cover pure functions and none of them opens the app.
 * Every fault they are here to catch lived in the seams: the page, the network and time.
 */
const PHONE = { width: 390, height: 844 };
/** A fair stand-in for a phone on a decent connection: this much delay each way. */
const RTT = Number(process.env.RTT || 300);
/** A tap must show something within this, whatever the connection is doing. */
const FELT_MS = 150;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const felt = (page) => page.evaluate(() => ({ ms: window.__felt, fetches: window.__fetches.slice() }));
const path = (page) => page.evaluate(() => location.pathname + location.search);
const text = (page) =>
  page
    .locator('main')
    .first()
    .innerText()
    .catch(() => '')
    .then((t) => t.replace(/\s+/g, ' '));

/** Every button on the screen, by name: what a failing check should report. */
const buttons = (page) =>
  page
    .locator('button:visible, a[href]:visible')
    .allInnerTexts()
    .then((t) => t.map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean).join(' | ').slice(0, 300))
    .catch(() => '');

/**
 * The buttons that answer the question showing, by the hook Lesson.tsx puts on them. An answered
 * question keeps its options on the screen, disabled, until the learner moves on, so only the
 * enabled ones mean "a question is waiting for an answer".
 */
const options = (page) => page.locator('button[data-opt]:not([disabled])');

/** The button that moves a lesson on from a card it only has to show. */
const onward = (page) => page.getByRole('button', { name: /^(Got it|Next|Continue|Start|Keep going)$/ }).first();

/** How far along a screen says it is, from its own progress bar: a number, or '' if there is none. */
const along = (page, label) =>
  page
    .getByRole('progressbar', { name: label })
    .first()
    .getAttribute('aria-valuenow')
    .catch(() => '');

/** Practice units by kind, for a journey that needs to open one. Early ones, so they are unlocked. */
const PRACTICE = { drill: ['k1', 'k2', 'k3'], case: ['o7', 'f3', 'x4'] };

/**
 * Open a practice unit from its sheet on Home, trying each until one starts. Which units a learner
 * has unlocked depends on their progress, so the journey asks the app rather than assuming.
 */
async function startPractice(page, base, kind) {
  for (const unit of PRACTICE[kind]) {
    await page.goto(`${base}/?unit=${unit}`, { waitUntil: 'domcontentloaded' });
    await sleep(2200);
    const go = page.getByRole('button', { name: /^(Start|Practise)( this)? (drill|case|game)$/i }).first();
    if (!(await go.count())) continue;
    await go.click().catch(() => undefined);
    await sleep(3500);
    if ((await path(page)) === `/${kind}`) return unit;
  }
  return null;
}

/**
 * Start a lesson from Home. Home offers the easy-terms quiz when one is due, so that is stepped
 * past first; the button that starts a lesson is named for what the learner has waiting.
 */
async function startLesson(page) {
  // Home offers the easy-terms quiz when one is due, and that offer sits above the day's lesson.
  const skip = page.getByRole('button', { name: /^Skip it$/ }).first();
  if (await skip.count()) {
    await skip.click();
    await sleep(800);
  }
  const start = page.getByRole('button', { name: /^(Start lesson|Continue|Learn \d+ more terms?|Review \d+)$/ }).first();
  await start.waitFor({ timeout: 20000 });
  await start.click();
  await page.waitForURL(/\/lesson/, { timeout: 20000 }).catch(() => undefined);
  await options(page)
    .first()
    .waitFor({ timeout: 20000 })
    .catch(() => undefined);
}

/** Walk a lesson forward until a question with options is showing. */
async function toQuestion(page, tries = 30) {
  for (let i = 0; i < tries; i++) {
    if (await options(page).count()) return options(page);
    const on = onward(page);
    if (await on.count()) {
      await on.click().catch(() => undefined);
      await sleep(500);
      continue;
    }
    await sleep(400);
  }
  return null;
}

/** Answer the question showing, then move the lesson on from the answer. */
async function answerOne(page, wait) {
  const opts = await toQuestion(page);
  if (!opts) return false;
  await opts.first().click().catch(() => undefined);
  await sleep(wait);
  return true;
}

/** Every address a learner can open, and the mock round and fast track that have their own. */
const SCREENS = ['/', '/progress', '/guide', '/glossary', '/settings', '/careers', '/lines', '/callit', '/exchange', '/headline', '/finnections'];
const DEALT_SCREENS = ['/mock/Mental%20maths', '/fasttrack'];

/**
 * What a screen deals or marks once it is open. Blocking these is a learner whose connection goes
 * bad while they are in the app. Signing in, the learner's own record and the term cards are left
 * alone: without cards the app has nothing at all to show and puts up its own gate, which is a
 * different fault and has its own check below.
 */
const CONTENT = ['round', 'modes', 'callit', 'session', 'mark', 'sums', 'practice', 'search', 'guide', 'unlock'];
const breakTheServer = (page) => Promise.all(CONTENT.map((r) => page.route(`**/api/${r}`, (route) => route.abort())));

/**
 * Try every control that ought to take the learner off this screen, until one does. Visible only,
 * because the laptop sidebar and the phone tab bar are both in the page and only one of them is on
 * the screen: a control the learner cannot see is no way out. A tab already marked as the page is
 * skipped, since the Learn tab on a mode screen is that mode and stays there by design.
 *
 * Resolves to the name of the control that worked, or null: null is a dead end, whatever else is
 * on the screen.
 */
async function leaveScreen(page) {
  const was = await path(page);
  const named = /^(←\s*Back|Back|Done|Leave|Quit|Home|Switch)$/i;
  const own = await page.getByLabel(/^Leave /).locator('visible=true').all();
  const back = await page.getByRole('button', { name: named }).locator('visible=true').all();
  const tabs = await page.locator('nav[aria-label="Main"] button:visible:not([aria-current="page"])').all();
  for (const c of [...own, ...back, ...tabs]) {
    if (!(await c.isEnabled().catch(() => false))) continue;
    const what = (await c.getAttribute('aria-label')) || (await c.innerText().catch(() => '')) || 'a control';
    await c.click({ timeout: 4000 }).catch(() => undefined);
    await sleep(1200);
    if ((await path(page)) !== was) return what.replace(/\s+/g, ' ').trim();
  }
  return null;
}

export function journeys({ base, open, slow }) {
  return [
    {
      name: 'every screen opens, with nothing broken on it',
      async run(check) {
        const { page, errors } = await open({ viewport: PHONE });
        for (const p of ['/', '/progress', '/guide', '/glossary', '/settings', '/careers', '/lines', '/callit', '/exchange', '/headline', '/finnections']) {
          await page.goto(base + p, { waitUntil: 'networkidle' });
          await sleep(1200);
          check(`${p} opens`, (await path(page)) === p, await path(page));
          check(`${p} has no sideways scroll`, (await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)) === 0);
          check(`${p} shows something`, (await text(page)).length > 20);
        }
        check('no page threw', errors.length === 0, errors.slice(0, 3).join(' | '));
      },
    },
    {
      name: 'a pick in a lesson is seen to land at once, on a slow connection',
      async run(check) {
        const { page } = await open();
        await slow(page, RTT);
        await startLesson(page);
        const opts = await toQuestion(page);
        check('a question is showing', !!opts, opts ? '' : await buttons(page));
        if (!opts) return;
        for (let i = 0; i < 3; i++) {
          if (!(await answerOne(page, RTT + 900))) break;
          const r = await felt(page);
          // The pick must show before the server answers, not after it.
          check(`pick ${i + 1} shows within ${FELT_MS}ms`, r.ms !== null && r.ms <= FELT_MS, `${r.ms}ms, request ${r.fetches.map((f) => f.ms).join('/')}ms`);
        }
      },
    },
    {
      name: 'a reload in the middle of a lesson comes back to the same question',
      async run(check) {
        const { page } = await open();
        await startLesson(page);
        const opts = await toQuestion(page);
        if (opts) {
          await opts.first().click();
          await sleep(1200);
        }
        const before = await text(page);
        await page.reload({ waitUntil: 'networkidle' });
        await sleep(4000);
        check('still in the lesson', (await path(page)) === '/lesson', await path(page));
        check('on the same question', (await text(page)).slice(0, 80) === before.slice(0, 80));
      },
    },
    {
      name: 'a request that never answers lets go instead of killing the screen',
      async run(check) {
        const { page } = await open();
        await startLesson(page);
        const opts = await toQuestion(page);
        check('a question is showing', !!opts, opts ? '' : await buttons(page));
        if (!opts) return;
        await page.route('**/api/mark', () => {});
        await opts.first().click();
        // The deadline in src/lib/modes/roundApi.ts is 15s; allow a little over.
        await sleep(18000);
        const said = await page
          .locator('[role="alert"]')
          .first()
          .innerText()
          .catch(() => '');
        check('the learner is told', /took too long|offline|try again|went wrong/i.test(said), said || 'nothing was said');
        check('the options work again', await opts.first().isEnabled().catch(() => false));
      },
    },
    {
      name: 'a match round can be finished and the lesson moves on',
      async run(check) {
        const { page } = await open();
        await startLesson(page);
        const atMatch = () => page.getByText('Tap a term on the left, then its meaning on the right.').count().then((n) => n > 0);
        for (let i = 0; i < 120 && !(await atMatch()); i++) {
          if (await options(page).count()) {
            await options(page).first().click().catch(() => undefined);
            await sleep(900);
            continue;
          }
          const on = onward(page);
          if (await on.count()) {
            await on.click().catch(() => undefined);
            await sleep(500);
            continue;
          }
          if (/Lesson done|day's lesson|Well done/i.test(await text(page))) break;
          await sleep(400);
        }
        if (!(await atMatch())) return check('a match round was reached', false, `not in this lesson: ${(await text(page)).slice(0, 120)}`);
        check('a match round was reached', true);
        const cols = page.locator('div[class*="grid-cols-[2fr_3fr]"] > div');
        const nL = await cols.nth(0).locator('button').count();
        const nR = await cols.nth(1).locator('button').count();
        for (let l = 0; l < nL && (await atMatch()); l++) {
          for (let r = 0; r < nR && (await atMatch()); r++) {
            const left = cols.nth(0).locator('button').nth(l);
            const right = cols.nth(1).locator('button').nth(r);
            if (!(await left.count()) || (await left.isDisabled().catch(() => true))) break;
            await left.click().catch(() => {});
            await sleep(150);
            if (await right.isDisabled().catch(() => true)) continue;
            await right.click().catch(() => {});
            await sleep(700);
            if (await left.isDisabled().catch(() => true)) break;
          }
        }
        await sleep(3000);
        check('the lesson moved on from it', !(await atMatch()));
      },
    },
    {
      name: 'every screen has a way out, even when nothing it fetches arrives',
      async run(check) {
        const { page } = await open({ viewport: PHONE });
        await breakTheServer(page);
        for (const p of [...SCREENS, ...DEALT_SCREENS]) {
          await page.goto(base + p, { waitUntil: 'domcontentloaded' });
          await sleep(3000);
          const something = (await buttons(page)).length > 0;
          check(`${p} shows something`, something, something ? '' : 'the screen is blank');
          // Home is where a way out leads, so there is nothing to leave.
          if (p === '/') continue;
          const out = await leaveScreen(page);
          check(`${p} can be left`, !!out, out ? `by ${out}` : `nothing led away: ${await buttons(page)}`);
        }
      },
    },
    {
      name: 'an app that cannot fetch its terms says so, with a way to try again',
      async run(check) {
        const { page } = await open({ viewport: PHONE });
        // The names of the terms, which the app asks for before it shows anything at all.
        await page.route('**/api/terms', (route) => route.abort());
        await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
        await sleep(3000);
        const said = (await text(page)) || (await page.locator('body').innerText().catch(() => ''));
        check('the learner is told', /didn.t load|offline|went wrong/i.test(said), said.slice(0, 120));
        const again = page.getByRole('button', { name: /try again|sign in/i }).first();
        check('and can try again', (await again.count()) > 0 && (await again.isEnabled().catch(() => false)));
      },
    },
    {
      name: 'a lesson whose cards cannot be fetched again is kept, not opened empty',
      async run(check) {
        const { page } = await open({ viewport: PHONE });
        await startLesson(page);
        check('a lesson is open', await answerOne(page, 1500));
        // A lesson's cards come with the deal, so picking it up again has to ask for them.
        await page.route('**/api/cards', (route) => route.abort());
        await page.reload({ waitUntil: 'domcontentloaded' });
        await sleep(5000);
        const said = await buttons(page);
        check('the learner is not left in an empty lesson', (await path(page)) !== '/lesson', `still /lesson: ${said}`);
        check('and is told why', /still here|connection|offline/i.test(await page.locator('body').innerText().catch(() => '')));
      },
    },
    {
      name: 'a lesson can be left when the server has stopped answering',
      async run(check) {
        const { page } = await open({ viewport: PHONE });
        await startLesson(page);
        const opts = await toQuestion(page);
        check('a question is showing', !!opts, opts ? '' : await buttons(page));
        if (!opts) return;
        await breakTheServer(page);
        await opts.first().click().catch(() => undefined);
        await sleep(2500);
        const out = await page.getByLabel('Leave lesson').first();
        check('the way out is still there', await out.isEnabled().catch(() => false));
        await out.click().catch(() => undefined);
        await sleep(800);
        // Leaving asks first, because a lesson left is a lesson lost. The dialog, not the header's
        // own cross, which carries the same name.
        const yes = page.getByRole('dialog').getByRole('button', { name: /^(Leave|Yes|End lesson)$/i }).first();
        if (await yes.count()) await yes.click().catch(() => undefined);
        await sleep(2000);
        check('the learner is out of the lesson', (await path(page)) !== '/lesson', await path(page));
      },
    },
    {
      name: 'a reload in the middle of a drill comes back to it',
      async run(check) {
        const { page } = await open({ viewport: PHONE });
        const unit = await startPractice(page, base, 'drill');
        check('a drill was started', !!unit, unit ? `unit ${unit}` : await buttons(page));
        if (!unit) return;
        // Answer one. Right or wrong, the drill moves on, which is all this needs.
        await page.keyboard.type('1');
        await page.keyboard.press('Enter');
        await sleep(1400);
        await page.keyboard.press('Enter');
        await sleep(900);
        const was = await along(page, 'Drill progress');
        check('the drill moved on', Number(was) > 0, `at ${was}`);
        await page.reload({ waitUntil: 'domcontentloaded' });
        await sleep(5000);
        check('still in the drill', (await path(page)) === '/drill', await path(page));
        check('on the same question', (await along(page, 'Drill progress')) === was, `${await along(page, 'Drill progress')}, was ${was}`);
      },
    },
    {
      name: 'a reload in the middle of a desk case comes back to it',
      async run(check) {
        const { page } = await open({ viewport: PHONE });
        const unit = await startPractice(page, base, 'case');
        check('a case was started', !!unit, unit ? `unit ${unit}` : await buttons(page));
        if (!unit) return;
        const calls = page.locator('main button').filter({ hasText: /\S/ });
        await calls.first().click().catch(() => undefined);
        await sleep(1800);
        await onward(page).click().catch(() => undefined);
        await sleep(1200);
        const was = await along(page, 'Case progress');
        check('the case moved on', Number(was) > 0, `at ${was}`);
        await page.reload({ waitUntil: 'domcontentloaded' });
        await sleep(5000);
        check('still on the case', (await path(page)) === '/case', await path(page));
        check('on the same decision', (await along(page, 'Case progress')) === was, `${await along(page, 'Case progress')}, was ${was}`);
      },
    },
    {
      name: 'a reload in the middle of a mock round keeps the round and the clock',
      async run(check) {
        const { page } = await open({ viewport: PHONE });
        await page.goto(`${base}/mock/Mental%20maths`, { waitUntil: 'domcontentloaded' });
        await sleep(3000);
        const start = page.getByRole('button', { name: /^Start the clock$/ }).first();
        const there = (await start.count()) > 0;
        check('a mock round can be started', there, there ? '' : await buttons(page));
        if (!(await start.count())) return;
        await start.click().catch(() => undefined);
        await sleep(1500);
        await page.keyboard.type('1');
        await page.keyboard.press('Enter');
        await sleep(1200);
        const was = await along(page, 'Mock progress');
        check('the round moved on', Number(was) > 0, `at ${was}`);
        const clockWas = await page.getByLabel(/^Time left /).first().getAttribute('aria-label').catch(() => '');
        await sleep(2500);
        await page.reload({ waitUntil: 'domcontentloaded' });
        await sleep(5000);
        check('still in the round', (await along(page, 'Mock progress')) === was, `${await along(page, 'Mock progress')}, was ${was}`);
        const clockNow = await page.getByLabel(/^Time left /).first().getAttribute('aria-label').catch(() => '');
        // The clock does not stop for a reload, any more than it would in the room.
        check('the clock kept running', !!clockNow && clockNow !== clockWas, `${clockWas} then ${clockNow}`);
      },
    },
    {
      name: 'each mode answers a tap at once, on a slow connection',
      async run(check) {
        for (const mode of ['/callit', '/headline', '/finnections']) {
          const { page } = await open();
          await page.goto(base + mode, { waitUntil: 'networkidle' });
          await sleep(2500);
          await slow(page, RTT);
          // The first thing a learner taps on each: a call, a move, a tile.
          const tap = page.locator('main button').filter({ hasText: /\S/ }).nth(1);
          if (!(await tap.count())) {
            check(`${mode} has something to tap`, false);
            continue;
          }
          await tap.click().catch(() => {});
          await sleep(RTT + 800);
          const r = await felt(page);
          check(`${mode} answers a tap within ${FELT_MS}ms`, r.ms !== null && r.ms <= FELT_MS, `${r.ms}ms`);
        }
      },
    },
  ];
}
