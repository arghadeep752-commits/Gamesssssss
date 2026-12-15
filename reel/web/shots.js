// ---------- অহংকার : shot list (times in voiceover seconds) ----------
const RICH = { cols: ['#6a2c91', '#6a2c91'], hat: 'tophat', lapel: '#4a1c6a', tie: '#e0392f', chain: true, mustache: '#2a1d1a', belt: false };
const TEACH = { cols: ['#f4efe2', '#f4efe2'], hat: 'bald', hairCol: '#8d8d95', glasses: true, shawl: '#b5562f', mustache: '#77777e', belt: false };
const SADHU = { cols: [SAFFRON, SAFFRON], robe: SAFFRON, robeSash: '#d4541a', hat: 'bun', hairCol: '#ecebe6', beard: '#f1f0ec', tilak: true, mala: true, belt: false };
const EVERY = { cols: ['#2f8fd8', '#2f8fd8'], hat: 'hair', belt: false };
const C = (base, extra) => Object.assign({}, base, extra);
const walkLegs = (t, sp = 9, amp = .55) => ({ L: [Math.sin(t * sp) * amp + .05, -Math.max(0, Math.sin(t * sp + 1)) * .7], R: [-Math.sin(t * sp) * amp + .05, -Math.max(0, -Math.sin(t * sp + 1)) * .7] });
const walkArms = (t, sp = 9, amp = .6) => ({ L: [.3 - Math.sin(t * sp) * amp, -.3], R: [.3 + Math.sin(t * sp) * amp, -.3] });
const handheld = (t, a = 4) => shake(t * .35, a, 1, 2);
const camAt = (t, x, y, z, a = 3) => { const h = handheld(t, a); return { x: x + h[0], y: y + h[1], z, r: 0 }; };
const spk = (t, on, a = 'o', b = 'smile') => on ? (Math.sin(t * 23) > -.2 ? a : b) : b;
const blinkF = (t, ph = 0) => ((t + ph) % 3.3) < .11 ? 1 : 0;
const between = (t, a, b) => t >= a && t < b;
const SITL = { L: [-1.5, 1.5], R: [1.5, -1.5] };
const hitShake = (t, t0, amp = 22, d = .35) => { const k = clamp(1 - (t - t0) / d); return t >= t0 && k > 0 ? shake(t * 9, amp * k, 3, 1) : [0, 0]; };
function withShake(cam, s) { return { x: cam.x + s[0], y: cam.y + s[1], z: cam.z, r: cam.r }; }
function potIcon(ctx, x, y, s) { ctx.save(); ctx.translate(x, y); ctx.scale(s, s); ctx.beginPath(); ctx.moveTo(-60, -90); ctx.quadraticCurveTo(-120, -30, -90, 20); ctx.quadraticCurveTo(0, 60, 90, 20); ctx.quadraticCurveTo(120, -30, 60, -90); ctx.closePath(); fillStroke(ctx, '#b5653a', 7); rrect(ctx, -70, -110, 140, 28, 10); fillStroke(ctx, '#c9764a', 6); path(ctx, [[10, -82], [-10, -40], [20, -20], [0, 30]], false); ctx.lineWidth = 6; ctx.strokeStyle = INK; ctx.stroke(); for (let i = 0; i < 3; i++) { circle(ctx, -40 + i * 40, 75, 8); ctx.fillStyle = 'rgba(120,90,60,.5)'; ctx.fill(); } ctx.restore(); }
function cloudHead(ctx, x, y, s, t) { ctx.save(); ctx.translate(x, y); ctx.scale(s, s); circle(ctx, 0, 30, 70); fillStroke(ctx, HEAD, 7); ctx.save(); ctx.translate(0, 30); ctx.scale(70, 70); drawFace(ctx, 0, 0, 1, { eyes: 'spiral', mouth: 'o' }, { t }, null); ctx.restore(); ctx.save(); ctx.translate(0, -60); drawCloud(ctx, 0, 0, 70, 9); ctx.restore(); ctx.fillStyle = '#5a5a6e'; cloudShape(ctx, 0, -60, 70, 9); ctx.fill(); line(ctx, -20, -20, -35, 10, 7, '#ffd23a'); ctx.restore(); }
function drawBino(ctx, x, y, s) { ctx.save(); ctx.translate(x, y); ctx.scale(s / 620, s / 620); for (const dy of [-44, 44]) { rrect(ctx, -60, dy - 34, 150, 68, 16); fillStroke(ctx, '#2b2a33', 7); ellipse(ctx, 92, dy, 12, 30); fillStroke(ctx, '#9fd6ff', 5); } rrect(ctx, -20, -14, 50, 28, 6); fillStroke(ctx, '#45444f', 5); ctx.restore(); }
const SHOTS = [];
const OUTRO_START = 145.3; window.OUTRO_START = OUTRO_START;
const OUTRO_END = Math.max(WORDS[WORDS.length - 1].e + 1.8, 149);
const S = (start, end, tr, draw) => SHOTS.push({ start, end, tr, draw });

