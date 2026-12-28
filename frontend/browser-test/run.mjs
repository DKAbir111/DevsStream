// Tests the running application in real Chrome windows, and makes the README screenshots.
// Start the application first, then run: npm run test:browser
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const SITE = process.env.SITE_URL ?? 'http://localhost:3000';
const API = process.env.API_URL ?? 'http://localhost:4000';
const OFFLINE_SECONDS = Number(process.env.OFFLINE_SECONDS ?? 30);
const screenshots = new URL('../../docs/screenshots/', import.meta.url).pathname;
await mkdir(screenshots, { recursive: true });

const browser = await chromium.launch({ channel: 'chrome' });
const phone = { width: 360, height: 740 };
const desktop = { width: 1280, height: 900 };

async function newCustomer(viewport) {
  const context = await browser.newContext({ viewport });
  const email = `browser-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`;
  const reply = await context.request.post(`${API}/auth/register`, { data: { email, name: 'Browser', password: 'password123' } });
  assert.equal(reply.status(), 201);
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  return { context, page };
}
const seat = (page, label) => page.getByRole('button', { name: new RegExp(`^${label}, `) });
const seatName = (page, label) => seat(page, label).getAttribute('aria-label');
const openSection = (page, name) => page.getByRole('button', { name: new RegExp(`^${name}.*left`) }).click();

// Automatic WCAG check: contrast, labels, names, structure and touch size.
const axe = await readFile(new URL('../node_modules/axe-core/axe.min.js', import.meta.url), 'utf8');
async function checkAccessibility(page, name) {
  await page.evaluate(axe);
  const problems = await page.evaluate(async () => {
    const result = await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa', 'best-practice'] });
    return result.violations.map((problem) => `${problem.id}: ${problem.nodes[0].html.slice(0, 140)}`);
  });
  assert.deepEqual(problems, [], `${name} has accessibility problems`);
}

async function checkWidth(page, name) {
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  assert.ok(width <= 360, `${name} is ${width}px wide on a 360px phone`);
}

const a = await newCustomer(phone);
const b = await newCustomer(desktop);

// Make a new event for every run, so the tests always start with an empty venue.
const organizer = await browser.newContext();
await organizer.request.post(`${API}/auth/login`, { data: { email: 'organizer@example.com', password: 'password123' } });
const created = await organizer.request.post(`${API}/organizer/events`, {
  data: {
    name: 'Browser Test Night', venue: 'Dhaka', startsAt: new Date(Date.now() + 30 * 86_400_000).toISOString(), status: 'ON_SALE',
    sections: [
      { name: 'VIP', price: 350_000, rows: ['A', 'B'], seatsPerRow: 10 },
      { name: 'GOLD', price: 225_000, rows: ['C', 'D', 'E', 'F'], seatsPerRow: 12 },
      { name: 'SILVER', price: 127_500, rows: ['G', 'H', 'J', 'K', 'L', 'M'], seatsPerRow: 15 },
    ],
    promotions: [
      { code: 'P1', kind: 'EARLY_BIRD', percentBps: 1200, sectionNames: ['GOLD', 'SILVER'] },
      { code: 'P2', kind: 'GROUP', percentBps: 800, minSeats: 4 },
    ],
  },
});
const { id: eventId } = await created.json();

async function test(name, run) {
  await run();
  console.log(`ok   ${name}`);
}

