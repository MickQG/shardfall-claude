import { expect, test, type Locator } from '@playwright/test';

test('MENU-1: the menu has a rail of the MENU-14 entries, faction cards naming heroes, map cards with thumbnails, and Enter starts', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#menu h1 svg[role="img"]')).toHaveAttribute('aria-label', 'Shardfall');
  await expect(page.locator('#menu .rail .nav')).toHaveText([/Single player/, /Multiplayer/, /Units/, /How to play/, /Settings/]);
  await expect(page.locator('#menu [data-faction="human"]')).toContainText('Paladin');
  await expect(page.locator('#menu [data-faction="alien"]')).toContainText('Dreadstrider');
  await expect(page.locator('#menu [data-map] canvas')).toHaveCount(4);
  await expect(page.locator('#menu [data-diff]')).toHaveCount(3);
  // Up and Down move through the rail.
  await page.locator('#menu [data-mode="single"]').focus();
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('#menu [data-panel="multi"]')).toBeVisible();
  await page.keyboard.press('ArrowUp');
  await expect(page.locator('#menu [data-panel="single"]')).toBeVisible();
  // Down past Units reaches How to play, then Settings.
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('#menu [data-panel="howto"]')).toBeVisible();
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('#menu [data-panel="settings"]')).toBeVisible();
  await page.locator('#menu [data-mode="single"]').click();
  // Enter starts the chosen game.
  await page.locator('#menu [data-faction="alien"]').click();
  await page.locator('#menu [data-map="riverbed"]').click();
  await page.keyboard.press('Enter');
  await page.waitForURL(/faction=alien.*map=riverbed/);
  await page.waitForSelector('body[data-ready="true"]', { timeout: 60_000 });
});

test('MENU-2 NET-1: where the website has no game server, Multiplayer says online play is unavailable and offers no controls', async ({ page }) => {
  await page.goto('/');
  const mp = page.locator('#menu [data-mode="multi"]');
  await expect(mp.locator('.badge')).toHaveText('Unavailable');
  await mp.click();
  const panel = page.locator('#menu [data-panel="multi"]');
  await expect(panel).toBeVisible();
  await expect(panel.locator('.mp-off')).toContainText('not available');
  await expect(panel.locator('#mp-host')).toBeHidden();
  await expect(panel.locator('#mp-join')).toBeHidden();
  await expect(page.locator('#menu [data-panel="single"]')).toBeHidden();
});

test('MENU-3: settings (quality, sound and music) are saved at once and the next game uses them; Units opens the unit sheet', async ({ page }) => {
  await page.goto('/');
  await page.locator('#menu [data-mode="settings"]').click();
  await page.locator('#menu [data-quality="low"]').click();
  await page.locator('#menu #set-mute').check();
  await page.reload();
  await page.locator('#menu [data-mode="settings"]').click();
  await expect(page.locator('#menu [data-quality="low"]')).toHaveClass(/sel/);
  await expect(page.locator('#menu #set-mute')).toBeChecked();
  await page.locator('#menu [data-mode="single"]').click();
  await page.locator('#menu #go').click();
  await page.waitForSelector('body[data-ready="true"]', { timeout: 60_000 });
  // The game started on Low: F2 flips it to High.
  await page.keyboard.press('F2');
  await expect(page.getByText('Graphics quality: high')).toBeVisible();
  await page.goto('/');
  await page.locator('#info-btn').click();
  await expect(page.locator('#unit-info')).toHaveClass(/open/);
});

test('MENU-4: a View units button sits at the right-hand end of the opponent row and opens the sheet for the picked faction', async ({ page }) => {
  // Layout only: without the panel's slide-in (MENU-13), the boxes below are measured at rest.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const btn = page.locator('#menu [data-panel="single"] #units-btn');
  await expect(btn).toBeVisible();
  await expect(btn).toContainText('View units');
  const seg = await page.locator('#menu [data-panel="single"] .seg[aria-label="Personality"]').boundingBox();
  const b = await btn.boundingBox();
  const row = await page.locator('#menu [data-panel="single"] .row').boundingBox();
  if (!seg || !b || !row) throw new Error('missing layout');
  // Same row: the button's vertical centre lies within the selector; right end: it ends where the row ends.
  expect(Math.abs(b.y + b.height / 2 - (seg.y + seg.height / 2))).toBeLessThan(4);
  expect(b.x).toBeGreaterThan(seg.x + seg.width);
  expect(Math.abs(b.x + b.width - (row.x + row.width))).toBeLessThan(2);
  await page.locator('#menu [data-faction="alien"]').click();
  await btn.click();
  await expect(page.locator('#unit-info')).toHaveClass(/open/);
  await expect(page.locator('#unit-info [data-tab="alien"]')).toHaveClass(/sel/);
});

