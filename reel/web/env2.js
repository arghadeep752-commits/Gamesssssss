// ---------- props and sets for "অহংকার" ----------
const GOLD = '#f6c431', SAFFRON = '#f08a24';

function studio(ctx, c0, c1, cx = 540, cy = 820, r = 1300) {
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
  const g = ctx.createRadialGradient(cx, cy, 60, cx, cy, r); g.addColorStop(0, c0); g.addColorStop(1, c1);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); ctx.restore();
}
function rays(ctx, x, y, n, len, a, rot = 0, col = '255,240,190') {
  if (a <= 0) return; ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < n; i++) { ctx.rotate(TAU / n); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-len * .09, len); ctx.lineTo(len * .09, len); ctx.closePath(); ctx.fillStyle = `rgba(${col},${a * (i % 2 ? .10 : .18)})`; ctx.fill(); }
  ctx.restore();
}
function ground(ctx, y, col = '#8bc34a', col2 = '#6fa83a', x0 = -1200, x1 = 2300) {
  ctx.fillStyle = col; ctx.fillRect(x0, y, x1 - x0, 2600);
  ctx.fillStyle = col2; ctx.fillRect(x0, y, x1 - x0, 14);
}
function road(ctx, y, h = 260, vx = 540) {
  ctx.fillStyle = '#c9a77a'; ctx.fillRect(-1200, y, 3500, h);
  ctx.fillStyle = 'rgba(120,80,40,.18)'; for (let i = 0; i < 26; i++) { const R = rng(i + 40); ellipse(ctx, -400 + R() * 1900, y + 20 + R() * (h - 40), 18 + R() * 30, 5 + R() * 5); ctx.fill(); }
  line(ctx, -1200, y, 2300, y, 6, 'rgba(60,40,20,.35)');
}
function tree(ctx, x, y, s, seed = 1, col = '#4caf50') {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  rrect(ctx, -14, -120, 28, 125, 8); fillStroke(ctx, '#8a5a32', 5);
  const R = rng(seed); ctx.beginPath();
  for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; const bx = Math.cos(a) * 55, by = -175 + Math.sin(a) * 45; const br = 55 + R() * 18; ctx.moveTo(bx + br, by); ctx.arc(bx, by, br, 0, TAU); }
  ctx.lineWidth = 10; ctx.strokeStyle = INK; ctx.stroke(); ctx.fillStyle = col; ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.18)'; ellipse(ctx, -40, -215, 34, 18, -.4); ctx.fill();
  ctx.restore();
}
function palm(ctx, x, y, s, t = 0) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  ctx.beginPath(); ctx.moveTo(-10, 0); ctx.quadraticCurveTo(10, -150, 30, -300); ctx.lineTo(48, -298); ctx.quadraticCurveTo(26, -150, 14, 0); ctx.closePath(); fillStroke(ctx, '#9b6b3c', 5);
  ctx.translate(39, -300);
  for (let i = 0; i < 7; i++) { const a = -Math.PI / 2 + (i - 3) * .55 + Math.sin(t * 1.5 + i) * .04; ctx.save(); ctx.rotate(a); ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(70, -30, 150, 20); ctx.quadraticCurveTo(70, 5, 0, 0); fillStroke(ctx, '#3f9b4a', 4); ctx.restore(); }
  ctx.restore();
}
// Bengali town building
function building(ctx, x, base, w, h, col, seed = 1, o = {}) {
  const R = rng(seed);
  rrect(ctx, x, base - h, w, h, 4); fillStroke(ctx, col, 6);
  ctx.save(); rrect(ctx, x, base - h, w, h, 4); ctx.clip(); ctx.fillStyle = 'rgba(40,20,50,.14)'; ctx.fillRect(x + w * .72, base - h, w, h); ctx.restore();
  // parapet + water tank
  rrect(ctx, x - 8, base - h - 18, w + 16, 22, 4); fillStroke(ctx, mix(col, '#ffffff', .35), 5);
  if (R() > .4) { rrect(ctx, x + w * .6, base - h - 60, 46, 42, 6); fillStroke(ctx, '#5a6070', 4); }
  const cols = Math.max(1, Math.floor(w / 70)), rows = Math.max(1, Math.floor((h - 60) / 95));
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const wx = x + (w - cols * 70) / 2 + c * 70 + 15, wy = base - h + 35 + r * 95;
    rrect(ctx, wx, wy, 40, 52, [18, 18, 3, 3]); fillStroke(ctx, (o.lit && R() > .4) ? '#ffd56b' : '#3d4a66', 4);
    if (r % 2 === 0 && o.balcony !== false) { rrect(ctx, wx - 8, wy + 50, 56, 10, 2); fillStroke(ctx, '#f4efe4', 3); }
  }
}
function temple(ctx, x, base, s, col = '#e86f3a') {
  ctx.save(); ctx.translate(x, base); ctx.scale(s, s);
  rrect(ctx, -110, -120, 220, 120, 4); fillStroke(ctx, col, 6);
  ctx.beginPath(); ctx.moveTo(-85, -120); ctx.quadraticCurveTo(-80, -260, 0, -330); ctx.quadraticCurveTo(80, -260, 85, -120); ctx.closePath(); fillStroke(ctx, mix(col, '#ffffff', .15), 6);
  for (let i = 1; i < 5; i++) { const yy = -120 - i * 42; const ww = 85 * (1 - i * .17); line(ctx, -ww, yy, ww, yy, 4, 'rgba(60,20,10,.45)'); }
  line(ctx, 0, -330, 0, -380, 5); path(ctx, [[0, -380], [40, -368], [0, -356]]); fillStroke(ctx, '#e0392f', 3);
  rrect(ctx, -26, -80, 52, 80, [26, 26, 0, 0]); fillStroke(ctx, '#3a2418', 5);
  ctx.restore();
}
function townSkyline(ctx, base, t, o = {}) {
  const pal = o.pal || ['#f2b5a7', '#9fd3c7', '#f7d98b', '#b8c6f0', '#f0a5c8', '#c8e6a0', '#ffc48a'];
  const xs = [-260, -60, 120, 300, 470, 640, 820, 990, 1170];
  xs.forEach((x, i) => building(ctx, x, base, 150 + (i % 3) * 25, 260 + ((i * 7) % 5) * 70, pal[i % pal.length], i + 3, o));
  if (o.temple !== false) temple(ctx, 560, base, .9);
}
function townBG(ctx, t, cam, o = {}) {
  applyCam(ctx, cam, .05); drawSky(ctx, o.skyTop || '#4ab0f0', o.skyBot || '#d4f0fb', -500, o.horizon || 1150);
  if (o.sun) { applyCam(ctx, cam, .08); drawSun(ctx, o.sun[0], o.sun[1], o.sun[2], t, o.sunPow || .9); }
  applyCam(ctx, cam, .12); drawCloud(ctx, 180 + t * 6, 300, 110, 1); drawCloud(ctx, 820 + t * 4, 210, 80, 2); drawCloud(ctx, 1100 + t * 5, 470, 70, 3, .9);
  applyCam(ctx, cam, .35); townSkyline(ctx, o.horizon || 1150, t, o);
  applyCam(ctx, cam, .6); for (const [x, s, sd] of [[-60, 1, 1], [330, .8, 2], [760, .9, 3], [1140, 1, 4]]) tree(ctx, x, (o.horizon || 1150) + 40, s, sd);
  applyCam(ctx, cam, 1); ground(ctx, (o.horizon || 1150) + 40, o.groundCol || '#9ccc65', '#7cb342'); road(ctx, (o.horizon || 1150) + 110, 420);
}
// rich man's mansion
function mansion(ctx, x, base, s) {
  ctx.save(); ctx.translate(x, base); ctx.scale(s, s);
  rrect(ctx, -420, -430, 840, 430, 6); fillStroke(ctx, '#fbf3e3', 7);
  path(ctx, [[-460, -430], [0, -600], [460, -430]]); fillStroke(ctx, '#e7d7b8', 7);
  // gold dome
  ctx.beginPath(); ctx.arc(0, -600, 95, Math.PI, 0); ctx.closePath(); fillStroke(ctx, GOLD, 7); line(ctx, 0, -695, 0, -745, 6); circle(ctx, 0, -750, 12); fillStroke(ctx, GOLD, 4);
  for (let i = -3; i <= 3; i++) { rrect(ctx, i * 115 - 20, -420, 40, 420, 4); fillStroke(ctx, '#fffaf0', 5); line(ctx, i * 115 - 8, -400, i * 115 - 8, -20, 3, 'rgba(120,100,70,.3)'); }
  rrect(ctx, -60, -190, 120, 190, [60, 60, 0, 0]); fillStroke(ctx, '#7a3c1e', 6); circle(ctx, 35, -95, 8); fillStroke(ctx, GOLD, 3);
  for (const wx of [-300, 200]) { rrect(ctx, wx, -330, 100, 120, [50, 50, 4, 4]); fillStroke(ctx, '#8fd0f0', 5); }
  rrect(ctx, -470, -20, 940, 26, 4); fillStroke(ctx, '#e7d7b8', 5);
  ctx.restore();
}
function coin(ctx, x, y, r, rot = 0) {
  ctx.save(); ctx.translate(x, y); const sx = Math.max(.12, Math.abs(Math.cos(rot)));
  ctx.scale(sx, 1); circle(ctx, 0, 0, r); fillStroke(ctx, '#ffd84a', r * .16); circle(ctx, 0, 0, r * .66); ctx.lineWidth = r * .1; ctx.strokeStyle = '#d9a01c'; ctx.stroke();
  if (sx > .5) text(ctx, '৳', 0, r * .05, r * .9, '#c98a10', INK, 0, 'Baloo', 800);
  ctx.restore();
}
function coinRain(ctx, t, n = 26, seed = 9, area = [0, 1080], y0 = -100, y1 = 1900, speed = 700) {
  const R = rng(seed);
  for (let i = 0; i < n; i++) {
    const x = area[0] + R() * (area[1] - area[0]), ph = R(), sp = speed * (.7 + R() * .6), r = 24 + R() * 18;
    const y = y0 + ((ph * (y1 - y0) + t * sp) % (y1 - y0));
    coin(ctx, x + Math.sin(t * 2 + i) * 20, y, r, t * 6 + i);
  }
}
function coinPile(ctx, x, y, s, n = 18, seed = 4) {
  const R = rng(seed); ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  ctx.beginPath(); ctx.ellipse(0, 0, 150, 70, 0, Math.PI, 0); fillStroke(ctx, '#f2c230', 6);
  for (let i = 0; i < n; i++) { const a = R() * Math.PI, d = R(); coin(ctx, Math.cos(a) * 130 * d, -Math.sin(a) * 60 * d - 8, 22, R() * 3); }
  ctx.restore();
}
function moneyBag(ctx, x, y, s, label = '৳') {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  ctx.beginPath(); ctx.moveTo(-40, -150); ctx.quadraticCurveTo(-130, -60, -100, -10); ctx.quadraticCurveTo(0, 20, 100, -10); ctx.quadraticCurveTo(130, -60, 40, -150); ctx.closePath(); fillStroke(ctx, '#c9a06a', 7);
  ctx.save(); ctx.clip(); ctx.fillStyle = 'rgba(90,50,10,.18)'; ctx.fillRect(20, -200, 200, 260); ctx.restore();
  path(ctx, [[-45, -150], [-60, -190], [0, -170], [60, -190], [45, -150]]); fillStroke(ctx, '#c9a06a', 7);
  rrect(ctx, -48, -162, 96, 18, 8); fillStroke(ctx, '#8a5a32', 5);
  text(ctx, label, 0, -70, 90, '#6b4220', INK, 0, 'Baloo', 800);
  ctx.restore();
}
function trophy(ctx, x, y, s) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  for (const sd of [-1, 1]) { ctx.beginPath(); ctx.arc(sd * 78, -170, 38, sd > 0 ? -1.6 : 1.6 - Math.PI * 0, sd > 0 ? 1.6 : Math.PI + 1.6, sd < 0); ctx.lineWidth = 16; ctx.strokeStyle = INK; ctx.stroke(); ctx.lineWidth = 8; ctx.strokeStyle = GOLD; ctx.stroke(); }
  ctx.beginPath(); ctx.moveTo(-85, -235); ctx.lineTo(85, -235); ctx.quadraticCurveTo(85, -100, 0, -85); ctx.quadraticCurveTo(-85, -100, -85, -235); ctx.closePath(); fillStroke(ctx, GOLD, 7);
  ctx.save(); ctx.clip(); ctx.fillStyle = 'rgba(160,90,0,.25)'; ctx.fillRect(25, -240, 80, 160); ctx.fillStyle = 'rgba(255,255,255,.4)'; ctx.fillRect(-60, -225, 14, 100); ctx.restore();
  rrect(ctx, -14, -90, 28, 50, 4); fillStroke(ctx, GOLD, 6); rrect(ctx, -60, -45, 120, 45, 8); fillStroke(ctx, '#6b4220', 6);
  star5(ctx, 0, -175, 30, 0, '#fff4b0');
  ctx.restore();
}
function globe(ctx, x, y, r, t) {
  ctx.save(); circle(ctx, x, y, r); ctx.fillStyle = '#2f9be0'; ctx.fill(); ctx.clip();
  const off = (t * 40) % (r * 4);
  ctx.fillStyle = '#5cbf5c';
  for (let k = -1; k < 2; k++) { const bx = x - r * 2 + off + k * r * 4;
    ctx.beginPath(); ctx.ellipse(bx + r * .3, y - r * .35, r * .55, r * .35, .4, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.ellipse(bx + r * .9, y + r * .35, r * .35, r * .5, -.3, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.ellipse(bx + r * 2.2, y - r * .1, r * .6, r * .45, .2, 0, TAU); ctx.fill(); }
  ctx.fillStyle = 'rgba(10,20,60,.22)'; ctx.beginPath(); ctx.arc(x + r * .35, y + r * .2, r * 1.05, 0, TAU); ctx.arc(x - r * .2, y - r * .2, r * 1.05, 0, TAU, true); ctx.fill();
  ctx.restore(); circle(ctx, x, y, r); fillStroke(ctx, null, r * .035);
  ellipse(ctx, x - r * .45, y - r * .5, r * .2, r * .09, -.6); ctx.fillStyle = 'rgba(255,255,255,.45)'; ctx.fill();
}
function hourglass(ctx, x, y, s, p, t = 0) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  rrect(ctx, -150, -320, 300, 34, 10); fillStroke(ctx, '#8a5a32', 7); rrect(ctx, -150, 286, 300, 34, 10); fillStroke(ctx, '#8a5a32', 7);
  for (const sx of [-125, 125]) { rrect(ctx, sx - 12, -290, 24, 580, 8); fillStroke(ctx, '#a8703e', 6); }
  const glass = () => { ctx.beginPath(); ctx.moveTo(-100, -286); ctx.quadraticCurveTo(-100, -40, -14, 0); ctx.quadraticCurveTo(-100, 40, -100, 286); ctx.lineTo(100, 286); ctx.quadraticCurveTo(100, 40, 14, 0); ctx.quadraticCurveTo(100, -40, 100, -286); ctx.closePath(); };
  glass(); ctx.fillStyle = 'rgba(210,240,255,.55)'; ctx.fill();
  ctx.save(); glass(); ctx.clip(); ctx.fillStyle = '#f1c26a';
  const top = -30 - (1 - p) * 230; ctx.fillRect(-120, top, 240, -30 - top + 10 > 0 ? (-10 - top) : 0);
  const bh = 40 + p * 200; ctx.beginPath(); ctx.moveTo(-110, 286); ctx.lineTo(-110, 286 - bh * .55); ctx.quadraticCurveTo(0, 286 - bh * 1.3, 110, 286 - bh * .55); ctx.lineTo(110, 286); ctx.closePath(); ctx.fill();
  if (p < .999) { ctx.fillRect(-4, -5, 8, 290 - bh * .9); }
  ctx.restore();
  glass(); fillStroke(ctx, null, 7);
  ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.fillRect(-80, -250, 12, 120);
  ctx.restore();
}
function flower(ctx, x, y, s, wilt = 0, petalsLost = 0, t = 0) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  rrect(ctx, -70, -10, 140, 110, [6, 6, 30, 30]); fillStroke(ctx, '#c9673a', 6);
  const bend = wilt * 1.2;
  ctx.beginPath(); ctx.moveTo(0, -10); ctx.quadraticCurveTo(0, -150, Math.sin(bend) * 60, -260 + (1 - Math.cos(bend)) * 120); ctx.lineWidth = 10; ctx.strokeStyle = INK; ctx.stroke(); ctx.lineWidth = 5; ctx.strokeStyle = mix('#4caf50', '#8d7a3a', wilt); ctx.stroke();
  const hx = Math.sin(bend) * 60, hy = -260 + (1 - Math.cos(bend)) * 120;
  ctx.translate(hx, hy); ctx.rotate(bend * 1.3);
  for (let i = 0; i < 6; i++) { if (i < petalsLost) continue; ctx.save(); ctx.rotate(i * TAU / 6); ellipse(ctx, 0, -42, 24, 40); fillStroke(ctx, mix('#ff6f91', '#8a6a5a', wilt), 5); ctx.restore(); }
  circle(ctx, 0, 0, 26); fillStroke(ctx, mix('#ffd23a', '#9a7a3a', wilt), 5);
  ctx.restore();
}
function fallingPetal(ctx, x, y, r, rot, col = '#ff6f91', a = 1) { if (a <= 0) return; ctx.save(); ctx.globalAlpha = a; ctx.translate(x, y); ctx.rotate(rot); ellipse(ctx, 0, 0, r * .6, r); fillStroke(ctx, col, 4); ctx.restore(); }
function book(ctx, x, y, s, open = 1, flip = 0, cover = '#b23a3a') {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  // cover
  ctx.beginPath(); ctx.moveTo(-330, 20); ctx.lineTo(-320, -210); ctx.lineTo(320, -210); ctx.lineTo(330, 20); ctx.closePath(); fillStroke(ctx, cover, 7);
  // pages
  for (const sd of [-1, 1]) { ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(sd * 150, -30, sd * 305, -12); ctx.lineTo(sd * 300, -225); ctx.quadraticCurveTo(sd * 150, -245, 0, -215); ctx.closePath(); fillStroke(ctx, '#fbf5e6', 6);
    for (let i = 0; i < 7; i++) line(ctx, sd * 40, -185 + i * 24, sd * 260, -188 + i * 24, 5, 'rgba(90,70,60,.25)'); }
  line(ctx, 0, 0, 0, -215, 5, 'rgba(90,60,40,.4)');
  if (flip > 0 && flip < 1) { const a = flip * Math.PI; const px = Math.cos(a) * 300; ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(px * .5, -40 - Math.sin(a) * 60, px, -12 - Math.sin(a) * 40); ctx.lineTo(px, -225 - Math.sin(a) * 40); ctx.quadraticCurveTo(px * .5, -255 - Math.sin(a) * 60, 0, -215); ctx.closePath(); fillStroke(ctx, '#fffdf4', 6); }
  ctx.restore();
}
function closedBook(ctx, x, y, s, cover = '#2f63c9', rot = 0) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(s, s);
  rrect(ctx, -110, -150, 220, 300, 12); fillStroke(ctx, cover, 7); rrect(ctx, 85, -140, 25, 280, 6); fillStroke(ctx, '#fbf5e6', 5);
  rrect(ctx, -70, -90, 130, 40, 6); fillStroke(ctx, '#fbf5e6', 4); line(ctx, -95, -150, -95, 150, 5, 'rgba(0,0,0,.25)');
  ctx.restore();
}
function diya(ctx, x, y, s, t, a = 1) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; const g = ctx.createRadialGradient(0, -90, 5, 0, -90, 420); g.addColorStop(0, `rgba(255,190,90,${.6 * a})`); g.addColorStop(1, 'rgba(255,150,50,0)'); ctx.fillStyle = g; ctx.fillRect(-450, -520, 900, 900); ctx.restore();
  const fl = 1 + Math.sin(t * 17) * .06 + Math.sin(t * 9.3) * .05;
  ctx.save(); ctx.translate(18, -40); ctx.scale(fl, 1 / fl);
  ctx.beginPath(); ctx.moveTo(0, -95); ctx.quadraticCurveTo(28, -40, 18, -10); ctx.quadraticCurveTo(0, 6, -18, -10); ctx.quadraticCurveTo(-28, -40, 0, -95); ctx.fillStyle = '#ffb02e'; ctx.fill();
  ctx.beginPath(); ctx.moveTo(0, -60); ctx.quadraticCurveTo(12, -30, 8, -12); ctx.quadraticCurveTo(0, -4, -8, -12); ctx.quadraticCurveTo(-12, -30, 0, -60); ctx.fillStyle = '#fff3b0'; ctx.fill(); ctx.restore();
  ctx.beginPath(); ctx.moveTo(-110, -40); ctx.quadraticCurveTo(-100, 30, 0, 32); ctx.quadraticCurveTo(100, 30, 110, -40); ctx.quadraticCurveTo(60, -15, 40, -48); ctx.lineTo(10, -40); ctx.quadraticCurveTo(-50, -20, -110, -40); fillStroke(ctx, '#c9673a', 6);
  ctx.fillStyle = 'rgba(255,255,255,.25)'; ctx.fillRect(-80, -20, 40, 8);
  ctx.restore();
}
// speech (thought=false) or thought bubble; tail points to (tx,ty)
function bubble(ctx, x, y, w, h, tx, ty, k = 1, thought = false, fill = '#fff') {
  if (k <= 0.01) return;
  ctx.save(); ctx.translate(x, y); ctx.scale(k, k); ctx.translate(-x, -y);
  if (thought) {
    for (let i = 1; i <= 3; i++) { const p = i / 4; circle(ctx, lerp(tx, x, p * .8), lerp(ty, y + h * .4, p * .8), 10 + i * 9); fillStroke(ctx, fill, 6); }
    const R = rng(7); ctx.beginPath(); const n = 11;
    for (let i = 0; i < n; i++) { const a = i / n * TAU; const bx = x + Math.cos(a) * w * .42, by = y + Math.sin(a) * h * .4; const br = Math.min(w, h) * (.2 + R() * .06); ctx.moveTo(bx + br, by); ctx.arc(bx, by, br, 0, TAU); }
    ctx.lineWidth = 12; ctx.strokeStyle = INK; ctx.stroke(); ctx.fillStyle = fill; ctx.fill();
    ellipse(ctx, x, y, w * .44, h * .42); ctx.fill();
  } else {
    ctx.beginPath(); ctx.roundRect(x - w / 2, y - h / 2, w, h, Math.min(w, h) * .35);
    const bx = clamp(tx, x - w * .3, x + w * .3); ctx.moveTo(bx - 34, y + h / 2 - 4); ctx.lineTo(tx, ty); ctx.lineTo(bx + 34, y + h / 2 - 4);
    ctx.lineWidth = 12; ctx.strokeStyle = INK; ctx.lineJoin = 'round'; ctx.stroke(); ctx.fillStyle = fill; ctx.fill();
  }
  ctx.restore();
}
function qmark(ctx, x, y, size, col = '#ffd23a', k = 1, rot = 0) {
  if (k <= .01) return; ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(k, k);
  text(ctx, '?', 0, 0, size, col, INK, size * .12, 'Poppins', 700); text(ctx, '?', 0, 0, size, col, INK, 0, 'Poppins', 700); ctx.restore();
}
function bigText(ctx, str, x, y, size, col = '#fff', k = 1, rot = 0, sw = .12, font = 'Baloo', wt = 800) {
  if (k <= .01) return; ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(k, k);
  ctx.shadowColor = 'rgba(0,0,0,.4)'; ctx.shadowBlur = 20; ctx.shadowOffsetY = 8;
  text(ctx, str, 0, 0, size, col, INK, size * sw, font, wt); ctx.shadowColor = 'transparent'; text(ctx, str, 0, 0, size, col, INK, 0, font, wt); ctx.restore();
}
function redX(ctx, x, y, s, p) {
  if (p <= 0) return; ctx.save(); ctx.translate(x, y); ctx.scale(s, s); ctx.rotate(-.08);
  const a = clamp(p * 2), b = clamp(p * 2 - 1);
  ctx.lineCap = 'round';
  for (const [k, sx] of [[a, 1], [b, -1]]) { if (k <= 0) continue; ctx.beginPath(); ctx.moveTo(-100 * sx, -100); ctx.lineTo(lerp(-100, 100, k) * sx, lerp(-100, 100, k)); ctx.lineWidth = 62; ctx.strokeStyle = INK; ctx.stroke(); ctx.lineWidth = 40; ctx.strokeStyle = '#e53935'; ctx.stroke(); }
  ctx.restore();
}
function checkMark(ctx, x, y, s, p) {
  if (p <= 0) return; ctx.save(); ctx.translate(x, y); ctx.scale(s, s); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const pts = [[-90, 0], [-25, 70], [100, -80]]; const L1 = 1, k = p * 2;
  ctx.beginPath(); ctx.moveTo(...pts[0]); if (k < 1) ctx.lineTo(lerp(pts[0][0], pts[1][0], k), lerp(pts[0][1], pts[1][1], k)); else { ctx.lineTo(...pts[1]); ctx.lineTo(lerp(pts[1][0], pts[2][0], k - 1), lerp(pts[1][1], pts[2][1], k - 1)); }
  ctx.lineWidth = 56; ctx.strokeStyle = INK; ctx.stroke(); ctx.lineWidth = 36; ctx.strokeStyle = '#43c463'; ctx.stroke(); ctx.restore();
}
function mirror(ctx, x, y, w, h, inside, frame = '#c9952e') {
  ctx.save();
  ellipse(ctx, x, y, w / 2 + 26, h / 2 + 26); fillStroke(ctx, frame, 8);
  ctx.save(); ellipse(ctx, x, y, w / 2 + 26, h / 2 + 26); ctx.clip(); ctx.fillStyle = 'rgba(120,60,0,.25)'; ctx.fillRect(x + w * .15, y - h, w, h * 2); ctx.restore();
  ellipse(ctx, x, y, w / 2, h / 2); ctx.fillStyle = '#cfe9f5'; ctx.fill();
  ctx.save(); ellipse(ctx, x, y, w / 2, h / 2); ctx.clip();
  const g = ctx.createLinearGradient(x - w / 2, y - h / 2, x + w / 2, y + h / 2); g.addColorStop(0, '#e7f6fc'); g.addColorStop(1, '#9fcbe0'); ctx.fillStyle = g; ctx.fillRect(x - w, y - h, w * 2, h * 2);
  if (inside) inside(ctx);
  ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = 'rgba(255,255,255,.18)'; path(ctx, [[x - w * .4, y - h * .1], [x - w * .1, y - h * .5], [x + w * .05, y - h * .5], [x - w * .3, y + h * .05]]); ctx.fill();
  ctx.restore(); ellipse(ctx, x, y, w / 2, h / 2); fillStroke(ctx, null, 7);
  ctx.restore();
}
function eyeIcon(ctx, x, y, s, open = 1) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  const o = Math.max(.04, open);
  ctx.beginPath(); ctx.moveTo(-150, 0); ctx.quadraticCurveTo(0, -150 * o, 150, 0); ctx.quadraticCurveTo(0, 150 * o, -150, 0); ctx.closePath(); fillStroke(ctx, '#fff', 10);
  ctx.save(); ctx.clip(); circle(ctx, 0, 0, 62); fillStroke(ctx, '#3b7dd8', 8); circle(ctx, 0, 0, 30); ctx.fillStyle = INK; ctx.fill(); circle(ctx, -18, -18, 12); ctx.fillStyle = '#fff'; ctx.fill(); ctx.restore();
  ctx.restore();
}
function staffProp(len = .95) { return (c, k, h, ang) => { if (k !== 'R') return; c.save(); c.translate(h[0], h[1]); c.rotate(-.06); rrect(c, -.018, -len * .55, .036, len, .015); fillStroke(c, '#9b6b3c', .012); circle(c, 0, -len * .55, .03); fillStroke(c, '#c98f4a', .01); c.restore(); }; }
function chalkProp(c, k, h) { if (k !== 'R') return; rrect(c, h[0] - .012, h[1] - .06, .024, .06, .006); fillStroke(c, '#fff', .006); }
function bookProp(col = '#2f63c9') { return (c, k, h) => { if (k !== 'L') return; c.save(); c.translate(h[0] + .02, h[1] - .02); c.rotate(-.2); rrect(c, -.06, -.08, .12, .16, .01); fillStroke(c, col, .01); rrect(c, .045, -.075, .015, .15, .004); c.fillStyle = '#fbf5e6'; c.fill(); c.restore(); }; }
function canePropL(c, k, h) { if (k !== 'L') return; line(c, h[0], h[1], h[0] - .02, h[1] + .32, .035); line(c, h[0], h[1], h[0] - .02, h[1] + .32, .02, '#2a1d1a'); circle(c, h[0], h[1], .03); fillStroke(c, GOLD, .008); }
function binoProp(c, k, h) { if (k !== 'R') return; c.save(); c.translate(h[0], h[1]); for (const dy of [-.035, .035]) { rrect(c, -.02, dy - .028, .12, .056, .012); fillStroke(c, '#2b2a33', .01); circle(c, .1, dy, .022); c.fillStyle = '#9fd6ff'; c.fill(); } c.restore(); }
function chain(ctx, x0, y0, x1, y1, n = 12, s = 1) {
  for (let i = 0; i <= n; i++) { const p = i / n; const x = lerp(x0, x1, p), y = lerp(y0, y1, p) + Math.sin(p * Math.PI) * 40 * s; ctx.save(); ctx.translate(x, y); ctx.rotate(Math.atan2(y1 - y0, x1 - x0) + (i % 2 ? 0 : 0)); ellipse(ctx, 0, 0, 22 * s, (i % 2 ? 6 : 13) * s); ctx.lineWidth = 9 * s; ctx.strokeStyle = INK; ctx.stroke(); ctx.lineWidth = 5 * s; ctx.strokeStyle = '#9aa3b0'; ctx.stroke(); ctx.restore(); }
}
function scales(ctx, x, y, s, tilt = 0) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  rrect(ctx, -70, -14, 140, 28, 8); fillStroke(ctx, '#8a5a32', 6); rrect(ctx, -10, -260, 20, 250, 6); fillStroke(ctx, GOLD, 5);
  ctx.save(); ctx.translate(0, -250); ctx.rotate(tilt); rrect(ctx, -170, -9, 340, 18, 6); fillStroke(ctx, GOLD, 5);
  for (const sd of [-1, 1]) { const px = sd * 160; ctx.save(); ctx.translate(px, 0); ctx.rotate(-tilt); line(ctx, 0, 0, -45, 120, 4); line(ctx, 0, 0, 45, 120, 4); ctx.beginPath(); ctx.arc(0, 118, 60, 0, Math.PI); ctx.closePath(); fillStroke(ctx, GOLD, 5); ctx.restore(); }
  ctx.restore(); circle(ctx, 0, -255, 16); fillStroke(ctx, GOLD, 5);
  ctx.restore();
}
function gift(ctx, x, y, s) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  rrect(ctx, -70, -120, 140, 120, 8); fillStroke(ctx, '#e0392f', 6); rrect(ctx, -80, -140, 160, 30, 6); fillStroke(ctx, '#ff5a4f', 6);
  rrect(ctx, -12, -140, 24, 140, 2); fillStroke(ctx, '#ffd23a', 4);
  for (const sd of [-1, 1]) { ctx.beginPath(); ctx.ellipse(sd * 28, -160, 32, 18, sd * .5, 0, TAU); fillStroke(ctx, '#ffd23a', 5); }
  ctx.restore();
}
function handMirror(ctx, x, y, s) { ctx.save(); ctx.translate(x, y); ctx.scale(s, s); rrect(ctx, -16, 40, 32, 130, 10); fillStroke(ctx, '#e86f9a', 6); mirror(ctx, 0, -30, 130, 150, null, '#e86f9a'); ctx.restore(); }
function throne(ctx, x, y, s) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  ctx.beginPath(); ctx.moveTo(-90, 0); ctx.lineTo(-90, -300); ctx.quadraticCurveTo(0, -380, 90, -300); ctx.lineTo(90, 0); fillStroke(ctx, '#b0233a', 7);
  rrect(ctx, -120, -120, 240, 50, 10); fillStroke(ctx, GOLD, 6); for (const sd of [-1, 1]) { rrect(ctx, sd * 110 - 14, -130, 28, 130, 6); fillStroke(ctx, GOLD, 6); }
  circle(ctx, 0, -320, 22); fillStroke(ctx, '#3fa35b', 5);
  ctx.restore();
}
function tile(ctx, x, y, w, h, col, k = 1) {
  if (k <= .01) return; ctx.save(); ctx.translate(x, y); ctx.scale(k, k); rrect(ctx, -w / 2, -h / 2, w, h, 40); fillStroke(ctx, col, 9);
  ctx.fillStyle = 'rgba(255,255,255,.2)'; rrect(ctx, -w / 2 + 16, -h / 2 + 14, w - 32, 22, 11); ctx.fill(); ctx.restore();
}
function leaf(ctx, x, y, s, rot) { ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(s, s); ctx.beginPath(); ctx.moveTo(-40, 0); ctx.quadraticCurveTo(0, -30, 40, 0); ctx.quadraticCurveTo(0, 30, -40, 0); fillStroke(ctx, '#7cb342', 5); line(ctx, -40, 0, 34, 0, 3, 'rgba(40,60,20,.5)'); ctx.restore(); }
function bench(ctx, x, y, s) { ctx.save(); ctx.translate(x, y); ctx.scale(s, s); rrect(ctx, -260, -90, 520, 34, 8); fillStroke(ctx, '#9b6b3c', 6); rrect(ctx, -260, -190, 520, 30, 8); fillStroke(ctx, '#9b6b3c', 6); for (const sx of [-220, 200]) { rrect(ctx, sx, -190, 22, 190, 4); fillStroke(ctx, '#5a3a22', 5); } ctx.restore(); }
function spotlight(ctx, x, top, w0, w1, y1, a) { if (a <= 0) return; ctx.save(); ctx.globalCompositeOperation = 'lighter'; const g = ctx.createLinearGradient(0, top, 0, y1); g.addColorStop(0, `rgba(255,240,200,${.4 * a})`); g.addColorStop(1, `rgba(255,230,180,${.08 * a})`); path(ctx, [[x - w0 / 2, top], [x + w0 / 2, top], [x + w1 / 2, y1], [x - w1 / 2, y1]]); ctx.fillStyle = g; ctx.fill(); ellipse(ctx, x, y1, w1 / 2, 40); ctx.fillStyle = `rgba(255,240,200,${.25 * a})`; ctx.fill(); ctx.restore(); }
function classroom(ctx, cam, t, o = {}) {
  applyCam(ctx, cam, .3); ctx.fillStyle = o.wall || '#f3d9a4'; ctx.fillRect(-900, -600, 2900, 2300);
  ctx.fillStyle = 'rgba(120,70,20,.08)'; for (let i = 0; i < 14; i++) ctx.fillRect(-900 + i * 220, -600, 110, 2300);
  // window
  rrect(ctx, 760, 280, 300, 360, [150, 150, 6, 6]); fillStroke(ctx, '#9fdcf5', 8); line(ctx, 910, 290, 910, 640, 7); line(ctx, 770, 470, 1050, 470, 7); drawCloud(ctx, 880 + Math.sin(t * .3) * 20, 400, 40, 3);
  applyCam(ctx, cam, .55);
  rrect(ctx, -40, 230, 760, 470, 14); fillStroke(ctx, '#8a5a32', 9); rrect(ctx, -10, 258, 700, 414, 6); fillStroke(ctx, '#2e5a45', 6);
  ctx.save(); ctx.globalAlpha = .9; const s = o.board || ['অ আ ই ঈ', 'ক খ গ ঘ', '১ + ১ = ২'];
  s.forEach((L, i) => text(ctx, L, 340, 340 + i * 120, 84, 'rgba(250,250,240,.92)', INK, 0, 'Baloo', 600)); ctx.restore();
  rrect(ctx, -10, 672, 700, 20, 4); fillStroke(ctx, '#8a5a32', 5);
  applyCam(ctx, cam, 1); ctx.fillStyle = '#b98352'; ctx.fillRect(-1200, 1040, 3500, 1600); ctx.fillStyle = 'rgba(80,40,10,.15)'; for (let i = 0; i < 16; i++) ctx.fillRect(-1200, 1040 + i * 90, 3500, 6);
  line(ctx, -1200, 1040, 2300, 1040, 8, 'rgba(60,30,10,.5)');
}
function plainRoom(ctx, cam, wall = '#cfe3d8', floor = '#b98352', fy = 1100) {
  applyCam(ctx, cam, .3); ctx.fillStyle = wall; ctx.fillRect(-900, -600, 2900, 2600);
  ctx.fillStyle = 'rgba(0,0,0,.05)'; for (let i = 0; i < 14; i++) ctx.fillRect(-900 + i * 220, -600, 110, 2600);
  applyCam(ctx, cam, 1); ctx.fillStyle = floor; ctx.fillRect(-1200, fy, 3500, 1800); line(ctx, -1200, fy, 2300, fy, 8, 'rgba(60,30,10,.45)');
}
function duskSky(ctx, cam, t, horizon = 1150) {
  applyCam(ctx, cam, .05); const g = ctx.createLinearGradient(0, -400, 0, horizon); g.addColorStop(0, '#3b3f8f'); g.addColorStop(.55, '#e4708a'); g.addColorStop(1, '#ffc07a'); ctx.fillStyle = g; ctx.fillRect(-2000, -2000, 5080, horizon + 2000);
  applyCam(ctx, cam, .08); circle(ctx, 540, horizon - 60, 120); ctx.fillStyle = '#ffd98a'; ctx.fill();
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; const sg = ctx.createRadialGradient(540, horizon - 60, 60, 540, horizon - 60, 700); sg.addColorStop(0, 'rgba(255,200,120,.5)'); sg.addColorStop(1, 'rgba(255,150,100,0)'); ctx.fillStyle = sg; ctx.fillRect(-300, horizon - 900, 1700, 1400); ctx.restore();
  for (let i = 0; i < 18; i++) { const R = rng(i + 70); circle(ctx, R() * 1080, R() * 500 - 100, 2 + R() * 2); ctx.fillStyle = `rgba(255,255,255,${.4 + .4 * Math.sin(t * 2 + i)})`; ctx.fill(); }
}
function silhouetteTown(ctx, base, col = '#3a2a4a') {
  const xs = [-260, -60, 120, 300, 470, 640, 820, 990, 1170];
  ctx.fillStyle = col; xs.forEach((x, i) => { const h = 200 + ((i * 7) % 5) * 60; ctx.fillRect(x, base - h, 150 + (i % 3) * 25, h + 600); });
  ctx.beginPath(); ctx.moveTo(475, base); ctx.quadraticCurveTo(480, base - 230, 560, base - 300); ctx.quadraticCurveTo(640, base - 230, 645, base); ctx.fill();
}
function shadowMan(o) { return Object.assign({ sil: '#3b2352', eyesGlow: true, shadow: false, belt: false }, o); }
function pop(lt, t0, d = .35) { return backOut(clamp((lt - t0) / d)); }
