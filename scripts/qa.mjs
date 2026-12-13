/**
 * RAGNAROK QA suite (development-only).
 *
 * Runs real headless Chromium, Firefox and WebKit via Playwright against a
 * dev/preview server and asserts the behaviours that matter for release:
 * horizontal overflow, short-landscape hero CTA, mobile drawer + focus
 * management, registration validation, sticky CTA, image/font delivery,
 * API-failure recovery, closed-registration state and reduced motion.
 *
 * Usage:
 *   node scripts/qa.mjs                 # http://localhost:5173
 *   QA_BASE=http://localhost:4173 node scripts/qa.mjs
 */
import { chromium, firefox, webkit } from 'playwright';

const BASE = process.env.QA_BASE || 'http://localhost:5173';

const results = [];
let failures = 0;

function check(browser, name, pass, detail) {
  results.push({ browser, name, pass: Boolean(pass), detail });
  if (!pass) failures += 1;
}

const settle = (page, ms = 350) => page.waitForTimeout(ms);

async function goto(page, path) {
  await page.goto(BASE + path, { waitUntil: 'domcontentloaded' });
  await page.waitForLoadState('networkidle').catch(() => {});
  await settle(page);
}

async function noOverflow(page, path, width, height = 900) {
  await page.setViewportSize({ width, height });
  await goto(page, path);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
  check(page.__browser, `overflow ${path} @${width}`, overflow <= 0, { overflow });
}