test('MENU-5: a Personality control beside the opponent difficulty, Random by default, remembered, and passed to the game', async ({ page }) => {
  await page.goto('/');
  const pers = page.locator('#menu [data-panel="single"] .row .seg[aria-label="Personality"] [data-pers]');
  await expect(pers).toHaveText(['Random', 'Raider', 'Balanced', 'Doomsday']);
  await expect(page.locator('#menu [data-pers="random"]')).toHaveClass(/sel/);
  await page.locator('#menu [data-pers="doomsday"]').click();
  await page.reload();
  await expect(page.locator('#menu [data-pers="doomsday"]')).toHaveClass(/sel/);
  await page.locator('#menu #go').click();
  await page.waitForURL(/personality=doomsday/);
});

test('MENU-6: a Generated map card with a thumbnail, reroll and an editable seed, remembered and passed to the game', async ({ page }) => {
  await page.goto('/');
  const card = page.locator('#menu [data-map="generated"]');
  await expect(card).toContainText('Generated');
  await expect(card.locator('canvas')).toHaveCount(1);
  const seed = card.locator('#map-seed');
  const before = await card.locator('canvas').evaluate((c: HTMLCanvasElement) => c.toDataURL());
  // Typing a seed selects the card and redraws its thumbnail.
  await seed.fill('4242');
  await seed.press('Tab');
  await expect(card).toHaveClass(/sel/);
  await expect(seed).toHaveValue(/^\d+$/);
  const typed = await seed.inputValue();
  expect(await card.locator('canvas').evaluate((c: HTMLCanvasElement) => c.toDataURL())).not.toBe(before);
  // Reroll draws another seed.
  await card.locator('#reroll').click();
  await expect(seed).not.toHaveValue(typed);
  const rolled = await seed.inputValue();
  // Remembered on the device.
  await page.reload();
  await expect(page.locator('#menu [data-map="generated"]')).toHaveClass(/sel/);
  await expect(page.locator('#map-seed')).toHaveValue(rolled);
  await page.locator('#menu #go').click();
  await page.waitForURL(new RegExp(`map=generated&mapseed=${rolled}`));
  await page.waitForSelector('body[data-ready="true"]', { timeout: 60_000 });
});

const HERO_LINES = {
  human: 'Hero: Paladin, a giant assault walker with cannons and missiles.',
  alien: 'Hero: Dreadstrider, a towering six-legged walker with an acid cannon.',
  crystal: 'Hero: Heartstone, a crystal colossus that fires blasts in threes.',
};

/** Whether a hero line stays inside its card: no horizontal overflow, and its last fragment ends within the card. */
async function heroFit(hero: Locator): Promise<{ overflow: boolean; right: boolean }> {
  return hero.evaluate((el) => {
    const r = document.createRange();
    r.selectNodeContents(el);
    return { overflow: el.scrollWidth > el.clientWidth + 1, right: r.getBoundingClientRect().right <= el.closest('.card')!.getBoundingClientRect().right };
  });
}

