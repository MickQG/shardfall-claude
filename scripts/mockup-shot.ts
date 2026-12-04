/**
 * Screenshots of the Shardborn model mockup (SHB-5, `?mockup=shardborn`) for whoever is building the models: it opens the
 * page in a muted headless Chromium (software GL, as the e2e tests do) and saves PNGs.
 *
 *   npx tsx scripts/mockup-shot.ts --out <dir> [target ...]
 *
 * Targets (default: lineup):
 *   lineup        the whole page once every picture is drawn: unit and building cards and the scale rows (lineup.png)
 *   scale         just the scale rows, each Shardborn unit between its Aegis and Vrax counterparts (scale.png)
 *   <kind>        one model's detail view (e.g. shb_geode, shb_root), taken at several moments of its preview cycle:
 *                 moving, stopping and working (firing, regrowing or unloading): <kind>-1.png, <kind>-2.png, ...
 *
 * Options:
 *   --out <dir>       folder for the PNGs (created if missing; default tmp/mockup)
 *   --times a,b,...   ms after the detail view opens at which to take each detail shot (default 1500,3900,5200)
 *   --url <base>      use a running server (e.g. http://localhost:5173) instead of starting a Vite dev server
 *
 * It starts `vite` on port 5197 itself unless --url is given, and stops it when done. A page error is printed and makes
 * the script exit with code 1.
 */
import { chromium } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

const PORT = 5197;

function option(name: string, args: string[]): string | undefined {
  const i = args.indexOf(name);
  if (i < 0) return undefined;
  const v = args[i + 1];
  args.splice(i, 2);
  return v;
}

async function serverUp(url: string): Promise<boolean> {
  try {
    return (await fetch(url)).ok;
  } catch {
    return false;
  }
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const out = resolve(option('--out', args) ?? 'tmp/mockup');
  const times = (option('--times', args) ?? '1500,3900,5200').split(',').map(Number);
  let base = option('--url', args);
  const targets = args.length ? args : ['lineup'];
  mkdirSync(out, { recursive: true });

  let server: ChildProcess | null = null;
  if (!base) {
    base = `http://localhost:${PORT}`;
    server = spawn('npx', ['vite', '--port', String(PORT), '--strictPort'], { stdio: 'ignore', shell: true });
    let up = false;
    for (let i = 0; i < 120 && !(up = await serverUp(base)); i++) await new Promise((r) => setTimeout(r, 500));
    if (!up) throw new Error(`no dev server at ${base}`);
  }
  // The same flags as playwright.config.ts: software GL, and never any sound on the machine running it.
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--mute-audio'] });
  let failed = false;
  try {
    for (const target of targets) {
      const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
      page.on('pageerror', (e) => {
        failed = true;
        console.log(`PAGE ERROR (${target}): ${e.message}`);
      });
      if (target === 'lineup' || target === 'scale') {
        await page.goto(`${base}/?mockup=shardborn`);
        await page.waitForSelector('body[data-mockup="ready"]', { timeout: 300_000 });
        const file = join(out, `${target}.png`);
        if (target === 'lineup') await page.screenshot({ path: file, fullPage: true });
        else await page.locator('#mockup .scale').screenshot({ path: file });
        console.log(file);
      } else {
        await page.goto(`${base}/?mockup=shardborn&kind=${encodeURIComponent(target)}`);
        await page.waitForSelector(`body[data-detail="${target}"]`, { timeout: 120_000 });
        const opened = Date.now();
        for (let i = 0; i < times.length; i++) {
          const wait = opened + times[i]! - Date.now();
          if (wait > 0) await page.waitForTimeout(wait);
          const file = join(out, `${target}-${i + 1}.png`);
          await page.locator('#mockup-detail .sheet').screenshot({ path: file });
          console.log(file);
        }
      }
      await page.close();
    }
  } finally {
    await browser.close();
    if (server?.pid) {
      if (process.platform === 'win32') spawn('taskkill', ['/pid', String(server.pid), '/T', '/F'], { stdio: 'ignore', shell: true });
      else server.kill();
    }
  }
  if (failed) process.exitCode = 1;
}

main().catch((e: unknown) => {
  console.error(e);
  process.exitCode = 1;
});