// 0 — hook: the crowned shadow nobody sees
S(0, 4.36, 'whip', (ctx, lt, t) => {
  const sh = hitShake(t, .05, 16);
  const cam = withShake(camAt(t, 540, 960, 1.02 + lt * .025), sh);
  studio(ctx, '#ffd9a0', '#c4577a', 540, 700, 1500);
  applyCam(ctx, cam, .3); rays(ctx, 540, 330, 18, 1400, .9, t * .1);
  applyCam(ctx, cam, 1);
  ctx.fillStyle = '#7a3a5e'; ctx.fillRect(-600, 1230, 2300, 1200); line(ctx, -600, 1230, 1700, 1230, 8, 'rgba(40,10,30,.4)');
  const look = kf(t, [[3.05, 0], [3.3, 1], [3.85, 1], [4.1, 0]]);
  const duck = kf(t, [[3.0, 0], [3.25, 1], [3.9, 1], [4.25, 0]]);
  // shadow ghost behind
  drawStick(ctx, shadowMan({ x: 560, y: 1240 + duck * 560, s: 900, alpha: .9 - duck * .4, arms: { L: [.9 + Math.sin(t * 2) * .1, -2.1], R: [2.3 + Math.sin(t * 3) * .15, .5] }, legs: POSE.idle.legs, headTilt: Math.sin(t * 1.5) * .06 - .1, face: { eyes: 'smug' }, crown: { glow: (.8 + .2 * Math.sin(t * 4)) * (1 - duck), s: 1, a: 1 - duck } }));
  drawStick(ctx, C(EVERY, { x: 540, y: 1225, s: 620, bob: Math.sin(t * 3) * .004, headTilt: -look * .12, arms: { L: [.25, -.1], R: [.95, -2.1] },
    face: { eyes: 'normal', look: [look * .9, -look * .5], blink: blinkF(t), mouth: look > .5 ? 'flat' : 'smile', browUp: look, turn: look * .6 } }));
  const k = pop(t, .02, .4) * (1 - easeIn(clamp((t - 1.05) / .3)));
  if (k > .01) { burst(ctx, 540, 760, 330 * k, 16, '#e0392f', 7); bigText(ctx, 'অহংকার', 540, 760, 190, GOLD, k, -.04); }
});
// 1 — an old storybook opens
S(4.36, 7.1, 'whip', (ctx, lt, t) => {
  const cam = camAt(t, 540, 960, kf(lt, [[0, 1.0], [2.7, 1.12]]), 2);
  studio(ctx, '#6a4870', '#1c1220', 540, 900, 1300);
  applyCam(ctx, cam, 1);
  ctx.fillStyle = '#5a3420'; ctx.fillRect(-600, 1050, 2300, 1500); line(ctx, -600, 1050, 1700, 1050, 8, 'rgba(0,0,0,.4)');
  diya(ctx, 880, 1150, 1.0, t);
  const fl = ((t - 4.4) / .9) % 1;
  book(ctx, 500, 1170, 1.25, 1, t > 4.4 && t < 6.2 ? fl : 0, '#8e2f3a');
  // little drawing on the right page appears on "গল্প"
  const d = pop(t, 5.8, .4);
  if (d > .01) { ctx.save(); ctx.translate(500 + 190 * 1.25, 1170 - 110 * 1.25); ctx.scale(d, d); drawStick(ctx, C(RICH, { x: -50, y: 60, s: 110, shadow: false })); drawStick(ctx, C(TEACH, { x: 55, y: 60, s: 110, shadow: false })); ctx.restore(); }
  for (let i = 0; i < 6; i++) { const a = t * 1.3 + i; sparkle(ctx, 500 + Math.cos(a) * 330, 900 + Math.sin(a * 1.3) * 120, 18, .5 + .5 * Math.sin(t * 4 + i)); }
});
// 2 — "...make you think about yourself"
S(7.1, 11.16, 'whip', (ctx, lt, t) => {
  const cam = camAt(t, 540, 960, kf(t, [[7.1, 1.0], [11.1, 1.08]]));
  studio(ctx, '#bfe6ff', '#4f8fd0', 540, 700, 1400);
  applyCam(ctx, cam, 1); ctx.fillStyle = '#3d74b0'; ctx.fillRect(-600, 1220, 2300, 1300);
  const self = kf(t, [[7.1, 0], [7.4, 1], [8.3, 1], [8.6, 0]]);
  const scratch = kf(t, [[9.0, 0], [9.3, 1], [10.9, 1]]);
  const arms = { L: [.3, -.1], R: [.3, -.1] };
  if (self > 0) arms.R = { ik: [lerp(.3, -.02, self), lerp(-.3, -.5, self)], bend: 1 };
  if (scratch > 0) arms.L = { ik: [lerp(-.3, -.12, scratch), lerp(-.3, -.92 + Math.sin(t * 25) * .015 * scratch, scratch)], bend: -1 };
  drawStick(ctx, C(EVERY, { x: 400, y: 1215, s: 640, arms, headTilt: scratch * .08, face: { eyes: 'normal', look: scratch > .5 ? [.6, -.8] : [0, 0], blink: blinkF(t), mouth: scratch > .5 ? 'flat' : 'smile', browOne: scratch > .5 ? 1 : 0, browUp: self * .5 } }));
  const b = pop(t, 8.4, .4);
  bubble(ctx, 790, 470, 360, 300, 560, 640, b, true);
  qmark(ctx, 790, 470, 200, '#ffd23a', b, Math.sin(t * 3) * .1);
  if (t > 9.5) { const k = pop(t, 9.5, .3); qmark(ctx, 700, 420, 90, '#ff8a3a', k * .9, -.3); qmark(ctx, 880, 400, 70, '#ff6f91', k * .9, .3); }
});
// 3 — a town, two people
S(11.16, 13.6, 'whip', (ctx, lt, t) => {
  const cam = camAt(t, 540 + lt * 20, 900, kf(lt, [[0, 1.0], [2.4, 1.06]]));
  townBG(ctx, t, cam, { horizon: 1000, sun: [880, 260, 70] });
  applyCam(ctx, cam, 1);
  const w = clamp((t - 11.3) / 1.6);
  drawStick(ctx, C(RICH, { x: lerp(-60, 380, ease(w)), y: 1215, s: 230, legs: w < 1 ? walkLegs(t) : POSE.idle.legs, arms: w < 1 ? walkArms(t) : POSE.idle.arms, face: { eyes: 'smug', mouth: 'smirk', look: [1, 0] } }));
  drawStick(ctx, C(TEACH, { x: lerp(1140, 700, ease(w)), y: 1215, s: 230, flip: -1, legs: w < 1 ? walkLegs(t + 1) : POSE.idle.legs, arms: w < 1 ? walkArms(t + 1) : POSE.idle.arms, face: { eyes: 'normal', mouth: 'smile', look: [1, 0] } }));
});
// 4 — one was very rich
S(13.6, 15.6, 'whip', (ctx, lt, t) => {
  const sh = hitShake(t, 15.0, 18);
  const cam = withShake(camAt(t, 540, 920, kf(lt, [[0, 1.08], [2, 1.0]])), sh);
  applyCam(ctx, cam, .05); drawSky(ctx, '#56b8f5', '#e7f6ff', -500, 1100);
  applyCam(ctx, cam, .15); drawCloud(ctx, 200 + t * 5, 300, 100, 2); drawCloud(ctx, 900 + t * 4, 220, 80, 5);
  applyCam(ctx, cam, .45); mansion(ctx, 540, 1060, .95); tree(ctx, -40, 1070, 1.1, 3); tree(ctx, 1120, 1070, 1.1, 6);
  applyCam(ctx, cam, 1); ground(ctx, 1050, '#8bd06a', '#6cb348');
  const k = pop(t, 13.65, .45);
  drawStick(ctx, C(RICH, { x: 540, y: 1235, s: 560 * k, squash: lerp(.6, 1, k), arms: { L: [.25, -.1], R: [.9, -2.1] }, prop: canePropL, headTilt: -.06, face: { eyes: 'smug', mouth: t > 14.9 ? 'grin' : 'smirk', browAng: -.1 } }));
  if (t > 14.4) coinRain(ctx, t - 14.4, 30, 9, [-40, 1120], -200, 1700, 900);
  const b = pop(t, 15.0, .3); if (t < 15.5) burst(ctx, 540, 600, 330 * b, 14, 'rgba(255,214,60,.55)');
});
// 5 — the other, a simple teacher
S(15.6, 18.48, 'whip', (ctx, lt, t) => {
  const cam = camAt(t, 560, 900, kf(lt, [[0, 1.0], [2.8, 1.07]]));
  classroom(ctx, cam, t);
  applyCam(ctx, cam, 1);
  const turn = kf(t, [[17.2, 0], [17.5, 1]]);
  const write = Math.sin(t * 9) * .02 * (1 - turn);
  drawStick(ctx, C(TEACH, { x: 790, y: 1190, s: 620, flip: turn > .5 ? 1 : -1, prop: chalkProp,
    arms: { L: [.25, -.1], R: turn < .5 ? { ik: [.55 + write, -.95 + write], bend: -1 } : [2.4, .5] },
    face: { eyes: turn > .5 ? 'happy' : 'normal', mouth: 'smile', look: [turn > .5 ? 0 : 1, -.3] } }));
  // students (backs of heads, below the captions)
  for (const [x, c] of [[160, '#3a2418'], [420, '#1d1d24'], [680, '#4a2c1c'], [940, '#2a1d1a']]) { circle(ctx, x, 1640 + Math.sin(t * 2 + x) * 4, 130); fillStroke(ctx, c, 8); rrect(ctx, x - 150, 1740, 300, 400, 90); fillStroke(ctx, '#f4efe2', 8); }
});
// 6 — wealth, power, success
S(18.48, 22.3, 'whip', (ctx, lt, t) => {
  const cam = camAt(t, 540, 940, kf(lt, [[0, 1.0], [3.8, 1.05]]));
  studio(ctx, '#ffe7a3', '#a1458a', 540, 650, 1500);
  applyCam(ctx, cam, .3); rays(ctx, 540, 600, 16, 1400, .8, t * .12);
  applyCam(ctx, cam, 1); ctx.fillStyle = '#7a2f6a'; ctx.fillRect(-600, 1210, 2300, 1300);
  const a = pop(t, 19.8), b = pop(t, 20.5), c = pop(t, 21.4);
  if (a > .01) { ctx.save(); ctx.translate(215, 1205); ctx.scale(a, a); coinPile(ctx, 0, 0, .95); moneyBag(ctx, -40, -50, .7); moneyBag(ctx, 70, -30, .55); ctx.restore(); }
  if (b > .01) for (const [x, i] of [[820, 0], [960, 1]]) drawStick(ctx, C({ cols: ['#9aa3b0', '#9aa3b0'], hat: 'hair', belt: false }, { x, y: 1210, s: 240 * b, flip: -1, lean: kf(t, [[20.6, 0], [20.9, .55]]) + Math.sin(t * 4 + i) * .04, arms: { L: [.2, -.2], R: [.2, -.2] }, face: { eyes: 'happy', mouth: 'smile' } }));
  if (c > .01) { trophy(ctx, 250, 690, .9 * c); for (let i = 0; i < 4; i++) sparkle(ctx, 250 + Math.cos(t * 2 + i * 1.6) * 150, 560 + Math.sin(t * 2 + i * 1.6) * 90, 26 * c, c); }
  drawStick(ctx, C(RICH, { x: 560, y: 1205, s: 600, arms: POSE.hips.arms, headTilt: -.08 - c * .05, bob: Math.sin(t * 3) * .004, face: { eyes: 'smug', mouth: b > .5 ? 'grin' : 'smirk', browAng: -.12, look: [a > .5 && b < .5 ? -.8 : 0, 0] } }));
});
// 7 — so proud
S(22.3, 25.0, 'whip', (ctx, lt, t) => {
  const cam = camAt(t, 540, 960, kf(lt, [[0, 1.0], [2.7, 1.1]]));
  applyCam(ctx, cam, .05); drawSky(ctx, '#ff9e5e', '#ffe4a6', -400, 1700);
  applyCam(ctx, cam, .2); rays(ctx, 540, 1000, 20, 1600, 1, -t * .15, '255,250,210');
  applyCam(ctx, cam, 1);
  const puff = kf(t, [[22.8, 0], [23.3, 1, backOut]]);
  ctx.save(); ctx.translate(540, 1720); ctx.scale(1 + puff * .18, 1 + puff * .04); ctx.translate(-540, -1720);
  drawStick(ctx, C(RICH, { x: 540, y: 1720, s: 1100, shadow: false, headTilt: -.18 * puff, arms: POSE.hips.arms, face: { eyes: puff > .5 ? 'happy' : 'smug', mouth: 'smirk', browAng: -.15 } }));
  ctx.restore();
  for (let i = 0; i < 5; i++) sparkle(ctx, 540 + Math.cos(t * 1.5 + i * 1.25) * 430, 700 + Math.sin(t * 1.7 + i) * 260, 30 * puff, puff);
  const k = pop(t, 24.2, .35); if (k > .01) { bubble(ctx, 820, 330, 330, 230, 640, 520, k, true); drawCrown(ctx, 820, 385, 160 * k, { glow: .6 }); }
});
// 8 — no one bigger than him in the world
S(25.0, 27.72, 'whip', (ctx, lt, t) => {
  const sh = hitShake(t, 26.85, 26, .45);
  const cam = withShake(camAt(t, 540, kf(lt, [[0, 1050], [1.2, 940]]), kf(lt, [[0, 1.25], [1.3, 1.0]])), sh);
  studio(ctx, '#2b3a7a', '#0c1030', 540, 900, 1300);
  applyCam(ctx, cam, .2); for (let i = 0; i < 40; i++) { const R = rng(i + 5); circle(ctx, R() * 1300 - 110, R() * 1900, 2 + R() * 3); ctx.fillStyle = `rgba(255,255,255,${.5 + .5 * Math.sin(t * 3 + i)})`; ctx.fill(); }
  applyCam(ctx, cam, 1);
  globe(ctx, 540, 1330, 360, t);
  for (const [a, i] of [[-1.05, 0], [-.6, 1], [.6, 2], [1.05, 3]]) { ctx.save(); ctx.translate(540 + Math.sin(a) * 360, 1330 - Math.cos(a) * 360); ctx.rotate(a); drawStick(ctx, C({ cols: [['#3fa35b', '#e0392f', '#2f63c9', '#f2b52a'][i], ['#3fa35b', '#e0392f', '#2f63c9', '#f2b52a'][i]], hat: 'hair', belt: false }, { x: 0, y: 0, s: 90, face: { eyes: 'wide', mouth: 'o', look: [0, -1] }, arms: POSE.handsUp.arms })); ctx.restore(); }
  const stomp = kf(t, [[26.55, 0], [26.75, -.12], [26.85, 0]]);
  drawStick(ctx, C(RICH, { x: 540, y: 975, s: 560, arms: POSE.hips.arms, legs: { L: [.14, -.04], R: [.14 + stomp * 4, -.04] }, headTilt: -.12, face: { eyes: 'smug', mouth: 'grin', browAng: -.15 } }));
  if (t > 26.85 && t < 27.4) { const p = (t - 26.85) / .55; puff(ctx, 400 - p * 120, 985, 50 + p * 30, t, '#f3efe6', 3, 1 - p); puff(ctx, 690 + p * 120, 985, 50 + p * 30, t, '#f3efe6', 4, 1 - p); }
});
// 9 — the teacher: "I am not proud"
S(27.72, 31.88, 'whip', (ctx, lt, t) => {
  const cam = camAt(t, 540, 940, kf(lt, [[0, 1.0], [4.1, 1.06]]));
  plainRoom(ctx, cam, '#d9ead3', '#b98352', 1200);
  applyCam(ctx, cam, .3); closedBook(ctx, 860, 1000, .5, '#2f63c9', .1); closedBook(ctx, 930, 1010, .45, '#e0392f', -.05);
  applyCam(ctx, cam, 1);
  const chest = kf(t, [[30.3, 0], [30.6, 1]]);
  const talking = between(t, 30.5, 31.85);
  drawStick(ctx, C(TEACH, { x: 360, y: 1205, s: 640, prop: bookProp(), arms: { L: [.5, -1.4], R: chest > 0 ? { ik: [lerp(.3, .0, chest), lerp(-.3, -.5, chest)], bend: 1 } : [.3, -.1] }, headTilt: .05 * chest,
    face: { eyes: chest > .5 && !talking ? 'happy' : 'normal', blink: blinkF(t), mouth: spk(t, talking), look: [.5, 0] } }));
  const b = pop(t, 30.5, .35);
  bubble(ctx, 770, 520, 380, 320, 540, 760, b, false);
  if (b > .01) { ctx.save(); ctx.translate(770, 520); ctx.scale(b, b); drawCrown(ctx, 0, 70, 200, {}); redX(ctx, 0, 0, .9, clamp((t - 31.2) / .3)); ctx.restore(); }
});
// 10 — everything is temporary
S(31.88, 36.24, 'whip', (ctx, lt, t) => {
  const cam = camAt(t, 540, 930, kf(lt, [[0, 1.02], [4.3, 1.1]]));
  studio(ctx, '#d8f3ef', '#3d8d8a', 540, 700, 1400);
  applyCam(ctx, cam, 1); ctx.fillStyle = '#2f6e6b'; ctx.fillRect(-600, 1200, 2300, 1300);
  hourglass(ctx, 560, 800, .95, clamp((t - 31.9) / 4.3), t);
  const wilt = kf(t, [[33.6, 0], [35.6, 1]]);
  const lost = Math.floor(kf(t, [[34.6, 0], [35.8, 6]], x => x));
  flower(ctx, 900, 1150, .9, wilt, lost, t);
  for (let i = 0; i < lost; i++) { const ft = t - (34.6 + i * .2); if (ft > 0) fallingPetal(ctx, 900 + Math.sin(ft * 3 + i) * 60 + i * 12, 880 + ft * 220, 22, ft * 4 + i, mix('#ff6f91', '#8a6a5a', wilt), clamp(1 - ft / 1.6)); }
  drawStick(ctx, C(TEACH, { x: 190, y: 1200, s: 420, arms: { L: [.3, -.1], R: [1.6 + Math.sin(t * 2) * .05, -.2] }, face: { eyes: 'normal', mouth: spk(t, between(t, 31.9, 35.9)), look: [.7, -.2], blink: blinkF(t, 1) } }));
});
// 11 — an old sadhu comes to town
S(36.24, 39.24, 'whip', (ctx, lt, t) => {
  const w = clamp((t - 36.3) / 2.4);
  const cam = camAt(t, lerp(700, 600, w), 900, kf(lt, [[0, 1.05], [3, 1.0]]));
  townBG(ctx, t, cam, { horizon: 1000, sun: [300, 280, 80], sunPow: 1.1, skyTop: '#ffb36b', skyBot: '#fff0c9' });
  applyCam(ctx, cam, 1);
  const x = lerp(1180, 640, ease(w));
  const moving = w < 1;
  drawStick(ctx, C(SADHU, { x, y: 1235, s: 600, flip: -1, prop: staffProp(), legs: moving ? walkLegs(t, 6, .35) : POSE.idle.legs, robeSway: moving ? Math.sin(t * 6) * .02 : 0,
    arms: { L: moving ? [.3 + Math.sin(t * 6) * .2, -.2] : [.3, -.1], R: [.55, -1.1] }, bob: moving ? Math.abs(Math.sin(t * 6)) * -.01 : 0, face: { eyes: 'happy', mouth: 'smile' } }));
  for (let i = 0; i < 4; i++) { const pt = (t * 1.5 + i * .25) % 1; puff(ctx, x + 120 + pt * 160, 1225 - pt * 30, 22 + pt * 30, t, '#e9d6b5', i + 2, (1 - pt) * .8 * (moving ? 1 : 0)); }
});
// 12 — he asks both a question
S(39.24, 41.55, 'whip', (ctx, lt, t) => {
  const cam = camAt(t, 540, 900, kf(lt, [[0, 1.0], [2.3, 1.05]]));
  townBG(ctx, t, cam, { horizon: 1000, sun: [880, 240, 70] });
  applyCam(ctx, cam, 1);
  drawStick(ctx, C(SADHU, { x: 540, y: 1150, s: 520, prop: staffProp(), arms: { L: [.3, -.1], R: [.55, -1.1] }, face: { eyes: 'normal', mouth: spk(t, between(t, 40.0, 41.4)), blink: blinkF(t) } }));
  drawStick(ctx, C(RICH, { x: 190, y: 1235, s: 500, arms: POSE.hips.arms, face: { eyes: 'smug', mouth: 'smirk', look: [.8, -.2] } }));
  drawStick(ctx, C(TEACH, { x: 890, y: 1235, s: 500, flip: -1, arms: { L: [.3, -.1], R: [.3, -.1] }, prop: bookProp(), face: { eyes: 'normal', mouth: 'smile', look: [.8, -.2], blink: blinkF(t, 1.5) } }));
  qmark(ctx, 540, 330, 260, '#ffd23a', pop(t, 40.3, .4), Math.sin(t * 4) * .12);
});
// 13 — "who is man's biggest enemy?"
S(41.55, 45.4, 'whip', (ctx, lt, t) => {
  const cam = camAt(t, 540, 960, kf(lt, [[0, 1.0], [3.8, 1.08]]));
  studio(ctx, '#ffe2b0', '#d0682e', 540, 700, 1400);
  applyCam(ctx, cam, .3); rays(ctx, 540, 760, 14, 1400, .7, t * .08);
  applyCam(ctx, cam, 1);
  const raise = kf(t, [[41.6, 0], [41.9, 1]]);
  drawStick(ctx, C(SADHU, { x: 540, y: 1790, s: 1300, shadow: false, arms: { L: [.3, -.1], R: [lerp(.3, 1.9, raise), lerp(-.1, 1.15, raise)] }, headTilt: Math.sin(t * 1.3) * .03, face: { eyes: 'normal', mouth: spk(t, between(t, 41.55, 45.1)), blink: blinkF(t, .4), browUp: .5, look: [0, 0] } }));
  const k = pop(t, 44.2, .4);
  bubble(ctx, 830, 330, 360, 330, 690, 560, k, true);
  if (k > .01) { ctx.save(); ctx.translate(830, 400); ctx.scale(k, k); drawStick(ctx, shadowMan({ x: 0, y: 70, s: 230, face: { eyes: 'smug' } })); qmark(ctx, 0, -70, 110, '#ffd23a', 1); ctx.restore(); }
});
// 14 — rich man: "poverty"
S(45.4, 47.8, 'whip', (ctx, lt, t) => {
  const cam = camAt(t, 540, 940, kf(lt, [[0, 1.0], [2.4, 1.06]]));
  studio(ctx, '#f3e3ff', '#7a4bc4', 400, 700, 1400);
  applyCam(ctx, cam, 1); ctx.fillStyle = '#5a3394'; ctx.fillRect(-600, 1220, 2300, 1300);
  const scared = t > 46.6;
  drawStick(ctx, C(RICH, { x: 340, y: 1215, s: 640, arms: scared ? { L: { ik: [-.25, -.62], bend: -1 }, R: { ik: [.25, -.62], bend: 1 } } : POSE.hips.arms, bob: scared ? Math.sin(t * 40) * .004 : 0, face: { eyes: scared ? 'wide' : 'normal', mouth: spk(t, between(t, 46.5, 47.6), 'o', scared ? 'frown' : 'smirk'), browAng: scared ? .3 : 0, look: [.7, -.4] } }));
  if (scared) sweat(ctx, 450, 640, 26);
  const k = pop(t, 46.7, .4); bubble(ctx, 780, 500, 420, 380, 560, 760, k, true);
  if (k > .01) { ctx.save(); ctx.translate(780, 530); ctx.scale(k, k); potIcon(ctx, 0, 0, 1.1); ctx.restore(); }
});
// 15 — teacher: "ignorance"
S(47.8, 50.24, 'whip', (ctx, lt, t) => {
  const cam = camAt(t, 540, 940, kf(lt, [[0, 1.0], [2.4, 1.06]]));
  studio(ctx, '#e3f5ff', '#2f7ab0', 700, 700, 1400);
  applyCam(ctx, cam, 1); ctx.fillStyle = '#285f8a'; ctx.fillRect(-600, 1220, 2300, 1300);
  drawStick(ctx, C(TEACH, { x: 740, y: 1215, s: 640, flip: -1, prop: bookProp(), arms: { L: [.5, -1.4], R: [1.9, 1.15] }, face: { eyes: 'normal', mouth: spk(t, between(t, 48.8, 49.9)), browAng: -.1, look: [.6, -.4], blink: blinkF(t) } }));
  const k = pop(t, 48.9, .4); bubble(ctx, 310, 500, 420, 380, 540, 760, k, true);
  if (k > .01) { ctx.save(); ctx.translate(310, 520); ctx.scale(k, k); cloudHead(ctx, 0, 0, 1.1, t); ctx.restore(); }
});
// 16 — sadhu smiles: "both of you are wrong"
S(50.24, 54.04, 'whip', (ctx, lt, t) => {
  const sh = hitShake(t, 53.25, 20);
  const cam = withShake(camAt(t, 540, 930, kf(lt, [[0, 1.0], [3.8, 1.06]])), sh);
  studio(ctx, '#fff3d6', '#e08a3a', 540, 760, 1400);
  applyCam(ctx, cam, 1); ctx.fillStyle = '#b8652a'; ctx.fillRect(-600, 1225, 2300, 1300);
  drawStick(ctx, C(SADHU, { x: 540, y: 1220, s: 640, prop: staffProp(), arms: { L: [.3, -.1], R: [.55, -1.1] }, face: { eyes: t > 50.6 && t < 52.1 ? 'happy' : 'normal', mouth: spk(t, between(t, 52.1, 53.8), 'o', t > 50.6 ? 'grin' : 'smile'), blink: blinkF(t) } }));
  const k = pop(t, 50.4, .4);
  bubble(ctx, 220, 470, 300, 270, 380, 640, k, true); bubble(ctx, 860, 470, 300, 270, 700, 640, k, true);
  if (k > .01) { ctx.save(); ctx.translate(220, 490); ctx.scale(k * .75, k * .75); potIcon(ctx, 0, 0, 1); ctx.restore(); ctx.save(); ctx.translate(860, 490); ctx.scale(k * .75, k * .75); cloudHead(ctx, 0, 0, 1, t); ctx.restore(); }
  const x = clamp((t - 53.2) / .25); redX(ctx, 220, 480, 1.0, x); redX(ctx, 860, 480, 1.0, x);
});
// 17 — the biggest enemy is one's own pride
S(54.04, 58.48, 'whip', (ctx, lt, t) => {
  const sh = hitShake(t, 57.25, 30, .5);
  const z = kf(t, [[54.1, 1.0], [56.9, 1.3], [57.25, 1.18, backOut]]);
  const cam = withShake(camAt(t, 540, kf(t, [[54.1, 960], [56.9, 1020]]), z), sh);
  studio(ctx, '#3a2a5a', '#0d0818', 540, 1000, 1200);
  applyCam(ctx, cam, 1);
  drawStick(ctx, C(EVERY, { x: 540, y: 1500, s: 900, shadow: false, arms: { L: [.3, -.1], R: [.3, -.1] }, face: { eyes: t > 57.2 ? 'wide' : 'normal', look: [0, .6], blink: blinkF(t), mouth: t > 57.2 ? 'o' : 'flat' } }));
  // x-ray window into the chest
  const xr = clamp((t - 54.6) / .6);
  if (xr > 0) {
    const cx = 540, cy = 1500 - .44 * 900, r = 165 * backOut(xr);
    ctx.save(); circle(ctx, cx, cy, r); ctx.fillStyle = '#140a22'; ctx.fill(); ctx.clip();
    const g = ctx.createRadialGradient(cx, cy, 10, cx, cy, r); g.addColorStop(0, 'rgba(255,190,60,.35)'); g.addColorStop(1, 'rgba(255,190,60,0)'); ctx.fillStyle = g; ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    drawStick(ctx, shadowMan({ x: cx, y: cy + 125, s: 215 + kf(t, [[56.6, 0], [57.2, 35]]), arms: POSE.hips.arms, face: { eyes: 'smug' }, crown: { glow: 1, s: 1.1 } }));
    ctx.restore(); circle(ctx, cx, cy, r); ctx.lineWidth = 8; ctx.strokeStyle = '#ffd23a'; ctx.stroke();
  }
  const k = pop(t, 57.2, .4);
  applyCam(ctx, { x: 540, y: 960, z: 1, r: 0 }, 1);
  if (k > .01) { burst(ctx, 540, 330, 300 * k, 16, '#e0392f', 7); bigText(ctx, 'অহংকার', 540, 330, 150, GOLD, k, -.04); }
});
// 18 — the teacher objects at once
S(58.48, 60.75, 'whip', (ctx, lt, t) => {
  const cam = camAt(t, 540, 920, kf(lt, [[0, 1.0], [2.2, 1.08]]));
  townBG(ctx, t, cam, { horizon: 1000, sun: [880, 240, 70] });
  applyCam(ctx, cam, 1);
  drawStick(ctx, C(SADHU, { x: 1000, y: 1235, s: 560, flip: -1, prop: staffProp(), arms: { L: [.3, -.1], R: [.55, -1.1] }, face: { eyes: 'normal', mouth: 'smile', look: [0, 0] } }));
  const whirl = kf(t, [[58.6, 0], [58.85, 1]]);
  const angry = t > 59.0;
  drawStick(ctx, C(TEACH, { x: 400, y: 1235, s: 620, flip: whirl > .5 ? 1 : -1, squash: 1 - Math.sin(whirl * Math.PI) * .12, arms: angry ? { L: POSE.hips.arms.L, R: [1.9 + Math.sin(t * 14) * .12, 1.15] } : POSE.idle.arms, bob: angry ? Math.abs(Math.sin(t * 10)) * -.015 : 0,
    face: { eyes: 'normal', browAng: angry ? -.45 : 0, mouth: spk(t, between(t, 59.7, 60.7), 'teeth', 'flat'), look: [.8, 0] } }));
  if (angry) for (let i = 0; i < 2; i++) { const p = ((t * 1.6) + i * .5) % 1; puff(ctx, 400 + (i ? 70 : -70) + (i ? 1 : -1) * p * 60, 760 - p * 120, 24 + p * 20, t, '#ffffff', i + 1, 1 - p); }
});
// 19 — "but sir, there's no pride in me!"
S(60.75, 64.08, 'whip', (ctx, lt, t) => {
  const sh = hitShake(t, 63.1, 22);
  const cam = withShake(camAt(t, 540, 960, kf(lt, [[0, 1.0], [3.3, 1.07]])), sh);
  studio(ctx, '#ffe0d0', '#c0443e', 540, 760, 1400);
  applyCam(ctx, cam, 1);
  const chest = kf(t, [[62.3, 0], [62.55, 1]]);
  drawStick(ctx, C(TEACH, { x: 540, y: 1680, s: 1180, shadow: false, arms: { L: chest > 0 ? { ik: [lerp(-.3, .02, chest), lerp(-.3, -.5, chest)], bend: -1 } : [.3, -.1], R: [1.9 + Math.sin(t * 12) * .1 * (1 - chest), 1.15] },
    headTilt: Math.sin(t * 7) * .02, face: { eyes: t > 63.0 ? 'wide' : 'normal', browAng: -.35, mouth: spk(t, between(t, 60.8, 63.8), 'teeth', 'flat'), blink: blinkF(t) } }));
  const k = pop(t, 63.1, .35); if (k > .01) { burst(ctx, 870, 330, 150 * k, 12, '#ffd23a', 3); bigText(ctx, '!', 870, 335, 170, '#e0392f', k, .1, .12, 'Poppins', 700); }
});
// 20 — the sadhu is silent a while
S(64.08, 66.4, 'whip', (ctx, lt, t) => {
  const cam = camAt(t, 540, 930, kf(lt, [[0, 1.08], [2.3, 1.02]]), 2);
  townBG(ctx, t, cam, { horizon: 1000, sun: [880, 240, 70] });
  applyCam(ctx, cam, 1);
  drawStick(ctx, C(SADHU, { x: 540, y: 1235, s: 640, prop: staffProp(), arms: { L: [.3, -.1], R: [.55, -1.1] }, robeSway: Math.sin(t * 2) * .015, face: { eyes: 'happy', mouth: 'smile' } }));
  for (let i = 0; i < 5; i++) { const p = ((t - 64) * .45 + i * .2) % 1; leaf(ctx, -80 + p * 1300, 420 + i * 140 + Math.sin(p * 9 + i) * 60, .7, p * 8 + i); }
  bubble(ctx, 820, 430, 300, 180, 640, 560, pop(t, 64.4, .35), false);
  for (let i = 0; i < 3; i++) { const k = pop(t, 64.7 + i * .45, .25); if (k > .01) { circle(ctx, 750 + i * 70, 430, 20 * k); ctx.fillStyle = INK; ctx.fill(); } }
});
// 21 — "you are so sure there's no pride in you..."
S(66.4, 70.1, 'whip', (ctx, lt, t) => {
  const cam = camAt(t, 540, 930, kf(lt, [[0, 1.0], [3.7, 1.07]]));
  townBG(ctx, t, cam, { horizon: 1000, sun: [880, 240, 70] });
  applyCam(ctx, cam, 1);
  const pt = kf(t, [[66.5, 0], [66.8, 1]]);
  drawStick(ctx, C(SADHU, { x: 260, y: 1235, s: 620, prop: (c, k, h, a) => { if (k === 'L') staffProp()(c, 'R', h, a); }, arms: { L: [.55, -1.1], R: [lerp(.3, 1.55, pt), lerp(-.1, -.05, pt)] }, face: { eyes: 'normal', mouth: spk(t, between(t, 66.5, 70.0)), look: [.8, 0], blink: blinkF(t) } }));
  const sure = t > 69.1;
  drawStick(ctx, C(TEACH, { x: 820, y: 1235, s: 600, flip: -1, headTilt: sure ? .12 : 0, arms: sure ? { L: { ik: [.12, -.42], bend: 1 }, R: { ik: [-.12, -.45], bend: -1 } } : POSE.idle.arms, face: { eyes: sure ? 'happy' : 'normal', mouth: sure ? 'smirk' : 'smile', look: [.8, 0] } }));
  if (sure) { const k = pop(t, 69.2, .3); checkMark(ctx, 860, 430, .9 * k, clamp((t - 69.3) / .4)); }
});
// 22 — "...isn't that itself your pride?" (his shadow wears a crown)
S(70.1, 72.48, 'whip', (ctx, lt, t) => {
  const cam = camAt(t, 540, 900, kf(lt, [[0, 1.0], [2.3, 1.06]]));
  plainRoom(ctx, cam, '#f0d9b5', '#9c6b43', 1230);
  applyCam(ctx, cam, 1);
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; const g = ctx.createRadialGradient(150, 500, 50, 150, 500, 1300); g.addColorStop(0, 'rgba(255,230,170,.35)'); g.addColorStop(1, 'rgba(255,230,170,0)'); ctx.fillStyle = g; ctx.fillRect(-600, -300, 2300, 2300); ctx.restore();
  const cr = pop(t, 70.6, .45);
  ctx.save(); ctx.globalAlpha = .55; ctx.translate(740, 1225); ctx.transform(1, 0, -.18, 1, 0, 0); ctx.translate(-740, -1225);
  drawStick(ctx, shadowMan({ sil: '#5a3a2a', eyesGlow: false, x: 740, y: 1225, s: 860, arms: POSE.hips.arms })); ctx.restore();
  if (cr > .01) drawCrown(ctx, 740 + .18 * (1225 - 343), 343, 215 * cr, { glow: .9 * (t > 71.4 ? 1 : .4), a: .95 });
  const shock = t > 71.4;
  drawStick(ctx, C(TEACH, { x: 330, y: 1225, s: 600, arms: { L: { ik: [.12, -.42], bend: 1 }, R: { ik: [-.12, -.45], bend: -1 } }, face: { eyes: shock ? 'wide' : 'happy', mouth: shock ? 'o' : 'smile', look: [.8, -.2] } }));
  if (t > 71.4) { const s2 = pop(t, 71.4, .3); sparkle(ctx, 1000, 300, 60 * s2, s2); }
});
// 23 — no answer
S(72.48, 75.24, 'whip', (ctx, lt, t) => {
  const cam = camAt(t, 540, 960, kf(lt, [[0, 1.0], [2.7, 1.1]]), 2);
  studio(ctx, '#d8dde8', '#5b6577', 540, 760, 1300);
  applyCam(ctx, cam, 1);
  drawStick(ctx, C(TEACH, { x: 540, y: 1620, s: 1100, shadow: false, arms: { L: [.3, -.1], R: [.3, -.1] }, face: { eyes: t > 74.2 ? 'half' : 'wide', mouth: Math.floor(t * 2.5) % 3 === 0 ? 'o' : 'flat', look: [0, .2] } }));
  sweat(ctx, 720, 640 + ((t - 72.5) * 60) % 120, 38, 1);
  const k = pop(t, 72.9, .3) * (1 - clamp((t - 74.6) / .4));
  bubble(ctx, 820, 330, 280, 170, 660, 470, k, false);
  if (k > .01) for (let i = 0; i < 3; i++) { circle(ctx, 755 + i * 65, 330, 17 * k); ctx.fillStyle = INK; ctx.fill(); }
});
// 24 — to the rich man: "you are proud of your wealth"
S(75.24, 80.28, 'whip', (ctx, lt, t) => {
  const sh = hitShake(t, 79.45, 22);
  const cam = withShake(camAt(t, kf(t, [[75.3, 420], [77.0, 660]]), 920, kf(lt, [[0, 1.05], [5, 1.0]])), sh);
  townBG(ctx, t, cam, { horizon: 1000, sun: [880, 240, 70] });
  applyCam(ctx, cam, 1);
  const turn = t > 76.6;
  drawStick(ctx, C(SADHU, { x: 280, y: 1235, s: 600, flip: turn ? 1 : -1, prop: staffProp(), arms: { L: [.3, -.1], R: turn && t > 78 ? [1.5, -.1] : [.55, -1.1] }, face: { eyes: 'normal', mouth: spk(t, between(t, 78.0, 80.1)), look: [.8, 0] } }));
  if (t > 78.6) { const k = pop(t, 78.6, .35); ctx.save(); ctx.translate(980, 1225); ctx.scale(k, k); coinPile(ctx, 0, 0, .8); ctx.restore(); }
  const drop = kf(t, [[79.2, 1], [79.45, 0, easeIn]]);
  drawStick(ctx, C(RICH, { x: 740, y: 1235, s: 640, hat: drop < 1 ? 'slick' : 'tophat', arms: POSE.hips.arms, headTilt: -.1, face: { eyes: 'smug', mouth: 'grin', browAng: -.12, look: [-.6, 0] }, crown: t > 79.0 ? { lift: drop * 1.0, glow: 1, s: 1.15 } : null }));
  if (t > 79.45 && t < 80.2) for (let i = 0; i < 6; i++) sparkle(ctx, 740 + Math.cos(i) * 220, 380 + Math.sin(i * 2) * 90, 30, 1 - (t - 79.45) / .75);
});
// 25 — "...and this man is proud that he is not proud"
S(80.28, 84.4, 'whip', (ctx, lt, t) => {
  const cam = camAt(t, 560, 930, kf(lt, [[0, 1.0], [4.1, 1.08]]));
  studio(ctx, '#efe6ff', '#6a55b8', 600, 700, 1400);
  applyCam(ctx, cam, 1); ctx.fillStyle = '#4e3f8f'; ctx.fillRect(-600, 1230, 2300, 1300);
  drawStick(ctx, C(SADHU, { x: 170, y: 1225, s: 520, prop: staffProp(), arms: { L: [.3, -.1], R: [1.45, -.15] }, face: { eyes: 'normal', mouth: spk(t, between(t, 80.3, 84.1)), look: [.8, 0] } }));
  const g1 = clamp((t - 81.5) / .5), g2 = t > 82.8 ? 1 : 0;
  drawStick(ctx, C(TEACH, { x: 680, y: 1225, s: 660, arms: { L: { ik: [-.02, -.55], bend: -1 }, R: { ik: [.02, -.55], bend: 1 } }, headTilt: .06, face: { eyes: 'happy', mouth: 'smile' },
    crown: g1 > 0 ? { ghost: true, a: g1 * (.75 + .25 * Math.sin(t * 6)), s: 1.15, lift: .02 } : null }));
  if (g2) { const k = pop(t, 82.8, .3); for (let i = 0; i < 4; i++) sparkle(ctx, 680 + Math.cos(i * 1.6 + t) * 170, 340 + Math.sin(i * 1.6 + t) * 60, 26 * k, k); }
});
// 26 — the only difference: one can be seen
S(84.4, 89.55, 'whip', (ctx, lt, t) => {
  const cam = camAt(t, 540, 950, kf(lt, [[0, 1.0], [5.1, 1.04]]), 2);
  applyCam(ctx, cam, .2); ctx.fillStyle = '#ffd98a'; ctx.fillRect(-900, -900, 1440, 3800); ctx.fillStyle = '#cfc4f5'; ctx.fillRect(540, -900, 1500, 3800);
  applyCam(ctx, cam, 1); ctx.fillStyle = '#c98f2e'; ctx.fillRect(-600, 1195, 1140, 1300); ctx.fillStyle = '#7f6cc4'; ctx.fillRect(540, 1195, 1200, 1300);
  const dv = clamp((t - 85.3) / .4);
  ctx.save(); ctx.beginPath(); ctx.moveTo(540, -200); for (let i = 0; i <= 12; i++) ctx.lineTo(540 + (i % 2 ? 30 : -30) * dv, -200 + i * 230 * dv + (1 - dv) * 0); ctx.lineWidth = 14; ctx.strokeStyle = INK; ctx.stroke(); ctx.lineWidth = 6; ctx.strokeStyle = '#fff'; ctx.stroke(); ctx.restore();
  const vis = t > 87.5;
  drawStick(ctx, C(RICH, { x: 270, y: 1190, s: 440, hat: 'slick', arms: POSE.hips.arms, headTilt: -.08, face: { eyes: 'smug', mouth: 'grin' }, crown: { glow: vis ? 1 : .5, s: 1.15 } }));
  drawStick(ctx, C(TEACH, { x: 810, y: 1190, s: 440, flip: -1, arms: { L: { ik: [-.02, -.55], bend: -1 }, R: { ik: [.02, -.55], bend: 1 } }, face: { eyes: 'happy', mouth: 'smile' }, crown: { ghost: true, a: .7, s: 1.15 } }));
  const e = clamp((t - 87.6) / .35);
  if (t > 87.4) { eyeIcon(ctx, 270, 330, .75 * pop(t, 87.4, .3), e); for (let i = 0; i < 3; i++) line(ctx, 270 + (i - 1) * 50, 420, 270 + (i - 1) * 30, 520, 8, `rgba(255,255,255,${e * .8})`); }
});
// 27 — the other's pride is invisible to his own eyes
S(89.55, 93.56, 'whip', (ctx, lt, t) => {
  const cam = camAt(t, 540, 930, kf(lt, [[0, 1.0], [4, 1.07]]));
  studio(ctx, '#efe6ff', '#5a49a8', 540, 700, 1400);
  applyCam(ctx, cam, 1); ctx.fillStyle = '#463a86'; ctx.fillRect(-600, 1230, 2300, 1300);
  // he looks up / left / right; the crown slides out of his view each time
  const lk = t < 90.4 ? [0, 0] : t < 91.3 ? [0, -1] : t < 92.2 ? [-1, -.6] : [1, -.6];
  const dx = kf(t, [[90.4, 0], [90.6, .32], [91.3, .32], [91.5, .3], [92.2, .3], [92.4, -.32]]);
  drawStick(ctx, C(TEACH, { x: 540, y: 1225, s: 680, headTilt: lk[1] * .1 + lk[0] * .08, arms: { L: [.3, -.1], R: [.3, -.1] }, face: { eyes: 'normal', look: lk, mouth: 'flat', browUp: .6 },
    crown: { ghost: true, a: .85, s: 1.15, dx: lk[1] < 0 && lk[0] === 0 ? dx : dx, lift: lk[1] < 0 && lk[0] === 0 ? -.02 : 0 } }));
  const k = pop(t, 92.3, .35);
  if (k > .01) { ctx.save(); ctx.translate(850, 360); ctx.scale(k, k); eyeIcon(ctx, 0, 0, .6, .35); line(ctx, -110, 80, 110, -80, 26); line(ctx, -110, 80, 110, -80, 14, '#e53935'); ctx.restore(); }
});
// 28 — then the sadhu left
S(93.56, 95.72, 'whip', (ctx, lt, t) => {
  const cam = camAt(t, 540, 960, kf(lt, [[0, 1.0], [2.2, 1.05]]), 2);
  duskSky(ctx, cam, t, 1000);
  applyCam(ctx, cam, .4); silhouetteTown(ctx, 1000, '#5a3a5e');
  applyCam(ctx, cam, 1); ctx.fillStyle = '#4a2f4f'; ctx.fillRect(-600, 1000, 2300, 1500); road(ctx, 1060, 600);
  const w = clamp((t - 93.7) / 2.0);
  drawStick(ctx, C(SADHU, { sil: '#3a2238', x: lerp(540, 600, w), y: lerp(1220, 1120, w), s: lerp(330, 220, w), flip: 1, prop: staffProp(), legs: walkLegs(t, 6, .3), arms: { L: [.3, -.1], R: [.55, -1.1] }, shadow: false }));
  drawStick(ctx, C(RICH, { sil: '#26172a', x: 90, y: 1640, s: 820, flip: 1, shadow: false }));
  drawStick(ctx, C(TEACH, { sil: '#26172a', x: 1000, y: 1640, s: 820, flip: -1, shadow: false }));
});
// 29 — a question stayed with both
S(95.72, 99.2, 'whip', (ctx, lt, t) => {
  const cam = camAt(t, 540, 960, kf(lt, [[0, 1.0], [3.5, 1.06]]), 2);
  duskSky(ctx, cam, t, 1000);
  applyCam(ctx, cam, .4); silhouetteTown(ctx, 1000, '#6a4466');
  applyCam(ctx, cam, 1); ctx.fillStyle = '#5a3a55'; ctx.fillRect(-600, 1000, 2300, 1500);
  bench(ctx, 540, 1235, 1.05);
  const seat = 1235 - 92 * 1.05;
  drawStick(ctx, C(RICH, { x: 330, y: seat + .3 * 430, s: 430, legs: SITL, arms: { L: [.2, -.5], R: [.2, -.5] }, headTilt: .1, shadow: false, face: { eyes: 'half', mouth: 'flat', look: [.8, -.3] } }));
  drawStick(ctx, C(TEACH, { x: 750, y: seat + .3 * 430, s: 430, flip: -1, legs: SITL, arms: { L: [.2, -.5], R: [.2, -.5] }, headTilt: .1, shadow: false, face: { eyes: 'half', mouth: 'flat', look: [.8, -.3] } }));
  const k = pop(t, 97.8, .5);
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; const g = ctx.createRadialGradient(540, 520, 10, 540, 520, 300 * k + 1); g.addColorStop(0, 'rgba(255,220,120,.5)'); g.addColorStop(1, 'rgba(255,220,120,0)'); ctx.fillStyle = g; ctx.fillRect(140, 120, 800, 800); ctx.restore();
  qmark(ctx, 540, 520 + Math.sin(t * 2) * 18, 300, '#ffd23a', k, Math.sin(t * 1.5) * .08);
});
// 30 — are we truly free of pride?
S(99.2, 101.8, 'whip', (ctx, lt, t) => {
  const down = kf(t, [[100.6, 0], [101.2, 1]]);
  const cam = camAt(t, 540, lerp(900, 1180, down), kf(lt, [[0, 1.0], [2.6, 1.08]]));
  applyCam(ctx, cam, .1); drawSky(ctx, '#3ea6ee', '#d8f3ff', -500, 1200);
  applyCam(ctx, cam, .2); drawCloud(ctx, 200 + t * 8, 300, 110, 4); drawCloud(ctx, 880 + t * 5, 450, 80, 7);
  for (let i = 0; i < 3; i++) { const bx = 200 + i * 140 + ((t * 60) % 300), by = 260 + i * 40; ctx.beginPath(); ctx.moveTo(bx - 25, by); ctx.quadraticCurveTo(bx - 12, by - 14 + Math.sin(t * 9 + i) * 8, bx, by); ctx.quadraticCurveTo(bx + 12, by - 14 + Math.sin(t * 9 + i) * 8, bx + 25, by); ctx.lineWidth = 6; ctx.strokeStyle = INK; ctx.stroke(); }
  applyCam(ctx, cam, 1);
  ctx.beginPath(); ctx.moveTo(-600, 1260); ctx.quadraticCurveTo(540, 1080, 1700, 1260); ctx.lineTo(1700, 2600); ctx.lineTo(-600, 2600); ctx.closePath(); fillStroke(ctx, '#8bd06a', 8);
  drawStick(ctx, C(EVERY, { x: 540, y: 1140, s: 600, arms: POSE.handsUp.arms, legs: POSE.handsUp.legs, face: { eyes: 'happy', mouth: 'grin' }, bob: Math.sin(t * 3) * .005 }));
  chain(ctx, 590, 1132, 880, 1440, 11, 1);
  drawCrown(ctx, 900, 1500, 170, { glow: .5 });
});
// 31 — or hidden so deep we can't recognise it
S(101.8, 107.98, 'whip', (ctx, lt, t) => {
  const d = kf(t, [[102.9, 0], [105.2, 1]]);
  const cam = camAt(t, 540, lerp(900, 3150, d), kf(t, [[101.8, 1.0], [105.2, 1.0], [107.9, 1.12]]), 2);
  applyCam(ctx, cam, 1);
  drawSky(ctx, '#56b8f5', '#d8f3ff', -500, 1000);
  const layers = [['#8bd06a', 1000], ['#a9744a', 1060], ['#8a5a36', 1600], ['#6b4428', 2150], ['#4c2e1c', 2700], ['#2d1a12', 3150]];
  layers.forEach(([c, y], i) => { ctx.beginPath(); ctx.moveTo(-700, y); for (let x = -700; x <= 1800; x += 120) ctx.lineTo(x, y + Math.sin(x * .01 + i) * 18); ctx.lineTo(1800, 4600); ctx.lineTo(-700, 4600); ctx.closePath(); fillStroke(ctx, c, 8); });
  for (let i = 0; i < 40; i++) { const R = rng(i + 90); ellipse(ctx, R() * 1300 - 110, 1150 + R() * 2400, 18 + R() * 30, 12 + R() * 16, R() * 3); fillStroke(ctx, 'rgba(70,45,30,.6)', 4); }
  // searcher on the surface with a lantern
  drawStick(ctx, C(EVERY, { x: 540, y: 1005, s: 300, arms: { L: [.3, -.1], R: [1.3 + Math.sin(t * 2) * .2, -.6] }, prop: (c, k, h) => { if (k === 'R') drawLantern(c, h[0], h[1] + .06, .0011, 1, t); }, face: { eyes: 'normal', look: [Math.sin(t * 1.5), .5], mouth: 'flat' } }));
  // hidden crown with glowing eyes deep down
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; const g = ctx.createRadialGradient(540, 3380, 10, 540, 3380, 380); g.addColorStop(0, 'rgba(255,200,80,.6)'); g.addColorStop(1, 'rgba(255,200,80,0)'); ctx.fillStyle = g; ctx.fillRect(100, 2950, 900, 900); ctx.restore();
  drawStick(ctx, shadowMan({ x: 540, y: 3560, s: 300, arms: POSE.hips.arms, face: { eyes: 'smug' }, crown: { glow: 1, s: 1.1 } }));
  const q = pop(t, 106.3, .4); if (q > .01) qmark(ctx, 800, 3180, 160, '#ffd23a', q, .2);
});
// 32 — the deeper lesson
S(107.98, 110.48, 'whip', (ctx, lt, t) => {
  const cam = camAt(t, 540, 960, kf(lt, [[0, 1.05], [2.5, 1.0]]), 2);
  studio(ctx, '#4a2a3a', '#120a10', 540, 1000, 1200);
  applyCam(ctx, cam, 1);
  diya(ctx, 540, 1150, 1.5, t);
  const k1 = pop(t, 108.1, .4), k2 = pop(t, 108.7, .4);
  bigText(ctx, 'গল্পের', 540, 470, 150, '#fff', k1);
  bigText(ctx, 'গভীর শিক্ষা', 540, 660, 150, GOLD, k2);
});
// 33 — not only in wealth, beauty, knowledge or power
S(110.48, 116.1, 'whip', (ctx, lt, t) => {
  const cam = camAt(t, 540, 930, kf(lt, [[0, 1.0], [5.6, 1.04]]), 2);
  studio(ctx, '#fff4dc', '#e2a65a', 540, 700, 1400);
  applyCam(ctx, cam, 1);
  const T4 = [[111.4, 300, 560, '#ffe08a', (c) => { coinPile(c, 0, 90, .9); moneyBag(c, 40, 50, .55); }],
    [112.5, 780, 560, '#ffc7dd', (c) => handMirror(c, 0, 0, 1.05)],
    [113.5, 300, 1030, '#c9e4ff', (c) => closedBook(c, 0, 0, .85, '#2f63c9', -.1)],
    [114.4, 780, 1030, '#d9ccff', (c) => throne(c, 0, 140, .75)]];
  T4.forEach(([t0, x, y, col, icon]) => { const k = pop(t, t0, .4); if (k <= .01) return; tile(ctx, x, y, 420, 420, col, k); ctx.save(); ctx.translate(x, y); ctx.scale(k, k); icon(ctx); ctx.restore(); drawCrown(ctx, x + 150, y - 160, 110 * pop(t, t0 + .2, .35), { glow: .4 }); });
});
// 34 — sometimes in honesty, in sacrifice, even in humility
S(116.1, 121.9, 'whip', (ctx, lt, t) => {
  const cam = camAt(t, 540, 940, kf(lt, [[0, 1.0], [5.8, 1.05]]));
  studio(ctx, '#e6fff0', '#3e9a6a', 540, 700, 1400);
  applyCam(ctx, cam, 1); ctx.fillStyle = '#2f7a52'; ctx.fillRect(-600, 1200, 2300, 1300);
  const c1 = pop(t, 117.9, .35), c2 = pop(t, 119.5, .35), c3 = pop(t, 120.9, .35);
  scales(ctx, 130, 1195, .55, Math.sin(t * 2) * .05);
  drawStick(ctx, C({ cols: ['#e0392f', '#e0392f'], hat: 'hair', belt: false }, { x: 190, y: 1195, s: 400, flip: -1, arms: { L: [.3, -.1], R: [1.2, -.5] }, face: { eyes: c1 > .5 ? 'smug' : 'normal', mouth: c1 > .5 ? 'smirk' : 'smile' }, crown: c1 > .01 ? { s: c1, glow: .5, lift: .02 } : null }));
  drawStick(ctx, C({ cols: ['#f2b52a', '#f2b52a'], hat: 'hair', belt: false }, { x: 500, y: 1195, s: 400, arms: { L: [.3, -.1], R: [1.35, -.3] }, prop: (c, k, h) => { if (k === 'R') gift(c, h[0] + .06, h[1] + .05, .0016); }, face: { eyes: c2 > .5 ? 'smug' : 'happy', mouth: c2 > .5 ? 'smirk' : 'smile' }, crown: c2 > .01 ? { s: c2, glow: .5, lift: .02 } : null }));
  drawStick(ctx, C({ cols: ['#7a4bc4', '#7a4bc4'], hat: 'hair', belt: false }, { x: 900, y: 1195, s: 400, flip: -1, lean: .28, headTilt: .15, arms: { L: { ik: [-.02, -.55], bend: -1 }, R: { ik: [.02, -.55], bend: 1 } }, face: { eyes: 'happy', mouth: 'smile' }, crown: c3 > .01 ? { s: c3, glow: .5, lift: .02, rot: -.2 } : null }));
});
// 35 — people easily see others' pride
S(121.9, 125.0, 'whip', (ctx, lt, t) => {
  const cam = camAt(t, 540, 930, kf(lt, [[0, 1.0], [3.1, 1.05]]));
  townBG(ctx, t, cam, { horizon: 1000, sun: [880, 240, 70] });
  applyCam(ctx, cam, 1);
  const lol = t > 124.3;
  drawStick(ctx, C(RICH, { cols: ['#9b6bd6', '#9b6bd6'], hat: 'slick', lapel: false, tie: false, chain: false, mustache: false, x: 900, y: 1120, s: 230, flip: -1, legs: walkLegs(t, 5, .3), arms: POSE.hips.arms, headTilt: -.12, face: { eyes: 'smug', mouth: 'smirk' }, crown: { s: 1.3, glow: .8 } }));
  drawStick(ctx, C(EVERY, { x: 330, y: 1230, s: 620, arms: { L: lol ? [1.4, -.2] : { ik: [-.05, -.74], bend: -1 }, R: lol ? [.3, -.1] : { ik: [.12, -.74], bend: 1 } }, headTilt: lol ? Math.sin(t * 20) * .05 : 0, face: { eyes: lol ? 'happy' : 'normal', look: [1, 0], mouth: lol ? 'grin' : 'flat' } }));
  if (!lol) drawBino(ctx, 330 + .03 * 620, 1230 - .77 * 620, 620);
  if (lol) { const k = pop(t, 124.3, .3); bigText(ctx, 'হা হা', 360, 380, 100, '#fff', k, -.1); }
});
// 36 — but can't recognise their own
S(125.0, 127.64, 'whip', (ctx, lt, t) => {
  const pull = kf(t, [[125.1, 0], [125.9, 1]]);
  const cam = camAt(t, lerp(380, 540, pull), lerp(760, 900, pull), lerp(2.0, 1.0, pull));
  townBG(ctx, t, cam, { horizon: 1000, sun: [880, 240, 70] });
  applyCam(ctx, cam, 1);
  drawStick(ctx, C(RICH, { cols: ['#9b6bd6', '#9b6bd6'], hat: 'slick', lapel: false, tie: false, chain: false, mustache: false, x: 900, y: 1120, s: 230, flip: -1, legs: walkLegs(t, 5, .3), arms: POSE.hips.arms, headTilt: -.12, face: { eyes: 'smug', mouth: 'smirk' }, crown: { s: 1.3, glow: .8 } }));
  drawStick(ctx, C(EVERY, { x: 330, y: 1230, s: 620, arms: { L: [1.4, -.2], R: [.3, -.1] }, face: { eyes: 'happy', look: [1, 0], mouth: 'grin' }, crown: { s: 2.0, glow: t > 126.4 ? 1 : .5, lift: .05 } }));
  if (t > 126.4) { const k = pop(t, 126.4, .3); sparkle(ctx, 330 + 140, 1230 - 620 * 1.45, 60 * k, k); }
});
// 37 — the strangest thing about pride
S(127.64, 131.0, 'whip', (ctx, lt, t) => {
  const cam = camAt(t, 540, 960, kf(lt, [[0, 1.0], [3.3, 1.15]]), 2);
  studio(ctx, '#2a1f3a', '#08050c', 540, 900, 1200);
  applyCam(ctx, cam, 1);
  spotlight(ctx, 540, -100, 120, 620, 1150, 1);
  rrect(ctx, 400, 960, 280, 200, 10); fillStroke(ctx, '#7a6a8a', 7); rrect(ctx, 370, 940, 340, 40, 10); fillStroke(ctx, '#9a8aaa', 7);
  const w = t > 129.5 ? Math.sin((t - 129.5) * 14) * .25 * clamp(1 - (t - 129.5) / 1.2) : 0;
  ctx.save(); ctx.translate(540, 940); ctx.rotate(w); drawCrown(ctx, 0, 0, 280, { glow: 1 }); ctx.restore();
  for (let i = 0; i < 6; i++) { const a = t * .9 + i * TAU / 6; qmark(ctx, 540 + Math.cos(a) * 380, 720 + Math.sin(a) * 220, 90, ['#ffd23a', '#ff8a3a', '#ff6f91'][i % 3], .9, Math.sin(t * 2 + i) * .3); }
});
// 38 — the proud rarely think they are proud (mirror)
S(131.0, 135.88, 'whip', (ctx, lt, t) => {
  const cam = camAt(t, 560, 930, kf(lt, [[0, 1.0], [4.9, 1.06]]));
  plainRoom(ctx, cam, '#f6e2c6', '#a87048', 1230);
  applyCam(ctx, cam, 1);
  rrect(ctx, 760, 1120, 40, 110, 6); fillStroke(ctx, '#8a5a32', 6);
  mirror(ctx, 780, 760, 400, 640, (c) => {
    drawStick(c, C(EVERY, { x: 780, y: 1180, s: 520, flip: -1, headTilt: -.15, arms: POSE.hips.arms, face: { eyes: 'smug', mouth: 'smirk', browAng: -.15 }, crown: { s: 1.2, glow: .9 }, shadow: false }));
  });
  const shakeNo = t > 134.6 ? Math.sin((t - 134.6) * 16) * .12 * clamp(1 - (t - 134.6) / 1.1) : 0;
  drawStick(ctx, C(EVERY, { x: 330, y: 1230, s: 620, headTilt: shakeNo, arms: t > 133.3 ? { L: [.3, -.1], R: { ik: [-.02, -.52], bend: 1 } } : [.3, -.1] && { L: [.3, -.1], R: [.3, -.1] }, face: { eyes: t > 134.5 ? 'happy' : 'normal', look: [1, 0], mouth: 'smile', turn: shakeNo * 2 } }));
  const h = pop(t, 134.8, .4);
  if (h > .01) { ctx.save(); ctx.translate(330, 1230 - 620 * 1.02); ctx.scale(h, h); ellipse(ctx, 0, 0, 110, 26); ctx.lineWidth = 18; ctx.strokeStyle = INK; ctx.stroke(); ctx.lineWidth = 10; ctx.strokeStyle = '#ffe14d'; ctx.stroke(); ctx.restore(); }
});
// 39 — the day you think there's no pride left in you...
S(135.88, 141.0, 'whip', (ctx, lt, t) => {
  const cam = camAt(t, 540, 960, 1.02 + lt * .015);
  studio(ctx, '#ffd9a0', '#c4577a', 540, 700, 1500);
  applyCam(ctx, cam, .3); rays(ctx, 540, 330, 18, 1400, .7, t * .1);
  applyCam(ctx, cam, 1); ctx.fillStyle = '#7a3a5e'; ctx.fillRect(-600, 1230, 2300, 1200);
  const rise = kf(t, [[138.0, 0], [140.4, 1]]);
  drawStick(ctx, shadowMan({ x: 560, y: 1240 + (1 - rise) * 900, s: 900, alpha: .9 * rise, arms: { L: [.9, -2.1], R: [2.3 + Math.sin(t * 3) * .15, .5] }, headTilt: -.1, face: { eyes: 'smug' }, crown: { glow: .9, s: 1 } }));
  drawStick(ctx, C(EVERY, { x: 540, y: 1225, s: 620, arms: { L: { ik: [-.12, -.42], bend: -1 }, R: { ik: [.12, -.45], bend: 1 } }, face: { eyes: 'happy', mouth: 'smile', blink: blinkF(t) } }));
  const k = pop(t, 139.9, .35);
  bubble(ctx, 830, 520, 330, 270, 650, 690, k, true);
  if (k > .01) { ctx.save(); ctx.translate(830, 520); ctx.scale(k, k); drawCrown(ctx, 0, 60, 150, {}); redX(ctx, 0, 0, .65, clamp((t - 140.2) / .3)); ctx.restore(); }
});
// 40 — ...that's the day to question yourself the most
S(141.0, OUTRO_START, 'whip', (ctx, lt, t) => {
  const cam = camAt(t, 540, 900, kf(lt, [[0, 1.0], [4.3, 1.12]]), 2);
  plainRoom(ctx, cam, '#2e3550', '#1b1f30', 1300);
  applyCam(ctx, cam, 1);
  mirror(ctx, 540, 760, 620, 860, (c) => {
    c.fillStyle = 'rgba(40,50,80,.25)'; c.fillRect(0, 0, 1080, 1600);
    drawStick(c, C(EVERY, { x: 540, y: 1500, s: 900, shadow: false, arms: { L: [.3, -.1], R: [.3, -.1] }, face: { eyes: t > 143.3 ? 'wide' : 'normal', look: [0, -.3], mouth: 'flat', browOne: t > 142 ? 1 : 0, blink: blinkF(t) } }));
    qmark(c, 540, 470, 230, '#ffd23a', pop(t, 143.4, .45), Math.sin(t * 3) * .1);
  });
});
// 41 — outro: Golpo Verse, subscribe, like, share
function thumbIcon(ctx, x, y, s, fill) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  rrect(ctx, -62, -10, 26, 70, 8); fillStroke(ctx, fill, 8);
  ctx.beginPath(); ctx.moveTo(-30, -8); ctx.quadraticCurveTo(-24, -72, 4, -66); ctx.quadraticCurveTo(24, -60, 12, -14); ctx.lineTo(44, -14); ctx.quadraticCurveTo(62, -12, 56, 6); ctx.lineTo(46, 52); ctx.quadraticCurveTo(42, 62, 30, 62); ctx.lineTo(-30, 62); ctx.closePath(); fillStroke(ctx, fill, 8);
  ctx.restore();
}
function shareIcon(ctx, x, y, s, fill) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  ctx.beginPath(); ctx.moveTo(-58, 50); ctx.quadraticCurveTo(-50, -22, 12, -22); ctx.lineTo(12, -54); ctx.lineTo(64, 0); ctx.lineTo(12, 54); ctx.lineTo(12, 20); ctx.quadraticCurveTo(-30, 16, -58, 50); ctx.closePath(); fillStroke(ctx, fill, 8);
  ctx.restore();
}
function bellIcon(ctx, x, y, s, rot, fill) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(s, s);
  circle(ctx, 0, 52, 13); fillStroke(ctx, fill, 7);
  ctx.beginPath(); ctx.moveTo(-50, 40); ctx.quadraticCurveTo(-38, 26, -38, -2); ctx.quadraticCurveTo(-36, -50, 0, -52); ctx.quadraticCurveTo(36, -50, 38, -2); ctx.quadraticCurveTo(38, 26, 50, 40); ctx.closePath(); fillStroke(ctx, fill, 8);
  circle(ctx, 0, -56, 9); fillStroke(ctx, fill, 6);
  ctx.restore();
}
const wt = (needle, after, nth = 0) => { const ws = WORDS.filter(w => w.s >= after && w.w.includes(needle)); const w = ws[Math.min(nth, ws.length - 1)]; return w ? w.s : after; };
function heart(ctx, x, y, s, col = '#e8283a', lw = 7) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  ctx.beginPath(); ctx.moveTo(0, 30); ctx.bezierCurveTo(-8, 22, -50, -2, -50, -26); ctx.bezierCurveTo(-50, -48, -30, -58, -16, -56); ctx.bezierCurveTo(-6, -54, 0, -46, 0, -40);
  ctx.bezierCurveTo(0, -46, 6, -54, 16, -56); ctx.bezierCurveTo(30, -58, 50, -48, 50, -26); ctx.bezierCurveTo(50, -2, 8, 22, 0, 30); ctx.closePath();
  fillStroke(ctx, col, lw); ellipse(ctx, -24, -34, 10, 6, -.6); ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.fill();
  ctx.restore();
}
S(OUTRO_START, OUTRO_END, 'cut', (ctx, lt, t) => {
  const T0 = OUTRO_START;
  const tSub = wt('সাবস্ক্রাইব', T0), tName = wt('ভার্স', T0), tLike = wt('লাইক', T0), tShare = wt('শেয়ার', T0);
  const tGoal = wt('লক্ষ্য', T0), tK = wt('হাজার', T0), tCom = wt('কমেন্ট', T0), tHeart = wt('হার্ট', T0);
  studio(ctx, '#fff6a8', '#f2a900', 540, 640, 1450);
  ctx.setTransform(1, 0, 0, 1, 0, 0); rays(ctx, 540, 520, 22, 1500, .9, t * .12, '255,255,255');
  for (let i = 0; i < 26; i++) { const R = rng(i + 300); const py = ((R() * 1900 + (t - T0) * (120 + R() * 160)) % 1900) - 40; ctx.save(); ctx.translate(R() * 1080, py); ctx.rotate(t * (1 + R() * 3) + i); ctx.fillStyle = ['#e0392f', '#2f8fd8', '#3fa35b', '#ffffff', '#7a4bc4'][i % 5]; ctx.fillRect(-9, -5, 18, 10); ctx.restore(); }
  // channel icon + name
  const k = pop(t, T0 + .05, .5), fl = Math.sin(t * 2) * 8;
  if (k > .01) { ctx.save(); ctx.translate(540, 450 + fl); ctx.scale(k, k);
    ctx.shadowColor = 'rgba(80,40,0,.35)'; ctx.shadowBlur = 40; ctx.shadowOffsetY = 18; circle(ctx, 0, 0, 190); ctx.fillStyle = '#fff'; ctx.fill(); ctx.shadowColor = 'transparent';
    drawIconCircle(ctx, 0, 0, 176, '#ffffff', .07); ctx.restore(); }
  const glow = clamp(1 - Math.abs(t - tName - .3) / .6);
  bigText(ctx, BRAND_NAME, 540, 730, 104, '#ffffff', pop(t, T0 + .35, .45) * (1 + glow * .06), 0, .13, 'Poppins', 700);
  bigText(ctx, 'গল্প ভার্স', 540, 830, 64, '#3a1d0a', pop(t, T0 + .55, .4), 0, 0, 'Baloo', 800);
  // phase A: subscribe / like / share  -> slides out when the target line starts
  const out = easeIn(clamp((t - (tGoal - .35)) / .35));
  if (out < 1) {
    ctx.save(); ctx.translate(-out * 1100, 0);
    const press = t > tSub - .05 && t < tSub + .2 ? .92 : 1, done = t > tSub + .1;
    const bk = pop(t, T0 + .7, .4) * press;
    if (bk > .01) { ctx.save(); ctx.translate(510, 990); ctx.scale(bk, bk);
      ctx.shadowColor = 'rgba(0,0,0,.3)'; ctx.shadowBlur = 20; ctx.shadowOffsetY = 8;
      ctx.beginPath(); ctx.roundRect(-235, -62, 470, 124, 62); ctx.fillStyle = done ? '#4a4a55' : '#e62117'; ctx.fill(); ctx.shadowColor = 'transparent'; ctx.lineWidth = 8; ctx.strokeStyle = INK; ctx.stroke();
      text(ctx, done ? 'SUBSCRIBED' : 'SUBSCRIBE', done ? -12 : 0, 3, 54, '#fff', INK, 0, 'Poppins', 700);
      if (done) { ctx.lineWidth = 10; ctx.lineCap = 'round'; ctx.strokeStyle = '#fff'; ctx.beginPath(); ctx.moveTo(170, 2); ctx.lineTo(185, 18); ctx.lineTo(210, -14); ctx.stroke(); }
      ctx.restore();
      const rp = clamp((t - tSub) / .6); if (rp > 0 && rp < 1) { circle(ctx, 560, 1000, 40 + rp * 200); ctx.lineWidth = 10 * (1 - rp); ctx.strokeStyle = `rgba(255,255,255,${1 - rp})`; ctx.stroke(); }
      const rr = t > tSub + .15 ? Math.sin((t - tSub) * 18) * .35 * clamp(1 - (t - tSub - .15) / 1.2) : 0;
      bellIcon(ctx, 850, 990, .95 * bk, rr, done ? '#ffd23a' : '#ffffff');
    }
    const lk = pop(t, T0 + .9, .4), likeOn = t > tLike, shareOn = t > tShare;
    const lb = likeOn ? 1 + .25 * Math.sin(clamp((t - tLike) / .35) * Math.PI) : 1, sb = shareOn ? 1 + .25 * Math.sin(clamp((t - tShare) / .35) * Math.PI) : 1;
    if (lk > .01) { tile(ctx, 380, 1150, 150, 130, likeOn ? '#d6ecff' : '#ffffff', lk); thumbIcon(ctx, 380, 1147, .78 * lk * lb, likeOn ? '#2f8fd8' : '#ffffff');
      tile(ctx, 700, 1150, 150, 130, shareOn ? '#d9f7df' : '#ffffff', lk); shareIcon(ctx, 700, 1150, .8 * lk * sb, shareOn ? '#3fa35b' : '#ffffff'); }
    if (likeOn && t < tLike + .8) for (let i = 0; i < 5; i++) { const a = i * TAU / 5 + 1, p = clamp((t - tLike) / .8); sparkle(ctx, 380 + Math.cos(a) * 120 * p, 1150 + Math.sin(a) * 100 * p, 20, 1 - p); }
    if (shareOn && t < tShare + .8) for (let i = 0; i < 5; i++) { const a = i * TAU / 5, p = clamp((t - tShare) / .8); sparkle(ctx, 700 + Math.cos(a) * 120 * p, 1150 + Math.sin(a) * 100 * p, 20, 1 - p); }
    ctx.restore();
  }
  // phase B: 1K likes target + red heart in the comments
  const inB = easeOut(clamp((t - (tGoal - .1)) / .4));
  if (inB > 0) {
    ctx.save(); ctx.translate((1 - inB) * 1100, 0);
    const cy = 985;
    ctx.shadowColor = 'rgba(80,40,0,.3)'; ctx.shadowBlur = 24; ctx.shadowOffsetY = 10;
    ctx.beginPath(); ctx.roundRect(110, cy - 100, 860, 200, 40); ctx.fillStyle = '#ffffff'; ctx.fill(); ctx.shadowColor = 'transparent'; ctx.lineWidth = 8; ctx.strokeStyle = INK; ctx.stroke();
    circle(ctx, 215, cy, 66); fillStroke(ctx, '#2f8fd8', 7); thumbIcon(ctx, 215, cy - 2, .62, '#ffffff');
    text(ctx, 'TARGET', 300, cy - 58, 30, '#7a6a5a', INK, 0, 'Poppins', 700, 'left');
    const c = ease(clamp((t - tGoal) / Math.max(.6, tK - tGoal + .9)));
    const n = Math.round(c * 1000);
    text(ctx, n.toLocaleString('en-US') + ' LIKES', 300, cy - 8, 60, '#1d1a22', INK, 0, 'Poppins', 700, 'left');
    ctx.beginPath(); ctx.roundRect(300, cy + 42, 620, 34, 17); ctx.fillStyle = '#ece6dc'; ctx.fill(); ctx.lineWidth = 5; ctx.strokeStyle = INK; ctx.stroke();
    if (c > 0) { ctx.save(); ctx.beginPath(); ctx.roundRect(300, cy + 42, 620, 34, 17); ctx.clip(); const g = ctx.createLinearGradient(300, 0, 920, 0); g.addColorStop(0, '#2f8fd8'); g.addColorStop(1, '#3fd06a'); ctx.fillStyle = g; ctx.fillRect(300, cy + 42, 620 * c, 34); ctx.restore(); }
    const done = t > tGoal + Math.max(.6, tK - tGoal + .9);
    if (done) { const b = pop(t, tGoal + Math.max(.6, tK - tGoal + .9), .35); ctx.save(); ctx.translate(900, cy - 92); ctx.rotate(.18); ctx.scale(b, b); burst(ctx, 0, 0, 78, 12, '#ffd23a', 4); text(ctx, '1K', 0, 4, 52, '#e0392f', INK, 0, 'Poppins', 700); ctx.restore(); }
    // comment box
    const cb = pop(t, tCom - .15, .4);
    if (cb > .01) {
      const by = 1165; ctx.save(); ctx.translate(540, by); ctx.scale(cb, cb); ctx.translate(-540, -by);
      ctx.beginPath(); ctx.roundRect(110, by - 58, 860, 116, 58); ctx.fillStyle = '#ffffff'; ctx.fill(); ctx.lineWidth = 8; ctx.strokeStyle = INK; ctx.stroke();
      circle(ctx, 178, by, 40); fillStroke(ctx, '#9aa3b0', 5); circle(ctx, 178, by - 10, 15); ctx.fillStyle = '#fff'; ctx.fill(); ctx.beginPath(); ctx.arc(178, by + 26, 24, Math.PI, 0); ctx.fill();
      const typed = t > tHeart;
      if (!typed) text(ctx, 'Add a comment...', 245, by + 2, 40, '#9a948c', INK, 0, 'Poppins', 600, 'left');
      else { const hk = pop(t, tHeart, .35); heart(ctx, 290, by + 8, .78 * hk * (1 + .1 * Math.sin(t * 8))); }
      circle(ctx, 900, by, 40); fillStroke(ctx, typed ? '#e8283a' : '#d9d3ca', 5);
      ctx.beginPath(); ctx.moveTo(884, by - 18); ctx.lineTo(922, by); ctx.lineTo(884, by + 18); ctx.lineTo(890, by); ctx.closePath(); ctx.fillStyle = '#fff'; ctx.fill();
      ctx.restore();
    }
    ctx.restore();
    // floating hearts after the heart is posted
    if (t > tHeart + .3) for (let i = 0; i < 14; i++) { const R = rng(i + 500); const st = tHeart + .3 + R() * 1.6; const p = (t - st) / 2.2; if (p <= 0 || p >= 1) continue;
      heart(ctx, 160 + R() * 760 + Math.sin(p * 9 + i) * 30, 1120 - p * 900, (.5 + R() * .5) * (1 - p * .3), i % 4 === 0 ? '#ff5a7a' : '#e8283a', 6); }
  }
  const fo = clamp((t - (OUTRO_END - .5)) / .5); if (fo > 0) darkness(ctx, fo);
});
