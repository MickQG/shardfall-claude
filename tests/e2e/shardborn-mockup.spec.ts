import { expect, test, type Page } from '@playwright/test';
import { SHARDBORN_BUILDINGS, SHARDBORN_UNITS } from '../../src/data/shardborn';

/** Script and style files the page has loaded whose names mark them as the mockup's or the Shardborn models'. */
const mockupChunks = (page: Page): Promise<string[]> =>
  page.evaluate(() => performance.getEntriesByType('resource').map((e) => e.name).filter((n) => /shardborn/i.test(n)));

/** Pixels of the detail view's canvas that are not transparent. */
const painted = (page: Page): Promise<number> =>
  page.locator('#mockup-detail .stage canvas').evaluate((c: HTMLCanvasElement) => {
    const d = c.getContext('2d')?.getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    if (d) for (let i = 3; i < d.length; i += 4) if (d[i]! > 0) n++;
    return n;
  });

test('SHB-5: the mockup shows every Shardborn model labelled, a scale row, a moving detail view and the Focus demo; the game never loads it', async ({ page }) => {
  // The main menu does not load the mockup's code.
  await page.goto('/');
  await expect(page.locator('#menu h1 svg[role="img"]')).toHaveAttribute('aria-label', 'Shardfall');
  expect(await mockupChunks(page)).toEqual([]);

  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?mockup=shardborn');
  await expect(page.locator('#menu')).toHaveCount(0);
  const all = { ...SHARDBORN_UNITS, ...SHARDBORN_BUILDINGS };
  await expect(page.locator('#mockup .card:not(.demo)')).toHaveCount(Object.keys(all).length);
  for (const [kind, d] of Object.entries(all)) await expect(page.locator(`#mockup .card[data-kind="${kind}"]`)).toContainText(d.name);
  await expect(page.locator('#mockup [data-scale]')).toHaveCount(Object.keys(SHARDBORN_UNITS).length);
  await expect(page.locator('#mockup [data-scale="shb_geode"] .labels')).toContainText('Bulwark Tank');
  await expect(page.locator('#mockup [data-scale="shb_geode"] .labels')).toContainText('Brute');
  // Every card and scale row gets its picture.
  await expect(page.locator('body')).toHaveAttribute('data-mockup', 'ready', { timeout: 120_000 });
  await expect(page.locator('#mockup .card .pic img')).toHaveCount(Object.keys(all).length);
  await expect(page.locator('#mockup [data-scale] img')).toHaveCount(Object.keys(SHARDBORN_UNITS).length);
  expect(await page.locator('#mockup .card .pic img').first().getAttribute('src')).toMatch(/^data:image\/png/);

  // A card opens the model's detail view, moving on its plinth.
  await page.locator('#mockup .card[data-kind="shb_monolith"]').click();
  await expect(page.locator('#mockup-detail')).toBeVisible();
  await expect(page.locator('#mockup-detail h3')).toHaveText('Monolith');
  await expect.poll(() => painted(page), { timeout: 15_000 }).toBeGreaterThan(2000);
  const a = await page.locator('#mockup-detail .stage canvas').evaluate((c: HTMLCanvasElement) => c.toDataURL());
  await page.waitForTimeout(600);
  const b = await page.locator('#mockup-detail .stage canvas').evaluate((c: HTMLCanvasElement) => c.toDataURL());
  expect(a).not.toBe(b);
  await page.keyboard.press('Escape');
  await expect(page.locator('#mockup-detail')).toBeHidden();

  // A link straight to one model opens its detail view.
  await page.goto('/?mockup=shardborn&kind=shb_root');
  await expect(page.locator('#mockup-detail h3')).toHaveText('Root Spire');
  await expect(page.locator('body')).toHaveAttribute('data-detail', 'shb_root', { timeout: 30_000 });

  // The Focus demo (spec 035): three Lens Arrays, the lead's joined beam thicker than a feeder's, drawn and moving.
  await page.goto('/?mockup=shardborn&kind=focus');
  await expect(page.locator('#mockup .card[data-kind="focus"]')).toContainText('Focus');
  await expect(page.locator('#mockup-detail h3')).toHaveText('Focus');
  await expect(page.locator('body')).toHaveAttribute('data-detail', 'focus', { timeout: 30_000 });
  const stage = page.locator('#mockup-detail .stage');
  await expect(stage).toHaveAttribute('data-lenses', '3');
  expect(Number(await stage.getAttribute('data-lead-width'))).toBeGreaterThan(Number(await stage.getAttribute('data-feeder-width')));
  await expect.poll(() => painted(page), { timeout: 15_000 }).toBeGreaterThan(2000);
  expect(errors).toEqual([]);
});
