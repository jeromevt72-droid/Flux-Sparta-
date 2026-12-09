// APPROVED GAMEPLAY CHANGES (owner-approved), for suites that compare this build with origin/main
// frame by frame. Each one is applied to main's copy of the game before the comparison, so those
// suites still prove that NOTHING ELSE in gameplay changed. Once a change is on main, its step finds
// it already there and does nothing.
//
// GENTLER JUPITER START (tester feedback): Jupiter (Hard) starts 15% slower and is back on its
// normal speed curve at the 4th SPEED UP. Exactly the two edits in public/play/index.html.
const JUPITER_A = '  hard:  {start:1.1,top:.7, every:22,steps:8,kick:0,    kickCap:0,   fluxBurst:1.15}\n};\n';
const JUPITER_A_ADD = 'SPEED_CURVE.hard.ease={slow:.85,until:4};\n';
const JUPITER_B = '  if(step<=c.steps) return c.start*Math.pow(c.top/c.start,step/c.steps);';
const JUPITER_B_ADD = '  if(c.ease && step<c.ease.until){ const s0=c.start/c.ease.slow, e=c.start*Math.pow(c.top/c.start,c.ease.until/c.steps); return s0*Math.pow(e/s0,step/c.ease.until); }   // GENTLER JUPITER START\n';

export function withApprovedGameplay(mainHtml) {
  if (typeof mainHtml !== 'string' || mainHtml.includes('SPEED_CURVE.hard.ease=')) return mainHtml;
  if (!mainHtml.includes(JUPITER_A) || !mainHtml.includes(JUPITER_B)) throw new Error('approved-gameplay: Jupiter anchors not found in main');
  return mainHtml.replace(JUPITER_A, JUPITER_A + JUPITER_A_ADD).replace(JUPITER_B, JUPITER_B_ADD + JUPITER_B);
}
