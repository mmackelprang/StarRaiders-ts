/**
 * UAT suite: plays the journeys in uat/journeys against the real game in a real browser.
 *
 *   npm run uat                        everything
 *   npm run uat -- --only warp,firing  some journeys
 *   npm run uat -- --only warp-modern  one journey in modern graphics only
 *   npm run uat -- --stage 1           journeys of one project stage
 *   npm run uat -- --seed 42            other randomness: known failures may differ
 *   npm run uat -- --jobs 2            fewer pages at once (default 8)
 *
 * Exit code: 0 all passed (known failures allowed), 1 something needs attention,
 * 2 the suite could not run.
 */

import { createServer as createHttpServer } from 'node:http';
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { Game } from './driver.mjs';
import { KNOWN_FAILURES } from './known-failures.mjs';
import { exitCode, isFromDevServer, judge } from './lib/outcome.mjs';
import { untilStuck } from './lib/patience.mjs';
import { markdown } from './lib/report.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const RESULTS = join(ROOT, 'uat', 'results');
const NO_ERRORS = 'the page reports no errors';

/** A page stuck in an endless loop never answers, not even to close: give up on it after a while */
const orGiveUp = promise => {
  let timer;
  const patience = new Promise(done => { timer = setTimeout(done, 3000); });
  return Promise.race([promise.catch(() => {}), patience]).finally(() => clearTimeout(timer));
};

async function loadJourneys({ only, stage }) {
  const files = (await readdir(join(ROOT, 'uat', 'journeys'))).filter(f => f.endsWith('.mjs')).sort();
  const all = await Promise.all(files.map(f => import(`./journeys/${f}`)));
  const names = all.map(j => j.name);
  // In modern graphics too, as a journey of its own
  const twins = all.filter(j => j.looks === 'both').map(j => ({ ...j, name: `${j.name}-modern`, base: j.name, graphics: 'modern' }));
  all.push(...twins);
  names.push(...twins.map(j => j.name));
  const wanted = only?.split(',');
  const unknown = [...(wanted ?? []), ...Object.keys(KNOWN_FAILURES)].filter(n => !names.includes(n));
  if (unknown.length) throw new Error(`No journey named ${unknown.join(', ')}. Journeys: ${names.join(', ')}`);
  return all.filter(j => (!wanted || wanted.includes(j.name) || wanted.includes(j.base)) && (!stage || String(j.stage) === stage));
}

async function runJourney(browser, url, journey, seed) {
  const started = performance.now();
  const context = await browser.newContext({ viewport: { width: 1120, height: 512 } });
  const page = await context.newPage();
  const game = new Game(page, { url, seed, name: journey.name, graphics: journey.graphics, meteors: journey.meteors, resultsDir: RESULTS });
  const { pageErrors } = game;
  page.on('pageerror', e => pageErrors.push(e.message));
  page.on('console', m => {
    if (m.type() !== 'error') return;
    if (isFromDevServer(m.text())) game.notes.push(`Not from the game: ${m.text().split('\n')[0]}`);
    else pageErrors.push(m.text());
  });
  let error = null;
  try {
    await untilStuck(journey.run(game), () => `${game.frames} ${game.checks.length}`);
  } catch (e) {
    error = e;
  }
  if (!error && game.checks.length === 0) error = new Error('The journey checked nothing');

  const known = KNOWN_FAILURES[journey.name] ?? {};
  const surprised = error || game.checks.some(c => c.status === 'fail' && !known[c.label]);
  if (surprised) await orGiveUp(game.screenshot('failed'));
  game.expect(NO_ERRORS, pageErrors.length === 0, pageErrors.slice(0, 5));
  await orGiveUp(context.close());

  return {
    name: journey.name,
    stage: journey.stage,
    seed,
    seconds: Number(((performance.now() - started) / 1000).toFixed(1)),
    ...judge(game.checks, known, error),
    error: error && (error.stack ?? String(error)),
    screenshots: game.screenshots,
    notes: game.notes,
  };
}

async function main() {
  // Before anything can go wrong: a run that cannot start must not leave an older report behind
  await rm(RESULTS, { recursive: true, force: true });
  await mkdir(RESULTS, { recursive: true });

  const { values: options } = parseArgs({
    options: {
      only: { type: 'string' }, stage: { type: 'string' },
      jobs: { type: 'string', default: '8' },
      seed: { type: 'string', default: '7' },
    },
  });
  const started = performance.now();
  const queue = await loadJourneys(options);
  if (queue.length === 0) throw new Error('No journey matches the filters');
  const jobs = Number(options.jobs);
  const seed = Number(options.seed);
  if (!(jobs >= 1)) throw new Error(`--jobs needs a number, got ${options.jobs}`);
  // The game's random generator holds one byte, and 0 means 1
  if (!Number.isInteger(seed) || seed < 1 || seed > 255) throw new Error(`--seed needs 1 to 255, got ${options.seed}`);

  // Our own server, because Vite takes port 0 to mean its fixed default port. Vite's websocket
  // must use it too: on its own fixed port, a second run in another folder could not start
  const server = createHttpServer();
  // No file watching: an edit must not reload a page mid-journey
  const vite = await createServer({
    root: ROOT,
    logLevel: 'error',
    server: { middlewareMode: true, hmr: { server }, watch: null },
  });
  server.on('request', vite.middlewares);
  let browser;
  const results = [];
  try {
    await new Promise(ready => server.listen(0, '127.0.0.1', ready));
    const url = `http://127.0.0.1:${server.address().port}/`;
    browser = await chromium.launch();
    queue.sort((a, b) => (b.slow ?? 0) - (a.slow ?? 0));
    await Promise.all(Array.from({ length: jobs }, async () => {
      for (let journey = queue.shift(); journey; journey = queue.shift()) {
        const result = await runJourney(browser, url, journey, seed);
        results.push(result);
        console.log(`${result.status.toUpperCase().padEnd(16)} ${result.name} (${result.seconds} s)`);
      }
    }));
  } finally {
    await orGiveUp(browser?.close() ?? Promise.resolve());
    server.closeAllConnections();
    server.close();
    await vite.close();
  }

  results.sort((a, b) => a.name.localeCompare(b.name));
  const report = {
    date: new Date().toISOString(),
    filters: { only: options.only ?? null, stage: options.stage ?? null, seed: seed === 7 ? null : seed },
    seconds: Number(((performance.now() - started) / 1000).toFixed(1)),
    exitCode: exitCode(results.map(r => r.status)),
    journeys: results,
  };
  await writeFile(join(RESULTS, 'report.json'), JSON.stringify(report, null, 2));
  await writeFile(join(RESULTS, 'report.md'), markdown(report));

  for (const { name, error, checks, notes } of results) {
    for (const note of notes) console.log(`\n${name}: note: ${note}`);
    for (const c of checks.filter(c => ['fail', 'not checked', 'unexpected pass'].includes(c.status))) {
      console.log(`\n${name}: ${c.status}: ${c.label}\n  ${c.because ?? c.detail ?? ''}`);
    }
    if (error) console.log(`\n${name}: stopped early: ${error}`);
  }
  console.log(`\n${results.length} journeys in ${report.seconds} s. Report: uat/results/report.md`);
  return report.exitCode;
}

main().then(
  code => { process.exitCode = code; },
  error => {
    console.error(`UAT did not run: ${error.stack ?? error}`);
    process.exitCode = 2;
  },
);
