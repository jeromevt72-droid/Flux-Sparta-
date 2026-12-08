// GENTLER JUPITER START (owner-approved, tester feedback), in the release gate.
// Jupiter (Hard) starts 15% slower and eases back to today's speed at the 4th SPEED UP (FLUX COMMAND's
// step 4); from there it is exactly today's Jupiter. Earth (Easy) and Mars (Medium) are untouched.
// Real game page in the harness vm, compared with origin/main.
//   J1  Jupiter steps 0-3 use the approved speeds (seconds for the ball to cross the play area):
//       1.294 / 1.174 / 1.066 / 0.967, by the curve and measured in real frames, on phone
//       (360x800 budget Android, 390x844 iPhone) and iPad sizes; equal ~10.2% steps;
//   J2  Jupiter from step 4 on equals main exactly (steps 4..8 and the ramp between them), and
//       30 s of seeded play started at step 4 is frame-for-frame main;
//   J3  Earth and Mars are unchanged: every step equals main, and 40 s of seeded play from the
//       start is frame-for-frame main on both;
//   J4  Jupiter stays faster than Mars at every step, gets faster at every step (and through each
//       ~1 s ramp), and meets its normal curve at step 4 with no jump;
//   J5  a full Jupiter run's start really is calmer: the first 20 s of seeded play move the ball
//       slower than main, nothing else in the run's rules is different (steps still every 22 s);
//   J6  nothing else changed: speed table, difficulty table, level thresholds, run caps and weights
//       equal main; worker.js (SCORE_CEILINGS, checks) equals main; the game equals main plus
//       exactly the approved edit (approved-gameplay.mjs); no new button, listener or timer;
//       service worker, manifest, landscape guard and offline queue untouched.
// Ends with negative controls.
import fs from 'fs'; import path from 'path'; import vm from 'vm'; import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';
import { boot, makeStore } from './harness.mjs';
import { withApprovedGameplay } from './approved-gameplay.mjs';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, 'FLUX-Sparta');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const git = (rel) => { try { return execFileSync('git', ['-C', ROOT, 'show', 'origin/main:' + rel], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 }); } catch (e) { return null; } };
const GAME_HTML = read('public/play/index.html');
const MAIN_RAW = git('public/play/index.html');
const MAIN_WORKER = git('worker.js');
const scriptsOf = (h) => [...h.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
function seeded(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const WANT = [1.1 / 0.85, 1.1743, 1.0656, 0.9670];   // approved: 15% slower start, back to normal (0.8775 s) at step 4
const cnt = (s, re) => (s.match(re) || []).length;
const stripNote = (h) => h.replace(/\/\* GENTLER JUPITER START \(owner, tester feedback\)[\s\S]*?\*\/\n/, '');

function suite(gameHtml, { worker = read('worker.js'), files = {} } = {}, quiet = false) {
  let F = 0; const failed = [];
  const ck = (l, c, x = '') => { if (!quiet) console.log((c ? '  PASS  ' : '  FAIL  ') + l + (x !== '' ? '  [' + x + ']' : '')); if (!c) { F++; failed.push(l); } };
  const realRandom = Math.random;
  const bootGame = (html, diff, { w = 390, h = 844, seed = 7 } = {}) => {
    Math.random = seeded(seed);
    const { store } = makeStore({ fluxPlayerId: 'gj-' + seed, fluxCallsign: 'T', fluxProfileComplete: '1', fluxColorHintSeen: '1', fluxRunsPlayed: '5', fluxDifficulty: diff });
    const g = boot(scriptsOf(html), { origin: 'https://x.test', path: '/play/', store });
    const run = (c) => vm.runInContext(c, g.ctx);
    run(`innerWidth=${w}; innerHeight=${h}; resize();`);
    g.ctx.newGame(); run('playing=true; paused=false;');
    return { g, run };
  };
  const measured = (b) => { b.run('targets=[]; ball.x=W/2; ball.y=paddle.y-60; ball.vx=0; ball.vy=-normalMaxSpeed(); var __y0=ball.y;');
    for (let i = 0; i < 20; i++) { b.run('targets=[];'); b.g.ctx.update(1 / 60); } return b.run('playAreaHeight()/((__y0-ball.y)*3)'); };
  // Seeded play with a finger following the ball; a frame record of everything that matters.
  const play = (html, diff, frames, setup = '', seed = 5) => {
    const b = bootGame(html, diff, { seed }); if (setup) b.run(setup); Math.random = seeded(seed + 100);
    const out = b.run(`var __o=[]; for(let i=0;i<${frames};i++){ if(!playing)break; paddle.x+=Math.max(-18,Math.min(18,ball.x-paddle.x)); setPaddle(paddle.x); update(1/60);
      __o.push([Math.round(ball.x*1000),Math.round(ball.y*1000),Math.round(Math.hypot(ball.vx,ball.vy)*1e6),score,combo,level,misses,speedStep,Math.round(runClock*1000),targets.length,targets.map(t=>Math.round(t.x)+':'+Math.round(t.y)+':'+t.color).join('/')].join(',')); } __o`);
    Math.random = realRandom; return Array.from(out);
  };
  const firstDiff = (a, c) => { for (let i = 0; i < Math.max(a.length, c.length); i++) if (a[i] !== c[i]) return i; return -1; };
  const MAIN = MAIN_RAW ? withApprovedGameplay(MAIN_RAW) : null;
  try {
    if (!MAIN_RAW) { ck('main build available', false, 'git show origin/main failed'); return { F, failed }; }
    /* J1 */
    { const b = bootGame(gameHtml, 'hard'); const got = [0, 1, 2, 3].map((k) => b.run('crossingTimeAt(' + k + ')'));
      const okCurve = got.every((t, k) => Math.abs(t - WANT[k]) < 0.0006);
      const bad = [];
      for (const [w, h] of [[360, 800], [390, 844], [820, 1180]]) for (const k of [0, 1, 2, 3]) {
        const bb = bootGame(gameHtml, 'hard', { w, h }); bb.run('speedStep=speedShown=' + k + ';'); const m = measured(bb);
        if (Math.abs(m - WANT[k]) > WANT[k] * 0.02) bad.push(w + 'x' + h + ' step ' + k + ': ' + m.toFixed(3)); }
      const jumps = [0, 1, 2, 3].map((k) => b.run('crossingTimeAt(' + k + ')/crossingTimeAt(' + (k + 1) + ')'));
      ck('J1 Jupiter steps 0-3 use the approved speeds: 1.294 / 1.174 / 1.066 / 0.967 s to cross (15% slower start)', okCurve, got.map((t) => t.toFixed(4)).join(' / '));
      ck('J1 ...measured in real frames on 360x800, 390x844 and iPad sizes', bad.length === 0, bad.join(' | '));
      ck('J1 ...in equal steps of about 10.2% (each announced and ramped like every step)', jumps.every((q) => q > 1.100 && q < 1.104), jumps.map((q) => '+' + ((q - 1) * 100).toFixed(1) + '%').join(' ')); }
    /* J2 */
    { const b = bootGame(gameHtml, 'hard'), m = bootGame(MAIN_RAW, 'hard'); const bad = [];
      for (let k = 4; k <= 8; k += 0.25) { const a = b.run('crossingTimeAt(' + k + ')'), c = m.run('crossingTimeAt(' + k + ')'); if (a !== c) bad.push(k + ': ' + a + ' vs ' + c); }
      ck('J2 Jupiter from step 4 on equals main exactly (steps 4..8 and the ramp between)', bad.length === 0 && b.run('topSpeed()') === m.run('topSpeed()'), bad.slice(0, 3).join(' | '));
      const a = play(gameHtml, 'hard', 1800, 'speedStep=speedShown=4;'), c = play(MAIN_RAW, 'hard', 1800, 'speedStep=speedShown=4;'); const d = firstDiff(a, c);
      ck('J2 30 s of seeded Jupiter play started at step 4 is frame-for-frame main (ball, speed, score, combo, level, lives, steps, clock, every orb)', d === -1 && a.length > 600, d === -1 ? a.length + ' frames' : 'frame ' + d); }
    /* J3 */
    { const bad = [];
      for (const diff of ['easy', 'medium']) { const b = bootGame(gameHtml, diff), m = bootGame(MAIN_RAW, diff);
        for (let k = 0; k <= b.run('lastStep()'); k += 0.25) if (b.run('crossingTimeAt(' + k + ')') !== m.run('crossingTimeAt(' + k + ')')) bad.push(diff + ' ' + k); }
      ck('J3 Earth and Mars speeds equal main at every step (and through each ramp)', bad.length === 0, bad.slice(0, 4).join(' | '));
      const res = ['easy', 'medium'].map((diff) => { const a = play(gameHtml, diff, 2400), c = play(MAIN_RAW, diff, 2400); return { diff, d: firstDiff(a, c), n: a.length }; });
      ck('J3 40 s of seeded Earth and Mars play from the start is frame-for-frame main', res.every((r) => r.d === -1 && r.n > 600), res.map((r) => r.diff + ' ' + (r.d === -1 ? r.n + ' frames' : 'differs at ' + r.d)).join(' | ')); }
    /* J4 */
    { const j = bootGame(gameHtml, 'hard'), m = bootGame(gameHtml, 'medium'); const fasterThanMars = [], rising = [];
      for (let k = 0; k <= 7; k++) fasterThanMars.push(j.run('crossingTimeAt(' + k + ')') < m.run('crossingTimeAt(' + k + ')') * 0.95);
      let prev = Infinity, ok = true; for (let k = 0; k <= 8.0001; k += 0.05) { const t = j.run('crossingTimeAt(' + k + ')'); if (!(t < prev)) ok = false; prev = t; }
      const at4 = j.run('crossingTimeAt(4)'), just = j.run('crossingTimeAt(3.9999)');
      ck('J4 Jupiter stays clearly faster than Mars at every step (at least 5%; start 1.294 s vs 1.400 s)', fasterThanMars.every(Boolean), fasterThanMars.join(','));
      ck('J4 Jupiter gets faster at every step and through every ramp, and meets its normal curve at step 4 with no jump', ok && Math.abs(just - at4) < 1e-4, at4.toFixed(5) + ' / ' + just.toFixed(5)); }
    /* J5 */
    { const a = play(gameHtml, 'hard', 1200), c = play(MAIN_RAW, 'hard', 1200);
      const sp = (rows) => rows.slice(60).reduce((s, r) => s + Number(r.split(',')[2]), 0) / Math.max(1, rows.length - 60);
      const ratio = sp(a) / sp(c);
      ck('J5 a seeded Jupiter run\'s first 20 s: the ball moves about 15% slower than main (between 10% and 20%)', ratio > 0.80 && ratio < 0.90 && a.length > 600, 'x' + ratio.toFixed(3));
      const b = bootGame(gameHtml, 'hard'), m = bootGame(MAIN_RAW, 'hard');
      ck('J5 the rest of Jupiter\'s rules are main\'s: a step every 22 s, 8 steps, the same top speed, kick and FLUX burst',
        ['JSON.stringify([speedCurve().start,speedCurve().top,speedCurve().every,speedCurve().steps,speedCurve().kick,speedCurve().fluxBurst])', 'lastStep()', 'topSpeed()', 'fuseKickSpeed(5)'].every((e) => b.run(e) === m.run(e))); }
    /* J6 */
    { const names = ['SPEED_CURVE', 'DIFFICULTY', 'LEVEL_SCORE_THRESHOLDS', 'LEVEL_SCORE_MULT', 'RUN_SCORE_CAPS', 'DIFF_WEIGHT'];
      const b = bootGame(gameHtml, 'hard'), m = bootGame(MAIN_RAW, 'hard');
      const same = names.filter((n) => b.run('JSON.stringify(' + n + ', (k,v)=> k==="ease"?undefined:v)') !== m.run('JSON.stringify(' + n + ')'));
      ck('J6 speed table (apart from Jupiter\'s new ease), difficulty table, level thresholds, run caps and weights equal main', same.length === 0 && b.run('JSON.stringify(SPEED_CURVE.hard.ease)') === '{"slow":0.85,"until":4}' && !b.run('"ease" in SPEED_CURVE.easy || "ease" in SPEED_CURVE.medium'), same.join(','));
      ck('J6 worker.js equals main (SCORE_CEILINGS, level check, alerts, Every Run Counts untouched)', MAIN_WORKER === null || worker === MAIN_WORKER);
      ck('J6 the game equals main plus exactly the approved edit (approved-gameplay.mjs) and its note', stripNote(gameHtml) === MAIN);
      ck('J6 no new button, listener or timer', cnt(gameHtml, /<button\b/g) === cnt(MAIN_RAW, /<button\b/g) && cnt(gameHtml, /addEventListener\(/g) === cnt(MAIN_RAW, /addEventListener\(/g) && cnt(gameHtml, /setInterval\(|setTimeout\(|requestAnimationFrame\(/g) === cnt(MAIN_RAW, /setInterval\(|setTimeout\(|requestAnimationFrame\(/g));
      const others = ['public/sw.js', 'public/manifest.webmanifest', 'public/index.html'].filter((f) => { const now = files[f] !== undefined ? files[f] : read(f), was = git(f); return was !== null && now !== was; });
      const guards = ['fluxOrientCheck', 'fluxPhoneLandscape', 'fluxStatsFlush', 'uploadOrAskName'].filter((n) => { const re = new RegExp('function ' + n + '\\([\\s\\S]*?\\n\\}'); const a = re.exec(gameHtml), c = re.exec(MAIN_RAW); return !c || !a || a[0] !== c[0]; });
      ck('J6 service worker, manifest and Gateway untouched; landscape guard and score/stats upload functions byte-identical to main', others.length === 0 && guards.length === 0, others.concat(guards).join(',')); }
  } catch (e) { ck('suite ran to the end', false, String(e.stack || e).slice(0, 400)); }
  finally { Math.random = realRandom; }
  return { F, failed };
}

console.log('== GENTLER JUPITER START ==');
const main = suite(GAME_HTML);
console.log('\n== negative controls: each defect MUST be caught ==');
let NC = 0;
function control(label, expect, game, opts = {}) {
  const g2 = game(GAME_HTML);
  if (g2 === GAME_HTML && !opts.worker && !opts.files) { console.log('  FAIL  control did not apply: ' + label); NC++; return; }
  const r = suite(g2, opts, true); const hit = r.failed.filter((f) => f.startsWith(expect)); const ok = hit.length > 0;
  console.log((ok ? '  PASS  ' : '  FAIL  ') + 'caught: ' + label + '  [' + (ok ? hit[0] : 'expected ' + expect + '; failed: ' + (r.failed.join(' | ') || 'none')) + ']');
  if (!ok) NC++;
}
const rep = (a, b) => (s) => { if (!s.includes(a)) throw new Error('control anchor missing: ' + a.slice(0, 50)); return s.replace(a, b); };
control('the change left out (Jupiter as today)', 'J1', rep('SPEED_CURVE.hard.ease={slow:.85,until:4};', ''));
control('20% slower instead of the approved 15%', 'J1', rep('SPEED_CURVE.hard.ease={slow:.85,until:4};', 'SPEED_CURVE.hard.ease={slow:.8,until:4};'));
control('back to normal at the 3rd SPEED UP', 'J1', rep('SPEED_CURVE.hard.ease={slow:.85,until:4};', 'SPEED_CURVE.hard.ease={slow:.85,until:3};'));
control('the ease runs past step 4', 'J2', rep('SPEED_CURVE.hard.ease={slow:.85,until:4};', 'SPEED_CURVE.hard.ease={slow:.85,until:5};'));
control('Mars gets the ease too', 'J3', rep('SPEED_CURVE.hard.ease={slow:.85,until:4};', 'SPEED_CURVE.hard.ease={slow:.85,until:4}; SPEED_CURVE.medium.ease={slow:.85,until:4};'));
control('Earth changed', 'J3', rep('easy:  {start:1.5,top:1.15,', 'easy:  {start:1.6,top:1.15,'));
control('Jupiter as slow as Mars at the start', 'J4', rep('SPEED_CURVE.hard.ease={slow:.85,until:4};', 'SPEED_CURVE.hard.ease={slow:.786,until:4};'));
control('a jump at step 4 (eases to the wrong speed)', 'J4', rep('e=c.start*Math.pow(c.top/c.start,c.ease.until/c.steps)', 'e=c.start*Math.pow(c.top/c.start,c.ease.until/c.steps)*1.05'));
control('Jupiter\'s step interval changed too', 'J5', rep('hard:  {start:1.1,top:.7, every:22,', 'hard:  {start:1.1,top:.7, every:26,'));
control('a Jupiter level threshold changed', 'J6', rep('const LEVEL_SCORE_MULT={easy:1.5,medium:1,hard:.55};', 'const LEVEL_SCORE_MULT={easy:1.5,medium:1,hard:.6};'));
control('a run cap changed', 'J6', rep('const RUN_SCORE_CAPS={easy:6817500,medium:4545000,hard:2499750};', 'const RUN_SCORE_CAPS={easy:6817500,medium:4545000,hard:2400000};'));
control('a server score ceiling changed', 'J6', (s) => s, { worker: read('worker.js').replace('hard: 2_527_250', 'hard: 2_400_000') });
control('another gameplay edit slipped in', 'J6', rep('const LOST_BALL_HOLD_S=8,', 'const LOST_BALL_HOLD_S=9,'));
control('a new button', 'J6', rep('<div id="rotateOverlay"', '<button id="slowBtn">SLOW</button><div id="rotateOverlay"'));
control('a new timer', 'J6', rep('SPEED_CURVE.hard.ease={slow:.85,until:4};', 'SPEED_CURVE.hard.ease={slow:.85,until:4}; setTimeout(function(){},1);'));
control('service worker changed', 'J6', (s) => s, { files: { 'public/sw.js': read('public/sw.js').replace("'flux-sparta-v4'", "'flux-sparta-v5'") } });
control('landscape guard changed', 'J6', rep('function fluxPhoneLandscape(){ return FLUX_PHONE && innerWidth>innerHeight; }', 'function fluxPhoneLandscape(){ return false; }'));

console.log('\n' + (main.F === 0 && NC === 0 ? 'GENTLER JUPITER START PASSED: all checks and all negative controls' : 'GENTLER JUPITER START FAILED: ' + main.F + ' check(s), ' + NC + ' control(s) not caught'));
process.exit(main.F === 0 && NC === 0 ? 0 : 1);
