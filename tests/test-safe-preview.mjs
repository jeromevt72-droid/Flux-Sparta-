// SAFE PREVIEW (owner), in the release gate.
// A Cloudflare preview of a branch (an address like <version>-flux-sparta-3.<account>.workers.dev) runs the
// branch's game and Worker against the LIVE leaderboard, stats and payments. From such an address nothing is
// uploaded or written; fluxsparta.com, the old flux-sparta-3 workers.dev address and the Play app (which runs on
// fluxsparta.com) behave exactly as before.
//   S1  the game on a preview address: a finished run (named or unnamed pilot) sends no score and no stats,
//       queues nothing for later, and the menu's status line reads TEST COPY · SCORES NOT SAVED;
//   S2  the game on fluxsparta.com, the old address and the test harness's default (no hostname): the same
//       run uploads its score with its stats exactly as before, the status line is untouched, stats still beacon;
//   S3  the Worker on a preview address refuses every write (score, stats, help, restore, purchase, pilot move,
//       FLUX COMMAND) with a clear 403 before any data is touched, refuses purchase verification, and still
//       answers reads (leaderboard, geo, entitlements); nothing reaches the leaderboard;
//   S4  the Worker on fluxsparta.com and on the old address accepts the same score and it shows on the board;
//       the client and server use the same rule for "preview address".
// Ends with negative controls.
import fs from 'fs'; import path from 'path'; import vm from 'vm'; import os from 'os';
import { fileURLToPath, pathToFileURL } from 'url';
import { boot, makeStore } from './harness.mjs';
import { levelFor } from './level-rule.mjs';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, 'FLUX-Sparta');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const GAME_HTML = read('public/play/index.html');
const WORKER_SRC = read('worker.js');
const scriptsOf = (h) => [...h.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);

const PREVIEW_HOSTS = ['a1b2c3d4-flux-sparta-3.acct.workers.dev', 'claude-safe-preview-flux-sparta-3.acct.workers.dev'];
const LIVE_HOSTS = ['fluxsparta.com', 'flux-sparta-3.acct.workers.dev'];

/* ---------- fake Durable Object runtime (as in test-worker.mjs) ---------- */
class FakeStorage { constructor() { this.map = new Map(); }
  async get(k) { return this.map.has(k) ? structuredClone(this.map.get(k)) : undefined; }
  async put(a, v) { if (typeof a === 'object') { for (const [k, val] of Object.entries(a)) this.map.set(k, structuredClone(val)); } else this.map.set(a, structuredClone(v)); }
  async delete(k) { return this.map.delete(k); }
  async list() { return new Map(this.map); } }
class FakeState { constructor() { this.storage = new FakeStorage(); } async blockConcurrencyWhile(fn) { return fn(); } }
function makeEnv(LeaderboardDO) {
  const instances = new Map(); let chain = Promise.resolve();
  return {
    LEADERBOARD_DO: { idFromName: (n) => n, get(id) {
      if (!instances.has(id)) instances.set(id, new LeaderboardDO(new FakeState()));
      const obj = instances.get(id);
      return { fetch(url, init) { const run = () => obj.fetch(new Request(url, init)); const r = chain.then(run, run); chain = r.then(() => {}, () => {}); return r; } }; } },
    STRIPE_SECRET_KEY: 'sk_test_fake', STRIPE_WEBHOOK_SECRET: 'whsec_fake', ADMIN_TOKEN: 'test-admin',
    STRIPE_PRICE_TOXIC: 'price_toxic', STRIPE_PRICE_COSMIC: 'price_cosmic', STRIPE_PRICE_SOLAR: 'price_solar',
    SITE_URL: 'https://fluxsparta.com', STORE_OPEN: 'true',
    _touched: () => instances.size,
  };
}
let tmpN = 0;
async function loadWorker(src) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flux-preview-'));
  const f = path.join(dir, 'worker-' + (tmpN++) + '.mjs'); fs.writeFileSync(f, src);
  try { return await import(pathToFileURL(f).href); } finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {} }
}