try {
  await test('the seat map opens on a phone and on a desktop', async () => {
    await Promise.all([a.page.goto(`${SITE}/events/${eventId}`), b.page.goto(`${SITE}/events/${eventId}`)]);
    await seat(b.page, 'A-1').waitFor();
    await openSection(a.page, 'GOLD');
    await checkWidth(a.page, 'Seat map');
  });

  await test('the keyboard alone can choose seats', async () => {
    await seat(b.page, 'C-1').focus();
    await b.page.keyboard.press('ArrowRight');
    await b.page.keyboard.press('ArrowDown');
    await b.page.keyboard.press('Enter');
    assert.match(await seatName(b.page, 'D-2'), /selected$/);
    await b.page.keyboard.press('Enter');
    assert.match(await seatName(b.page, 'D-2'), /available$/);
  });

  await test('a lost seat is named and the other four stay selected', async () => {
    for (const label of ['C-1', 'C-2', 'C-3', 'C-4', 'C-5']) await seat(a.page, label).click();
    for (const label of ['C-5', 'C-6']) await seat(b.page, label).click();
    await b.page.getByRole('button', { name: /^Hold 2 seats/ }).click();
    const start = Date.now();
    await a.page.getByText('C-5 was just taken by someone else.').waitFor();
    console.log(`     phone updated ${Date.now() - start} ms after the click`);
    assert.ok(Date.now() - start < 1000);
    await a.page.getByRole('button', { name: /^Hold 4 seats/ }).waitFor();
    await b.page.waitForURL('**/checkout/**');
  });

  await test('the phone holds four seats, and the countdown survives a refresh', async () => {
    await a.page.getByRole('button', { name: /^Hold 4 seats/ }).click();
    await a.page.waitForURL('**/checkout/**');
    const readTimer = async () => {
      const [minutes, seconds] = (await a.page.getByRole('timer').innerText()).split(':').map(Number);
      return minutes * 60 + seconds;
    };
    const before = await readTimer();
    await a.page.reload();
    const after = await readTimer();
    assert.ok(after <= before && after > before - 10, `the timer went from ${before} to ${after}`);
    await checkWidth(a.page, 'Checkout');
  });

  await test('a failed payment can be tried again, then tickets appear', async () => {
    await a.page.getByRole('button', { name: /^Pay/ }).click();
    await a.page.waitForURL('**/pay/**');
    await checkWidth(a.page, 'Payment');
    await a.page.getByRole('button', { name: 'Fail', exact: true }).click();
    await a.page.getByText('The payment failed').waitFor();
    await a.page.getByRole('button', { name: /^Pay/ }).click();
    await a.page.getByRole('button', { name: 'Succeed and send the webhook twice' }).click();
    await a.page.getByText('You are going!').waitFor();
    await a.page.getByText(/T-[0-9A-F]{12}/).nth(3).waitFor();
  });

  await test('a late payment for free seats still works', async () => {
    await b.page.getByRole('button', { name: /^Pay/ }).click();
    await b.page.getByRole('button', { name: 'Late payment without waiting' }).click();
    await b.page.getByText('You are going!').waitFor();
  });

  await test('one seat can be cancelled', async () => {
    await a.page.goto(`${SITE}/bookings`);
    await a.page.getByRole('button', { name: 'Cancel seats' }).click();
    await a.page.getByRole('checkbox', { name: /C-4/ }).check();
    await checkWidth(a.page, 'My bookings');
    await a.page.getByRole('button', { name: /^Cancel 1 and get/ }).click();
    await a.page.getByText('C-4 cancelled').waitFor();
  });

  await test(`TC-21: the map corrects itself after ${OFFLINE_SECONDS} seconds offline`, async () => {
    await Promise.all([a.page.goto(`${SITE}/events/${eventId}`), b.page.goto(`${SITE}/events/${eventId}`)]);
    await openSection(a.page, 'SILVER');
    await seat(a.page, 'G-1').waitFor();
    await seat(b.page, 'G-1').waitFor();

    const offlineSince = Date.now();
    await a.context.setOffline(true);
    await a.page.getByText('You are offline').waitFor();
    for (const label of ['G-1', 'G-2']) await seat(b.page, label).click();
    await b.page.getByRole('button', { name: /^Hold 2 seats/ }).click();
    await b.page.waitForURL('**/checkout/**');
    assert.match(await seatName(a.page, 'G-1'), /available$/); // the phone knows nothing yet

    await a.page.waitForTimeout(Math.max(0, OFFLINE_SECONDS * 1000 - (Date.now() - offlineSince)));
    await a.context.setOffline(false);
    await a.page.getByRole('button', { name: /^G-1, .*on hold$/ }).waitFor();
    await a.page.getByText('You are offline').waitFor({ state: 'detached' });
  });

  await test('the organizer dashboard fits on a phone', async () => {
    const page = await organizer.newPage();
    page.setDefaultTimeout(10_000);
    await page.setViewportSize(phone);
    await page.goto(`${SITE}/organizer`);
    await page.getByRole('combobox', { name: /^Event/ }).selectOption(String(eventId));
    await page.getByRole('cell', { name: 'C-1, C-2, C-3, C-4' }).waitFor();
    await checkWidth(page, 'Dashboard');
  });

  await test('Back never gets stuck at the sign in or the payment', async () => {
    const guest = await browser.newContext({ viewport: phone });
    const page = await guest.newPage();
    page.setDefaultTimeout(10_000);
    await page.goto(SITE);
    await page.getByRole('link', { name: 'Choose seats' }).click();
    await page.waitForURL('**/login**');
    await page.goBack();
    await page.waitForURL(`${SITE}/`);
    await guest.close();

    await b.page.goto(`${SITE}/bookings`);
    await b.page.getByRole('link', { name: 'Go to checkout' }).click();
    await b.page.getByRole('button', { name: /^Pay/ }).waitFor();
    await checkAccessibility(b.page, 'the checkout');
    await b.page.getByRole('button', { name: /^Pay/ }).click();
    const payUrl = await b.page.waitForURL('**/pay/**').then(() => b.page.url());
    await b.page.getByRole('button', { name: 'Succeed', exact: true }).waitFor();
    await checkAccessibility(b.page, 'the payment');
    await b.page.getByRole('link', { name: 'Checkout' }).click();
    await b.page.getByRole('button', { name: 'Continue payment' }).click();
    await b.page.getByRole('button', { name: 'Succeed', exact: true }).click();
    await b.page.getByText('You are going!').waitFor();
    await checkAccessibility(b.page, 'the tickets');
    await b.page.goto(payUrl); // what the Back button would open
    await b.page.getByText('You are going!').waitFor();
    await b.page.getByRole('link', { name: 'My bookings' }).last().click();
    await b.page.getByRole('link', { name: 'All events' }).click();
    await b.page.waitForURL(`${SITE}/`);
  });

  await test('no page has accessibility problems', async () => {
    const guest = await browser.newContext({ viewport: phone });
    const visits = [
      [await guest.newPage(), ['/', '/login', '/nothing-here']],
      [await a.context.newPage(), [`/events/${eventId}`, '/bookings']],
      [await organizer.newPage(), ['/organizer', '/organizer/new']],
    ];
    const problems = [];
    for (const [page, paths] of visits) {
      await page.setViewportSize(phone);
      for (const path of paths) {
        await page.goto(SITE + path, { waitUntil: 'networkidle' }).catch(() => undefined);
        await page.getByRole('heading', { level: 1 }).waitFor();
        await checkWidth(page, path);
        await checkAccessibility(page, path).catch((error) => problems.push(`${path} ${error.actual ?? error}`));
      }
      await page.close();
    }
    await guest.close();
    assert.deepEqual(problems, []);
  });

  await test('screenshots', async () => {
    await openSection(a.page, 'GOLD');
    await a.page.getByLabel('Together').locator('visible=true').selectOption('3');
    await a.page.getByRole('button', { name: 'Find best seats' }).locator('visible=true').click();
    await a.page.getByRole('button', { name: /^Hold 3 seats, / }).waitFor();
    await a.page.screenshot({ path: `${screenshots}seat-map-mobile.png` });

    await b.page.goto(`${SITE}/events/${eventId}`);
    for (const label of ['D-5', 'D-6', 'D-7', 'D-8']) await seat(b.page, label).click();
    await b.page.getByRole('button', { name: /^Hold 4 seats, / }).waitFor();
    await b.page.screenshot({ path: `${screenshots}seat-map-desktop.png`, fullPage: true });
  });
  console.log('All browser tests passed');
} finally {
  await organizer.request.put(`${API}/organizer/events/${eventId}`, {
    data: { name: 'Browser Test Night', venue: 'Dhaka', startsAt: '2027-03-01T19:00:00+06:00', status: 'CLOSED' },
  });
  await browser.close();
}