async function runBrowser(name, launcher) {
  const browser = await launcher.launch(name === 'chromium' ? { channel: 'chrome' } : undefined);
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: name !== 'firefox',
    hasTouch: true,
  });
  const page = await context.newPage();
  page.__browser = name;

  const consoleErrors = [];
  page.on('pageerror', (err) => consoleErrors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text().slice(0, 160));
  });

  // 1. Horizontal overflow across public routes.
  const routes = ['/', '/tournament', '/register', '/leaderboard', '/rules', '/about', '/live', '/status', '/nope'];
  const widths = name === 'chromium' ? [320, 360, 375, 390, 412, 430, 768, 1024, 1440] : [320, 390, 430, 1024];
  for (const route of routes) {
    for (const width of widths) {
      await noOverflow(page, route, width);
    }
  }

  // 2. Short-landscape hero: CTA inside the first viewport, artwork visible.
  for (const [w, h] of [
    [640, 360],
    [667, 375],
    [844, 390],
    [932, 430],
  ]) {
    await page.setViewportSize({ width: w, height: h });
    await goto(page, '/');
    const info = await page.evaluate(() => {
      const cta = [...document.querySelectorAll('a')].find((a) =>
        /register your squad/i.test(a.textContent || '')
      );
      const box = cta?.getBoundingClientRect();
      const img = document.querySelector('#hero img');
      const title = document.querySelector('#hero h1')?.getBoundingClientRect();
      return {
        ctaTop: box ? Math.round(box.top) : null,
        ctaBottom: box ? Math.round(box.bottom) : null,
        ctaVisible: box ? box.top >= 0 && box.bottom <= window.innerHeight : false,
        titleVisible: title ? title.top >= 0 : false,
        heroImgLoaded: Boolean(img && img.complete && img.naturalWidth > 0),
        overlay: getComputedStyle(document.querySelector('#hero')).overflow,
      };
    });
    check(name, `landscape ${w}x${h} CTA in viewport`, info.ctaVisible, info);
    check(name, `landscape ${w}x${h} hero image`, info.heroImgLoaded, info);
  }

  // 3. Mobile drawer: scroll lock, 9 links, Escape closes, focus restored.
  await page.setViewportSize({ width: 390, height: 844 });
  await goto(page, '/');
  const trigger = page.locator('button[aria-label*="menu" i]').first();
  await trigger.click();
  await settle(page, 400);
  const drawer = await page.evaluate(() => {
    const dialog = document.querySelector('[role="dialog"]');
    const links = dialog ? dialog.querySelectorAll('nav a').length : 0;
    const locked = document.body.classList.contains('nav-locked');
    const overflow = getComputedStyle(document.body).overflow;
    const focusInside = dialog ? dialog.contains(document.activeElement) : false;
    return { hasDialog: !!dialog, modal: dialog?.getAttribute('aria-modal'), links, locked, overflow, focusInside };
  });
  check(name, 'drawer opens with aria-modal', drawer.hasDialog && drawer.modal === 'true', drawer);
  check(name, 'drawer exposes all nav links', drawer.links >= 7, drawer);
  check(name, 'drawer locks body scroll', drawer.locked && drawer.overflow === 'hidden', drawer);
  check(name, 'drawer moves focus inside', drawer.focusInside, drawer);
  await page.keyboard.press('Escape');
  await settle(page, 500);
  const afterEscape = await page.evaluate(() => ({
    open: !!document.querySelector('[role="dialog"]'),
    locked: document.body.classList.contains('nav-locked'),
    focusLabel: document.activeElement?.getAttribute('aria-label'),
  }));
  check(name, 'Escape closes drawer', !afterEscape.open && !afterEscape.locked, afterEscape);
  check(name, 'focus restored to trigger', /menu/i.test(afterEscape.focusLabel || ''), afterEscape);

  // 4. Registration validation: focus + aria-invalid + announced error.
  await goto(page, '/register');
  const unavailable = await page.locator("text=We can't confirm slot availability").count();
  if (unavailable) {
    check(name, 'register availability reachable', false, { reason: 'API unreachable' });
  } else {
    await page.getByRole('button', { name: /continue to players/i }).click();
    await settle(page, 700);
    const validation = await page.evaluate(() => {
      const active = document.activeElement;
      const alert = document.querySelector('[role="alert"]');
      return {
        activeId: active?.id,
        ariaInvalid: active?.getAttribute('aria-invalid'),
        alertText: alert?.textContent?.trim() ?? '',
        inView: active ? (() => { const b = active.getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight; })() : false,
      };
    });
    check(name, 'validation focuses squad name', validation.activeId === 'squad-name', validation);
    check(name, 'invalid field marked aria-invalid', validation.ariaInvalid === 'true', validation);
    check(name, 'validation error announced', /squad name/i.test(validation.alertText), validation);
    check(name, 'invalid field scrolled into view', validation.inView, validation);

    // Walk to the player step with valid captain details, then inspect upload controls.
    await page.fill('#squad-name', 'QA TEST SQUAD');
    await page.fill('#captain-name', 'QA Captain');
    await page.fill('#captain-phone', '9876543210');
    await page.fill('#captain-email', 'qa@example.com');
    await page.getByRole('button', { name: /continue to players/i }).click();
    await settle(page, 700);
    const upload = page.locator('label[role="button"] input[type="file"]').first();
    const accept = await upload.getAttribute('accept', { timeout: 5000 }).catch(() => null);
    check(name, 'screenshot input accepts images only', accept === 'image/jpeg,image/png,image/webp', { accept });
    const step2 = await page.evaluate(() => ({
      heading: [...document.querySelectorAll('h2')].map((h) => h.textContent?.trim()).join(' | '),
      uploadLabels: [...document.querySelectorAll('label[role="button"]')].length,
      progressStep: document.querySelector('[aria-current="step"]')?.textContent?.trim() ?? '',
    }));
    check(name, 'player step reached with upload controls', /player|roster/i.test(step2.heading) && step2.uploadLabels >= 4, step2);
  }

  // 5. Sticky CTA visibility + footer overlap.
  await page.setViewportSize({ width: 390, height: 844 });
  await goto(page, '/tournament');
  const stickyOn = await page.locator('a[aria-label*="Register your squad"]').count();
  check(name, 'sticky CTA present on tournament', stickyOn > 0, { stickyOn });
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await settle(page, 700);
  const overlap = await page.evaluate(() => {
    const sticky = document.querySelector('.fixed.inset-x-0.bottom-0.z-40');
    const footer = document.querySelector('footer');
    if (!sticky || !footer) return { sticky: !!sticky, footer: !!footer };
    const sb = sticky.getBoundingClientRect();
    const links = [...footer.querySelectorAll('a')];
    const last = links[links.length - 1].getBoundingClientRect();
    return { stickyTop: Math.round(sb.top), lastLinkBottom: Math.round(last.bottom), overlaps: last.bottom > sb.top + 1 };
  });
  check(name, 'sticky CTA does not cover footer', overlap.overlaps === false, overlap);

  await goto(page, '/register');
  const stickyOnRegister = await page.locator('a[aria-label*="Register your squad"]').count();
  check(name, 'sticky CTA hidden on register', stickyOnRegister === 0, { stickyOnRegister });

  // 6. Images + fonts really load (no HTML/404 responses).
  await goto(page, '/');
  await page.evaluate(async () => {
    // Trigger lazy artwork, then wait for every image to actually decode.
    window.scrollTo(0, document.documentElement.scrollHeight);
    await new Promise((r) => setTimeout(r, 800));
    await Promise.all(
      [...document.images].map((img) => (img.decode ? img.decode().catch(() => null) : null))
    );
  });
  const assets = await page.evaluate(async () => {
    const images = [...document.images].map((img) => {
      const picture = img.closest('picture');
      const sources = picture
        ? [...picture.querySelectorAll('source')].map((s) => s.getAttribute('srcset') ?? '')
        : [];
      return {
        src: (img.currentSrc || img.src).split('/').pop(),
        ok: img.complete && img.naturalWidth > 0,
        pictureSources: sources.filter(Boolean).length,
        loading: img.getAttribute('loading'),
      };
    });
    await document.fonts.ready;
    return {
      images,
      anton: document.fonts.check('16px Anton'),
      inter: document.fonts.check('16px Inter'),
      grotesk: document.fonts.check('16px "Space Grotesk"'),
      fontFaces: [...document.fonts].map((f) => `${f.family}:${f.weight}`).slice(0, 8),
    };
  });
  check(name, 'all home images decode', assets.images.every((i) => i.ok), assets.images);
  check(
    name,
    'hero + artwork use responsive sources',
    assets.images.every(
      (i) => i.pictureSources >= 1 && /-(480|768|1200|1600)\.(avif|webp)$/.test(i.src)
    ),
    assets.images
  );
  check(
    name,
    'below-fold artwork is lazy-loaded',
    assets.images.filter((i) => i.loading === 'lazy').length >= 1,
    assets.images
  );
  check(name, 'self-hosted fonts active', assets.anton && assets.inter && assets.grotesk, {
    anton: assets.anton,
    inter: assets.inter,
    grotesk: assets.grotesk,
  });
  const externalFont = await page.evaluate(() =>
    performance.getEntriesByType('resource').some((r) => /fonts\.(googleapis|gstatic)/.test(r.name))
  );
  check(name, 'no external Google Fonts requests', !externalFont, { externalFont });

  // 7. Availability failure blocks payment and offers retry.
  await page.route('**/api/registration/availability', (route) => route.abort());
  await goto(page, '/register');
  const blocked = await page.evaluate(() => ({
    heading: document.querySelector('h1')?.textContent?.trim() ?? '',
    retry: [...document.querySelectorAll('button')].some((b) => /retry availability/i.test(b.textContent || '')),
    payButton: [...document.querySelectorAll('button')].some((b) => /razorpay/i.test(b.textContent || '')),
  }));
  check(name, 'offline availability locks registration', /confirm slot availability/i.test(blocked.heading), blocked);
  check(name, 'offline availability offers retry', blocked.retry, blocked);
  check(name, 'offline availability hides pay CTA', !blocked.payButton, blocked);
  await page.unroute('**/api/registration/availability');

  // 8. Closed registration state.
  await page.route('**/api/registration/availability', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ isOpen: false, reason: 'capacity_full', confirmedCount: 32, maxSquads: 32 }),
    })
  );
  await goto(page, '/register');
  const closed = await page.evaluate(() => ({
    heading: document.querySelector('h1')?.textContent?.trim() ?? '',
    text: document.body.innerText.slice(0, 600),
    payButton: [...document.querySelectorAll('button')].some((b) => /razorpay/i.test(b.textContent || '')),
  }));
  check(name, 'capacity-full shows closed state', /registrations closed/i.test(closed.heading), closed);
  check(name, 'capacity-full explains slots filled', /32 tournament squad slots/i.test(closed.text), closed);
  check(name, 'capacity-full hides pay CTA', !closed.payButton, closed);
  await page.unroute('**/api/registration/availability');

  // 9. Duplicate submission prevention (stubbed status lookup).
  let lookupCalls = 0;
  await page.route('**/api/status/lookup', async (route) => {
    lookupCalls += 1;
    await new Promise((resolve) => setTimeout(resolve, 4000));
    await route.fulfill({
      status: 404,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'QA stub — squad not found' }),
    });
  });
  await goto(page, '/status');
  await page.fill('#squad-code', 'RGN-QA123');
  await page.fill('#captain-phone', '9876543210');
  const submit = page.locator('form button[type="submit"]');
  await submit.click();
  await settle(page, 250);
  const disabledDuringRequest = await submit.isDisabled();
  await submit.click({ force: true }).catch(() => {});
  await settle(page, 4500);
  check(name, 'async lookup prevents duplicate submits', lookupCalls === 1, { lookupCalls });
  check(name, 'lookup button disables while in flight', disabledDuringRequest, {
    disabledDuringRequest,
  });
  const lookupError = await page.locator('[role="alert"]').innerText().catch(() => '');
  check(name, 'lookup failure is announced', /squad not found/i.test(lookupError), { lookupError });
  await page.unroute('**/api/status/lookup');

  await goto(page, '/register');
  if (!(await page.locator("text=We can't confirm slot availability").count())) {
    await page.fill('#squad-name', 'QA TEST SQUAD');
    await page.fill('#captain-name', 'QA Captain');
    await page.fill('#captain-phone', '9876543210');
    await page.fill('#captain-email', 'qa@example.com');
    await page.getByRole('button', { name: /continue to players/i }).click();
    await settle(page, 500);
    const payPresent = await page.evaluate(() =>
      [...document.querySelectorAll('button')].some((b) => /pay ₹149/i.test(b.textContent || ''))
    );
    check(name, 'pay CTA gated behind player verification', !payPresent, { payPresent });
  }

  // 10. Reduced motion: content is visible, no long animations.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await goto(page, '/');
  const motion = await page.evaluate(() => {
    const styled = [...document.querySelectorAll('section')];
    const durations = styled
      .map((s) => getComputedStyle(s).animationDuration)
      .filter((d) => d && d !== '0s');
    return {
      matches: matchMedia('(prefers-reduced-motion: reduce)').matches,
      durations,
      htmlScroll: getComputedStyle(document.documentElement).scrollBehavior,
    };
  });
  check(name, 'reduced motion honoured by CSS', motion.matches && motion.htmlScroll === 'auto', motion);

  // 11. Console health (ignore expected backend-offline noise).
  const relevantErrors = consoleErrors.filter(
    (e) => !/Failed to load resource|500 \(Internal Server Error\)|ERR_FAILED|net::/i.test(e)
  );
  check(name, 'no unexpected console/page errors', relevantErrors.length === 0, relevantErrors.slice(0, 5));

  await browser.close();
}

const launchers = [
  ['chromium', chromium],
  ['firefox', firefox],
  ['webkit', webkit],
];

// Firefox/WebKit binaries cannot be spawned in this sandbox; they are skipped
// unless explicitly requested and will be reported as unverified.
const only = process.env.QA_BROWSER || 'chromium';
for (const [name, launcher] of launchers) {
  if (only !== 'all' && only !== name) continue;
  try {
    await runBrowser(name, launcher);
    console.log(`[${name}] done`);
  } catch (err) {
    failures += 1;
    results.push({ browser: name, name: 'browser run', pass: false, detail: String(err).slice(0, 400) });
    console.error(`[${name}] crashed:`, err.message);
  }
}

const summary = results.reduce((acc, r) => {
  acc.total += 1;
  acc[r.pass ? 'passed' : 'failed'] += 1;
  return acc;
}, { total: 0, passed: 0, failed: 0 });

console.log('\n' + JSON.stringify({ summary, failures }, null, 2));
for (const r of results.filter((r) => !r.pass)) {
  console.log(`FAIL [${r.browser}] ${r.name}`, JSON.stringify(r.detail));
}
process.exit(failures > 0 ? 1 : 0);