async function suite(gameHtml, workerSrc, quiet = false) {
  let F = 0; const failed = [];
  const ck = (l, c, x = '') => { if (!quiet) console.log((c ? '  PASS  ' : '  FAIL  ') + l + (x !== '' ? '  [' + x + ']' : '')); if (!c) { F++; failed.push(l); } };
  const tick = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r)); };

  // One page on one address; a finished run; everything it tries to send.
  const runOn = async (hostname, { named = true, leftover = false } = {}) => {
    const sent = [], beacons = [];
    const init = { fluxPlayerId: 'sp-1', fluxColorHintSeen: '1', fluxRunsPlayed: '5', fluxDifficulty: 'hard', fluxCountry: 'US', fluxSeason: '1', fluxBestRun_hard: JSON.stringify({ score: 12345, level: 3, difficulty: 'hard' }) };   // this run's best, as the game saves it
    if (named) Object.assign(init, { fluxCallsign: 'TESTER', fluxProfileComplete: '1' });
    else Object.assign(init, { fluxCallsign: '', fluxProfileComplete: '' });
    const { store, mem } = makeStore(init);
    const fetchImpl = (url, o) => { const m = (o && o.method) || 'GET'; if (m !== 'GET') sent.push(m + ' ' + url);
      return Promise.resolve({ ok: true, status: 200, headers: { get: () => 'application/json' }, json: () => Promise.resolve({ ok: true }) }); };
    const origin = hostname ? 'https://' + hostname : 'https://x.test';
    const g = boot(scriptsOf(gameHtml), { origin, path: '/play/', store, fetchImpl, hostname });
    g.win.navigator.sendBeacon = (u, b) => { beacons.push(String(u)); return true; }; g.win.Blob = Blob;   // the harness has no Blob; the stats beacon needs one
    const run = (c) => vm.runInContext(c, g.ctx);
    if (!named) run("profileComplete=false; callsign='';");
    if (leftover) { run('saveQueue([Object.assign(buildSubmission(),{attempts:0})]); flushSubmitQueue();'); await tick(); }   // a score already waiting in the queue
    run(`newGame(); playing=true; paused=false; score=12345; fluxTrack('run_end',{st:1});`);
    await tick();
    run('if(typeof uploadOrAskName==="function") uploadOrAskName(); else submitScore({run:true});');
    await tick();
    run(`fluxTrack('open',{}); fluxStatsFlush();`);
    await tick();
    let queued = 0; try { queued = run('loadQueue().length'); } catch (e) { queued = -1; }
    let status = ''; try { status = g.els.uploadStatus ? String(g.els.uploadStatus.textContent || '') : ''; } catch (e) {}
    return { sent, beacons, queued, status, preview: run('FLUX_PREVIEW'), errors: g.errors, mem };
  };

  try {
    /* S1 */
    for (const h of PREVIEW_HOSTS) {
      const a = await runOn(h), b = await runOn(h, { named: false });
      ck('S1 preview address ' + h.split('.')[0] + ': the page knows it is a preview', a.preview === true && a.errors.length === 0, a.errors.join(' | '));
      ck('S1 ...a finished run sends no score and no stats (named pilot)', a.sent.length === 0 && a.beacons.length === 0, a.sent.concat(a.beacons).join(', '));
      ck('S1 ...nor for a brand-new unnamed pilot', b.sent.length === 0 && b.beacons.length === 0, b.sent.concat(b.beacons).join(', '));
      ck('S1 ...nothing is queued to upload later', a.queued === 0 && b.queued === 0, a.queued + '/' + b.queued);
      const c = await runOn(h, { leftover: true });
      ck('S1 ...a score already waiting in the queue is not sent either', c.sent.length === 0 && c.beacons.length === 0 && c.errors.length === 0, c.sent.concat(c.beacons, c.errors).join(', '));
      ck('S1 ...the status line says TEST COPY · SCORES NOT SAVED', a.status === 'TEST COPY · SCORES NOT SAVED', a.status);
    }
    /* S2 */
    for (const h of LIVE_HOSTS.concat([undefined])) {
      const a = await runOn(h); const name = h || 'harness default (no hostname)';
      ck('S2 ' + name + ': not a preview; the run uploads its score (with its stats) as before', a.preview === false && a.sent.some((s) => s === 'POST /api/submit-score') && a.queued === 0, a.sent.join(', '));
      ck('S2 ...stats still go out', a.beacons.some((u) => u === '/api/events'), a.beacons.join(', '));
      ck('S2 ...the status line never says TEST COPY', !/TEST COPY/.test(a.status), a.status);
    }

    /* S3 / S4: the real worker */
    const W = await loadWorker(workerSrc); const worker = W.default;
    const realFetch = globalThis.fetch; globalThis.fetch = async () => new Response(JSON.stringify({ error: { message: 'offline test' } }), { status: 400, headers: { 'Content-Type': 'application/json' } });   // never reach Stripe from a test
    try {
    const call = (env, host, p, { method = 'GET', body } = {}) => worker.fetch(new Request('https://' + host + p, { method, headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined }), env, { waitUntil() {} });
    const score = (pid) => ({ playerId: pid, name: 'TESTER', score: 9000, level: levelFor(9000, 'medium'), difficulty: 'medium', country: 'US', season: 1, runId: 'run-' + pid });
    const writes = [['POST', '/api/submit-score', score('pv')], ['POST', '/api/events', { pid: 'pv', events: [] }], ['POST', '/api/help', { playerId: 'pv', topic: 'bug' }],
      ['POST', '/api/restore-check', { playerId: 'pv' }], ['POST', '/api/create-checkout-session', { sku: 'toxic' }], ['POST', '/api/move/put', { playerId: 'pv', keys: {} }],
      ['POST', '/api/move/take', { ticket: 'x' }], ['POST', '/api/mark-device', { pid: 'pv', code: '123' }], ['POST', '/api/admin/login', { password: 'x' }], ['GET', '/api/verify-session?session_id=cs_test_1', null]];
    for (const host of PREVIEW_HOSTS) {
      const env = makeEnv(W.LeaderboardDO); const bad = [];
      for (const [m, p, b] of writes) { const r = await call(env, host, p, { method: m, body: b }); let j = null; try { j = await r.json(); } catch (e) {}
        if (!(r.status === 403 && j && j.ok === false && j.error === 'preview')) bad.push(m + ' ' + p + ' -> ' + r.status); }
      ck('S3 ' + host.split('.')[0] + ': every write (score, stats, help, restore, purchase, move, FLUX COMMAND) and purchase check refused with 403 "preview"', bad.length === 0, bad.join(' | '));
      ck('S3 ...refused before any data is touched (no leaderboard storage opened)', env._touched() === 0, String(env._touched()));
      const lb = await call(env, host, '/api/leaderboard'), geo = await call(env, host, '/api/geo'), ent = await call(env, host, '/api/entitlements?playerId=pv');
      ck('S3 ...reads still work: leaderboard, geo, entitlements', lb.status === 200 && geo.status === 200 && ent.status === 200, [lb.status, geo.status, ent.status].join(','));
      const body = JSON.stringify(await lb.json());
      ck('S3 ...and the board has no score from the preview', !/TESTER/.test(body));
    }
    for (const host of LIVE_HOSTS) {
      const env = makeEnv(W.LeaderboardDO);
      const r = await call(env, host, '/api/submit-score', { method: 'POST', body: score('live') }); let j = null; try { j = await r.json(); } catch (e) {}
      const board = JSON.stringify(await (await call(env, host, '/api/leaderboard')).json());
      ck('S4 ' + host + ': the same score is accepted and shows on the board', r.status === 200 && j && j.ok === true && /TESTER/.test(board), r.status + ' ' + JSON.stringify(j).slice(0, 120));
      const others = []; for (const [m, p, b] of writes) { const rr = await call(env, host, p, { method: m, body: b }); let jj = null; try { jj = await rr.clone().json(); } catch (e) {} if (jj && jj.error === 'preview') others.push(p); }
      ck('S4 ...no route on it is ever refused as a preview', others.length === 0, others.join(','));
    }
    } finally { globalThis.fetch = realFetch; }
    const ruleOf = (src, re) => { const m = re.exec(src); return m ? m[1].replace(/\s+/g, '') : null; };
    const cRule = ruleOf(gameHtml, /const FLUX_PREVIEW=\(function\(\)\{ try\{ const h=String\(location\.hostname\|\|''\)\.toLowerCase\(\); return ([^;]*);/);
    const sRule = ruleOf(workerSrc, /function isPreviewHost\(host\) \{\s*const h = String\(host \|\| ""\)\.toLowerCase\(\);\s*return ([^;]*);/);
    ck('S4 the page and the Worker use the same "preview address" rule', cRule !== null && sRule !== null && cRule.replace(/"/g, "'") === sRule.replace(/"/g, "'"), cRule + ' vs ' + sRule);
  } catch (e) { ck('suite ran to the end', false, String(e.stack || e).slice(0, 500)); }
  return { F, failed };
}

console.log('== SAFE PREVIEW ==');
const main = await suite(GAME_HTML, WORKER_SRC);
console.log('\n== negative controls: each defect MUST be caught ==');
let NC = 0;
async function control(label, expect, { game = (s) => s, worker = (s) => s } = {}) {
  const g = game(GAME_HTML), w = worker(WORKER_SRC);
  if (g === GAME_HTML && w === WORKER_SRC) { console.log('  FAIL  control did not apply: ' + label); NC++; return; }
  const r = await suite(g, w, true); const hit = r.failed.filter((f) => f.startsWith(expect)); const ok = hit.length > 0;
  console.log((ok ? '  PASS  ' : '  FAIL  ') + 'caught: ' + label + '  [' + (ok ? hit[0] : 'expected ' + expect + '; failed: ' + (r.failed.join(' | ') || 'none')) + ']');
  if (!ok) NC++;
}
const rep = (a, b) => (s) => { if (!s.includes(a)) throw new Error('control anchor missing: ' + a.slice(0, 60)); return s.replace(a, b); };
await control('the game still uploads scores from a preview (both guards gone)', 'S1', { game: (s) => rep('if(!item || FLUX_PREVIEW) return;', 'if(!item) return;')(rep('if(FLUX_PREVIEW){ updateUploadStatus(); return Promise.resolve(); }', '')(s)) });
await control('the game still sends a score from a preview (send guard gone)', 'S1', { game: rep('if(FLUX_PREVIEW){ updateUploadStatus(); return Promise.resolve(); }', '') });
await control('the game still queues a score on a preview (queue guard gone)', 'S1', { game: rep('if(!item || FLUX_PREVIEW) return;', 'if(!item) return;') });
await control('the game still sends stats from a preview', 'S1', { game: rep('if(FLUX_PREVIEW){ fluxStatsQueue=[]; return; }', '') });
await control('no TEST COPY line on a preview', 'S1', { game: rep("if(FLUX_PREVIEW) el.textContent='TEST COPY · SCORES NOT SAVED';", '') });
await control('the game treats the old address as a preview', 'S2', { game: rep("h.split('.')[0]!=='flux-sparta-3'", 'true') });
await control('the game treats every address as a preview', 'S2', { game: rep("return /\\.workers\\.dev$/.test(h) && h.split('.')[0]!=='flux-sparta-3';", 'return true;') });
await control('the Worker guard removed', 'S3', { worker: rep('if (isPreviewHost(url.hostname) && (request.method !== "GET" || path === "/api/verify-session")) {', 'if (false) {') });
await control('the Worker lets purchase checks through on a preview', 'S3', { worker: rep(' || path === "/api/verify-session")) {', ')) {') });
await control('the Worker guard placed after the score route', 'S3', { worker: (s) => { const g = '        if (isPreviewHost(url.hostname) && (request.method !== "GET" || path === "/api/verify-session")) {\n          return withCors(json({ ok: false, error: "preview", message: "Test copy: nothing is saved from a preview address." }, 403));\n        }\n'; if (!s.includes(g)) throw new Error('anchor'); s = s.replace(g, ''); return s.replace('        if (path === "/api/events" && request.method === "POST") {', g + '        if (path === "/api/events" && request.method === "POST") {'); } });
await control('the Worker treats fluxsparta.com as a preview', 'S4', { worker: rep('return /\\.workers\\.dev$/.test(h) && h.split(".")[0] !== "flux-sparta-3";', 'return true;') });
await control('the page and the Worker disagree on what a preview is', 'S4', { worker: rep('h.split(".")[0] !== "flux-sparta-3"', 'h.split(".")[0] !== "flux-sparta-4"') });

console.log('\n' + (main.F === 0 && NC === 0 ? 'SAFE PREVIEW PASSED: all checks and all negative controls' : 'SAFE PREVIEW FAILED: ' + main.F + ' check(s), ' + NC + ' control(s) not caught'));
process.exit(main.F === 0 && NC === 0 ? 0 : 1);