test('MENU-7 SHB-17: the three faction cards show their hero lines, wrapping within the card and never clipped, on desktop and phone', async ({ page }) => {
  for (const size of [{ width: 1280, height: 800 }, { width: 1920, height: 1080 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(size);
    await page.goto('/');
    await expect(page.locator('#menu .card .hero').first()).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    for (const [id, line] of Object.entries(HERO_LINES)) {
      const hero = page.locator(`#menu [data-faction="${id}"] .hero`);
      await expect(hero).toHaveText(line);
      expect(await heroFit(hero), `${id} at ${size.width}px`).toEqual({ overflow: false, right: true });
    }
  }
});

test('MENU-7: with a wide fallback face (Arial) the hero lines still stay inside their cards at 1280 px', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/');
  await expect(page.locator('#menu .card .hero').first()).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await page.addStyleTag({ content: '#menu .card .hero { font-family: Arial, Verdana, sans-serif !important; font-stretch: 100% !important; }' });
  for (const id of Object.keys(HERO_LINES)) {
    const hero = page.locator(`#menu [data-faction="${id}"] .hero`);
    expect(await heroFit(hero), id).toEqual({ overflow: false, right: true });
  }
});

test('SHB-17 MENU-1: the menu offers the Shardborn, an opponent faction pick, and starts a Shardborn match against Vrax', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#menu .faction:not(.enemy) .card')).toHaveCount(3);
  await expect(page.locator('#menu [data-faction="crystal"]')).toContainText('Shardborn');
  await expect(page.locator('#menu [data-enemy]')).toHaveCount(3);
  // The opponent defaults to a faction other than the player's.
  await expect(page.locator('#menu [data-enemy="alien"]')).toHaveClass(/sel/);
  await page.locator('#menu [data-faction="crystal"]').click();
  await expect(page.locator('#menu')).toHaveAttribute('data-faction', 'crystal');
  await expect(page.locator('#menu [data-enemy="human"]')).toHaveClass(/sel/);
  await page.locator('#menu [data-enemy="alien"]').click();
  await expect(page.locator('#menu [data-enemy="alien"]')).toHaveClass(/sel/);
  // The picked card is unmistakable (MENU-1): a SELECTED badge and full opacity, the others dimmed, in both rows.
  const look = (sel: string): Promise<{ badge: string; opacity: string; shadow: string }> =>
    page.locator(sel).evaluate((el) => ({ badge: getComputedStyle(el.querySelector('.pick')!).visibility, opacity: getComputedStyle(el).opacity, shadow: getComputedStyle(el).boxShadow }));
  for (const [on, off] of [['[data-faction="crystal"]', '[data-faction="human"]'], ['[data-enemy="alien"]', '[data-enemy="crystal"]']] as const) {
    const a = await look(`#menu .card${on}`);
    const b = await look(`#menu .card${off}`);
    expect(a.badge).toBe('visible');
    expect(b.badge).toBe('hidden');
    expect(a.opacity).toBe('1');
    expect(parseFloat(b.opacity)).toBeLessThan(0.8);
    expect(a.shadow).toContain('3px');
  }
  await page.keyboard.press('Enter');
  await page.waitForURL(/faction=crystal&enemy=alien/);
  await page.waitForSelector('body[data-ready="true"]', { timeout: 60_000 });
});

test('MENU-16: on laptop and widescreen windows every menu panel fits without scrolling and START is in view', async ({ page }) => {
  // Layout only: without the panel's slide-in (MENU-13), each panel is measured at rest.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const size of [{ width: 1280, height: 600 }, { width: 1366, height: 650 }, { width: 1536, height: 730 }, { width: 1920, height: 950 }, { width: 2560, height: 950 }, { width: 3440, height: 1300 }]) {
    await page.setViewportSize(size);
    await page.goto('/');
    await expect(page.locator('#menu .card').first()).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    for (const mode of ['single', 'multi', 'howto', 'settings']) {
      await page.locator(`#menu .rail [data-mode="${mode}"]`).click();
      await expect(page.locator(`#menu [data-panel="${mode}"]`)).toBeVisible();
      const fit = await page.evaluate(() => {
        const over = (s: string): number => {
          const el = document.querySelector<HTMLElement>(s)!;
          return el.scrollHeight - el.clientHeight;
        };
        return { main: over('#menu .main'), rail: over('#menu .rail') };
      });
      const where = `${mode} at ${size.width}x${size.height}`;
      expect(fit.main, where).toBeLessThanOrEqual(1);
      expect(fit.rail, where).toBeLessThanOrEqual(1);
      if (mode === 'single') {
        const go = await page.locator('#menu #go').boundingBox();
        expect(go, where).not.toBeNull();
        expect(go!.y, where).toBeGreaterThanOrEqual(0);
        expect(go!.y + go!.height, where).toBeLessThanOrEqual(size.height);
        expect(go!.x + go!.width, where).toBeLessThanOrEqual(size.width);
      }
    }
  }
});
