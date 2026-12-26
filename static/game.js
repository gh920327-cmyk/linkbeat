/* 링크비트 플레이 화면 */
'use strict';

const JUDGE = { perfect: 0.055, great: 0.09, good: 0.14, bad: 0.18 };
const EARLIEST_NOTE = 0.15;
const LEAD_GAP = 0.8;      // 세 번째 '딱'(노래 시작) 뒤 이만큼(초) 지나서 첫 노트가 화면 맨 위에 들어오게   // 곡 처음부터 할 때 이보다 앞(또는 음수 시간)의 노트는 빼요   // PERFECT ±55ms (예전 ±45ms에서 조금 넓힘)
const WEIGHT = { perfect: 1, great: 0.7, good: 0.4, miss: 0 };
const JUDGE_COLORS = { perfect: '#ffe45e', great: '#5effa1', good: '#5ec8ff', miss: '#ff5a6e' };
const JUDGE_TEXT = { perfect: 'PERFECT', great: 'GREAT', good: 'GOOD', miss: 'MISS' };
const JUDGE_IDX = { perfect: 0, great: 1, good: 2, miss: 3 };
const JUDGE_KINDS = ['perfect', 'great', 'good', 'miss'];
const C_WHITE = '#eef3ff', C_BLUE = '#3f8cff', C_GOLD = '#ffc83d', C_CYAN = '#4de1ff', C_RED = '#ff3b55';
function laneColors(nl) {
  const t = themeColors();   // 꾸미기 테마 색
  return nl === 6 ? [t.a, t.b, t.c, t.c, t.b, t.a] : [t.a, t.b, t.b, t.a];
}
const UI_FONT = '"Orbitron", "Noto Sans KR", sans-serif';
/* 점수·콤보·판정 글자: 길쭉하고 읽기 쉬운 Saira (기울임) — 3과 8, 5와 S가 헷갈리지 않게 */
const NUM_FONT = '"Saira", "Orbitron", "Noto Sans KR", sans-serif';
function numFont(ctx, weight, px, italic = true, stretch = 'condensed') {
  ctx.font = `${italic ? 'italic ' : ''}${weight} ${Math.round(px)}px ${NUM_FONT}`;
  if ('fontStretch' in ctx) ctx.fontStretch = stretch;
}
function plainFont(ctx) { if ('fontStretch' in ctx) ctx.fontStretch = 'normal'; }

/* 노트 칸 캔버스의 배율: 휴대폰은 2배까지만 (그리는 양을 줄여 끊김 방지) · '가볍게' 설정이면 1배 */
function fieldDpr() {
  const d = window.devicePixelRatio || 1;
  if (perfOpt.lite) return Math.min(1, d);
  return isTouch ? Math.min(2, d) : d;
}
/* 프레임 표시 (설정에서 켬): 플레이 화면 구석에 초당 프레임 수 · 가장 느렸던 순간 · 한 프레임 그리는 데 든 시간
   숫자는 0.5초에 한 번만 바꿈 (표시 자체가 부담이 되지 않게) */
const frameMeter = {
  el: null, last: 0, n: 0, sum: 0, worst: 0, work: 0, shown: 0,
  reset() { this.last = 0; this.n = 0; this.sum = 0; this.worst = 0; this.work = 0; this.shown = 0; if (this.el) { this.el.remove(); this.el = null; } },   // 새 판: 지난 판 숫자는 지움
  frame(t0, t1) {
    if (!perfOpt.fps) { if (this.el) { this.el.remove(); this.el = null; } this.last = 0; return; }
    if (this.last) {
      const gap = t0 - this.last;
      if (gap > 0 && gap < 1000) { this.n++; this.sum += gap; if (gap > this.worst) this.worst = gap; this.work += t1 - t0; }   // 1초 넘게 멈춘 건(창 전환 등) 빼고 셈
    }
    this.last = t0;
    if (!this.shown) this.shown = t0;
    if (t0 - this.shown < 500 || !this.n) return;
    if (!this.el) {
      const host = document.getElementById('screen-game');
      if (!host) return;
      this.el = document.createElement('div');
      this.el.className = 'fps-meter';
      host.appendChild(this.el);
    }
    const fps = 1000 / (this.sum / this.n), low = 1000 / this.worst;
    this.el.textContent = `${Math.round(fps)} FPS · 최저 ${Math.round(low)} · 그리기 ${(this.work / this.n).toFixed(1)}ms`;
    this.el.classList.toggle('bad', low < fps * 0.6);    // 한순간이라도 평소의 60% 밑으로 떨어지면 주황색
    this.n = 0; this.sum = 0; this.worst = 0; this.work = 0; this.shown = t0;
  },
};

/* 캔버스 크기를 부모에 맞추고 레인 배치를 계산 */
function fitCanvas(cv, nl = 4, opts = {}) {
  const dpr = fieldDpr();
  const r = cv.parentElement.getBoundingClientRect();
  const w = Math.max(200, Math.floor(r.width));
  const h = Math.max(260, Math.floor(r.height));
  // 크기는 정수로 내려서 비교 (캔버스 크기는 어차피 소수점이 버려짐) — 화면 배율이 125%·150%(또는 브라우저 확대)면 w * dpr 이 소수라서,
  // 예전엔 '크기가 다르다'고 보고 매 프레임 캔버스를 새로 만들었음
  const pxW = Math.floor(w * dpr), pxH = Math.floor(h * dpr);
  if (cv.width !== pxW || cv.height !== pxH) {
    cv.width = pxW;
    cv.height = pxH;
    cv.style.width = w + 'px';
    cv.style.height = h + 'px';
  }
  const ctx = cv.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const scale = opts.scale || 1;                       // 꾸미기: 레인 폭
  const maxLane = touchShort() ? 9999 : (nl === 6 ? 82 : 100) * scale;   // 휴대폰 가로: 칸을 화면 폭 끝까지 넓게
  const laneW = Math.max(26, Math.min(maxLane, Math.floor((w - (w < 500 ? 8 : 24)) / nl)));
  const fieldW = laneW * nl;
  let x0 = Math.floor((w - fieldW) / 2);               // 꾸미기: 기어 위치
  if (opts.pos === 'left') x0 = Math.min(x0, 24);
  else if (opts.pos === 'right') x0 = Math.max(x0, w - fieldW - 26);
  return { ctx, w, h, nl, laneW, fieldW, x0, colors: laneColors(nl), rx: r.left, ry: r.top };
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/* 레인/노트를 그리는 공통 함수 (플레이·에디터·싱크 맞추기 함께 사용) */
function drawLanes(L, judgeY, pressed, dim) {
  const { ctx, w, h, laneW, fieldW, x0, nl, colors } = L;
  ctx.clearRect(0, 0, w, h);
  // 기어 바탕: 위로 갈수록 어두워지는 그라데이션
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, `rgba(4,6,14,${dim})`);
  bg.addColorStop(0.75, `rgba(10,14,30,${dim})`);
  bg.addColorStop(1, `rgba(14,18,36,${Math.min(1, dim + 0.05)})`);
  ctx.fillStyle = bg;
  ctx.fillRect(x0, 0, fieldW, h);
  for (let l = 0; l < nl; l++) {
    const x = x0 + l * laneW;
    if (l % 2 === 1) { ctx.fillStyle = 'rgba(255,255,255,0.025)'; ctx.fillRect(x, 0, laneW, h); }
    if (pressed && pressed[l]) {        // 누르는 줄: 판정선 근처만 은은하게 (노트가 빛에 묻히지 않게)
      const g = ctx.createLinearGradient(0, judgeY, 0, judgeY - h * 0.3);
      g.addColorStop(0, colors[l] + '38');
      g.addColorStop(1, colors[l] + '00');
      ctx.fillStyle = g;
      ctx.fillRect(x + 1, judgeY - h * 0.3, laneW - 1, h * 0.3);
    }
    ctx.fillStyle = 'rgba(160,190,255,0.08)';
    ctx.fillRect(x, 0, 1, h);
  }
  drawRails(ctx, x0, fieldW, h);
  ctx.fillStyle = 'rgba(80,140,255,0.5)';
  ctx.fillRect(x0 - 1, 0, 1, h);
  ctx.fillRect(x0 + fieldW, 0, 1, h);
}

/* 기어 테두리 (꾸미기·상점): 금속(기본) · 투명 · 나무 · 네온 · 크롬 · 황금 */
const RAIL_STOPS = { metal: ['#2a3148', '#9aa6c4', '#d6dcef', '#2a3148'], wood: ['#3b2412', '#8a5a2e', '#c08a52', '#3b2412'],
  chrome: ['#4b5160', '#e8edf8', '#ffffff', '#4b5160'], gold: ['#5a3d06', '#d9a520', '#fff1a8', '#5a3d06'],
  halloween: ['#26093a', '#ff7a1a', '#ffc36b', '#26093a'], xmas: ['#06200f', '#1f7a3a', '#3fa85a', '#06200f'],
  night: ['#060a24', '#16205a', '#2b3c94', '#060a24'], turntable: ['#33373f', '#a9b0bc', '#eef1f6', '#33373f'] };
function drawRails(ctx, x0, fieldW, h) {
  const st = settings.skin.gear || 'metal';
  if (st === 'clear') {
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(x0 - 2, 0, 1, h); ctx.fillRect(x0 + fieldW + 1, 0, 1, h);
    return;
  }
  const now = performance.now();
  if (st === 'frost') { drawFrostRails(ctx, x0, fieldW, h, now); return; }
  for (const rx of [x0 - 9, x0 + fieldW + 1]) {
    if (st === 'neon') {
      ctx.fillStyle = 'rgba(77,225,255,0.12)';
      ctx.fillRect(rx, 0, 8, h);
      const na = +(0.75 + 0.25 * Math.sin(now / 260)).toFixed(3);
      ctx.save();                        // 빛 번짐은 그려 둔 그림으로 (밝기만 바꿔서 복사)
      ctx.globalAlpha *= na;
      drawGlow(ctx, glowSprite(`nrail|${h}`, 2 + 48, h + 48, '#4de1ff', 14, (c) => { c.fillStyle = '#000'; c.fillRect(24, 24, 2, h); }), rx + 4, h / 2);
      ctx.restore();
      ctx.fillStyle = `rgba(150,240,255,${na})`;
      ctx.fillRect(rx + 3, 0, 2, h);
      continue;
    }
    const c = RAIL_STOPS[st] || RAIL_STOPS.metal;
    const g = ctx.createLinearGradient(rx, 0, rx + 8, 0);
    g.addColorStop(0, c[0]); g.addColorStop(0.45, c[1]); g.addColorStop(0.55, c[2]); g.addColorStop(1, c[3]);
    ctx.fillStyle = g;
    ctx.fillRect(rx, 0, 8, h);
    if (st === 'wood') {          // 나뭇결
      ctx.fillStyle = 'rgba(40,20,5,0.35)';
      for (let y = (rx * 7) % 19; y < h; y += 19) ctx.fillRect(rx + 1 + ((y * 3) % 3), y, 5, 1);
    } else if (st === 'halloween') {    // 보라빛이 숨 쉬듯 + 작은 호박이 천천히 내려옴
      ctx.fillStyle = `rgba(176,107,255,${(0.18 + 0.12 * Math.sin(now / 420)).toFixed(3)})`;
      ctx.fillRect(rx, 0, 8, h);
      for (let y = ((now / 40 + (rx > x0 ? 90 : 0)) % 180) - 20; y < h; y += 180) drawPumpkin(ctx, rx + 4, y, 5);
    } else if (st === 'xmas') {         // 전나무 초록 + 감긴 금빛 줄 + 차례로 깜빡이는 전구 + 작은 눈송이
      drawXmasRail(ctx, rx, h, now, rx > x0);
    } else if (st === 'night') {        // 밤하늘: 남색 + 천천히 흐르는 별 + 반짝이는 큰 별
      drawNightRail(ctx, rx, h, now, rx > x0);
    } else if (st === 'turntable') {    // 턴테이블: 헤어라인 알루미늄 + 플래터 스트로브 점 + 호두나무 테
      drawTurntableRail(ctx, rx, h, now, rx > x0);
    } else if (st === 'gold' || st === 'chrome') {    // 위에서 아래로 흐르는 광택
      const sy = ((now / 5 + (rx > x0 ? 140 : 0)) % (h + 240)) - 120;
      const sg = ctx.createLinearGradient(0, sy - 70, 0, sy + 70);
      sg.addColorStop(0, 'rgba(255,255,255,0)'); sg.addColorStop(0.5, 'rgba(255,255,255,0.6)'); sg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = sg;
      ctx.fillRect(rx, sy - 70, 8, 140);
    }
  }
}
/* 흐르는 무지개 (판정선·콤보 꾸미기) */
function hslHex(h, s, l) {
  s /= 100; l /= 100;
  const k = (n) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  const f = (n) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1))))).toString(16).padStart(2, '0');
  return `#${f(0)}${f(8)}${f(4)}`;
}
function rainbowAt(now, off = 0) { return hslHex(((now / 9 + off) % 360 + 360) % 360, 95, 62); }
function rainbowGrad(ctx, x, w, now) {
  const g = ctx.createLinearGradient(x, 0, x + w, 0);
  for (let i = 0; i <= 6; i++) g.addColorStop(i / 6, rainbowAt(now, -i * 50));
  return g;
}
/* 노트 모양 꾸미기: 별 · 하트 · 보석 */
function starPath(ctx, cx, cy, ro, ri, n = 5) {
  for (let i = 0; i < n * 2; i++) {
    const r = i % 2 ? ri : ro, a = -Math.PI / 2 + (i * Math.PI) / n;
    const px = cx + Math.cos(a) * r, py = cy + Math.sin(a) * r;
    if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py);
  }
  ctx.closePath();
}
function heartPath(ctx, cx, cy, r) {
  const top = cy - r * 0.45;
  ctx.moveTo(cx, cy + r * 0.9);
  ctx.bezierCurveTo(cx - r * 1.35, cy + r * 0.05, cx - r * 0.95, top - r * 0.75, cx, top);
  ctx.bezierCurveTo(cx + r * 0.95, top - r * 0.75, cx + r * 1.35, cy + r * 0.05, cx, cy + r * 0.9);
  ctx.closePath();
}
/* 한 번 그려 둔 그림을 다시 씀 (빛 번짐·그라데이션을 매 프레임 그리면 GPU에서 무거워서 끊김) */
const SPRITES = new Map();
const SPRITE_MAX_PX = 12e6;             // 그려 둔 그림을 다 합친 크기 한도 (약 48MB) — 창 크기를 여러 번 바꿔도 메모리가 쌓이지 않게
let spritePx = 0;
function dropSprite(k) {
  const sp = SPRITES.get(k);
  if (!sp) return;
  spritePx -= sp.c.width * sp.c.height;
  SPRITES.delete(k);
}
function spriteOf(key, w, h, paint, dpr = Math.min(3, window.devicePixelRatio || 1)) {
  const k = `${key}|${dpr}`;
  let sp = SPRITES.get(k);
  if (!sp) {
    const c = document.createElement('canvas');
    c.lang = document.documentElement.lang || '';     // 화면과 같은 언어로 — 글꼴을 못 불러왔을 때 대신 쓰는 글꼴이 화면과 달라지지 않게
    c.width = Math.max(1, Math.ceil(w * dpr)); c.height = Math.max(1, Math.ceil(h * dpr));
    const x = c.getContext('2d');
    x.scale(dpr, dpr);
    paint(x, w, h);
    sp = { c, w, h };
    SPRITES.set(k, sp);
    spritePx += c.width * c.height;
    while (SPRITES.size > 1 && (SPRITES.size > 600 || spritePx > SPRITE_MAX_PX)) dropSprite(SPRITES.keys().next().value);   // 오래된 것부터 버림
  }
  return sp;
}
function drawSprite(ctx, sp, cx, cy, sc = 1) {
  ctx.drawImage(sp.c, cx - sp.w * sc / 2, cy - sp.h * sc / 2, sp.w * sc, sp.h * sc);
}
/* 숫자·판정 글꼴(Saira·Orbitron)이 늦게 불러와지면, 그 전에 대신 쓰던 글꼴로 그려 둔 글자 빛 번짐만 버리고 다시 그림
   (한글 글꼴은 처음 보는 글자가 나올 때마다 조각을 불러와서, 그때마다 전부 버리면 플레이 중에 끊김) */
if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', (e) => {
  const fam = [...((e && e.fontfaces) || [])].map((f) => String(f.family).replace(/["']/g, ''));
  if (!fam.some((f) => f === 'Saira' || f === 'Orbitron')) return;
  for (const k of [...SPRITES.keys()]) if (/^glow\|(judge|fever)\|/.test(k)) dropSprite(k);
  for (const s of Object.values(GLOW_SLOTS)) s.key = '';
});
/* 빛 번짐만 따로 그려 둔 그림: paint 가 그리는 모양의 '그림자(번짐)'만 담음 — 모양 자체는 그때그때 선명하게 그리고, 번짐은 이걸 복사
   (shadowBlur 를 매 프레임 쓰면 그릴 때마다 흐림 계산을 해서 무거움) */
const GLOW_OFF = 4096;
/* 위 방법(모양은 캔버스 밖에, 그림자만 안에)이 이 브라우저에서 되는지 처음 한 번 확인 — 안 되면 모양째 그린 뒤 모양 자리만 지움 */
let glowOffOk = null;
function glowOffWorks() {
  if (glowOffOk !== null) return glowOffOk;
  try {
    const c = document.createElement('canvas'); c.width = c.height = 16;
    const x = c.getContext('2d');
    x.shadowColor = '#fff'; x.shadowBlur = 2; x.shadowOffsetX = GLOW_OFF;
    x.fillRect(4 - GLOW_OFF, 4, 8, 8);
    glowOffOk = x.getImageData(8, 8, 1, 1).data[3] > 128;
  } catch { glowOffOk = true; }
  return glowOffOk;
}
function paintGlow(c, w, h, dpr, color, blur, paint) {
  c.save();
  c.shadowColor = color; c.shadowBlur = blur;
  if (glowOffWorks()) {
    c.shadowOffsetX = GLOW_OFF * dpr;   // 그림자 위치는 배율을 안 타서 직접 곱함
    c.translate(-GLOW_OFF, 0);          // 모양은 화면 밖에, 그림자만 안에
    paint(c, w, h);
  } else {
    paint(c, w, h);
    c.shadowColor = 'rgba(0,0,0,0)'; c.shadowBlur = 0;
    c.globalCompositeOperation = 'destination-out';
    paint(c, w, h);
  }
  c.restore();
}
function glowSprite(key, w, h, color, blur, paint) {
  const dpr = fieldDpr();
  const sp = spriteOf(`glow|${key}|${color}|${blur}`, w, h, (c, cw, ch) => paintGlow(c, cw, ch, dpr, color, blur, paint), dpr);
  sp.dpr = dpr;
  return sp;
}
/* 내용이 자주 바뀌는 빛 번짐(콤보 숫자): 캔버스 한 장을 지우고 다시 칠해서 씀 (숫자가 오를 때마다 새 캔버스를 만들지 않게) */
const GLOW_SLOTS = {};
function glowSlot(slot, key, w, h, color, blur, paint) {
  const dpr = fieldDpr(), full = `${key}|${w}|${h}|${color}|${blur}|${dpr}`;
  let s = GLOW_SLOTS[slot];
  if (!s) {
    const c = document.createElement('canvas');
    c.lang = document.documentElement.lang || '';
    s = GLOW_SLOTS[slot] = { c, key: '', w: 0, h: 0, dpr: 1 };
  }
  if (s.key !== full) {
    const pw = Math.max(1, Math.ceil(w * dpr)), ph = Math.max(1, Math.ceil(h * dpr));
    if (s.c.width !== pw || s.c.height !== ph) { s.c.width = pw; s.c.height = ph; }
    const x = s.c.getContext('2d');
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.clearRect(0, 0, pw, ph);
    x.save();
    x.scale(dpr, dpr);
    paintGlow(x, w, h, dpr, color, blur, paint);
    x.restore();
    s.key = full; s.w = w; s.h = h; s.dpr = dpr;
  }
  return s;
}
/* 빛 번짐 그림 그리기: 화면 픽셀에 딱 맞춰 복사 (번짐은 원래 흐려서 반 픽셀 어긋나도 안 보이고, 딱 맞추면 복사가 가장 빠름) */
function drawGlow(ctx, sp, cx, cy, sc = 1) {
  const d = sp.dpr || 1;
  if (sc !== 1) { ctx.drawImage(sp.c, cx - sp.w * sc / 2, cy - sp.h * sc / 2, sp.w * sc, sp.h * sc); return; }
  const m = ctx.getTransform();
  if (m.a !== d || m.d !== d || m.b || m.c) { ctx.drawImage(sp.c, cx - sp.w / 2, cy - sp.h / 2, sp.w, sp.h); return; }   // 돌리거나 키운 상태면 그냥 그림
  // 위치는 그림 안의 가운데(sp.w/2) 기준으로 잡고, 크기만 캔버스 실제 크기로 (캔버스 크기는 올림이라 sp.w 보다 살짝 클 수 있음)
  ctx.drawImage(sp.c, (Math.round((cx - sp.w / 2) * d + m.e) - m.e) / d, (Math.round((cy - sp.h / 2) * d + m.f) - m.f) / d, sp.c.width / d, sp.c.height / d);
}
/* 호박: 둥근 몸통 세 쪽 + 꼭지 — face면 잭오랜턴 얼굴(이벤트 호박 노트) · 크기·모양마다 한 번만 그려 두고 재사용 */
function drawPumpkin(ctx, cx, cy, r, opts = {}) {
  const rr = Math.max(2, Math.round(r * 2) / 2);
  const { rim = null, face = false, dead = false, glow = 0 } = opts;
  const pad = glow + 6, size = rr * 2.4 + pad * 2;
  const sp = spriteOf(`pk|${rr}|${rim}|${face}|${dead}|${glow}`, size, size, (x, w, h) => paintPumpkin(x, w / 2, h / 2 + rr * 0.1, rr, opts));
  drawSprite(ctx, sp, cx, cy - rr * 0.1, r / rr);
}
function paintPumpkin(ctx, cx, cy, r, { rim = null, face = false, dead = false, glow = 0 } = {}) {
  ctx.save();
  const body = dead ? ['#7a7f92', '#4a5066', '#2e3244'] : ['#ffd08a', '#ff8a1e', '#b8460a'];
  if (glow) { ctx.shadowColor = '#ff8a1e'; ctx.shadowBlur = glow; }
  for (const [ox, sc] of [[-0.42, 0.62], [0.42, 0.62], [0, 0.72]]) {   // 양옆 쪽 → 가운데 쪽 (가운데가 앞)
    const g = ctx.createRadialGradient(cx + ox * r - r * 0.15, cy - r * 0.35, r * 0.1, cx + ox * r, cy, r * 0.95);
    g.addColorStop(0, body[0]); g.addColorStop(0.5, body[1]); g.addColorStop(1, body[2]);
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(cx + ox * r, cy, r * sc, r * 0.82, 0, 0, Math.PI * 2); ctx.fill();
  }
  ctx.shadowBlur = 0;
  if (rim && !dead) {               // 줄 색 테두리 (어느 줄 노트인지 알아보게)
    ctx.strokeStyle = rim; ctx.lineWidth = 2; ctx.shadowColor = rim; ctx.shadowBlur = 8;
    ctx.beginPath(); ctx.ellipse(cx, cy, r * 1.08, r * 0.86, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.shadowBlur = 0;
  }
  ctx.strokeStyle = dead ? 'rgba(20,22,32,0.5)' : 'rgba(120,40,0,0.45)'; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(cx - r * 0.2, cy - r * 0.7); ctx.quadraticCurveTo(cx - r * 0.32, cy, cx - r * 0.2, cy + r * 0.7);
  ctx.moveTo(cx + r * 0.2, cy - r * 0.7); ctx.quadraticCurveTo(cx + r * 0.32, cy, cx + r * 0.2, cy + r * 0.7); ctx.stroke();
  ctx.fillStyle = dead ? '#3b4052' : '#3f8a2a';           // 꼭지
  ctx.beginPath(); ctx.moveTo(cx - r * 0.1, cy - r * 0.72); ctx.lineTo(cx + r * 0.12, cy - r * 0.72); ctx.lineTo(cx + r * 0.2, cy - r * 1.08); ctx.lineTo(cx + r * 0.02, cy - r * 1.05); ctx.closePath(); ctx.fill();
  if (face && !dead) {              // 눈·입에서 불빛
    ctx.fillStyle = 'rgba(255,230,120,1)';
    ctx.shadowColor = '#ffe27a'; ctx.shadowBlur = 8;
    for (const sx of [-1, 1]) { ctx.beginPath(); ctx.moveTo(cx + sx * r * 0.42, cy - r * 0.12); ctx.lineTo(cx + sx * r * 0.18, cy - r * 0.12); ctx.lineTo(cx + sx * r * 0.3, cy - r * 0.42); ctx.closePath(); ctx.fill(); }
    ctx.beginPath(); ctx.moveTo(cx - r * 0.48, cy + r * 0.12);
    for (let i = 0; i <= 6; i++) ctx.lineTo(cx - r * 0.48 + i * r * 0.16, cy + r * (i % 2 ? 0.26 : 0.18));
    ctx.quadraticCurveTo(cx, cy + r * 0.62, cx - r * 0.48, cy + r * 0.12); ctx.fill();
  }
  ctx.restore();
}
/* 이벤트 호박 노트: 치면 🍬 +1 (점수와는 상관없음) */
function drawPumpkinNote(L, lane, yHead, now) {
  const { ctx, laneW, x0, colors } = L;
  const cx = x0 + lane * laneW + laneW / 2;
  const r = Math.min((laneW - 4) * 0.36, settings.skin.noteH * 0.9 + 8);
  const bob = Math.sin(now / 160 + lane) * 1.2;
  const pulse = 0.6 + 0.4 * Math.sin(now / 140 + lane);
  const rr = Math.max(2, Math.round(r));
  const halo = spriteOf(`halo|${rr}`, rr * 4.4, rr * 4.4, (x, w, h) => {
    const hg = x.createRadialGradient(w / 2, h / 2, rr * 0.4, w / 2, h / 2, rr * 2.1);
    hg.addColorStop(0, 'rgba(255,211,107,0.55)'); hg.addColorStop(1, 'rgba(255,140,30,0)');
    x.fillStyle = hg; x.fillRect(0, 0, w, h);
  });
  const a0 = ctx.globalAlpha;
  ctx.globalAlpha = a0 * pulse;
  drawSprite(ctx, halo, cx, yHead + bob, r / rr);
  ctx.globalAlpha = a0;
  drawPumpkin(ctx, cx, yHead + bob, r * 1.08, { rim: colors[lane], face: true, glow: 16 });
  for (let i = 0; i < 3; i++) {          // 둘레를 도는 반짝이
    const a = now / 260 + i * 2.094;
    ctx.fillStyle = i ? '#fff3b0' : '#ff9de0';
    ctx.beginPath(); starPath(ctx, cx + Math.cos(a) * r * 1.55, yHead + bob + Math.sin(a) * r * 1.1, 3, 1.1, 4); ctx.fill();
  }
}
function gemPath(ctx, cx, cy, r) {
  ctx.moveTo(cx - r * 0.62, cy - r * 0.6); ctx.lineTo(cx + r * 0.62, cy - r * 0.6); ctx.lineTo(cx + r * 1.05, cy - r * 0.12);
  ctx.lineTo(cx, cy + r * 0.88); ctx.lineTo(cx - r * 1.05, cy - r * 0.12); ctx.closePath();
}

/* ---------------- 세련된 원형 노트 (진주 · 글라스 오브 · 보석 컷 · 메탈 버튼 · 도트 링 · 헤일로 링 · 네온 튜브 링 · 세그먼트 링): 한 번 그려 둔 그림을 다시 씀 */
const ROUND_NOTES = new Set(['pearl', 'orb', 'brilliant', 'bezel', 'dotring', 'halo', 'tube', 'segring', 'saturn', 'vinyl', 'crystal']);   // 뒤 셋은 상점 (별밤·레코드·유리 세트)
function hexRgb(hex) { const n = parseInt(hex.slice(1, 7), 16); return [n >> 16, (n >> 8) & 255, n & 255]; }
function mixHex(hex, to, t) {          // hex 색을 to(#fff·#000 등) 쪽으로 t만큼
  const a = hexRgb(hex), b = hexRgb(to);
  return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(',')})`;
}
function rgba(hex, a) { const [r, g, b] = hexRgb(hex); return `rgba(${r},${g},${b},${a})`; }
function paintRoundNote(c, st, col, r, m, dead) {
  const cx = m + r, cy = m + r, TAU = Math.PI * 2;
  const C = dead ? '#5a6078' : col;
  const disc = (rr) => { c.beginPath(); c.arc(cx, cy, rr, 0, TAU); };
  const glow = (a, k) => { if (!dead) { c.shadowColor = rgba(col, a); c.shadowBlur = r * k; } };
  if (st === 'pearl') {                  // 진주: 매끈한 구슬 + 부드러운 반사광
    glow(0.55, 0.6);
    const g = c.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.05, cx, cy, r);
    g.addColorStop(0, dead ? '#9aa0b4' : '#ffffff'); g.addColorStop(0.28, mixHex(C, '#ffffff', 0.5)); g.addColorStop(0.72, C); g.addColorStop(1, mixHex(C, '#000000', 0.5));
    c.fillStyle = g; disc(r); c.fill();
    c.shadowBlur = 0;
    c.save(); disc(r); c.clip();                         // 아래쪽 은은한 되비침
    const b = c.createRadialGradient(cx + r * 0.15, cy + r * 0.7, 0, cx + r * 0.15, cy + r * 0.7, r * 0.55);
    b.addColorStop(0, `rgba(255,255,255,${dead ? 0.08 : 0.38})`); b.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = b; c.fillRect(cx - r, cy - r, r * 2, r * 2);
    c.restore();
    const hx = cx - r * 0.32, hy = cy - r * 0.4;          // 반짝 하이라이트
    const s = c.createRadialGradient(hx, hy, 0, hx, hy, r * 0.36);
    s.addColorStop(0, `rgba(255,255,255,${dead ? 0.35 : 0.95})`); s.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = s; c.beginPath(); c.ellipse(hx, hy, r * 0.36, r * 0.24, -0.6, 0, TAU); c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.4)'; c.lineWidth = 1; disc(r - 0.5); c.stroke();
  } else if (st === 'orb') {             // 글라스 오브: 투명한 유리구슬 속에서 색이 빛남
    glow(0.7, 0.7);
    c.fillStyle = rgba(C, dead ? 0.12 : 0.22); disc(r); c.fill();
    c.shadowBlur = 0;
    const k = c.createRadialGradient(cx, cy + r * 0.08, 0, cx, cy + r * 0.08, r * 0.8);
    k.addColorStop(0, dead ? rgba(C, 0.45) : '#ffffff'); k.addColorStop(0.28, rgba(C, dead ? 0.4 : 1)); k.addColorStop(1, rgba(C, 0));
    c.fillStyle = k; disc(r); c.fill();
    c.save(); disc(r - 1); c.clip();                     // 위쪽 유리 반사
    const t = c.createLinearGradient(0, cy - r, 0, cy - r * 0.1);
    t.addColorStop(0, `rgba(255,255,255,${dead ? 0.2 : 0.62})`); t.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = t; c.beginPath(); c.ellipse(cx, cy - r * 0.48, r * 0.7, r * 0.42, 0, 0, TAU); c.fill();
    c.restore();
    c.lineWidth = 1.5; c.strokeStyle = dead ? '#6a7088' : mixHex(col, '#ffffff', 0.45); disc(r - 0.75); c.stroke();
    c.strokeStyle = 'rgba(255,255,255,0.35)'; c.lineWidth = 1;     // 아래 테두리 빛
    c.beginPath(); c.arc(cx, cy, r * 0.8, Math.PI * 0.22, Math.PI * 0.78); c.stroke();
  } else if (st === 'brilliant') {       // 보석 컷: 위에서 본 원형 보석 (면마다 밝기가 달라 반짝임)
    glow(0.6, 0.6);
    c.fillStyle = C; disc(r); c.fill();
    c.shadowBlur = 0;
    c.save(); disc(r); c.clip();
    const N = 16;
    for (let i = 0; i < N; i++) {
      const a0 = i / N * TAU - Math.PI / 2, a1 = (i + 1) / N * TAU - Math.PI / 2, am = (a0 + a1) / 2;
      const t = (i % 2 ? 0.14 : 0) + (Math.cos(am + 2.2) + 1) / 2 * 0.6;     // 왼쪽 위에서 빛
      c.fillStyle = t > 0.36 ? mixHex(C, '#ffffff', Math.min(0.85, (t - 0.36) * 1.5)) : mixHex(C, '#000000', (0.36 - t) * 1.1);
      c.beginPath(); c.moveTo(cx, cy); c.arc(cx, cy, r + 1, a0, a1); c.closePath(); c.fill();
    }
    const T = r * 0.5, oct = [];                          // 가운데 판판한 면 (팔각)
    for (let i = 0; i < 8; i++) { const a = i / 8 * TAU + Math.PI / 8; oct.push([cx + Math.cos(a) * T, cy + Math.sin(a) * T, a]); }
    c.strokeStyle = 'rgba(255,255,255,0.22)'; c.lineWidth = 1;
    c.beginPath(); for (const [px, py, a] of oct) { c.moveTo(px, py); c.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); } c.stroke();
    const tg = c.createLinearGradient(cx - T, cy - T, cx + T, cy + T);
    tg.addColorStop(0, mixHex(C, '#ffffff', dead ? 0.25 : 0.62)); tg.addColorStop(1, mixHex(C, '#ffffff', 0.08));
    c.fillStyle = tg; c.beginPath(); oct.forEach(([px, py], i) => (i ? c.lineTo(px, py) : c.moveTo(px, py))); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.55)'; c.stroke();
    c.restore();
    c.lineWidth = 1.5; c.strokeStyle = dead ? '#7a8098' : 'rgba(255,255,255,0.8)'; disc(r - 0.75); c.stroke();
    if (!dead) { c.fillStyle = '#ffffff'; c.beginPath(); starPath(c, cx - r * 0.3, cy - r * 0.32, r * 0.34, r * 0.08, 4); c.fill(); }
  } else if (st === 'bezel') {           // 메탈 버튼: 은색 금속 테두리 + 볼록한 색 버튼
    glow(0.45, 0.5);
    const sv = dead ? ['#7d8396', '#4c5164', '#6f7588', '#454a5c'] : ['#f6f8ff', '#8a93a8', '#e3e8f5', '#6b7489'];
    let ring;
    if (c.createConicGradient) {
      ring = c.createConicGradient(-Math.PI / 4, cx, cy);
      for (let i = 0; i <= 8; i++) ring.addColorStop(i / 8, sv[i % 4]);
    } else {
      ring = c.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
      ring.addColorStop(0, sv[0]); ring.addColorStop(0.5, sv[1]); ring.addColorStop(1, sv[2]);
    }
    c.fillStyle = ring; disc(r); c.fill();
    c.shadowBlur = 0;
    c.fillStyle = '#161a25'; disc(r * 0.76); c.fill();     // 홈
    const d = c.createRadialGradient(cx - r * 0.2, cy - r * 0.25, r * 0.05, cx, cy, r * 0.68);
    d.addColorStop(0, mixHex(C, '#ffffff', dead ? 0.2 : 0.62)); d.addColorStop(0.5, C); d.addColorStop(1, mixHex(C, '#000000', 0.42));
    c.fillStyle = d; disc(r * 0.67); c.fill();
    const h = c.createLinearGradient(0, cy - r * 0.6, 0, cy - r * 0.05);    // 버튼 윗면 반사
    h.addColorStop(0, `rgba(255,255,255,${dead ? 0.2 : 0.6})`); h.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = h; c.beginPath(); c.ellipse(cx, cy - r * 0.3, r * 0.44, r * 0.26, 0, 0, TAU); c.fill();
    c.strokeStyle = 'rgba(0,0,0,0.35)'; c.lineWidth = 1; disc(r - 0.5); c.stroke();
  } else if (st === 'dotring') {         // 도트 링: 얇은 링 + 꽉 찬 점 (깔끔한 플랫)
    const lw = Math.max(1.6, r * 0.11);
    glow(0.8, 0.55);
    c.lineWidth = lw; c.strokeStyle = rgba(C, dead ? 0.55 : 0.95); disc(r - lw / 2); c.stroke();
    c.shadowBlur = 0;
    const g = c.createLinearGradient(0, cy - r * 0.58, 0, cy + r * 0.58);
    g.addColorStop(0, mixHex(C, '#ffffff', dead ? 0.1 : 0.35)); g.addColorStop(1, C);
    glow(0.6, 0.35);
    c.fillStyle = g; disc(r * 0.58); c.fill();
    c.shadowBlur = 0;
  } else if (st === 'halo') {            // 헤일로 링: 빛나는 링 + 바깥 가는 테 + 가운데 하얀 점
    c.lineWidth = 1.2; c.strokeStyle = rgba(C, dead ? 0.3 : 0.55); disc(r - 0.6); c.stroke();
    const lw = Math.max(3.5, r * 0.28), rr = r * 0.74;
    glow(0.9, 0.6);
    c.lineWidth = lw; c.strokeStyle = C; disc(rr); c.stroke();
    c.shadowBlur = 0;
    c.lineWidth = Math.max(1, lw * 0.3); c.strokeStyle = dead ? 'rgba(255,255,255,0.15)' : mixHex(col, '#ffffff', 0.7); disc(rr); c.stroke();
    if (!dead) { c.shadowColor = '#ffffff'; c.shadowBlur = r * 0.3; }
    c.fillStyle = dead ? '#6a7088' : '#ffffff'; disc(Math.max(1.6, r * 0.17)); c.fill();
    c.shadowBlur = 0;
  } else if (st === 'tube') {            // 네온 튜브 링: 둥근 유리관처럼 입체감 있는 링 (속은 비어 있음)
    const rr = r * 0.74, lw = Math.max(4, r * 0.36);
    glow(0.85, 0.65);
    c.lineWidth = lw; c.strokeStyle = mixHex(C, '#000000', 0.15); disc(rr); c.stroke();
    c.shadowBlur = 0;
    c.lineWidth = lw * 0.55; c.strokeStyle = mixHex(C, '#ffffff', dead ? 0.1 : 0.35); disc(rr); c.stroke();
    c.lineWidth = Math.max(1, lw * 0.18); c.strokeStyle = dead ? 'rgba(255,255,255,0.2)' : 'rgba(255,255,255,0.9)'; c.lineCap = 'round';
    c.beginPath(); c.arc(cx, cy, rr - lw * 0.12, Math.PI * 1.08, Math.PI * 1.5); c.stroke();
    c.lineWidth = Math.max(1, lw * 0.12); c.strokeStyle = dead ? 'rgba(255,255,255,0.1)' : 'rgba(255,255,255,0.45)';
    c.beginPath(); c.arc(cx, cy, rr + lw * 0.1, Math.PI * 0.15, Math.PI * 0.4); c.stroke();
    c.lineCap = 'butt';
  } else if (st === 'segring') {         // 세그먼트 링: 네 조각으로 나뉜 링 (계기판 느낌) + 가는 안쪽 링 + 가운데 점
    const lw = Math.max(2.5, r * 0.2), rr = r - lw / 2 - 0.5, gap = 0.2;
    glow(0.85, 0.55);
    c.lineWidth = lw; c.strokeStyle = C; c.lineCap = 'round';
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 - Math.PI / 4; c.beginPath(); c.arc(cx, cy, rr, a + gap, a + Math.PI / 2 - gap); c.stroke(); }
    c.lineCap = 'butt'; c.shadowBlur = 0;
    c.lineWidth = 1; c.strokeStyle = rgba(C, dead ? 0.3 : 0.6); disc(r * 0.5); c.stroke();
    glow(0.8, 0.3);
    c.fillStyle = dead ? '#6a7088' : mixHex(col, '#ffffff', 0.75); disc(Math.max(1.6, r * 0.2)); c.fill();
    c.shadowBlur = 0;
  } else if (st === 'saturn' || st === 'vinyl' || st === 'crystal') {
    paintShopRound(c, st, col, C, r, cx, cy, dead, glow, disc);
  }
}
function drawRoundNote(L, lane, yHead, yTail, state, st) {
  const { ctx, laneW, x0, colors } = L;
  const nw = laneW - 4, cx = x0 + lane * laneW + 2 + nw / 2;
  const r = Math.round(Math.min(nw * 0.42, settings.skin.noteH * 0.9 + 4) * 2) / 2;
  const col = colors[lane], dead = state === 'dead';
  const spr = (rr) => { const m = Math.ceil(rr * 0.8) + 4; return spriteOf(`rn|${st}|${col}|${rr}|${dead}`, rr * 2 + m * 2, rr * 2 + m * 2, (c) => paintRoundNote(c, st, col, rr, m, dead)); };
  if (yTail !== null && yTail < yHead) {   // 긴 노트: 머리 원과 거의 같은 폭의 굵은 몸통 + 끝에도 같은 폭의 원 (알약 모양)
    const bw = Math.max(8, Math.round(r * 1.84));
    const body = spriteOf(`rnb|${st}|${col}|${bw}|${dead}|${state === 'hold'}`, bw, 8, (c, w) => {
      const a = dead ? 0.35 : state === 'hold' ? 0.95 : 0.78, K = dead ? '#5a6078' : col;
      const g = c.createLinearGradient(0, 0, w, 0);
      g.addColorStop(0, rgba(K, a * 0.45)); g.addColorStop(0.5, rgba(K, st === 'orb' ? a * 0.75 : a)); g.addColorStop(1, rgba(K, a * 0.45));
      c.fillStyle = g; c.fillRect(0, 0, w, 8);
      c.fillStyle = dead ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.5)';      // 양쪽 테두리
      c.fillRect(0, 0, 1.2, 8); c.fillRect(w - 1.2, 0, 1.2, 8);
      c.fillStyle = dead ? 'rgba(255,255,255,0.1)' : 'rgba(255,255,255,0.55)'; c.fillRect(w / 2 - 1, 0, 2, 8);   // 가운데 빛줄
    });
    ctx.drawImage(body.c, cx - bw / 2, yTail, bw, yHead - yTail);
    drawSprite(ctx, spr(Math.max(4, Math.round(r * 1.84) / 2)), cx, yTail);
  }
  const sp = spr(r);
  if (st === 'vinyl') {                  // LP판: 판은 돌고 반사광은 그대로
    ctx.save(); ctx.translate(cx, yHead); ctx.rotate((performance.now() / 380 + lane * 1.3) % (Math.PI * 2)); drawSprite(ctx, sp, 0, 0); ctx.restore();
    drawSprite(ctx, vinylGloss(r, dead), cx, yHead);
  } else drawSprite(ctx, sp, cx, yHead);
  if (state === 'hold') {                // 누르는 중: 살짝 더 밝게
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.35; drawSprite(ctx, sp, cx, yHead); ctx.restore();
  }
}

const NOTE_OWN_FILL = new Set(['circle', 'diamond', 'hollow', 'star', 'heart', 'gem', 'snowflake', 'pumpkin', 'neon', 'line']);
function drawNote(L, lane, yHead, yTail, state, accent = false) {
  if (accent && state !== 'dead') drawAccentGlow(L, lane, yHead);
  if (ROUND_NOTES.has(settings.skin.note)) { drawRoundNote(L, lane, yHead, yTail, state, settings.skin.note); return; }
  const { ctx, laneW, x0, colors } = L;
  const sk = settings.skin;
  const pad = 2;
  const x = x0 + lane * laneW + pad;
  const nw = laneW - pad * 2;
  const col = state === 'dead' ? '#4a5066' : colors[lane];
  const nh = sk.note === 'line' ? Math.max(4, Math.round(sk.noteH * 0.35)) : sk.noteH;
  if (yTail !== null && yTail < yHead) {
    // 긴 노트 몸통
    const g = ctx.createLinearGradient(x, 0, x + nw, 0);
    g.addColorStop(0, col + '55'); g.addColorStop(0.5, col + (state === 'hold' ? 'ee' : 'aa')); g.addColorStop(1, col + '55');
    ctx.fillStyle = g;
    ctx.globalAlpha = state === 'dead' ? 0.4 : 1;
    ctx.fillRect(x + nw * 0.12, yTail, nw * 0.76, yHead - yTail);
    ctx.fillStyle = col;
    ctx.fillRect(x, yTail - 3, nw, 6);
    ctx.globalAlpha = 1;
  }
  if (!NOTE_OWN_FILL.has(sk.note)) {    // 막대·캡슐만 이 그라디언트를 씀 (다른 모양은 자기 색을 따로 칠함 — 예전엔 안 쓰는데도 노트마다 만들었음)
    const g2 = ctx.createLinearGradient(0, yHead - nh / 2, 0, yHead + nh / 2);
    g2.addColorStop(0, state === 'dead' ? '#6a7088' : '#ffffff');
    g2.addColorStop(0.35, col);
    g2.addColorStop(1, state === 'dead' ? '#30354a' : shade(col));
    ctx.fillStyle = g2;
  }
  if (sk.note === 'round') {
    // 둥근 캡슐
    roundRect(ctx, x + 1, yHead - nh / 2, nw - 2, nh, nh / 2);
    ctx.fill();
  } else if (sk.note === 'circle') {
    // 원형
    const r = Math.min(nw * 0.42, nh * 0.9 + 4);
    ctx.beginPath();
    ctx.arc(x + nw / 2, yHead, r, 0, Math.PI * 2);
    const rg = ctx.createRadialGradient(x + nw / 2 - r * 0.3, yHead - r * 0.3, r * 0.1, x + nw / 2, yHead, r);
    rg.addColorStop(0, state === 'dead' ? '#6a7088' : '#ffffff');
    rg.addColorStop(0.45, col);
    rg.addColorStop(1, state === 'dead' ? '#30354a' : shade(col));
    ctx.fillStyle = rg;
    ctx.fill();
    return;
  } else if (sk.note === 'diamond') {
    // 마름모
    const r = Math.min(nw * 0.42, nh * 0.9 + 4);
    const cx = x + nw / 2;
    ctx.beginPath();
    ctx.moveTo(cx, yHead - r); ctx.lineTo(cx + r * 1.08, yHead); ctx.lineTo(cx, yHead + r); ctx.lineTo(cx - r * 1.08, yHead); ctx.closePath();
    const dg = ctx.createLinearGradient(0, yHead - r, 0, yHead + r);
    dg.addColorStop(0, state === 'dead' ? '#6a7088' : '#ffffff'); dg.addColorStop(0.45, col); dg.addColorStop(1, state === 'dead' ? '#30354a' : shade(col));
    ctx.fillStyle = dg;
    ctx.fill();
    if (state !== 'dead') { ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 1.5; ctx.stroke(); }
    return;
  } else if (sk.note === 'hollow') {
    // 속 빈 원 (링)
    const r = Math.min(nw * 0.42, nh * 0.9 + 4);
    const lw = Math.max(4, r * 0.32);
    if (state !== 'dead') {              // 빛 번짐은 그려 둔 그림으로 (예전엔 노트마다 매 프레임 흐림 계산)
      const S = 2 * Math.ceil(r + lw / 2 + 17);
      drawGlow(ctx, glowSprite(`ring|${r}|${lw}`, S, S, col, 10, (c, w, h) => {
        c.beginPath(); c.arc(w / 2, h / 2, r - 2, 0, Math.PI * 2); c.lineWidth = lw; c.strokeStyle = col; c.stroke();
      }), x + nw / 2, yHead);
    }
    ctx.beginPath();
    ctx.arc(x + nw / 2, yHead, r - 2, 0, Math.PI * 2);
    ctx.lineWidth = lw;
    ctx.strokeStyle = col;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x + nw / 2, yHead, Math.max(2, r * 0.22), 0, Math.PI * 2);
    ctx.fillStyle = state === 'dead' ? '#4a5066' : '#ffffff';
    ctx.fill();
    return;
  } else if (sk.note === 'star' || sk.note === 'heart' || sk.note === 'gem') {
    const dead = state === 'dead';
    const r = Math.min(nw * 0.42, nh * 0.9 + 7);
    const cx = x + nw / 2;
    ctx.beginPath();
    if (sk.note === 'star') starPath(ctx, cx, yHead, r * 1.12, r * 0.5);
    else if (sk.note === 'heart') heartPath(ctx, cx, yHead, r);
    else gemPath(ctx, cx, yHead, r);
    const sg = ctx.createLinearGradient(0, yHead - r, 0, yHead + r);
    sg.addColorStop(0, dead ? '#6a7088' : '#ffffff'); sg.addColorStop(0.45, col); sg.addColorStop(1, dead ? '#30354a' : shade(col));
    ctx.fillStyle = sg;
    if (!dead) {                         // 빛 번짐은 그려 둔 그림으로
      const kind = sk.note, S = 2 * Math.ceil(r * 1.25 + 16);
      drawGlow(ctx, glowSprite(`shape|${kind}|${r}`, S, S, col, 9, (c, w, h) => {
        c.beginPath();
        if (kind === 'star') starPath(c, w / 2, h / 2, r * 1.12, r * 0.5);
        else if (kind === 'heart') heartPath(c, w / 2, h / 2, r);
        else gemPath(c, w / 2, h / 2, r);
        c.fillStyle = '#000'; c.fill();
      }), cx, yHead);
    }
    ctx.fill();
    if (!dead) {
      ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 1.5; ctx.stroke();
      if (sk.note === 'gem') {        // 보석 면
        ctx.beginPath();
        ctx.moveTo(cx - r * 1.05, yHead - r * 0.12); ctx.lineTo(cx + r * 1.05, yHead - r * 0.12);
        ctx.moveTo(cx - r * 0.3, yHead - r * 0.6); ctx.lineTo(cx - r * 0.45, yHead - r * 0.12); ctx.lineTo(cx, yHead + r * 0.88);
        ctx.moveTo(cx + r * 0.3, yHead - r * 0.6); ctx.lineTo(cx + r * 0.45, yHead - r * 0.12); ctx.lineTo(cx, yHead + r * 0.88);
        ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 1; ctx.stroke();
        const tw = 0.5 + 0.5 * Math.sin(performance.now() / 180 + lane);      // 반짝
        ctx.fillStyle = `rgba(255,255,255,${(0.35 + 0.5 * tw).toFixed(3)})`;
        ctx.beginPath(); starPath(ctx, cx - r * 0.4, yHead - r * 0.32, r * 0.28, r * 0.08, 4); ctx.fill();
      }
    }
    return;
  } else if (sk.note === 'snowflake') {
    drawSnowflake(ctx, x + nw / 2, yHead, Math.min(nw * 0.44, nh * 0.95 + 7), col, state === 'dead');
    return;
  } else if (sk.note === 'pumpkin') {
    const r = Math.min(nw * 0.4, nh * 0.9 + 6);
    drawPumpkin(ctx, x + nw / 2, yHead, r, { rim: col, dead: state === 'dead' });
    return;
  } else if (sk.note === 'neon') {
    // 네온 테두리 막대 (속은 은은하게)
    const dead = state === 'dead';
    roundRect(ctx, x + 2, yHead - nh / 2 + 1, nw - 4, nh - 2, Math.min(6, nh / 2));
    ctx.fillStyle = col + (dead ? '18' : '30');
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = dead ? '#4a5066' : col;
    if (!dead) {                         // 빛 번짐은 그려 둔 그림으로
      const m = 24;
      drawGlow(ctx, glowSprite(`neon|${nw}|${nh}`, nw + m * 2, nh + m * 2, col, 14, (c) => {
        roundRect(c, m + 2, m + 1, nw - 4, nh - 2, Math.min(6, nh / 2)); c.lineWidth = 3; c.strokeStyle = col; c.stroke();
      }), x + nw / 2, yHead);
    }
    ctx.stroke();
    if (!dead) { ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fillRect(x + 6, yHead - 1, nw - 12, 2); }
    return;
  } else if (sk.note === 'line') {
    // 얇은 빛줄기
    if (state !== 'dead') {              // 빛 번짐은 그려 둔 그림으로
      const m = 20;
      drawGlow(ctx, glowSprite(`line|${nw}|${nh}`, nw + m * 2, nh + m * 2, col, 12, (c) => { c.fillStyle = col; c.fillRect(m, m, nw, nh); }), x + nw / 2, yHead);
    }
    ctx.fillStyle = col;
    ctx.fillRect(x, yHead - nh / 2, nw, nh);
    return;
  } else {
    // 막대 (기본): 납작한 막대 + 위쪽 광택
    ctx.fillRect(x, yHead - nh / 2, nw, nh);
  }
  if (state !== 'dead' && nh >= 10) {
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.fillRect(x + (sk.note === 'round' ? nh / 2 : 2), yHead - nh / 2 + 2, nw - (sk.note === 'round' ? nh : 4), 2);
  }
}
function shade(hex) {
  const n = parseInt(hex.slice(1), 16);
  const f = (v) => Math.max(0, Math.round(v * 0.45));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

/* 판정선 모양: 자동이면 원형·속 빈 원 노트일 때 원형 받침, 아니면 막대 */
function lineStyleOf() {
  const sk = settings.skin;
  const st = sk.lineStyle || 'auto';
  if (st !== 'auto') return st;
  return ['circle', 'hollow', 'diamond', 'star', 'heart', 'gem', 'pumpkin', 'snowflake'].includes(sk.note) || ROUND_NOTES.has(sk.note) ? 'ring' : 'bar';
}
function receptorR(L) {
  const nw = L.laneW - 4;
  return Math.min(nw * 0.42, settings.skin.noteH * 0.9 + 4);
}
function drawJudgeLine(L, judgeY, pressed, fx = null, now = performance.now()) {
  const { ctx, laneW, fieldW, x0, nl, colors } = L;
  // 판정선 + 아래 기어 패널
  const pg = ctx.createLinearGradient(0, judgeY, 0, L.h);
  pg.addColorStop(0, '#1a2038'); pg.addColorStop(1, '#0b0e1c');
  ctx.fillStyle = pg;
  const style = lineStyleOf();
  const rb = settings.skin.line === 'rainbow';
  const lc = rb ? rainbowAt(now) : (LINE_COLORS[settings.skin.line] || C_RED);
  if (LINE_DECO[settings.skin.line]) drawLineDeco(ctx, L, judgeY, now, style, 'pre');
  if (style === 'ring') {
    // 원형 받침 (동그란 노트 전용): 줄마다 노트 크기의 동그란 받침, 누르면 차오르고 칠 때 링이 퍼짐
    const r = receptorR(L);
    ctx.fillRect(x0 - 9, judgeY + r + 6, fieldW + 18, L.h - judgeY - r - 6);
    ctx.fillStyle = lc + '40';
    ctx.fillRect(x0, judgeY - 1, fieldW, 2);
    for (let l = 0; l < nl; l++) {
      const cx = x0 + l * laneW + laneW / 2;
      const on = pressed && pressed[l];
      const hit = fx ? (now - (fx.flash[l] || -1e9)) / 180 : 9;
      const grow = hit < 1 ? (1 - hit) * 0.18 : 0;
      ctx.beginPath();
      ctx.arc(cx, judgeY, r * (1 + grow), 0, Math.PI * 2);
      ctx.fillStyle = on ? colors[l] + 'cc' : 'rgba(10,14,28,0.85)';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = on ? '#ffffff' : lc;
      if (rb) {                          // 무지개 선: 색이 매 프레임 바뀌어서 그려 둘 수 없음 → 그대로 그림
        ctx.shadowColor = on ? colors[l] : lc;
        ctx.shadowBlur = on ? 22 : 12;
        ctx.stroke();
        ctx.shadowBlur = 0;
      } else {                           // 빛 번짐은 그려 둔 그림으로 (칠 때 커지는 동안엔 같이 키움), 링은 그대로 선명하게
        const gc = on ? colors[l] : lc, gb = on ? 22 : 12, S = 2 * Math.ceil(r + 38);
        drawGlow(ctx, glowSprite(`rcp|${r}|${on ? 1 : 0}`, S, S, gc, gb, (c, w, h) => {
          c.beginPath(); c.arc(w / 2, h / 2, r, 0, Math.PI * 2); c.lineWidth = 3; c.strokeStyle = on ? '#ffffff' : lc; c.stroke();
        }), cx, judgeY, 1 + grow);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(cx, judgeY, r * 0.55, 0, Math.PI * 2);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = on ? 'rgba(255,255,255,0.9)' : colors[l] + '66';
      ctx.stroke();
      if (hit < 1) {                       // 칠 때 퍼지는 링
        ctx.beginPath();
        ctx.arc(cx, judgeY, r * (1 + hit * 0.9), 0, Math.PI * 2);
        ctx.lineWidth = 3 * (1 - hit);
        ctx.strokeStyle = `rgba(255,255,255,${(0.8 * (1 - hit)).toFixed(3)})`;
        ctx.stroke();
      }
    }
  } else {
    ctx.fillRect(x0 - 9, judgeY + 6, fieldW + 18, L.h - judgeY - 6);
    const th = style === 'thin' ? 2 : 6;
    if (settings.skin.line === 'ghost') drawGhostWisps(ctx, x0, fieldW, judgeY, now);
    const lgb = style === 'thin' ? 12 : 18;
    if (rb) {                            // 무지개 선: 색이 매 프레임 바뀌어서 그대로 그림
      ctx.fillStyle = rainbowGrad(ctx, x0, fieldW, now);
      ctx.shadowColor = lc;
      ctx.shadowBlur = lgb;
      ctx.fillRect(x0, judgeY - th / 2, fieldW, th);
      ctx.shadowBlur = 0;
    } else {                             // 빛 번짐은 그려 둔 그림으로 (예전엔 기어 너비만큼 매 프레임 흐림 계산 — 가장 넓은 흐림이었음)
      const m = Math.ceil(lgb * 1.5) + 3;
      drawGlow(ctx, glowSprite(`jline|${fieldW}|${th}`, fieldW + m * 2, th + m * 2, lc, lgb, (c) => { c.fillStyle = lc; c.fillRect(m, m, fieldW, th); }), x0 + fieldW / 2, judgeY);
      ctx.fillStyle = lc;
      ctx.fillRect(x0, judgeY - th / 2, fieldW, th);
    }
    if (style !== 'thin') {
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.fillRect(x0, judgeY - 1, fieldW, 1);
    }
  }
  if (settings.skin.line === 'lights') drawXmasLights(ctx, x0, fieldW, judgeY, now, style === 'ring' ? receptorR(L) : 0, nl);
  if (LINE_DECO[settings.skin.line]) drawLineDeco(ctx, L, judgeY, now, style, 'post', pressed);
  // 키(터치 영역) 표시
  const keys = keysFor(nl);
  ctx.font = `700 ${laneW < 60 ? 12 : 15}px "JetBrains Mono", monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const bh = isTouch ? (touchShort() ? 46 : 64) : 40;
  if (style === 'ring') {       // 원형 받침: 키 이름은 받침 안에 (아래 칸 없이)
    if (!isTouch) {
      ctx.font = `700 ${laneW < 60 ? 10 : 12}px "JetBrains Mono", monospace`;
      for (let l = 0; l < nl; l++) {
        const on = pressed && pressed[l];
        ctx.fillStyle = on ? '#0b0b14' : 'rgba(255,255,255,0.55)';
        ctx.fillText(keyLabel(keys[l]), x0 + l * laneW + laneW / 2, judgeY + 1);
      }
    }
    return;
  }
  const top = judgeY + 14;
  for (let l = 0; l < nl; l++) {
    const x = x0 + l * laneW;
    const on = pressed && pressed[l];
    ctx.fillStyle = on ? colors[l] : 'rgba(255,255,255,0.07)';
    ctx.fillRect(x + 3, top, laneW - 6, bh);
    ctx.fillStyle = on ? 'rgba(255,255,255,0.6)' : colors[l] + '55';
    ctx.fillRect(x + 3, top, laneW - 6, 3);
    if (!isTouch) {
      ctx.fillStyle = on ? '#0b0b14' : 'rgba(255,255,255,0.6)';
      ctx.fillText(keyLabel(keys[l]), x + laneW / 2, top - 2 + bh / 2);
    }
  }
}

/* ============================================================ 풀콤보 연출 (플레이·꾸미기 미리보기·상점이 같이 씀)
   basic: 빛 고리·반짝이 · fireworks: 불꽃놀이 · stars: 별가루 폭죽 · hero: 내 캐릭터 승리 · bats: 박쥐 떼(할로윈) · aurora: 오로라(크리스마스) */
const FC_DUR = { basic: 2000, fireworks: 2700, stars: 2500, hero: 2700, bats: 2700, aurora: 2900, meteor: 2800, goldrec: 3000 };
const fcDur = (st) => FC_DUR[st] || FC_DUR.basic;
function fcRand(i, k = 1) { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); }   // 매 프레임 같은 값 (시드 고정)
function drawFcLabel(ctx, cx, cy, e, now, ap, combo, fieldW, style) {
  const pop = Math.min(1, e / 0.08);
  const out = e > 0.8 ? (1 - e) / 0.2 : 1;
  ctx.save();
  ctx.globalAlpha = Math.max(0, out);
  ctx.translate(cx, cy);
  ctx.transform(1, 0, -0.18, 1, 0, 0);
  const sc = (2.1 - 1.1 * pop) * (fieldW < 300 ? 0.75 : 1);
  ctx.scale(sc, sc);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = `900 30px ${UI_FONT}`;
  const label = ap ? 'ALL PERFECT!' : 'FULL COMBO!';
  if (style === 'bats') {
    const g = ctx.createLinearGradient(-110, 0, 110, 0);
    g.addColorStop(0, '#ffb347'); g.addColorStop(0.5, '#ff7a1a'); g.addColorStop(1, '#c58bff');
    ctx.fillStyle = g; ctx.shadowColor = '#8a2be2';
  } else if (style === 'aurora') {
    const g = ctx.createLinearGradient(-110, 0, 110, 0);
    g.addColorStop(0, '#7dffc8'); g.addColorStop(0.5, '#e8fff6'); g.addColorStop(1, '#c49bff');
    ctx.fillStyle = g; ctx.shadowColor = '#2fe0a8';
  } else if (style === 'meteor') {
    const g = ctx.createLinearGradient(-110, 0, 110, 0);
    g.addColorStop(0, '#b9a6ff'); g.addColorStop(0.5, '#ffffff'); g.addColorStop(1, '#8fe3ff');
    ctx.fillStyle = g; ctx.shadowColor = '#7a6bff';
  } else if (style === 'goldrec') {
    const g = ctx.createLinearGradient(-110, 0, 110, 0);
    const sh = (now / 700) % 1;
    g.addColorStop(0, '#b8860b'); g.addColorStop(clamp(0.3 + sh * 0.4, 0, 1), '#fff6c8'); g.addColorStop(1, '#ffc83d');
    ctx.fillStyle = g; ctx.shadowColor = '#ffb300';
  } else if (ap) {
    const g = ctx.createLinearGradient(-110, 0, 110, 0);
    const sh = (now / 600) % 1;
    g.addColorStop(0, '#ff9de0'); g.addColorStop(clamp(0.35 + sh * 0.3, 0, 1), '#fff3b0'); g.addColorStop(1, '#9ff6ff');
    ctx.fillStyle = g; ctx.shadowColor = C_GOLD;
  } else { ctx.fillStyle = '#ffffff'; ctx.shadowColor = C_CYAN; }
  ctx.shadowBlur = 22;
  ctx.fillText(label, 0, 0);
  ctx.shadowBlur = 0;
  ctx.font = `700 11px ${UI_FONT}`;
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillText(ap ? `${combo} PERFECT` : `${combo} COMBO`, 0, 28);
  ctx.restore();
}
function drawFcFx(L, style, ap, at, now, combo, avatar = settings.avatar) {
  if (!FC_DUR[style]) style = 'basic';
  const e = (now - at) / fcDur(style);
  if (e < 0 || e >= 1) return;
  const { ctx, h, x0, fieldW } = L;
  const cx = x0 + fieldW / 2, cy = h * 0.4;
  ctx.save();
  ctx.beginPath(); ctx.rect(x0 - 40, 0, fieldW + 80, h); ctx.clip();
  const ms = now - at;
  if (style === 'basic') {
    ctx.fillStyle = ap ? `rgba(255,240,200,${(0.22 * (1 - e)).toFixed(3)})` : `rgba(120,200,255,${(0.16 * (1 - e)).toFixed(3)})`;
    ctx.fillRect(x0, 0, fieldW, h);
    for (const [d, w] of [[0, 4], [0.12, 2]]) {        // 퍼지는 고리 두 개
      const k = clamp((e - d) / 0.5, 0, 1);
      if (k <= 0 || k >= 1) continue;
      ctx.globalAlpha = 1 - k;
      ctx.strokeStyle = ap ? C_GOLD : C_CYAN;
      ctx.lineWidth = w;
      ctx.beginPath(); ctx.arc(cx, cy, 30 + fieldW * 0.7 * k, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    for (let i = 0; i < 26; i++) {                     // 반짝이
      const a = (i * 2.399) % (Math.PI * 2), sp = 0.55 + ((i * 37) % 11) / 20;
      const r = fieldW * 0.62 * sp * Math.min(1, e * 2.2);
      const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r * 0.8 + 60 * e * e;
      ctx.globalAlpha = Math.max(0, 1 - e * 1.15);
      ctx.fillStyle = ap ? ['#fff3b0', C_GOLD, '#ff9de0', '#9ff6ff'][i % 4] : ['#ffffff', C_CYAN, '#9fc4ff'][i % 3];
      const s2 = 2 + (i % 3);
      ctx.fillRect(x - s2 / 2, y - s2 / 2, s2, s2);
    }
    ctx.globalAlpha = 1;
  } else if (style === 'fireworks') {
    ctx.fillStyle = `rgba(10,8,30,${(0.35 * Math.min(1, e * 6) * (1 - e)).toFixed(3)})`;   // 밤하늘처럼 살짝 어둡게
    ctx.fillRect(x0, 0, fieldW, h);
    ctx.globalCompositeOperation = 'lighter';
    const pal = ap ? [['#fff3b0', '#ffc83d'], ['#ff9de0', '#ff4fd8'], ['#9ff6ff', '#4de1ff']] : [['#ffffff', '#4de1ff'], ['#ffd1f0', '#ff5fa2'], ['#fff6c8', '#ffc83d']];
    for (let b = 0; b < 7; b++) {
      const t0 = b * 260, bt = (ms - t0) / 1300;       // 터진 뒤 지난 비율
      const bx = x0 + fieldW * (0.18 + 0.64 * fcRand(b, 1)), by = h * (0.14 + 0.32 * fcRand(b, 2));
      if (ms < t0) continue;
      if (bt < 0.18) {                                   // 올라가는 꼬리
        const k = (ms - t0) / (1300 * 0.18);
        ctx.fillStyle = '#ffe9b0';
        ctx.globalAlpha = 0.9;
        ctx.fillRect(bx - 1.5, h - (h - by) * k, 3, 14);
        continue;
      }
      const k = (bt - 0.18) / 0.82;
      if (k >= 1) continue;
      const [c1, c2] = pal[b % pal.length];
      const R = fieldW * (0.26 + 0.14 * fcRand(b, 3)) * Math.sqrt(k);
      for (const [ring, n, rr, sz] of [[0, 44, 1, 2.8], [1, 22, 0.55, 2.2]]) {
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2 + fcRand(b, 4 + ring);
          const x = bx + Math.cos(a) * R * rr, y = by + Math.sin(a) * R * rr + 46 * k * k;
          ctx.globalAlpha = Math.max(0, 1 - k) * (0.6 + 0.4 * Math.sin(now / 40 + i));
          ctx.fillStyle = (i + ring) % 3 ? c2 : c1;
          ctx.beginPath(); ctx.arc(x, y, sz * (1 - k * 0.45), 0, Math.PI * 2); ctx.fill();
          if (!ring && k < 0.6) {          // 꼬리
            ctx.globalAlpha *= 0.4;
            ctx.beginPath(); ctx.arc(bx + Math.cos(a) * R * 0.82, by + Math.sin(a) * R * 0.82 + 30 * k * k, sz * 0.6, 0, Math.PI * 2); ctx.fill();
          }
        }
      }
      if (k < 0.15) {                                     // 터지는 순간 번쩍
        ctx.globalAlpha = (0.15 - k) / 0.15 * 0.6;
        const fg = ctx.createRadialGradient(bx, by, 2, bx, by, 60);
        fg.addColorStop(0, c1); fg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = fg; ctx.fillRect(bx - 60, by - 60, 120, 120);
      }
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  } else if (style === 'stars') {
    ctx.globalCompositeOperation = 'lighter';
    const pal = ['#fff3b0', '#ffc83d', '#ff9de0', '#9ff6ff', '#ffffff'];
    for (let i = 0; i < 14; i++) {                      // 큰 별이 가운데서 터져 나감
      const a = (i / 14) * Math.PI * 2 + 0.3;
      const k = Math.min(1, e * 1.6);
      const r = fieldW * (0.25 + 0.35 * fcRand(i, 5)) * (1 - (1 - k) * (1 - k));
      const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r * 0.85 + 50 * e * e;
      ctx.globalAlpha = Math.max(0, 1 - e * 1.1);
      ctx.fillStyle = pal[i % pal.length];
      ctx.shadowColor = pal[i % pal.length]; ctx.shadowBlur = 12;
      ctx.save(); ctx.translate(x, y); ctx.rotate(now / 300 + i);
      ctx.beginPath(); starPath(ctx, 0, 0, 9 + 5 * fcRand(i, 6), 4, 5); ctx.fill();
      ctx.restore();
    }
    ctx.shadowBlur = 0;
    for (let i = 0; i < 60; i++) {                      // 위에서 내리는 별가루
      const t0 = fcRand(i, 7) * 0.4, k = (e - t0) / (1 - t0);
      if (k <= 0) continue;
      const x = x0 + fieldW * fcRand(i, 8) + Math.sin(now / 200 + i) * 6, y = -10 + (h * 0.9) * k;
      ctx.globalAlpha = Math.max(0, 1 - k) * (0.5 + 0.5 * Math.sin(now / 60 + i * 3));
      ctx.fillStyle = pal[i % pal.length];
      ctx.beginPath(); starPath(ctx, x, y, 3, 1, 4); ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  } else if (style === 'hero') {
    const k = Math.min(1, ms / 520);                     // 아래에서 통! 튀어 오름
    const ease = k < 1 ? 1 - Math.pow(1 - k, 3) * Math.cos(k * Math.PI * 2.2) : 1;
    const out = e > 0.85 ? (1 - e) / 0.15 : 1;
    ctx.globalAlpha = 0.5 * out;                         // 뒤에서 도는 햇살
    ctx.save(); ctx.translate(cx, h * 0.62); ctx.rotate(now / 1400);
    for (let i = 0; i < 12; i++) {
      ctx.rotate(Math.PI / 6);
      ctx.fillStyle = i % 2 ? (ap ? 'rgba(255,214,90,0.55)' : 'rgba(120,200,255,0.5)') : 'rgba(255,255,255,0.18)';
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-fieldW * 0.11, -fieldW * 0.9); ctx.lineTo(fieldW * 0.11, -fieldW * 0.9); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    ctx.globalAlpha = out;
    const foot = h * 0.95 - (h * 0.24) * ease;
    const sc = Math.max(3, Math.min(fieldW / 60, h / 110));
    if (typeof drawAvatar === 'function' && avatar) {
      const bounce = Math.abs(Math.sin(ms / 170)) * 6 * (ms > 520 ? 1 : 0);
      drawAvatar(ctx, avatar, { expr: 'cheer', pose: 'up', eyes: 'happy', mouth: 'open' }, cx, foot - bounce, sc);
    }
    for (let i = 0; i < 16; i++) {                       // 캐릭터 주변 반짝이
      const a = (i / 16) * Math.PI * 2 + now / 900, r = fieldW * 0.32 + 10 * Math.sin(now / 200 + i);
      ctx.fillStyle = ['#fff3b0', '#ff9de0', '#9ff6ff'][i % 3];
      ctx.globalAlpha = out * (0.5 + 0.5 * Math.sin(now / 90 + i));
      ctx.beginPath(); starPath(ctx, cx + Math.cos(a) * r, h * 0.62 + Math.sin(a) * r * 0.6, 4, 1.4, 4); ctx.fill();
    }
    ctx.globalAlpha = 1;
  } else if (style === 'aurora') {
    drawAuroraFc(ctx, x0, fieldW, h, e, ms, now);
  } else if (style === 'bats') {
    const mk = Math.min(1, ms / 700);                    // 보름달이 떠오름
    ctx.globalAlpha = 0.85 * (e > 0.85 ? (1 - e) / 0.15 : 1);
    const my = h * 0.2 + 40 * (1 - mk);
    const mg = ctx.createRadialGradient(cx, my, 10, cx, my, fieldW * 0.32);
    mg.addColorStop(0, 'rgba(255,236,170,0.95)'); mg.addColorStop(0.35, 'rgba(255,214,120,0.55)'); mg.addColorStop(1, 'rgba(255,180,80,0)');
    ctx.fillStyle = mg; ctx.fillRect(cx - fieldW * 0.4, my - fieldW * 0.4, fieldW * 0.8, fieldW * 0.8);
    ctx.fillStyle = 'rgba(255,240,190,0.9)';
    ctx.beginPath(); ctx.arc(cx, my, fieldW * 0.11, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
    for (let i = 0; i < 26; i++) {                       // 아래에서 위로 날아오르는 박쥐 떼
      const t0 = fcRand(i, 9) * 0.35, k = (e - t0) / 0.65;
      if (k <= 0 || k >= 1) continue;
      const sx = x0 + fieldW * fcRand(i, 10);
      const x = sx + Math.sin(k * 6 + i) * fieldW * 0.08 + (fcRand(i, 11) - 0.5) * fieldW * 0.5 * k;
      const y = h + 20 - (h + 60) * k;
      ctx.globalAlpha = k > 0.85 ? (1 - k) / 0.15 : 1;
      drawBat(ctx, x, y, 5 + 5 * fcRand(i, 12), now / 45 + i);
    }
    ctx.globalAlpha = 1;
  }
  if (style === 'meteor') drawMeteorFc(ctx, x0, fieldW, h, e, ms, now);
  else if (style === 'goldrec') drawGoldRecFc(ctx, cx, h, fieldW, e, ms, now);
  drawFcLabel(ctx, cx, style === 'hero' ? h * 0.22 : style === 'goldrec' ? h * 0.56 : cy, e, now, ap, combo, fieldW, style);
  ctx.restore();
}

/* ============================================================ 🎄 크리스마스 (이벤트 꾸미기) — 모두 한 번 그려 둔 그림을 다시 씀 */
const BULB_C = ['#ff3b4f', '#ffcf4d', '#2fd47a', '#4da3ff', '#ff7ad9'];
function bulbSprite(col, r) {
  return spriteOf(`bulb2|${col}|${r}`, r * 7, r * 7, (c, w, h) => {
    const g = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);      // 은은한 빛 번짐
    g.addColorStop(0, col + 'bb'); g.addColorStop(0.35, col + '44'); g.addColorStop(1, col + '00');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    c.fillStyle = '#3a4a3a'; c.fillRect(w / 2 - r * 0.45, h / 2 - r * 1.35, r * 0.9, r * 0.5);   // 꼭지
    const bg = c.createRadialGradient(w / 2 - r * 0.25, h / 2 - r * 0.2, r * 0.1, w / 2, h / 2, r * 1.05);
    bg.addColorStop(0, '#ffffff'); bg.addColorStop(0.35, col); bg.addColorStop(1, col);
    c.fillStyle = bg; c.beginPath(); c.ellipse(w / 2, h / 2, r * 0.75, r * 1.0, 0, 0, Math.PI * 2); c.fill();
  });
}
function snowSprite(r) {
  return spriteOf(`sflake|${r}`, r * 4, r * 4, (c, w, h) => {
    c.translate(w / 2, h / 2);
    c.strokeStyle = '#ffffff'; c.lineWidth = Math.max(0.8, r * 0.28); c.lineCap = 'round';
    c.shadowColor = '#bfe8ff'; c.shadowBlur = r;
    for (let i = 0; i < 6; i++) { c.rotate(Math.PI / 3); c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -r * 1.5); c.moveTo(0, -r * 0.8); c.lineTo(r * 0.45, -r * 1.15); c.moveTo(0, -r * 0.8); c.lineTo(-r * 0.45, -r * 1.15); c.stroke(); }
  });
}
function drawXmasRail(ctx, rx, h, now, right) {
  const gs = spriteOf(`xrail|${Math.ceil(h / 64) * 64}`, 8, Math.ceil(h / 64) * 64, (c, w, hh) => {   // 감긴 금빛 줄
    c.strokeStyle = 'rgba(255,214,110,0.85)'; c.lineWidth = 1.4;
    c.beginPath();
    for (let y = 0; y <= hh; y += 2) { const x = 4 + Math.sin(y / 11) * 3.2; y ? c.lineTo(x, y) : c.moveTo(x, y); }
    c.stroke();
  });
  ctx.drawImage(gs.c, rx, 0, 8, gs.h);
  const step = 46, t = Math.floor(now / 380);
  for (let i = 0, y = right ? 23 : 0; y < h; y += step, i++) {   // 전구: 다섯 색이 차례로 밝아짐
    const col = BULB_C[i % BULB_C.length];
    const on = (i + t) % 3 !== 0;
    ctx.globalAlpha = on ? 1 : 0.35;
    drawSprite(ctx, bulbSprite(col, 3), rx + 4 + Math.sin(y / 11) * 3.2, y + 6, 1);
  }
  ctx.globalAlpha = 0.8;
  const sf = snowSprite(2);
  for (let y = ((now / 55 + (right ? 70 : 0)) % 140) - 10; y < h; y += 140) drawSprite(ctx, sf, rx + 4 + Math.sin(y / 30 + now / 900) * 6, y);
  ctx.globalAlpha = 1;
}
/* 판정선 꾸미기 '눈 쌓인 전구 줄': 막대 판정선이면 위에 눈 더미, 원형 받침이면 받침마다 눈 모자 · 전구는 판정선 위에서 차례로 반짝 */
function drawXmasLights(ctx, x0, fieldW, judgeY, now, ringR, nl) {
  if (!ringR) {
    const W = Math.round(fieldW);
    const pile = spriteOf(`snowpile|${W}`, W + 8, 14, (c, w, h) => {
      c.fillStyle = '#f4fbff'; c.shadowColor = 'rgba(180,225,255,0.9)'; c.shadowBlur = 6;
      c.beginPath(); c.moveTo(0, h);
      for (let x = 0; x <= w; x += 4) c.lineTo(x, h - 3 - 4 * Math.abs(Math.sin(x / 23)) - 2.5 * Math.abs(Math.sin(x / 7.3 + 1)));
      c.lineTo(w, h); c.closePath(); c.fill();
    });
    drawSprite(ctx, pile, x0 + fieldW / 2, judgeY - 9);
  } else {
    const rr = Math.round(ringR);
    const cap = spriteOf(`snowcap|${rr}`, rr * 2 + 10, rr + 8, (c, w, h) => {
      const cy = h + rr * 0.15;
      c.fillStyle = '#f4fbff'; c.shadowColor = 'rgba(180,225,255,0.9)'; c.shadowBlur = 5;
      c.beginPath(); c.arc(w / 2, cy, rr + 2, Math.PI * 1.12, Math.PI * 1.88);
      for (let a = Math.PI * 1.88; a >= Math.PI * 1.12; a -= 0.12) c.lineTo(w / 2 + Math.cos(a) * (rr - 2), cy + Math.sin(a) * (rr - 2) + 2.2 * Math.abs(Math.sin(a * 9)));
      c.closePath(); c.fill();
    });
    for (let l = 0; l < nl; l++) drawSprite(ctx, cap, x0 + (l + 0.5) * (fieldW / nl), judgeY - rr * 0.15 - (rr + 8) / 2 - 1);
  }
  const n = ringR ? nl + 1 : Math.max(6, Math.round(fieldW / 34));       // 원형 받침이면 받침 사이마다 하나씩
  const t = now / 260;
  for (let i = 0; i < n; i++) {
    const x = ringR ? x0 + (i / nl) * fieldW : x0 + ((i + 0.5) / n) * fieldW;
    const k = 0.5 + 0.5 * Math.sin(t - i * 0.9);
    ctx.globalAlpha = 0.45 + 0.55 * k;
    drawSprite(ctx, bulbSprite(BULB_C[i % BULB_C.length], 3), x, judgeY + 2, 1);
  }
  ctx.globalAlpha = 1;
}
/* 눈꽃 노트: 여섯 갈래 눈 결정 (줄 색으로 빛남) */
function drawSnowflake(ctx, cx, cy, r, col, dead) {
  const rr = Math.max(4, Math.round(r));
  const sp = spriteOf(`snowNote|${rr}|${col}|${dead}`, rr * 3, rr * 3, (c, w, h) => {
    c.translate(w / 2, h / 2);
    if (!dead) { const g = c.createRadialGradient(0, 0, 0, 0, 0, rr * 1.3); g.addColorStop(0, col + '88'); g.addColorStop(1, col + '00'); c.fillStyle = g; c.fillRect(-w / 2, -h / 2, w, h); }
    c.lineCap = 'round';
    for (const [lw, st] of [[rr * 0.34, dead ? '#3a3f52' : col], [rr * 0.14, dead ? '#6a7088' : '#ffffff']]) {
      c.strokeStyle = st; c.lineWidth = lw;
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3, ca = Math.cos(a), sa = Math.sin(a);
        const P = (d, o = 0) => [ca * d - sa * o, sa * d + ca * o];
        c.beginPath();
        c.moveTo(...P(rr * 0.15)); c.lineTo(...P(rr));
        c.moveTo(...P(rr * 0.55)); c.lineTo(...P(rr * 0.8, rr * 0.25));
        c.moveTo(...P(rr * 0.55)); c.lineTo(...P(rr * 0.8, -rr * 0.25));
        c.stroke();
      }
    }
    c.fillStyle = dead ? '#6a7088' : '#ffffff';
    c.beginPath(); c.arc(0, 0, rr * 0.2, 0, Math.PI * 2); c.fill();
  });
  drawSprite(ctx, sp, cx, cy, r / rr);
}
/* 트리 장식볼 (타격 이펙트) */
function drawOrnament(ctx, x, y, s, col, rot) {
  const ss = Math.max(3, Math.round(s));
  const sp = spriteOf(`orn|${ss}|${col}`, ss * 3, ss * 3.4, (c, w, h) => {
    const cx = w / 2, cy = h / 2 + ss * 0.2;
    const g = c.createRadialGradient(cx - ss * 0.35, cy - ss * 0.35, ss * 0.1, cx, cy, ss);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.3, col); g.addColorStop(1, shade(col));
    c.fillStyle = g; c.beginPath(); c.arc(cx, cy, ss, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#d9b44a'; c.fillRect(cx - ss * 0.3, cy - ss * 1.25, ss * 0.6, ss * 0.35);   // 고리 캡
    c.strokeStyle = 'rgba(255,255,255,0.55)'; c.lineWidth = 1;
    c.beginPath(); c.ellipse(cx, cy, ss * 0.95, ss * 0.28, 0, 0, Math.PI * 2); c.stroke();
  });
  ctx.save(); ctx.translate(x, y); ctx.rotate(Math.sin(rot) * 0.5);
  ctx.drawImage(sp.c, -sp.w / 2, -sp.h / 2, sp.w, sp.h);
  ctx.restore();
}
/* 선물 노트 (크리스마스 이벤트): 치면 🎁 +1 — 줄 색 리본 상자 + 금빛 매듭 */
function drawGiftNote(L, lane, yHead, now) {
  const { ctx, laneW, x0, colors } = L;
  const cx = x0 + lane * laneW + laneW / 2;
  const r = Math.min((laneW - 4) * 0.36, settings.skin.noteH * 0.9 + 8);
  const rr = Math.max(4, Math.round(r));
  const bob = Math.sin(now / 160 + lane) * 1.2;
  const pulse = 0.6 + 0.4 * Math.sin(now / 140 + lane);
  const halo = spriteOf(`ghalo|${rr}`, rr * 4.4, rr * 4.4, (x, w, h) => {
    const hg = x.createRadialGradient(w / 2, h / 2, rr * 0.4, w / 2, h / 2, rr * 2.1);
    hg.addColorStop(0, 'rgba(255,236,170,0.6)'); hg.addColorStop(1, 'rgba(255,90,90,0)');
    x.fillStyle = hg; x.fillRect(0, 0, w, h);
  });
  const col = colors[lane];
  const box = spriteOf(`gift|${rr}|${col}`, rr * 3, rr * 3, (c, w, h) => {
    const bx = w / 2 - rr, by = h / 2 - rr * 0.7, bw = rr * 2, bh = rr * 1.7;
    c.shadowColor = '#ff4d5e'; c.shadowBlur = 10;
    const g = c.createLinearGradient(0, by, 0, by + bh);
    g.addColorStop(0, '#ff5a6b'); g.addColorStop(1, '#b3122a');
    c.fillStyle = g; roundRect(c, bx, by, bw, bh, rr * 0.25); c.fill();
    c.shadowBlur = 0;
    c.fillStyle = '#c4101f'; c.fillRect(bx - rr * 0.08, by, bw + rr * 0.16, rr * 0.45);      // 뚜껑
    c.fillStyle = col; c.fillRect(w / 2 - rr * 0.18, by, rr * 0.36, bh);                    // 줄 색 리본 (어느 줄인지)
    c.fillRect(bx, by + bh * 0.42, bw, rr * 0.3);
    c.fillStyle = '#ffd36b';                                                                  // 금빛 매듭
    for (const sx of [-1, 1]) { c.beginPath(); c.ellipse(w / 2 + sx * rr * 0.42, by - rr * 0.22, rr * 0.42, rr * 0.26, sx * 0.5, 0, Math.PI * 2); c.fill(); }
    c.beginPath(); c.arc(w / 2, by - rr * 0.12, rr * 0.18, 0, Math.PI * 2); c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.55)'; c.lineWidth = 1.2; roundRect(c, bx, by, bw, bh, rr * 0.25); c.stroke();
  });
  const a0 = ctx.globalAlpha;
  ctx.globalAlpha = a0 * pulse;
  drawSprite(ctx, halo, cx, yHead + bob, r / rr);
  ctx.globalAlpha = a0;
  drawSprite(ctx, box, cx, yHead + bob, r / rr * 1.04);
  for (let i = 0; i < 3; i++) {          // 둘레를 도는 반짝이
    const a = now / 260 + i * 2.094;
    ctx.fillStyle = i ? '#fff3b0' : '#9ff6c8';
    ctx.beginPath(); starPath(ctx, cx + Math.cos(a) * r * 1.55, yHead + bob + Math.sin(a) * r * 1.1, 3, 1.1, 4); ctx.fill();
  }
}
/* 오로라 풀콤보: 하늘에 초록·보라 빛 커튼이 일렁이고 별이 반짝, 눈이 흩날림 */
function drawAuroraFc(ctx, x0, fieldW, h, e, ms, now) {
  const W = Math.round(fieldW), H = Math.round(h * 0.55);
  const band = spriteOf(`aurora|${W}|${H}`, W, H, (c, w, hh) => {
    for (const [cx, cy, col, wd, ht] of [[0.28, 0.5, '47,224,168', 0.42, 0.42], [0.6, 0.42, '125,255,200', 0.4, 0.38], [0.84, 0.55, '196,155,255', 0.32, 0.36]]) {
      c.save();
      c.translate(w * cx, hh * cy); c.scale(w * wd, hh * ht);       // 타원으로 번지는 빛
      const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
      g.addColorStop(0, `rgba(${col},0.6)`); g.addColorStop(0.6, `rgba(${col},0.22)`); g.addColorStop(1, `rgba(${col},0)`);
      c.fillStyle = g; c.fillRect(-1, -1, 2, 2);
      c.restore();
    }
    for (let x = 0; x < w; x += 3) {                                   // 커튼처럼 세로 결
      const k = 0.5 + 0.5 * Math.sin(x * 0.21) * Math.sin(x * 0.047 + 1.3);
      const g = c.createLinearGradient(0, hh * 0.15, 0, hh * 0.9);
      g.addColorStop(0, 'rgba(220,255,240,0)'); g.addColorStop(0.5, `rgba(220,255,240,${(0.12 * k).toFixed(3)})`); g.addColorStop(1, 'rgba(220,255,240,0)');
      c.fillStyle = g; c.fillRect(x, 0, 1.5, hh);
    }
  });
  const fade = Math.min(1, e / 0.15) * (e > 0.8 ? (1 - e) / 0.2 : 1);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const cols = 16, sw = W / cols;                 // 세로 띠로 잘라 물결처럼 위아래로 일렁임
  for (let i = 0; i < cols; i++) {
    const off = Math.sin(i * 0.55 + ms / 380) * h * 0.05 + Math.sin(i * 0.23 - ms / 610) * h * 0.03;
    ctx.globalAlpha = fade * (0.75 + 0.25 * Math.sin(i * 0.8 + ms / 300));
    ctx.drawImage(band.c, (i * sw / W) * band.c.width, 0, (sw / W) * band.c.width, band.c.height, x0 + i * sw, h * 0.04 + off, sw + 0.5, H);
  }
  ctx.restore();
  for (let i = 0; i < 22; i++) {                   // 반짝이는 별
    const tw = 0.5 + 0.5 * Math.sin(now / 160 + i * 1.7);
    ctx.globalAlpha = fade * tw;
    ctx.fillStyle = i % 3 ? '#ffffff' : '#c8fff0';
    ctx.beginPath(); starPath(ctx, x0 + fieldW * fcRand(i, 21), h * 0.06 + h * 0.4 * fcRand(i, 22), 2.6, 0.9, 4); ctx.fill();
  }
  const sf = snowSprite(3);
  for (let i = 0; i < 18; i++) {                   // 흩날리는 눈
    const k = ((ms / 2600) + fcRand(i, 23)) % 1;
    ctx.globalAlpha = fade * 0.85;
    drawSprite(ctx, sf, x0 + fieldW * fcRand(i, 24) + Math.sin(ms / 500 + i) * 14, -10 + (h + 20) * k, 0.6 + 0.6 * fcRand(i, 25));
  }
  ctx.globalAlpha = 1;
}

/* 유령 판정선: 선 위로 희미한 연기가 피어올라 사라짐 */
function drawGhostWisps(ctx, x0, fieldW, judgeY, now) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 7; i++) {
    const k = ((now / 2600) + i / 7) % 1;
    const x = x0 + fieldW * ((i * 0.37 + 0.11) % 1) + Math.sin(now / 500 + i) * 8;
    const y = judgeY - 4 - k * 46;
    const sp = spriteOf('wisp', 52, 52, (c, w, h) => {
      const g = c.createRadialGradient(w / 2, h / 2, 1, w / 2, h / 2, 24);
      g.addColorStop(0, 'rgba(184,255,224,1)'); g.addColorStop(1, 'rgba(184,255,224,0)');
      c.fillStyle = g; c.fillRect(0, 0, w, h);
    });
    ctx.globalAlpha = 0.22 * (1 - k);
    drawSprite(ctx, sp, x, y, (14 + k * 10) / 24);
  }
  ctx.restore();
}

/* ============================================================ 타격 이펙트 / 콤보 / 판정 글자 */
function fxNew(nl) {
  return {
    flash: new Array(nl).fill(0), rings: [], parts: [],
    // 타격감: 폭발·파편·키 빔·판정선 펄스·기어 반동·흔들림·미스 번쩍임·콤보 축하
    bursts: [], shards: [], glints: [], beamOff: new Array(nl).fill(-1e9), miss: new Array(nl).fill(-1e9),
    holdTick: new Array(nl).fill(0), line: -1e9, bump: -1e9, bumpAmp: 0, shake: -1e9, shakeAmp: 0, mile: null,
  };
}
const FX_NEW = { petal: 950, stardust: 800, bolt: 260, fire: 620, snow: 1150, bat: 900, leaf: 1050, ornament: 950, meteor: 700, notes: 1000, ripple: 760 };   // 새 이펙트와 조각이 사는 시간(ms)
const PETAL_C = ['#ffc4dd', '#ff9cc6', '#ffe1ee', '#ff7fb5'];
const LEAF_C = ['#ff8a1e', '#e2451b', '#ffc93d', '#c8321b'];
const ORN_C = ['#ff3b4f', '#ffcf4d', '#2fbf6a', '#4da3ff', '#d94dff'];
function fxNewParts(fx, lane, e, now) {
  const R = Math.random;
  if (e === 'bolt') {
    const pts = [[0, 0]];
    for (let y = -24; y > -190; y -= 22 + R() * 14) pts.push([(R() - 0.5) * 26, y]);
    fx.parts.push({ lane, at: now, kind: e, pts, vx: 0, vy: 0, life: 260 });
    for (let i = 0; i < 4; i++) fx.parts.push({ lane, at: now, kind: 'boltSpark', vx: (R() - 0.5) * 300, vy: -100 - R() * 220, gr: 700, s: 2 + R() * 2, life: 300 });
    return;
  }
  if (e === 'meteor' || e === 'notes' || e === 'ripple') { fxShopParts(fx, lane, e, now); return; }
  const n = { petal: 7, stardust: 10, fire: 10, snow: 8, bat: 3, leaf: 6, ornament: 5 }[e];
  for (let i = 0; i < n; i++) {
    const base = { lane, at: now, kind: e, dx: (R() - 0.5) * 0.5, life: FX_NEW[e] * (0.7 + R() * 0.3) };
    if (e === 'petal') fx.parts.push({ ...base, vx: (R() - 0.5) * 170, vy: -140 - R() * 160, gr: 230, s: 4 + R() * 4, r: R() * 6, vr: (R() - 0.5) * 9, sw: 4 + R() * 4, c: PETAL_C[i % PETAL_C.length] });
    else if (e === 'leaf') fx.parts.push({ ...base, vx: (R() - 0.5) * 180, vy: -150 - R() * 150, gr: 240, s: 5 + R() * 4, r: R() * 6, vr: (R() - 0.5) * 7, sw: 3 + R() * 3, c: LEAF_C[i % LEAF_C.length] });
    else if (e === 'stardust') fx.parts.push({ ...base, vx: (R() - 0.5) * 240, vy: -80 - R() * 240, gr: 160, s: 3 + R() * 4, ph: R() * 6, c: R() < 0.5 ? '#fff6c8' : '#ffd84d' });
    else if (e === 'fire') fx.parts.push({ ...base, vx: (R() - 0.5) * 60, vy: -150 - R() * 170, gr: -60, s: 6 + R() * 6, dx: (R() - 0.5) * 0.6 });
    else if (e === 'bat') fx.parts.push({ ...base, vx: (i - 1) * (70 + R() * 60), vy: -170 - R() * 120, gr: -40, s: 8 + R() * 3, ph: R() * 6 });
    else if (e === 'ornament') fx.parts.push(i < 3 ? { ...base, vx: (i - 1) * (60 + R() * 50), vy: -190 - R() * 120, gr: 520, s: 5 + R() * 2, r: R() * 6, vr: (R() - 0.5) * 6, c: ORN_C[(i + Math.floor(R() * 4)) % ORN_C.length] }
      : { ...base, kind: 'stardust', vx: (R() - 0.5) * 200, vy: -90 - R() * 180, gr: 160, s: 3 + R() * 2, ph: R() * 6, c: R() < 0.5 ? '#fff6c8' : '#ffd84d' });
    else fx.parts.push({ ...base, vx: (R() - 0.5) * 140, vy: -110 - R() * 130, gr: 110, s: 2 + R() * 3, sw: 2 + R() * 3 });
  }
}
function drawFxNew(L, judgeY, fx, now, e) {
  const { ctx, laneW, x0, colors } = L;
  for (let l = 0; l < L.nl; l++) {      // 판정선 위 짧은 번쩍임
    const k = (now - fx.flash[l]) / 140;
    if (k < 1) {
      ctx.globalAlpha = (1 - k) * 0.55;
      ctx.fillStyle = e === 'fire' || e === 'bat' || e === 'leaf' ? '#ff9d3d' : e === 'petal' ? '#ffb3d1' : e === 'snow' ? '#e8f6ff' : e === 'ornament' ? '#ffd36b'
        : e === 'meteor' ? '#d9ccff' : e === 'ripple' ? '#c9f7ff' : colors[l];
      roundRect(ctx, x0 + l * laneW + 2, judgeY - 12, laneW - 4, 24, 8);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
  fx.parts = fx.parts.filter((p) => now - p.at < (p.life || 600));
  ctx.save();
  if (e !== 'petal' && e !== 'snow' && e !== 'bat' && e !== 'leaf' && e !== 'ornament' && e !== 'notes') ctx.globalCompositeOperation = 'lighter';
  for (const p of fx.parts) {
    const t = (now - p.at) / 1000, k = (now - p.at) / (p.life || 600);
    const cx = x0 + (p.lane + 0.5 + (p.dx || 0)) * laneW;
    const x = cx + p.vx * t + (p.sw ? Math.sin(t * p.sw * 3) * 7 : 0), y = judgeY + p.vy * t + (p.gr || 0) * t * t;
    ctx.globalAlpha = Math.max(0, 1 - k);
    if (p.kind === 'petal') {
      ctx.save(); ctx.translate(x, y); ctx.rotate(p.r + t * p.vr);
      ctx.fillStyle = p.c; ctx.beginPath(); ctx.ellipse(0, 0, p.s, p.s * 0.55, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    } else if (p.kind === 'stardust') {
      ctx.globalAlpha = Math.max(0, 1 - k) * (0.55 + 0.45 * Math.sin(t * 28 + p.ph));
      ctx.fillStyle = p.c; ctx.beginPath(); starPath(ctx, x, y, p.s, p.s * 0.32, 4); ctx.fill();
    } else if (p.kind === 'fire') {
      const r = p.s * (1 - k * 0.65);
      ctx.fillStyle = k < 0.25 ? '#fff3b0' : k < 0.55 ? '#ffb340' : '#ff5a2a';
      ctx.beginPath(); ctx.arc(x, y, Math.max(0.5, r), 0, Math.PI * 2); ctx.fill();
    } else if (p.kind === 'snow') {
      const sq = Math.max(0.5, Math.round(p.s * 2) / 2), sS = 2 * Math.ceil(sq + 13);    // 빛 번짐은 크기별로 그려 둔 그림으로
      drawGlow(ctx, glowSprite(`snowp|${sq}`, sS, sS, '#bfe8ff', 6, (c, w, h) => { c.fillStyle = '#ffffff'; c.beginPath(); c.arc(w / 2, h / 2, sq, 0, Math.PI * 2); c.fill(); }), x, y);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(x, y, p.s, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x - p.s * 2, y); ctx.lineTo(x + p.s * 2, y); ctx.moveTo(x, y - p.s * 2); ctx.lineTo(x, y + p.s * 2); ctx.stroke();
    } else if (p.kind === 'bat') {
      drawBat(ctx, x, y, p.s, t * 22 + p.ph);
    } else if (p.kind === 'ornament') {        // 반짝이는 트리 장식볼 (빙글 돌며 튀어 오름)
      drawOrnament(ctx, x, y, p.s, p.c, p.r + t * p.vr);
    } else if (p.kind === 'leaf') {            // 단풍잎: 다섯 갈래 잎 + 꼭지
      ctx.save(); ctx.translate(x, y); ctx.rotate(p.r + t * p.vr);
      ctx.fillStyle = p.c; ctx.beginPath(); starPath(ctx, 0, 0, p.s, p.s * 0.48, 5); ctx.fill();
      ctx.strokeStyle = 'rgba(90,30,0,0.6)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, p.s * 1.1); ctx.stroke();
      ctx.restore();
    } else if (p.kind === 'bolt') {
      ctx.lineJoin = 'round';
      for (const [w, c] of [[6 * (1 - k) + 2, colors[p.lane]], [2, '#ffffff']]) {
        ctx.strokeStyle = c; ctx.lineWidth = w; ctx.shadowColor = colors[p.lane]; ctx.shadowBlur = 16;
        ctx.beginPath();
        p.pts.forEach(([px, py], i) => (i ? ctx.lineTo(cx + px, judgeY + py) : ctx.moveTo(cx + px, judgeY + py)));
        ctx.stroke();
      }
      ctx.shadowBlur = 0;
    } else if (p.kind === 'boltSpark') {
      ctx.fillStyle = '#ffffff'; ctx.fillRect(x - p.s / 2, y - p.s / 2, p.s, p.s);
    } else if (p.kind === 'meteor' || p.kind === 'mnote' || p.kind === 'ripple' || p.kind === 'drop') {
      drawShopPart(ctx, p, x, y, t, k, cx, judgeY, laneW, colors);
    }
  }
  ctx.restore();
}
/* 박쥐 한 마리 (날갯짓 flap: 라디안) */
function drawBat(ctx, x, y, s, flap, col = '#9466e0') {
  const ss = Math.max(2, Math.round(s * 2) / 2);
  const fi = ((Math.round(flap / (Math.PI / 4)) % 8) + 8) % 8;
  const sp = spriteOf(`bat|${ss}|${fi}|${col}`, ss * 5 + 26, ss * 3.4 + 26, (c, w, h) => paintBat(c, w / 2, h / 2, ss, fi * Math.PI / 4, col));
  drawSprite(ctx, sp, x, y, s / ss);
}
function paintBat(ctx, x, y, s, flap, col) {
  const w = Math.sin(flap) * 0.7;
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = col;
  ctx.shadowColor = '#ff9a3d'; ctx.shadowBlur = 10;
  ctx.beginPath();
  ctx.moveTo(0, -s * 0.3);
  for (const sx of [-1, 1]) {      // 양쪽 날개 (끝이 들쭉날쭉)
    ctx.moveTo(0, -s * 0.2);
    ctx.quadraticCurveTo(sx * s * 1.2, -s * (0.9 + w), sx * s * 2.3, -s * (0.2 + w * 1.2));
    ctx.quadraticCurveTo(sx * s * 1.8, s * 0.05, sx * s * 1.5, s * 0.35);
    ctx.quadraticCurveTo(sx * s * 1.1, s * 0.05, sx * s * 0.8, s * 0.4);
    ctx.quadraticCurveTo(sx * s * 0.5, s * 0.1, 0, s * 0.35);
  }
  ctx.fill();
  ctx.beginPath(); ctx.ellipse(0, 0, s * 0.42, s * 0.55, 0, 0, Math.PI * 2); ctx.fill();   // 몸
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#ffd36b';
  ctx.fillRect(-s * 0.22, -s * 0.18, s * 0.14, s * 0.14); ctx.fillRect(s * 0.08, -s * 0.18, s * 0.14, s * 0.14);   // 눈
  ctx.restore();
}
function fxHit(fx, lane, now = performance.now()) {
  fx.flash[lane] = now;
  const e = settings.skin.effect;
  if (FX_NEW[e]) fxNewParts(fx, lane, e, now);
  else if (e === 'ring') fx.rings.push({ lane, at: now });
  else if (e === 'spark') {
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.2;
      const sp = 160 + Math.random() * 260;
      fx.parts.push({ lane, at: now, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, s: 2 + Math.random() * 3, dx: (Math.random() - 0.5) * 0.6 });
    }
  }
  if (fx.rings.length > 40) fx.rings.splice(0, fx.rings.length - 40);
  if (fx.parts.length > 300) fx.parts.splice(0, fx.parts.length - 300);
}
/* PERFECT 보너스: 다른 판정 연출은 그대로 두고, PERFECT일 때만 작은 별빛 반짝임을 하나 더 얹음 */
function fxPerfect(fx, lane, now = performance.now()) {
  if (settings.skin.perfectGlint === false || settings.skin.effect === 'off') return;
  fx.glints.push({ lane, at: now, rot: Math.random() * Math.PI });
  if (fx.glints.length > 24) fx.glints.shift();
}
function drawGlints(L, judgeY, fx, now) {
  if (!fx.glints || !fx.glints.length) return;
  const { ctx, laneW, x0 } = L;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  fx.glints = fx.glints.filter((g) => now - g.at < 320);
  for (const g of fx.glints) {
    const k = (now - g.at) / 320;
    const cx = x0 + g.lane * laneW + laneW / 2, cy = judgeY;
    const len = laneW * (0.28 + 0.32 * Math.sin(Math.min(1, k * 1.6) * Math.PI / 2)) * (1 - k * 0.35);
    ctx.save();
    ctx.globalAlpha = (1 - k) * 0.95;
    ctx.translate(cx, cy);
    ctx.rotate(g.rot + k * 0.6);
    const grad = ctx.createLinearGradient(-len, 0, len, 0);
    grad.addColorStop(0, 'rgba(255,240,170,0)'); grad.addColorStop(0.5, 'rgba(255,250,220,1)'); grad.addColorStop(1, 'rgba(255,240,170,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(-len, -1.2, len * 2, 2.4);           // 가로 빛줄기
    ctx.rotate(Math.PI / 2);
    ctx.fillRect(-len * 0.7, -1, len * 1.4, 2);       // 세로 빛줄기 (조금 짧게)
    ctx.restore();
  }
  ctx.restore();
}
function drawFx(L, judgeY, fx, now) {
  const { ctx, laneW, x0, colors } = L;
  const e = settings.skin.effect;
  if (e === 'off') return;
  if (FX_NEW[e]) { drawFxNew(L, judgeY, fx, now, e); return; }
  if (e === 'flash' || e === 'ring' || e === 'spark') {
    for (let l = 0; l < L.nl; l++) {
      const k = (now - fx.flash[l]) / (e === 'flash' ? 180 : 120);
      if (k < 1) {
        ctx.globalAlpha = (1 - k) * (e === 'flash' ? 1 : 0.6);
        ctx.fillStyle = colors[l];
        const grow = (e === 'flash' ? 10 : 4) * k;
        roundRect(ctx, x0 + l * laneW + 2 - grow, judgeY - 14 - grow, laneW - 4 + grow * 2, 28 + grow * 2, 8);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    }
  }
  if (e === 'ring') {
    fx.rings = fx.rings.filter((r) => now - r.at < 320);
    for (const r of fx.rings) {
      const k = (now - r.at) / 320;
      ctx.globalAlpha = 1 - k;
      ctx.strokeStyle = colors[r.lane];
      ctx.lineWidth = 3 * (1 - k) + 1;
      ctx.beginPath();
      ctx.arc(x0 + (r.lane + 0.5) * laneW, judgeY, laneW * (0.25 + 0.55 * k), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  if (e === 'spark') {
    fx.parts = fx.parts.filter((p) => now - p.at < 520);
    for (const p of fx.parts) {
      const t = (now - p.at) / 1000;
      const k = t / 0.52;
      const x = x0 + (p.lane + 0.5 + p.dx) * laneW + p.vx * t;
      const y = judgeY + p.vy * t + 900 * t * t;
      ctx.globalAlpha = 1 - k;
      ctx.fillStyle = k < 0.3 ? '#ffffff' : colors[p.lane];
      ctx.fillRect(x - p.s / 2, y - p.s / 2, p.s, p.s);
    }
    ctx.globalAlpha = 1;
  }
}
/* ---------------- 타격감 */
const PUNCH_K = { low: 0.55, mid: 1, high: 1.6 };
function punchK() { return PUNCH_K[settings.skin.punch] ?? 1; }
const BURST_SIZE = { perfect: 1, great: 0.8, good: 0.6 };

/* 노트를 쳤을 때: 판정 색 폭발 + 파편 + 판정선 펄스 + 기어 반동 */
function fxBurst(fx, lane, kind, now = performance.now()) {
  if (settings.skin.effect === 'off') return;   // 타격 이펙트 '끄기'면 폭발·파편·반동도 끔
  const k = punchK();
  const size = BURST_SIZE[kind] || 0.6;
  fx.bursts.push({ lane, at: now, kind, size });
  const n = Math.round((kind === 'perfect' ? 9 : kind === 'great' ? 6 : 4) * k);
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.4;
    const sp = (240 + Math.random() * 360) * Math.sqrt(k);
    fx.shards.push({ lane, at: now, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, len: 5 + Math.random() * 9, kind, life: 260 + Math.random() * 180 });
  }
  fx.line = now;
  // 반동은 여러 노트가 겹쳐도 가장 센 것만
  const amp = 2.2 * k * size;
  if (now - fx.bump > 60 || amp > fx.bumpAmp) { fx.bump = now; fx.bumpAmp = amp; }
  if (fx.bursts.length > 40) fx.bursts.splice(0, fx.bursts.length - 40);
  if (fx.shards.length > 260) fx.shards.splice(0, fx.shards.length - 260);
}
/* 롱노트를 누르는 동안: 판정선 위가 숨 쉬듯 빛나고 살짝 떨림 */
function drawHoldGlow(L, judgeY, lane, now) {
  if (settings.skin.effect === 'off') return;
  const { ctx, laneW, x0, colors } = L;
  const cx = x0 + lane * laneW + laneW / 2 + Math.sin(now / 23 + lane) * 1.5;
  const pulse = 0.65 + 0.35 * Math.sin(now / 70);
  const r = laneW * 0.55;
  const g = ctx.createRadialGradient(cx, judgeY, 2, cx, judgeY, r);
  g.addColorStop(0, `rgba(255,255,255,${(0.55 * pulse).toFixed(3)})`);
  g.addColorStop(0.35, colors[lane] + 'aa');
  g.addColorStop(1, colors[lane] + '00');
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = g;
  ctx.fillRect(cx - r, judgeY - r, r * 2, r * 2);
  ctx.restore();
}

/* 판정 오차 막대: 가운데가 정확, 왼쪽 빠름 · 오른쪽 느림. 최근 친 노트가 점으로 찍히고 3초 동안 서서히 사라짐 */
function drawErrorBar(L, judgeY, hist, now) {
  const { ctx, fieldW, x0, laneW, h } = L;
  const w = Math.min(fieldW * 0.62, 260);
  const cx = x0 + fieldW / 2;
  // 키 칸 아래에 자리가 있으면 거기, 없으면 판정선 바로 위에 (가리지 않게 얇게)
  const below = lineStyleOf() === 'ring' ? judgeY + receptorR(L) + 16 : judgeY + (isTouch ? (touchShort() ? 68 : 86) : 64);
  const y = below + 8 <= h - 2 ? below : judgeY - (lineStyleOf() === 'ring' ? receptorR(L) + 14 : 22);
  const sc = (w / 2) / JUDGE.good;
  ctx.save();
  // 판정 구간 (GOOD · GREAT · PERFECT)
  ctx.globalAlpha = 0.55;
  ctx.fillStyle = JUDGE_COLORS.good; ctx.fillRect(cx - JUDGE.good * sc, y - 2, JUDGE.good * sc * 2, 4);
  ctx.fillStyle = JUDGE_COLORS.great; ctx.fillRect(cx - JUDGE.great * sc, y - 2, JUDGE.great * sc * 2, 4);
  ctx.fillStyle = JUDGE_COLORS.perfect; ctx.fillRect(cx - JUDGE.perfect * sc, y - 2, JUDGE.perfect * sc * 2, 4);
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(cx - 1, y - 7, 2, 14);
  // 최근 타격
  let sum = 0, cnt = 0;
  for (const e of hist || []) {
    const age = (now - e.at) / 3000;
    if (age >= 1) continue;
    const x = cx + clamp(e.dt, -JUDGE.good, JUDGE.good) * sc;
    ctx.globalAlpha = 1 - age;
    ctx.fillStyle = JUDGE_COLORS[e.kind] || '#fff';
    ctx.fillRect(x - 1, y - 6, 2, 12);
    sum += e.dt; cnt++;
  }
  // 평균 위치 (요즘 빠른지 느린지)
  if (cnt >= 3) {
    const ax = cx + clamp(sum / cnt, -JUDGE.good, JUDGE.good) * sc;
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.moveTo(ax, y - 8); ctx.lineTo(ax - 4, y - 14); ctx.lineTo(ax + 4, y - 14); ctx.closePath(); ctx.fill();
  }
  ctx.globalAlpha = 0.6;
  ctx.font = `600 9px ${UI_FONT}`;
  ctx.fillStyle = '#cfd8ff';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'right'; ctx.fillText('빠름', cx - w / 2 - 6, y);
  ctx.textAlign = 'left'; ctx.fillText('느림', cx + w / 2 + 6, y);
  ctx.restore();
}

/* 롱노트를 누르고 있는 동안 튀는 작은 불꽃 */
function fxHoldSpark(fx, lane, now) {
  if (settings.skin.effect === 'off' || now - fx.holdTick[lane] < 45) return;
  fx.holdTick[lane] = now;
  const n = Math.max(1, Math.round(2 * punchK()));
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.2;
    const sp = 180 + Math.random() * 220;
    fx.shards.push({ lane, at: now, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, len: 3 + Math.random() * 5, kind: 'hold', life: 220 });
  }
}
function fxShake(fx, amp, now = performance.now()) {
  if (!settings.skin.shake) return;
  const a = amp * punchK();
  if (now - fx.shake > 160 || a > fx.shakeAmp) { fx.shake = now; fx.shakeAmp = a; }
}
function fxMiss(fx, lane, now = performance.now()) { fx.miss[lane] = now; }
function fxMilestone(fx, combo, now = performance.now()) {
  fx.mile = { combo, at: now };
  fxShake(fx, 3, now);
}
/* 기어 반동 + 화면 흔들림 → 이번 프레임의 이동량 */
function fxOffset(fx, now) {
  let dx = 0, dy = 0;
  if (settings.skin.shake === false) return { dx, dy };   // 화면 흔들림을 끄면 기어 반동도 끔
  const tb = now - fx.bump;
  if (tb < 90) dy += fx.bumpAmp * (1 - tb / 90);
  const ts = now - fx.shake;
  if (ts < 170 && settings.skin.shake) {
    const a = fx.shakeAmp * (1 - ts / 170);
    dx += Math.sin(ts * 0.11) * a;
    dy += Math.cos(ts * 0.13) * a * 0.6;
  }
  return { dx, dy };
}
/* 키 빔: 누르는 동안 판정선에서 위로 솟는 빛 기둥, 떼면 짧게 사라짐 */
function drawBeams(L, judgeY, pressed, fx, now) {
  const { ctx, laneW, x0, nl, colors } = L;
  const k = punchK();
  for (let l = 0; l < nl; l++) {
    let a = 0;
    if (pressed && pressed[l]) a = 1;
    else if (now - fx.beamOff[l] < 140) a = 1 - (now - fx.beamOff[l]) / 140;
    if (a <= 0) continue;
    const cx = x0 + (l + 0.5) * laneW;
    // 짧은 빛 (osu!mania·DJMAX처럼 판정선 위 조금만) — 타격감 '강하게'면 조금 더 길게
    const top = judgeY - L.h * (0.14 + 0.1 * Math.min(1.6, k));
    const g = ctx.createLinearGradient(0, judgeY, 0, top);
    g.addColorStop(0, colors[l] + '99'); g.addColorStop(0.35, colors[l] + '33'); g.addColorStop(1, colors[l] + '00');
    ctx.globalAlpha = a * Math.min(1, 0.5 + 0.25 * k);
    ctx.fillStyle = g;
    ctx.fillRect(cx - laneW * 0.46, top, laneW * 0.92, judgeY - top);
    ctx.globalAlpha = 1;
  }
}
/* 폭발·파편·판정선 펄스·미스 번쩍임 */
function drawPunch(L, judgeY, fx, now) {
  const { ctx, laneW, x0, fieldW, colors } = L;
  const k = punchK();
  ctx.save();
  ctx.beginPath();
  ctx.rect(x0, 0, fieldW, judgeY + 46);   // 효과가 기어 밖으로 번지지 않게
  ctx.clip();
  // 판정선 펄스
  const tl = (now - fx.line) / 140;
  if (tl < 1 && lineStyleOf() !== 'ring') {
    const lc = LINE_COLORS[settings.skin.line] || C_RED;
    ctx.globalAlpha = (1 - tl) * Math.min(1, 0.5 + 0.35 * k);
    const ph = 4 + 6 * (1 - tl), pq = Math.round(ph), pm = 39;      // 빛 번짐은 높이(4~10px)별로 그려 둔 그림으로
    drawGlow(ctx, glowSprite(`lpulse|${fieldW}|${pq}`, fieldW + pm * 2, pq + pm * 2, lc, 24, (c) => { c.fillStyle = '#ffffff'; c.fillRect(pm, pm, fieldW, pq); }), x0 + fieldW / 2, judgeY);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x0, judgeY - 2 - 3 * (1 - tl), fieldW, ph);
    ctx.globalAlpha = 1;
  }
  // 드럼 강타: 기어 전체가 잠깐 번쩍
  const tf = (now - (fx.flashAll || -1e9)) / 160;
  if (tf < 1) {
    const g = ctx.createLinearGradient(0, judgeY, 0, 0);
    g.addColorStop(0, `rgba(255,220,140,${0.35 * (1 - tf)})`); g.addColorStop(1, 'rgba(255,220,140,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x0, 0, fieldW, judgeY);
  }
  // 미스: 레인 아래쪽 붉은 번쩍임
  for (let l = 0; l < L.nl; l++) {
    const tm = (now - fx.miss[l]) / 220;
    if (tm >= 1) continue;
    const g = ctx.createLinearGradient(0, judgeY, 0, judgeY - 140);
    g.addColorStop(0, `rgba(255,60,80,${0.55 * (1 - tm)})`); g.addColorStop(1, 'rgba(255,60,80,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x0 + l * laneW + 1, judgeY - 140, laneW - 2, 140);
  }
  // 폭발
  ctx.globalCompositeOperation = 'lighter';
  fx.bursts = fx.bursts.filter((b) => now - b.at < 300);
  for (const b of fx.bursts) {
    const e = (now - b.at) / 300;
    const cx = x0 + (b.lane + 0.5) * laneW;
    const col = JUDGE_COLORS[b.kind] || colors[b.lane];
    const r = laneW * (0.3 + 0.55 * Math.sqrt(e)) * b.size * Math.min(1.4, 0.75 + 0.3 * k);
    const rg = ctx.createRadialGradient(cx, judgeY, 0, cx, judgeY, r);
    rg.addColorStop(0, `rgba(255,255,255,${0.9 * (1 - e)})`);
    rg.addColorStop(0.35, col + Math.round(200 * (1 - e)).toString(16).padStart(2, '0'));
    rg.addColorStop(1, col + '00');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(cx, judgeY, r, 0, Math.PI * 2);
    ctx.fill();
    // 가로 섬광
    ctx.globalAlpha = (1 - e) * 0.8;
    ctx.fillStyle = col;
    const fw = laneW * (0.6 + 1.2 * e) * b.size;
    ctx.fillRect(cx - fw, judgeY - 1.5, fw * 2, 3);
    ctx.globalAlpha = 1;
  }
  // 파편
  fx.shards = fx.shards.filter((p) => now - p.at < p.life);
  ctx.lineCap = 'round';
  for (const p of fx.shards) {
    const t = (now - p.at) / 1000;
    const e = (now - p.at) / p.life;
    const x = x0 + (p.lane + 0.5) * laneW + p.vx * t;
    const y = judgeY + p.vy * t + 700 * t * t;
    const vx = p.vx, vy = p.vy + 1400 * t;
    const sp = Math.hypot(vx, vy) || 1;
    ctx.globalAlpha = 1 - e;
    ctx.strokeStyle = e < 0.25 ? '#ffffff' : (p.kind === 'hold' ? colors[p.lane] : JUDGE_COLORS[p.kind] || colors[p.lane]);
    ctx.lineWidth = p.kind === 'hold' ? 1.5 : 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x - (vx / sp) * p.len, y - (vy / sp) * p.len);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.restore();
}
/* 드럼 강타 노트: 금빛 테두리로 미리 보여줌 */
function drawAccentGlow(L, lane, y) {
  const { ctx, laneW, x0 } = L;
  const x = x0 + lane * laneW + 1, w = laneW - 2;
  const nh = Math.max(settings.skin.noteH, 12) + 10;
  const pulse = 0.65 + 0.35 * Math.sin(performance.now() / 80);
  const blur = Math.max(1, Math.round(14 * pulse));     // 번짐 크기를 1픽셀 단계로 (단계마다 한 번만 그려 둠)
  const m = 24;
  ctx.save();
  ctx.globalAlpha = 0.9;
  drawGlow(ctx, glowSprite(`acc|${w}|${nh}`, w + m * 2, nh + m * 2, '#ff9a3d', blur, (c) => {
    c.strokeStyle = C_GOLD; c.lineWidth = 2; c.strokeRect(m, m, w, nh);
  }), x + w / 2, y);
  ctx.strokeStyle = C_GOLD;
  ctx.lineWidth = 2;
  ctx.strokeRect(x, y - nh / 2, w, nh);
  ctx.restore();
}
/* 드럼 강타를 쳤을 때: 큰 폭발 + 화면 번쩍 + 울림 */
function fxAccent(fx, lane, kind, now = performance.now()) {
  if (settings.skin.effect === 'off') return;
  fx.bursts.push({ lane, at: now, kind, size: 1.8 });
  const k = punchK();
  for (let i = 0; i < Math.round(14 * k); i++) {
    const a = -Math.PI / 2 + (Math.random() - 0.5) * 3.0;
    const sp = (320 + Math.random() * 420) * Math.sqrt(k);
    fx.shards.push({ lane, at: now, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, len: 8 + Math.random() * 12, kind: 'perfect', life: 320 + Math.random() * 200 });
  }
  fx.flashAll = now;
  fx.bump = now; fx.bumpAmp = Math.max(fx.bumpAmp, 4 * k);
  fxShake(fx, 3.5, now);
}

/* 50콤보마다 축하 연출 */
function drawMilestone(L, fx, now, judgeY = judgeLineY(L.h)) {
  const m = fx.mile;
  if (!m || !settings.skin.combo) return;
  const e = (now - m.at) / 900;
  if (e >= 1) { fx.mile = null; return; }
  const { ctx, h, x0, fieldW } = L;
  const cx = x0 + fieldW / 2, cy = comboY(L, judgeY);
  // 기어를 가로지르는 빛 띠
  const sweepX = x0 - fieldW * 0.3 + fieldW * 1.6 * Math.min(1, e * 1.6);
  const g = ctx.createLinearGradient(sweepX - 80, 0, sweepX + 80, 0);
  g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, 'rgba(255,230,140,0.35)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.save();
  ctx.beginPath(); ctx.rect(x0, 0, fieldW, h); ctx.clip();
  ctx.fillStyle = g;
  ctx.fillRect(sweepX - 80, 0, 160, h);
  ctx.restore();
  // 고리
  ctx.globalAlpha = 1 - e;
  ctx.strokeStyle = C_GOLD;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, 40 + fieldW * 0.45 * e, 0, Math.PI * 2);
  ctx.stroke();
  // 글자
  const pop = Math.min(1, e / 0.12);
  ctx.save();
  ctx.translate(cx, cy - comboSize(L) * 0.62 - 26);
  ctx.scale(1.5 - 0.5 * pop, 1.5 - 0.5 * pop);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  numFont(ctx, 900, 20);
  ctx.fillStyle = C_GOLD;
  ctx.shadowColor = '#ff7a3d';
  ctx.shadowBlur = 12;
  ctx.fillText(`${m.combo} COMBO!`, 0, 0);
  ctx.restore();
  plainFont(ctx);
  ctx.globalAlpha = 1;
}
function comboColor(combo) {
  return combo >= 200 ? ['#ffffff', '#ffd36b', 'rgba(255,170,40,0.85)']
    : combo >= 100 ? ['#ffffff', '#ffe08a', 'rgba(255,200,61,0.8)']
      : combo >= 50 ? ['#ffffff', '#8ff0ff', 'rgba(77,225,255,0.8)']
        : ['#ffffff', '#9fc4ff', 'rgba(63,140,255,0.8)'];
}

/* 콤보·판정 글자 자리: 기어 가운데보다 조금 위 (노트 뒤에 그려서 노트를 가리지 않음) */
function hudY(L) { return L.h * 0.33; }
/* 콤보 숫자 높이: '판정선 가까이'면 판정 글자 바로 위 (콤보·판정을 한 묶음으로), '위쪽'이면 예전 자리 */
function comboY(L, judgeY) {
  if (settings.skin.judgePos === 'top') return hudY(L);
  return judgePopY(L, judgeY) - judgeFs(L) * 0.55 - 6 - comboSize(L) * 0.5;
}
function comboSize(L) { return Math.round(Math.min(60, L.laneW * 0.62 + 22)); }
function drawCombo(L, combo, popAt, now, judgeY = judgeLineY(L.h)) {
  if (!settings.skin.combo || combo < 2) return;
  const { ctx, x0, fieldW } = L;
  const cx = x0 + fieldW / 2, cy = comboY(L, judgeY), fs = comboSize(L);
  const p = clamp((now - popAt) / 140, 0, 1);
  const sc = 1 + 0.14 * punchK() * (1 - p) * (1 - p);
  const cs = settings.skin.comboStyle || 'normal';
  const cc = cs === 'gold' ? ['#fff7cc', '#ffb300', 'rgba(255,157,0,0.9)'] : cs === 'neon' ? ['#ffffff', '#4de1ff', '#4de1ff'] : comboColor(combo);
  ctx.save();
  ctx.globalAlpha = 0.88;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.translate(cx, cy);
  ctx.scale(sc, sc);
  numFont(ctx, 800, fs);
  let cg = ctx.createLinearGradient(0, -fs / 2, 0, fs / 2);
  cg.addColorStop(0, cc[0]); cg.addColorStop(1, cc[1]);
  if (cs === 'rainbow') cg = rainbowGrad(ctx, -fs, fs * 2, now);
  ctx.lineWidth = 5; ctx.lineJoin = 'round'; ctx.strokeStyle = cs === 'neon' ? 'rgba(77,225,255,0.35)' : 'rgba(3,6,16,0.55)';
  ctx.strokeText(combo, 0, 0);
  ctx.fillStyle = cg;
  if (cs === 'rainbow') {                // 무지개: 색이 매 프레임 바뀌어서 그대로 그림
    ctx.shadowColor = rainbowAt(now);
    ctx.shadowBlur = 10;
  } else {                               // 빛 번짐은 콤보 숫자가 바뀔 때만 한 번 그려 두고 복사 (예전엔 매 프레임 흐림 계산)
    const gb = cs === 'neon' ? 22 : 10, txt = String(combo), m = Math.ceil(gb * 1.5) + 3;
    drawGlow(ctx, glowSlot('combo', `${txt}|${fs}`, Math.ceil(fs * 0.8 * txt.length + fs) + m * 2, Math.ceil(fs * 1.4) + m * 2, cc[2], gb, (c, w, h) => {
      c.textAlign = 'center'; c.textBaseline = 'middle'; numFont(c, 800, fs); c.fillStyle = '#000'; c.fillText(txt, w / 2, h / 2);
    }), 0, 0);
  }
  ctx.fillText(combo, 0, 0);
  ctx.restore();
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  numFont(ctx, 700, 12, false);
  ctx.fillStyle = 'rgba(190,210,255,0.6)';
  if ('letterSpacing' in ctx) ctx.letterSpacing = '4px';
  ctx.fillText('COMBO', cx, cy - fs * 0.62);
  ctx.restore();
  plainFont(ctx);
}
function judgeFs(L) { return Math.round((L.laneW < 60 ? 24 : 30) * (settings.skin.judgeText === 'small' ? 0.68 : 1)); }
/* 판정 글자 높이: 기본은 판정선 위 (노트를 치는 곳 가까이 — 눈을 덜 움직이게), '위쪽'이면 예전처럼 콤보 바로 아래 */
function judgePopY(L, judgeY) {
  if (settings.skin.judgePos === 'top') return hudY(L) + (settings.skin.combo ? comboSize(L) * 0.5 + judgeFs(L) * 0.75 : 0);
  return judgeY - Math.max(judgeY * 0.45, 150);
}
function drawJudgePopup(L, popup, now, judgeY = judgeLineY(L.h)) {
  const mode = settings.skin.judgeText;
  if (!popup || mode === 'off') return;
  const age = (now - popup.at) / 1000;
  if (age >= 0.5) return;
  const { ctx, x0, fieldW } = L;
  const small = mode === 'small';
  const pk = punchK();
  const big = (popup.kind === 'perfect' ? 0.3 : popup.kind === 'miss' ? 0.08 : 0.2) * Math.min(pk, 1.2);
  const sc = age < 0.08 ? 1 + big * (1 - age / 0.08) ** 2 : 1;
  const fs = judgeFs(L);
  const y = judgePopY(L, judgeY);
  ctx.save();
  ctx.textAlign = 'center';
  ctx.globalAlpha = (age > 0.35 ? 1 - (age - 0.35) / 0.15 : 1) * 0.95;
  ctx.translate(x0 + fieldW / 2, y);
  ctx.scale(sc, sc);
  ctx.textBaseline = 'middle';
  numFont(ctx, 900, fs, true, 'semi-condensed');
  if ('letterSpacing' in ctx) ctx.letterSpacing = '1px';
  ctx.lineWidth = 4; ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(3,6,16,0.6)';
  ctx.strokeText(JUDGE_TEXT[popup.kind], 0, 0);
  ctx.fillStyle = JUDGE_COLORS[popup.kind];
  {                                      // 빛 번짐은 글자마다 한 번 그려 두고 복사
    const gb = small ? 6 : 10, txt = JUDGE_TEXT[popup.kind], m = Math.ceil(gb * 1.5) + 3;
    drawGlow(ctx, glowSprite(`judge|${txt}|${fs}`, Math.ceil(fs * 0.85 * txt.length + fs) + m * 2, Math.ceil(fs * 1.4) + m * 2, JUDGE_COLORS[popup.kind], gb, (c, w, h) => {
      c.textAlign = 'center'; c.textBaseline = 'middle'; numFont(c, 900, fs, true, 'semi-condensed');
      if ('letterSpacing' in c) c.letterSpacing = '1px';
      c.fillStyle = '#000'; c.fillText(txt, w / 2, h / 2);
    }), 0, 0);
  }
  ctx.fillText(JUDGE_TEXT[popup.kind], 0, 0);
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  plainFont(ctx);
  if (popup.sub && settings.skin.earlyLate) {      // 빠름·느림 + 몇 ms (빠르면 파랑, 늦으면 주황)
    const early = popup.ms != null ? popup.ms < 0 : popup.sub === '빠름';
    const msTxt = popup.ms != null ? ` ${popup.ms > 0 ? '+' : popup.ms < 0 ? '−' : '±'}${Math.abs(popup.ms)}ms` : '';
    ctx.font = `800 ${small ? 11 : 14}px "Noto Sans KR", sans-serif`;
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(3,6,16,0.6)';
    ctx.strokeText(popup.sub + msTxt, 0, fs * 0.9);
    ctx.fillStyle = early ? '#7fd4ff' : '#ffb36b';
    ctx.fillText(popup.sub + msTxt, 0, fs * 0.9);
  }
  ctx.restore();
}
function judgeLineY(h) {
  const want = isTouch ? (touchShort() ? 70 : 90) : settings.skin.judgeY;
  return h - clamp(want, 70, Math.max(80, h * 0.45));
}

/* ============================================================ 피버
   좋은 판정마다 게이지가 차고, 가득 차면 FEVER x2 → x3 → x4 → x5 (8초 지속, 다시 차면 연장+단계 상승).
   미스가 나면 게이지·배율 모두 초기화. 점수 = 정확도 90만 + 피버 보너스 10만 (전부 PERFECT면 100만). */
const FEVER_GAIN = { perfect: 3, great: 2, good: 1 };
const FEVER_SEC = 8;
function feverNew() { return { gauge: 0, mult: 1, next: 2, until: -1 }; }
function feverStep(f, t, kind) {
  if (f.mult > 1 && t > f.until) f.mult = 1;
  if (kind === 'miss') { f.gauge = 0; f.mult = 1; f.next = 2; f.until = -1; return 1; }
  const applied = f.mult;
  f.gauge += FEVER_GAIN[kind];
  if (f.gauge >= 100) {
    f.gauge = 0;
    f.mult = f.mult > 1 ? Math.min(5, f.mult + 1) : f.next;
    f.next = Math.min(5, f.mult + 1);
    f.until = t + FEVER_SEC;
  }
  return applied;
}
/* 모두 PERFECT로 쳤을 때의 피버 보너스 합 (점수 정규화용) */
/* 🎆 비트 반응 연출: 곡의 '센 박자'를 미리 골라 둠
   영상 소리는 직접 못 들어서, 가장 어려운 채보(소리가 크고 많은 곳일수록 노트가 몰림)를 박자에 겹쳐 세기를 매김
   - 마디 첫 박 · 주변보다 노트가 몰린 박 · 동시치기 · 드럼 강타일수록 셈
   - 조용한 부분은 약하게, 너무 자주 번쩍이지 않게 0.28초 안에는 하나만 → [[시각, 세기 0~1], ...] */
function beatHits(song) {
  const shift = (+song.noteShift || 0) / 1000;
  const ch = song.charts || {};
  const src = [ch.extreme, ch.hard, ch.normal, ch.easy].find((c) => Array.isArray(c) && c.length >= 20);
  if (!src) return [];
  const N = src.map((n) => ({ t: +n.t + shift, a: n.a ? 1 : 0 })).filter((n) => Number.isFinite(n.t)).sort((x, y) => x.t - y.t);
  let beats = Array.isArray(song.beats) && song.beats.length > 8 ? song.beats.map((b) => +b + shift).filter(Number.isFinite) : null;
  if (!beats) {
    const bl = 60 / (song.bpm || 120), end = N[N.length - 1].t + 1;
    beats = [];
    for (let t = (+song.offset || 0) + shift; t < end; t += bl) beats.push(t);
  }
  const B = beats.length, w = new Float32Array(B), acc = new Uint8Array(B);
  for (let i = 0, j = 0; i < B; i++) {
    const t = beats[i];
    while (j < N.length && N[j].t < t - 0.07) j++;
    for (let k = j; k < N.length && N[k].t <= t + 0.07; k++) { w[i] += 1; if (N[k].a) acc[i] = 1; }
  }
  const ph = [0, 0, 0, 0];
  for (let i = 0; i < B; i++) ph[i % 4] += w[i];
  const p0 = ph.indexOf(Math.max(...ph));                 // 마디 첫 박 자리: 4박 중 노트가 가장 몰리는 곳
  const loc = new Float32Array(B);                        // 주변 16박 평균 (얼마나 시끄러운 부분인지)
  for (let i = 0; i < B; i++) {
    let sum = 0, cnt = 0;
    for (let k = Math.max(0, i - 8); k <= Math.min(B - 1, i + 8); k++) if (k !== i) { sum += w[k]; cnt++; }
    loc[i] = cnt ? sum / cnt : 0;
  }
  const sorted = [...loc].sort((x, y) => x - y);
  const ref = Math.max(0.5, sorted[Math.floor(sorted.length * 0.8)] || 1);
  const cand = [];
  for (let i = 0; i < B; i++) {
    if (!w[i] && !acc[i]) continue;
    let st = clamp((w[i] - loc[i]) / (loc[i] + 1), 0, 1) * 0.7;
    if (i % 4 === p0) st += 0.45;
    else if (i % 2 === p0 % 2) st += 0.1;
    if (w[i] >= 2) st += 0.15;
    st *= clamp(0.35 + 0.65 * loc[i] / ref, 0.35, 1);    // 조용한 부분은 약하게
    if (acc[i]) st = 1;
    if (st >= 0.38) cand.push([beats[i], Math.min(1, st)]);
  }
  for (const n of N) if (n.a) cand.push([n.t, 1]);       // 박자에서 벗어난 드럼 강타도
  cand.sort((x, y) => x[0] - y[0]);
  const out = [];
  for (const c of cand) {
    const last = out[out.length - 1];
    if (last && c[0] - last[0] < 0.28) { if (c[1] > last[1]) out[out.length - 1] = c; continue; }
    out.push(c);
  }
  return out.map((c) => [+c[0].toFixed(3), +c[1].toFixed(2)]);
}

function feverMaxSum(notes) {
  const ev = [];
  for (const n of notes) { ev.push(n.t); if (n.d > 0) ev.push(n.t + n.d); }
  ev.sort((a, b) => a - b);
  const f = feverNew();
  let sum = 0;
  for (const t of ev) sum += WEIGHT.perfect * feverStep(f, t, 'perfect');
  return sum || 1;
}

/* ---------------- 유튜브 시작 지연 (재생 요청 → 실제 재생까지 걸리는 시간, 초) */
let ytLag = clamp(+store.get('ytLag', 0.2) || 0.2, 0.05, 0.6);
function ytLagLearn(sec) {
  if (!(sec > 0.01 && sec < 1.5)) return;                 // 이상한 값은 무시 (버퍼링 등)
  ytLag = clamp(ytLag * 0.6 + Math.min(sec, 0.6) * 0.4, 0.05, 0.6);
  store.set('ytLag', +ytLag.toFixed(3));
}

/* ============================================================ Game */
class Game {
  constructor({ song, diff, keys = 4, multi = false, gameNo = 0, notes = null, onExit, mods = true, practice = null, place = null }) {
    this.place = place;           // 배치고사: { run, idx } — 레인 랜덤은 끔 (모두 같은 조건)
    this.song = song;
    this.diff = diff;
    this.nl = keys === 6 ? 6 : 4;
    this.multi = multi;
    this.gameNo = gameNo;
    this.onExit = onExit;
    const src = notes || chartOf(song, diff, this.nl);
    this.stars = starRating(src, this.nl);
    // 옵션: 미러(좌우 반전) / 랜덤(레인 섞기)
    let map = [...Array(this.nl).keys()];
    this.modNames = [];
    if (mods && settings.mirror) { map = map.reverse(); this.modNames.push('MIRROR'); }
    if (mods && settings.random && !place) {
      for (let i = map.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [map[i], map[j]] = [map[j], map[i]]; }
      this.modNames.push('RANDOM');
    }
    this.laneMap = map;           // 관전 화면에 보낼 레인 배치
    // 연습 모드: 구간·속도·반복
    this.practice = practice;
    this.rate = practice ? practice.rate : 1;
    this.startT = practice ? practice.start : 0;
    // 하이라이트 모드: 영상은 한 마디 앞(start)부터, 노트는 후렴 시작(from)부터
    const from = practice ? (practice.from ?? practice.start) : 0;
    const shift = (+song.noteShift || 0) / 1000;   // 곡마다 노트 전체 타이밍 (호스트가 곡 정보에서 ±)
    this.notes = src.map((n) => ({ t: +n.t + shift, l: map[n.l | 0] ?? (n.l | 0), d: +n.d || 0, a: n.a ? 1 : 0, head: null, tail: null }))
      .filter((n) => n.l >= 0 && n.l < this.nl && (!practice || (n.t >= from - 0.001 && n.t <= practice.end))
        && (practice || n.t >= EARLIEST_NOTE))   // 곡 맨 앞(영상이 켜지는 순간)에 있는 노트는 칠 수 없어서 뺌
      .sort((a, b) => a.t - b.t || a.l - b.l);
    this.hl = !!(practice && practice.hl);
    // 후렴 구간들 (들어갈 때 연출) — 하이라이트 모드면 시작부터 후렴
    this.chorus = (Array.isArray(song.chorus) ? song.chorus : []).filter((c) => Array.isArray(c) && c.length === 2).map((c) => [+c[0], +c[1]]);
    if (this.hl && !this.chorus.some((c) => Math.abs(c[0] - from) < 0.5)) this.chorus.push([from, practice.end]);
    this.chorus.sort((a, b) => a[0] - b[0]);
    this.chIdx = 0;
    try { this.bHits = beatHits(song); } catch (e) { this.bHits = []; console.warn('비트 연출 준비 오류', e); }
    this.lanes = Array.from({ length: this.nl }, () => []);
    this.notes.forEach((n, i) => this.lanes[n.l].push(i));
    this.laneHead = new Array(this.nl).fill(0);
    this.activeHold = new Array(this.nl).fill(null);
    this.totalUnits = this.notes.length + this.notes.filter((n) => n.d > 0).length;
    this.lastEnd = this.notes.reduce((m, n) => Math.max(m, n.t + n.d), 0);
    if (this.hl) this.practice = { ...practice, end: Math.max(practice.end, this.lastEnd) };   // 긴 노트가 구간 끝을 넘으면 끝까지
    this.feverMax = feverMaxSum(this.notes);
    this.resetStats();
    this.pressed = new Array(this.nl).fill(false);
    this.fx = fxNew(this.nl);
    this.stage = typeof AvatarStage !== 'undefined' ? new AvatarStage($('#avatarStage')) : null;   // 내 캐릭터
    // AI 일러스트가 있으면 캐릭터 칸 오른쪽에 크게 (도트는 왼쪽 앞)
    const ilUrl = typeof aiIllustUrl === 'function' ? aiIllustUrl(settings.avatar) : '';
    this.ilEl = $('#stageIl');
    this.ilOn = !!ilUrl && !!this.ilEl;
    if (this.ilEl) {
      this.ilEl.classList.toggle('hidden', !this.ilOn);
      this.ilEl.className = 'stage-il' + (this.ilOn ? '' : ' hidden');
      if (this.ilOn && $('#stageIlImg').getAttribute('src') !== ilUrl) $('#stageIlImg').src = ilUrl;
    }
    this.popup = null;
    this.comboPop = 0;
    this.clock = new SongClock();
    this.clock.rate = this.rate;
    this.phase = 'loading';
    this.lastVT = -1;
    this.drawFrom = 0;
    this.lastProgress = 0;
    this.waitSince = 0;
    this.cv = $('#field');
    this.raf = 0;
    this.unsub = yt.on((st, err) => this.onYT(st, err));
    this.peers = {};
    this.sentHits = [];           // 지난 전송 이후의 판정 [레인, 종류] (관전 화면용)
    this.lastHitT = -9; this.lastHitAt = 0;
    this.lastLive = 0;
    this.touchMap = new Map();
    this.bindTouch();
  }

  get gt() { return this.clock.now() - settings.offset / 1000 * this.rate; }
  gtAt(perf) { return this.clock.now(perf) - settings.offset / 1000 * this.rate; }
  score() {
    if (!this.totalUnits) return 0;
    return Math.round(900000 * this.sum / this.totalUnits + 100000 * Math.min(1, this.feverSum / this.feverMax));
  }
  resetStats() {
    this.counts = { perfect: 0, great: 0, good: 0, miss: 0 };
    this.combo = 0;
    this.maxCombo = 0;
    this.sum = 0;
    this.judged = 0;
    this.fever = feverNew();
    this.feverSum = 0;
    this.feverPop = 0;
    this.offsets = [];          // 판정 오차(초, 실제 시간 기준) — 결과 화면 그래프용
    this.curve = [0];           // 노트 5%마다의 점수 (고스트 대결용으로 기록에 함께 저장)
    this.maxFever = 1;
  }
  /* 고스트: 지금까지 친 노트 비율에서 고스트가 갖고 있던 점수 */
  ghostScore() {
    const g = this.ghost && this.ghost.g;
    if (!g || g.length < 2) return 0;
    const f = clamp(this.judged / (this.totalUnits || 1), 0, 1) * (g.length - 1);
    const i = Math.min(g.length - 2, Math.floor(f));
    return g[i] + (g[i + 1] - g[i]) * (f - i);
  }
  acc() { return this.judged ? (this.sum / this.judged) * 100 : 100; }

  /* ---------------- 터치 */
  bindTouch() {
    const cv = this.cv;
    const laneAt = (e) => {
      const L = this.L || fitCanvas(cv, this.nl);
      const x = e.clientX - cv.getBoundingClientRect().left;
      return clamp(Math.floor((x - L.x0) / L.laneW), 0, this.nl - 1);
    };
    this.th = {
      down: (e) => {
        if (e.pointerType === 'mouse') return;
        e.preventDefault();
        if (!$('#gameOverlay').classList.contains('hidden')) return;
        const lane = laneAt(e);
        this.touchMap.set(e.pointerId, lane);
        try { cv.setPointerCapture(e.pointerId); } catch { /* 무시 */ }
        this.keyDown(lane, e.timeStamp);
      },
      up: (e) => {
        if (!this.touchMap.has(e.pointerId)) return;
        const lane = this.touchMap.get(e.pointerId);
        this.touchMap.delete(e.pointerId);
        if (![...this.touchMap.values()].includes(lane)) this.keyUp(lane, e.timeStamp);
      },
      ctx: (e) => e.preventDefault(),
    };
    cv.addEventListener('pointerdown', this.th.down);
    cv.addEventListener('pointerup', this.th.up);
    cv.addEventListener('pointercancel', this.th.up);
    cv.addEventListener('contextmenu', this.th.ctx);
  }
  unbindTouch() {
    const cv = this.cv;
    cv.removeEventListener('pointerdown', this.th.down);
    cv.removeEventListener('pointerup', this.th.up);
    cv.removeEventListener('pointercancel', this.th.up);
    cv.removeEventListener('contextmenu', this.th.ctx);
  }

  async load() {
    this.phase = 'loading';
    this.loop();
    await yt.preload(this.song.id);
    if (this.phase === 'loading') this.phase = 'ready';
  }

  /* 폰(특히 아이폰)은 사용자가 화면을 눌러야 소리가 나므로, 한 번 탭을 받아 플레이어를 깨움 */
  waitTap(text) {
    return new Promise((resolve) => {
      this.tapText = text;
      this.tapResolve = resolve;
      this.showTap();
    });
  }
  showTap() {
    overlay('준비', this.tapText, [['탭해서 시작', () => {
      hideOverlay();
      if (typeof mobPlayStart === 'function') mobPlayStart();   // 휴대폰: 전체 화면·화면 꺼짐 방지 (탭한 순간에만 허락됨)
      try {
        yt.player.playVideo();
        // 폰: 탭으로 소리 권한만 얻고 바로 멈춤 (게임 시작이 이미 예약돼 있으면 begin()에서 이 타이머를 취소)
        this.tapTimer = setTimeout(() => { this.tapTimer = 0; if (this.phase === 'ready' || this.phase === 'loading') { yt.pause(); yt.seek(this.startT || 0); } }, 150);
      } catch { /* 무시 */ }
      const r = this.tapResolve;
      this.tapResolve = null;
      if (r) r();
    }, 'primary']]);
    const note = typeof mobTapNote === 'function' ? mobTapNote() : '';   // 휴대폰 가로 화면: 세로로 돌리라는 안내
    if (note) $('#ovText').insertAdjacentHTML('afterend', `<p id="ovNote" class="ov-note">${esc(note)}</p>`);
  }
  /* 멀티: 시작 전에 나가기 → 서버에 '참가 못 함'을 알려서 다른 사람이 기다리지 않게 */
  leaveBeforeStart() {
    if (this.multi) net.send({ type: 'loaded', error: true });
    this.destroy();
    toast('게임에서 나왔어요.');
    this.onExit && this.onExit();
  }

  begin(lead) {
    if (sfx.clapStop) sfx.clapStop();   // 지난 판 박수가 남아 있으면 멈춤
    if (this.tapTimer) { clearTimeout(this.tapTimer); this.tapTimer = 0; try { yt.pause(); yt.seek(this.startT || 0); } catch { /* 무시 */ } }
    this.slew = null;
    if (settings.skin.hitSound && settings.skin.hitSound !== 'off') sfx.ensure();   // 첫 타격음에서 끊기지 않게 미리 켬
    if (!this.leadDone) { this.leadDone = true; this.makeLeadIn(); this.markPumpkins(); }
    if (this.practice) { yt.rate(this.rate); yt.seek(this.startT); }
    else if (Math.abs(yt.time() - this.startT) > 0.05) yt.seek(this.startT);    // 영상이 시작 위치에 있는지 한 번 더
    this.clock.set(this.startT - lead * this.rate);
    this.clock.start();
    // 카운트인: 곡 박자(너무 빠르거나 느리면 0.35~0.8초)로 '딱' 세 번 — 세 번째가 시작 위치
    const gap = clamp(60 / (+this.song.bpm || 120), 0.35, 0.8) * this.rate;
    this.clicks = [this.startT - 2 * gap, this.startT - gap, this.startT];
    // 영상이 켜지는 데 걸리는 시간(학습값)만큼 미리 재생을 요청 → 세 번째 '딱'과 거의 같이 소리가 남 (멈칫하는 시간이 줄어듦)
    this.prerollAt = this.startT - Math.min(ytLag * 0.85, 0.5) * this.rate;
    this.jumpFixAt = 0;
    this.badSince = 0;
    this.trustAt = 0;
    this.clickN = this.clicks.filter((c) => c < this.clock.now()).length;   // 이미 지난 박은 건너뜀 (늦게 합류한 멀티 등)
    this.clickAt = 0;
    this.phase = 'countdown';
  }

  onYT(st, err) {
    if (st === 'error') {
      if (this.phase !== 'ended') this.abort(err.message);
      return;
    }
    if (st === YTS.PLAYING) {
      if (this.phase === 'countdown') {     // 카운트인 중에 영상이 먼저 켜짐 (폰에서 탭한 재생이 늦게 걸린 경우 등) → 멈추고 시작 위치로
        try { yt.pause(); yt.seek(this.startT); } catch { /* 무시 */ }
        this.strayPauseAt = performance.now();
        return;
      }
      if (this.phase === 'paused') { yt.pause(); return; }   // 일시정지 창이 떠 있는데 (미디어 키 등으로) 영상이 재생됨 → 다시 멈춤
      // ※ 재생이 막 시작된 순간의 유튜브 시간 값은 믿지 않음: 유튜브가 마지막으로 알려 준 값에 '지난 시간'을 더해서
      //    최대 1초쯤 앞선 값을 잠깐 돌려줄 때가 있음 → 예전엔 이 값 때문에 노트가 튀거나(MISS) 영상을 되감아 소리가 끊겼음
      const now = performance.now();
      if (this.phase === 'preroll' || this.phase === 'waitVideo') {
        // 영상은 시작 위치에 멈춰 있다가 지금 막 그 자리에서 재생됨 → 시계도 시작 위치에서 같이 출발
        ytLagLearn((now - this.playAt) / 1000);
        this.finishClicks();
        this.slew = null;
        this.clock.set(this.startT);
        this.clock.start();
        this.softUntil = now + 2500;
        this.trustAt = now + 380;
        this.badSince = 0;
        this.lastVT = -1;
        this.phase = 'playing';
        return;
      }
      if (this.phase === 'playing' || this.phase === 'resuming') {
        // 버퍼링·일시정지 뒤 다시 재생: 영상은 멈췄던 자리에서 이어지므로 시계도 멈춘 자리에서 그대로 이어감
        this.slew = null;
        this.clock.start();
        this.trustAt = now + 450;
        this.badSince = 0;
        this.lastVT = -1;
        this.phase = 'playing';
      }
    } else if (st === YTS.BUFFERING) {
      if (this.phase === 'playing') { this.clock.stop(); this.slew = null; }
    } else if (st === YTS.PAUSED) {
      if (this.phase === 'playing') {
        if (this.multi) { this.clock.stop(); this.slew = null; yt.play(); }   // 멀티는 멈출 수 없음 → 시계도 멈추고 다시 재생 (노트가 혼자 내려가 MISS 나지 않게)
        else this.pause();
      }
    } else if (st === YTS.ENDED) {
      if (this.phase === 'playing') {
        if (this.practice && this.practice.loop) this.restartPractice(); else this.finish();
      }
    }
  }

  /* ---------------- 입력 */
  keyDown(lane, ts) {
    if (this.pressed[lane]) return;
    this.pressed[lane] = true;
    sfx.hit();
    if (this.phase !== 'playing' && this.phase !== 'preroll') return;
    const gt = this.gtAt(ts);
    const q = this.lanes[lane];
    let i = this.laneHead[lane];
    while (i < q.length && this.notes[q[i]].head) i++;
    if (i >= q.length) return;
    const n = this.notes[q[i]];
    const dt = (gt - n.t) / this.rate;  // 실제로 느끼는 시간 차이
    if (dt < -JUDGE.bad) return; // 너무 이르면 무시
    const a = Math.abs(dt);
    const kind = a <= JUDGE.perfect ? 'perfect' : a <= JUDGE.great ? 'great' : a <= JUDGE.good ? 'good' : 'miss';
    n.head = kind;
    if (kind !== 'miss') { n.dt = dt; this.offsets.push(dt); (this.errHist || (this.errHist = [])).push({ dt, kind, at: performance.now() }); if (this.errHist.length > 40) this.errHist.shift(); }
    this.judge(kind, lane, dt, false, n.t);
    if (n.pk && kind !== 'miss') { this.pumpkins = (this.pumpkins || 0) + 1; (this.candyPops ||= []).push({ lane, at: performance.now() }); }   // 소리 없이 재화 +1만 (🍬·🎁)
    if (n.a && kind !== 'miss') { fxAccent(this.fx, lane, kind); sfx.accent(); }   // 드럼 강타: 크게 터지고 묵직한 소리
    if (n.d > 0) {
      if (kind === 'miss') { n.tail = 'miss'; this.judge('miss', lane, 0, true, n.t + n.d); }
      else this.activeHold[lane] = n;
    }
  }

  keyUp(lane, ts) {
    if (this.pressed[lane]) this.fx.beamOff[lane] = performance.now();
    this.pressed[lane] = false;
    const n = this.activeHold[lane];
    if (!n || !['playing', 'preroll', 'waitVideo'].includes(this.phase)) return;
    const gt = this.gtAt(ts);
    this.activeHold[lane] = null;
    if (gt < n.t + n.d - 0.15 * this.rate) { n.tail = 'miss'; this.judge('miss', lane, 0, true, n.t + n.d); }
    else { n.tail = 'perfect'; this.judge('perfect', lane, 0, true, n.t + n.d); this.holdDone(lane); }
  }

  /* 롱노트를 정확히 끝까지 눌렀다 뗌: '딱' + 작은 폭발 */
  holdDone(lane) {
    const now = performance.now();
    fxHit(this.fx, lane, now);
    fxBurst(this.fx, lane, 'great', now);
    sfx.release();
  }

  judge(kind, lane, dt, tail = false, t = this.gt) {
    this.counts[kind]++;
    if (this.multi && (!tail || kind === 'miss') && this.sentHits.length < 16) this.sentHits.push([lane, JUDGE_IDX[kind]]);
    this.sum += WEIGHT[kind];
    this.judged++;
    const before = this.fever.mult;
    this.feverSum += WEIGHT[kind] * feverStep(this.fever, t, kind);
    if (this.fever.mult > before) this.feverPop = performance.now();
    this.maxFever = Math.max(this.maxFever, this.fever.mult);
    if (this.totalUnits) {
      const k = Math.min(20, Math.floor(this.judged * 20 / this.totalUnits));
      while (this.curve.length <= k) this.curve.push(this.score());
    }
    const now = performance.now();
    if (kind === 'miss') {
      if (this.combo >= 20) { fxShake(this.fx, 1.5, now); sfx.comboBreak(); }   // 긴 콤보가 끊기면 살짝 흔들림 + '툭'
      if (this.combo === 999) this.broke999 = true;     // 숨은 업적 '한 끗 차이'
      this.combo = 0;
      if (this.stage) this.stage.onMiss();
      fxMiss(this.fx, lane, now);
    } else {
      this.combo++;
      if (this.stage && !tail) this.stage.onHit(this.combo);
      this.comboPop = now;
      if (!tail) {
        fxHit(this.fx, lane);
        fxBurst(this.fx, lane, kind, now);
        if (kind === 'perfect') fxPerfect(this.fx, lane, now);
        // 동시치기: 같은 순간 두 번째 타격이면 화면을 살짝 흔듦
        if (Math.abs(t - this.lastHitT) < 0.02 && now - this.lastHitAt < 60) fxShake(this.fx, 2.2, now);
        this.lastHitT = t; this.lastHitAt = now;
      }
      if (this.combo % 50 === 0) fxMilestone(this.fx, this.combo, now);
    }
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    // 마지막 노트까지 미스 없이 → 풀콤보(전부 PERFECT면 올퍼펙트) 박수
    if (!this.fcAt && this.judged >= this.totalUnits && this.totalUnits > 0 && this.counts.miss === 0 && !(this.practice && !this.hl)) {
      this.fcAt = now;
      this.fcKind = this.counts.great === 0 && this.counts.good === 0 ? 'ap' : 'fc';
      this.fcStyle = settings.skin.fcFx || 'basic';
      if (typeof fcSound === 'function') fcSound(this.fcStyle);
      sfx.applause(this.fcKind === 'ap');
      fxShake(this.fx, 4, now);
    }
    if (!(tail && kind === 'perfect')) {
      // 친 노트는 판정과 함께 얼마나 빨랐는지·늦었는지 (ms) — 그냥 지나간 미스는 없음
      const ms = !tail && dt ? Math.round(dt * 1000) : null;
      const sub = ms == null ? '' : ms < 0 ? '빠름' : ms > 0 ? '느림' : '정확';
      this.popup = { kind, sub, ms, at: performance.now() };
    }
  }

  /* ---------------- 진행 */
  update(noMiss = false) {   // noMiss: 영상 시작 전(preroll)에는 자동 미스 처리를 하지 않음
    const gt = this.gt;
    for (let l = 0; l < this.nl; l++) {
      const q = this.lanes[l];
      let i = this.laneHead[l];
      while (i < q.length) {
        const n = this.notes[q[i]];
        if (n.head) { i++; continue; }
        if (!noMiss && (gt - n.t) / this.rate > JUDGE.good) {
          n.head = 'miss';
          this.judge('miss', l, 0, false, n.t);
          if (n.d > 0) { n.tail = 'miss'; this.judge('miss', l, 0, true, n.t + n.d); }
          i++;
          continue;
        }
        break;
      }
      this.laneHead[l] = i;
      const h = this.activeHold[l];
      if (h && gt >= h.t + h.d) {
        h.tail = 'perfect';
        this.judge('perfect', l, 0, true, h.t + h.d);
        this.activeHold[l] = null;
        this.holdDone(l);
      }
    }
    if (this.fever.mult > 1 && gt > this.fever.until + 0.2) this.fever.mult = 1;  // 화면 표시용 만료
    const fcHold = this.fcAt && performance.now() - this.fcAt < fcDur(this.fcStyle) - 100;   // 풀콤보 연출을 볼 시간
    if (this.practice) {
      if (gt >= this.practice.end + 0.6 * this.rate && !fcHold) {
        if (this.practice.loop) this.restartPractice(); else this.finish();
      }
    } else if (this.judged >= this.totalUnits && gt > this.lastEnd + 1.5 && !fcHold) this.finish();
    if (this.multi && performance.now() - this.lastProgress > 140) this.sendProgress(gt);
  }

  /* 멀티: 점수 + 관전용 정보(곡 위치, 누른 레인, 판정, 레인 배치, 피버)를 자주 보냄 */
  sendProgress(gt = this.gt) {
    const now = performance.now();
    this.lastProgress = now;
    let bits = 0;
    for (let l = 0; l < this.nl; l++) if (this.pressed[l] || this.activeHold[l]) bits |= 1 << l;
    const fv = this.fever;
    net.send({
      type: 'progress', score: this.score(), combo: this.combo, acc: +this.acc().toFixed(2),
      t: +gt.toFixed(3), c: this.cutT || 0, p: bits, h: this.sentHits, m: this.laneMap, f: fv.mult > 1 && gt <= fv.until,
    });
    this.sentHits = [];
    if (now - this.lastLive > 400) { this.lastLive = now; this.renderLive(); }
  }

  loop() {
    cancelAnimationFrame(this.raf);
    frameMeter.reset();
    const step = () => {
      if (this.phase === 'ended' || this.phase === 'aborted') return;
      const f0 = performance.now();
      const t = this.clock.now();
      if (this.phase === 'countdown' || this.phase === 'preroll') {
        while (this.clickN < this.clicks.length && t >= this.clicks[this.clickN]) {
          this.clickN++;
          this.clickAt = performance.now();
          sfx.stick(this.clickN === this.clicks.length);
        }
      }
      if (this.phase === 'countdown' && t >= this.prerollAt) {
        this.phase = 'preroll';
        this.waitSince = this.playAt = performance.now();
        this.retryAt = 0;
        if (yt.state() === YTS.PLAYING && performance.now() - (this.strayPauseAt || 0) > 1000) {   // 이미 재생 중이면 '재생됨' 알림이 다시 안 오므로 시작 위치로 맞추고 바로 시작
          yt.seek(this.startT);
          this.finishClicks();
          this.clock.set(this.startT);
          this.softUntil = performance.now() + 2500;
          this.trustAt = performance.now() + 600;
          this.badSince = 0;
          this.lastVT = -1;
          this.phase = 'playing';
        } else yt.play();
      }
      if (this.phase === 'preroll' && t >= this.startT) {
        // 세 번째 '딱'까지 영상이 아직 안 켜짐 → 영상이 진짜로 재생될 때까지 노트를 시작 위치에 멈춰 둠
        // (소리 없이 노트만 지나가거나, 늦게 켜진 영상을 쫓아가느라 노트가 빨라지지 않게)
        this.clock.stop();
        this.clock.set(this.startT);
        this.phase = 'waitVideo';
        this.waitSince = performance.now();
      }
      if (this.phase === 'waitVideo') {
        // 재생 요청이 씹히면 다시 요청, 10초가 지나도 안 되면 포기
        const wait = performance.now() - this.waitSince;
        if (wait > 10000) { this.abort('영상이 시작되지 않아요. 인터넷 연결을 확인하고 다시 시도해 주세요.'); return; }
        if (wait - (this.retryAt || 0) > 1000 && yt.state() !== YTS.PLAYING && yt.state() !== YTS.BUFFERING) { this.retryAt = wait; yt.play(); }
        if (wait > 400 && yt.state() === YTS.PLAYING) {   // '재생됨' 알림을 놓친 경우 (이미 재생된 지 오래라 유튜브 시간이 정확함)
          this.onYT(YTS.PLAYING);
          this.clock.set(Math.max(this.startT, yt.time()));
        }
      }
      if (this.phase === 'resuming') {
        const wait = performance.now() - this.waitSince;
        if (wait > 10000) { this.abort('영상이 다시 재생되지 않아요. 인터넷 연결을 확인하고 다시 시도해 주세요.'); return; }
        if (yt.state() === YTS.PLAYING && wait > 150) this.onYT(YTS.PLAYING);   // '재생됨' 알림을 놓쳤거나 이미 재생 중이었음
        else if (wait - (this.retryAt || 0) > 1000 && yt.state() !== YTS.BUFFERING) { this.retryAt = wait; yt.play(); }
      }
      if (this.phase === 'playing') {
        const now = performance.now();
        if (!this.clock.running && yt.state() === YTS.PLAYING && now - (this.jumpFixAt || 0) > 300) {
          this.clock.start();             // '다시 재생됨' 알림을 놓쳐도 시계를 다시 움직임
          this.trustAt = now + 450;
          this.lastVT = -1;
        }
        const vt = yt.time();
        if (this.clock.running && now >= (this.trustAt || 0) && vt !== this.lastVT) {
          const err = vt - this.clock.now();
          const snap = now < (this.softUntil || 0) ? 0.6 : 0.4;
          if (Math.abs(err) > snap) {
            // 크게 어긋남: 유튜브가 잠깐 엉뚱한 값을 줄 때가 있어 0.35초 넘게 계속될 때만 고침
            if (!this.badSince) this.badSince = now;
            else if (now - this.badSince > 350) {
              this.badSince = 0;
              if (err > 1.2 * this.rate && now - (this.jumpFixAt || 0) > 1500) {
                // 영상이 앞으로 크게 튐 → 노트가 한꺼번에 MISS 되지 않게 영상을 게임 위치로 되돌림
                this.jumpFixAt = now;
                this.trustAt = now + 600;
                yt.seek(this.clock.now());
              } else this.clock.set(vt);   // 영상이 멈칫해서 뒤처짐 등 → 시계를 영상에 맞춤
            }
          } else {
            this.badSince = 0;
            const offT = settings.offset / 1000 * this.rate;
            if (this.nextNoteT() > Math.max(this.gt, vt - offT) + this.lookahead()) this.clock.set(vt);   // 맞춘 뒤에도 화면에 노트가 없으면 바로 맞춤 (눈에 안 보임)
            else this.clock.follow(vt, Infinity);   // 노트가 보일 땐 빠르기만 살짝(최대 ±8%) 바꿔 따라감
          }
          this.lastVT = vt;
        }
        this.update();
      }
      this.draw();
      frameMeter.frame(f0, performance.now());
      this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
  }

  /* 아직 안 친 첫 노트 시간 (누르고 있는 롱노트가 있으면 -Infinity) — 화면에 노트가 없을 때를 알기 위해 */
  nextNoteT() {
    for (let i = this.drawFrom; i < this.notes.length; i++) {
      const n = this.notes[i];
      if (!n.head || n.head === 'miss') return n.t;   // MISS 난 노트도 판정선 아래로 잠깐 그려지므로 '보이는 노트'로 침
      if (n.d > 0 && !n.tail) return -Infinity;
    }
    return Infinity;
  }
  /* 노트가 위에서 판정선까지 내려오는 데 걸리는 시간(초) */
  lookahead() {
    const h = this.L ? this.L.h : 900;
    return judgeLineY(h) / ((150 + settings.speed * 90) * (h < 600 ? h / 600 : 1));
  }

  /* 고스트 대결: 친구 1위(또는 내 최고) 기록과 같은 지점의 점수 비교 */
  drawGhost(ctx, sx, y, outside, alignLeft) {
    const me = this.score(), gs = Math.round(this.ghostScore()), d = me - gs;
    const bw = outside ? 120 : 84;
    const bx = alignLeft ? sx : sx - bw;
    ctx.save();
    ctx.textAlign = alignLeft ? 'left' : 'right';
    ctx.textBaseline = 'top';
    ctx.font = `700 ${outside ? 11 : 10}px "Noto Sans KR", sans-serif`;
    ctx.fillStyle = 'rgba(200,170,255,0.9)';
    ctx.fillText(`VS ${this.ghost.label}`, sx, y);
    numFont(ctx, 800, outside ? 19 : 15, false);
    ctx.fillStyle = this.judged === 0 ? 'rgba(255,255,255,0.5)' : d >= 0 ? '#4dffa6' : '#ff5a72';
    ctx.fillText(`${d >= 0 ? '+' : '−'}${Math.abs(d).toLocaleString()}`, sx, y + 14);
    plainFont(ctx);
    // 막대 두 개: 나(파랑) · 고스트(보라) — 지금까지의 점수
    const top = y + (outside ? 36 : 32);
    const full = Math.max(1, me, gs);
    for (const [v, col, yy] of [[me, '#4de1ff', top], [gs, '#b98cff', top + 6]]) {
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.fillRect(bx, yy, bw, 4);
      ctx.fillStyle = col;
      const w = bw * clamp(v / full, 0, 1);
      ctx.fillRect(alignLeft ? bx : bx + bw - w, yy, w, 4);
    }
    ctx.restore();
  }

  /* 배경 연출: 화면 뒤에 곡 썸네일을 흐리게 깔고, 박자마다 살짝 밝아지고 커짐 (후렴 금빛 · 피버 분홍빛)
     CSS 변수만 바꿔서 가볍게 (흐림은 한 번만 그려 둠) */
  drawBg(gt) {
    const el = this.bgEl || (this.bgEl = document.getElementById('gameBg'));
    if (!el) return;
    const mode = settings.skin.bgFx || 'soft';
    const on = mode !== 'off' && (this.phase === 'playing' || this.phase === 'preroll' || this.phase === 'countdown' || this.phase === 'paused');
    el.classList.toggle('on', mode !== 'off');
    const last = this.bgLast || (this.bgLast = {});
    const put = (name, v) => {             // 바뀐 만큼만 씀 (값이 그대로인데 매 프레임 쓰면 그때마다 화면 스타일을 다시 계산함)
      if (last[name] !== undefined && Math.abs(v - last[name]) < 0.004 && !(v === 0 && last[name] !== 0)) return;
      last[name] = v;
      el.style.setProperty(name, v.toFixed(3));
    };
    if (!on) { put('--pulse', 0); put('--tint', 0); return; }
    const beats = this.bgBeats || (this.bgBeats = (Array.isArray(this.song.beats) && this.song.beats.length > 8) ? this.song.beats.map(Number) : null);
    let ph;
    if (beats) {
      let i = this.bgBi || 0;
      while (i + 1 < beats.length && beats[i + 1] <= gt) i++;
      while (i > 0 && beats[i] > gt) i--;
      this.bgBi = i;
      const a = beats[i], b = beats[i + 1] || a + 0.5;
      ph = gt < a ? 1 : (gt - a) / Math.max(0.05, b - a);
    } else {
      const bl = 60 / (this.song.bpm || 120);
      ph = (((gt - (this.song.offset || 0)) / bl) % 1 + 1) % 1;
    }
    const k = mode === 'strong' ? 1 : 0.55;
    let chorus = 0;
    for (const c of this.chorus) if (gt >= c[0] && gt < c[1]) { chorus = clamp((gt - c[0]) / 0.5, 0, 1) * clamp((c[1] - gt) / 0.6, 0, 1); break; }
    const fv = this.fever;
    const fever = fv && fv.mult > 1 && gt <= fv.until + 0.2 ? 1 : 0;
    const pulse = perfOpt.lite ? 0 : Math.exp(-ph * 6) * k * (1 + chorus * 0.8);   // 가볍게: 박자마다 숨 쉬는 움직임은 멈춤 (배경 그림은 그대로)
    put('--pulse', pulse);
    put('--tint', chorus * k);
    put('--fever', fever * k);
  }

  /* 지금 박자 위치를 BEAT_PH에 (이퀄라이저 판정선이 박자에 맞춰 출렁임) */
  beatPhase(gt) {
    const beats = this.bgBeats || (this.bgBeats = (Array.isArray(this.song.beats) && this.song.beats.length > 8) ? this.song.beats.map(Number) : null);
    let ph;
    if (beats) {
      let i = this.bpI || 0;
      while (i + 1 < beats.length && beats[i + 1] <= gt) i++;
      while (i > 0 && beats[i] > gt) i--;
      this.bpI = i;
      const a = beats[i], b = beats[i + 1] || a + 0.5;
      ph = gt < a ? 1 : (gt - a) / Math.max(0.05, b - a);
    } else {
      const bl = 60 / (this.song.bpm || 120);
      ph = (((gt - (this.song.offset || 0)) / bl) % 1 + 1) % 1;
    }
    BEAT_PH = clamp(ph, 0, 1); BEAT_AT = performance.now();
  }

  /* 비트 반응 연출: 센 박자마다 배경 양옆 조명이 번쩍 (왼쪽·오른쪽 번갈아, 아주 센 박은 양쪽 + 바닥 빛)
     조명은 미리 칠해 둔 층의 투명도만 바꿔서 가벼움 · 울림은 기어를 몇 px 눌렀다 놓고 썸네일을 살짝 키움
     반환값: 이번 프레임에 기어를 내릴 px */
  drawBeatFx(gt, L, judgeY) {
    const el = this.bfEl || (this.bfEl = document.getElementById('beatFx'));
    if (!el) return 0;
    if (L) {                                   // 조명을 기어 양옆에 붙임 (기어 위치·크기가 바뀔 때만)
      const key = `${Math.round(L.rx + L.x0)}|${L.fieldW}|${Math.round(L.ry + judgeY)}`;
      if (key !== this.bfKey) {
        this.bfKey = key;
        el.style.setProperty('--gx', Math.round(L.rx + L.x0) + 'px');
        el.style.setProperty('--gr', Math.round(L.rx + L.x0 + L.fieldW) + 'px');
        el.style.setProperty('--gy', Math.round(L.ry + judgeY) + 'px');
      }
    }
    const sk = settings.skin;
    const kl = perfOpt.lite ? 0 : sk.beatFx === 'strong' ? 1 : sk.beatFx === 'off' ? 0 : 0.55;   // 가볍게: 비트 조명 끔
    const kb = sk.beatBump === 'strong' ? 1 : sk.beatBump === 'off' ? 0 : 0.5;
    const H = this.bHits || [];
    const live = (this.phase === 'playing' || this.phase === 'preroll') && H.length && (kl || kb);
    const beams = this.bfBeams || (this.bfBeams = [...el.children]);
    const last = this.bfLast || (this.bfLast = new Float32Array(beams.length + 1).fill(-1));
    const put = (i, v) => {                    // 바뀐 만큼만 씀 (스타일 계산을 줄임)
      if (Math.abs(v - last[i]) < 0.008 && !(v === 0 && last[i] !== 0)) return;
      last[i] = v;
      if (i < beams.length) beams[i].style.opacity = v.toFixed(3);
      else { const bg = this.bgEl || (this.bgEl = document.getElementById('gameBg')); if (bg) bg.style.setProperty('--bump', v.toFixed(3)); }
    };
    if (!live) { for (let i = 0; i <= beams.length; i++) put(i, 0); return 0; }
    let i = this.bfI || 0;
    while (i < H.length && H[i][0] <= gt) i++;
    while (i > 0 && H[i - 1][0] > gt) i--;    // 연습 반복으로 되감김
    this.bfI = i;
    const hit = H[i - 1];
    const e = hit ? gt - hit[0] : 9, st = hit ? hit[1] : 0;
    let chorus = false;
    for (const c of this.chorus) if (gt >= c[0] && gt < c[1]) { chorus = true; break; }
    const fv = this.fever;
    const col = fv && fv.mult > 1 && gt <= fv.until + 0.2 ? 'fever' : chorus ? 'chorus' : 'base';
    if (col !== this.bfCol) { this.bfCol = col; el.dataset.c = col; }
    const glow = e < 1.2 ? st * Math.exp(-e * 6) * (chorus ? 1.15 : 1) * kl : 0;
    const both = st >= 0.85, side = (i - 1) % 2;
    // 순서: 왼쪽 옆 빛·왼쪽 조명·오른쪽 조명·오른쪽 옆 빛·판정선 아래 빛
    const kL = both || side === 0 ? 1 : 0.12, kR = both || side === 1 ? 1 : 0.12;
    put(0, Math.min(1, glow * kL)); put(1, Math.min(1, glow * kL * 0.7));
    put(2, Math.min(1, glow * kR * 0.7)); put(3, Math.min(1, glow * kR));
    put(4, both ? Math.min(1, glow * 0.8) : glow * 0.25);
    const b = st >= 0.55 && e < 0.4 ? st * Math.exp(-e * 14) * kb : 0;
    put(5, b);
    return b * 3.2;
  }

  /* 후렴(하이라이트): 들어가는 순간 빛이 터지고 글자, 후렴 동안 기어 양옆이 박자에 맞춰 은은하게 빛남 */
  drawChorus(L, judgeY, gt, now) {
    if (!this.chorus.length || settings.skin.chorusFx === false) return;
    if (this.phase !== 'playing' && this.phase !== 'preroll') return;
    while (this.chIdx < this.chorus.length && gt >= this.chorus[this.chIdx][1]) this.chIdx++;
    const c = this.chorus[this.chIdx];
    if (!c || gt < c[0] - 0.02) return;
    if (this.chFired !== this.chIdx) {          // 이번 후렴에 막 들어옴
      this.chFired = this.chIdx;
      if (gt - c[0] < 0.5) { this.chAt = now; fxShake(this.fx, 2.5, now); }
    }
    const { ctx, h, x0, fieldW } = L;
    const bl = 60 / (this.song.bpm || 120);
    const ph = ((gt - (this.song.offset || 0)) / bl) % 1;
    const pulse = Math.exp(-((ph + 1) % 1) * 5);              // 박마다 살짝 밝아짐
    const fade = clamp((gt - c[0]) / 0.4, 0, 1) * clamp((c[1] - gt) / 0.6, 0, 1);
    const a = fade * (0.16 + 0.22 * pulse);
    for (const side of [0, 1]) {
      const xe = side ? x0 + fieldW : x0;
      const g = ctx.createLinearGradient(xe, 0, xe + (side ? -1 : 1) * fieldW * 0.22, 0);
      g.addColorStop(0, `rgba(255,200,61,${a.toFixed(3)})`); g.addColorStop(1, 'rgba(255,200,61,0)');
      ctx.fillStyle = g;
      ctx.fillRect(side ? xe - fieldW * 0.22 : xe, 0, fieldW * 0.22, judgeY);
    }
    const e = (now - (this.chAt || -1e9)) / 1100;
    if (e >= 0 && e < 1) {
      // 판정선에서 위로 쓸어 올라가는 빛 + 글자
      const y = judgeY - judgeY * Math.min(1, e * 1.8);
      const g = ctx.createLinearGradient(0, y - 60, 0, y + 60);
      g.addColorStop(0, 'rgba(255,220,120,0)'); g.addColorStop(0.5, `rgba(255,220,120,${(0.4 * (1 - e)).toFixed(3)})`); g.addColorStop(1, 'rgba(255,220,120,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x0, y - 60, fieldW, 120);
      const pop = Math.min(1, e / 0.1);
      ctx.save();
      ctx.globalAlpha = e < 0.7 ? 1 : (1 - e) / 0.3;
      ctx.translate(x0 + fieldW / 2, h * 0.12);   // 콤보 숫자와 겹치지 않게 위쪽
      ctx.scale(1.6 - 0.6 * pop, 1.6 - 0.6 * pop);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.globalAlpha *= 0.85;
      numFont(ctx, 900, fieldW < 260 ? 18 : 22);
      if ('letterSpacing' in ctx) ctx.letterSpacing = '2px';
      ctx.fillStyle = '#fff';
      ctx.shadowColor = C_GOLD;
      ctx.shadowBlur = 18;
      ctx.fillText('HIGHLIGHT', 0, 0);
      ctx.restore();
      plainFont(ctx);
    }
  }

  /* 풀콤보 / 올퍼펙트 연출 (꾸미기에서 고른 것) */
  drawFullCombo(L, now) {
    if (!this.fcAt) return;
    drawFcFx(L, this.fcStyle || 'basic', this.fcKind === 'ap', this.fcAt, now, this.maxCombo);
  }

  /* ---------------- 그리기 */
  draw() {
    const L = fitCanvas(this.cv, this.nl, { scale: settings.skin.laneScale, pos: settings.skin.gearPos });
    this.L = L;
    const { ctx, w, h, laneW, fieldW, x0 } = L;
    const judgeY = judgeLineY(h);
    const gt = this.phase === 'loading' || this.phase === 'ready' ? this.startT - 3 : this.gt;
    // 카운트인 중에 속도를 바꾸거나 창 크기가 바뀌어 노트가 일찍 보이게 되면 그만큼 더 뺌 ('딱 딱 딱' 동안엔 노트가 안 보이게)
    if (this.leadDone && (this.phase === 'countdown' || this.phase === 'preroll' || this.phase === 'waitVideo')) this.makeLeadIn(true);
    const pps = (150 + settings.speed * 90) * (h < 600 ? h / 600 : 1);
    const nowF = performance.now();
    const off0 = fxOffset(this.fx, nowF);       // 기어 반동·흔들림
    if (settings.skin.line === 'eq') this.beatPhase(gt);
    this.drawBg(gt);
    const bumpY = this.drawBeatFx(gt, L, judgeY);    // 센 박자: 배경 조명 + 기어가 살짝 울림
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.translate(off0.dx, off0.dy + bumpY);
    drawLanes(L, judgeY, this.pressed, settings.dim);
    drawBeams(L, judgeY, this.pressed, this.fx, nowF);

    // 박자선
    const bpm = this.song.bpm || 120;
    const bl = 60 / bpm;
    const off = this.song.offset || 0;
    const tTop = gt + judgeY / pps;
    ctx.fillStyle = 'rgba(255,255,255,0.07)';
    const beats = this.song.beats;
    if (Array.isArray(beats) && beats.length > 8) {
      // 분석된 실제 박 위치 (템포가 변하는 곡도 마디선이 맞음)
      let i = lowerBound(beats, gt - 0.3);
      for (; i < beats.length && beats[i] < tTop; i++) {
        const y = judgeY - (beats[i] - gt) * pps;
        ctx.fillRect(x0, y, fieldW, i % 4 === 0 ? 2 : 1);
      }
    } else {
      let k = Math.ceil((gt - 0.3 - off) / bl);
      for (let bt = off + k * bl; bt < tTop; bt += bl, k++) {
        const y = judgeY - (bt - gt) * pps;
        ctx.fillRect(x0, y, fieldW, k % 4 === 0 ? 2 : 1);
      }
    }

    const now = performance.now();

    // 노트 뒤에 그리는 것들 (콤보·판정 글자·후렴·피버 글자) — 노트가 늘 맨 위에 보이게
    const fv = this.fever;
    const inFever = fv.mult > 1 && gt <= fv.until + 0.2;
    this.drawChorus(L, judgeY, gt, now);
    if (inFever && settings.skin.fever) {
      const pulse = 0.5 + 0.5 * Math.sin(now / 90);
      ctx.fillStyle = `rgba(255,170,40,${0.05 + 0.05 * pulse})`;
      ctx.fillRect(x0, 0, fieldW, judgeY);
      const pop = clamp((now - this.feverPop) / 250, 0, 1);
      ctx.save();
      ctx.translate(x0 + fieldW / 2, 34);
      ctx.scale(1 + 0.35 * (1 - pop), 1 + 0.35 * (1 - pop));
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const ffs = laneW < 60 ? 20 : 26, ftxt = `FEVER ×${fv.mult}`;
      numFont(ctx, 900, ffs);
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = C_GOLD;
      {                                  // 빛 번짐은 세기(12~20)별로 그려 둔 그림으로
        const gb = Math.round(12 + 8 * pulse), m = Math.ceil(gb * 1.5) + 3;
        drawGlow(ctx, glowSprite(`fever|${ftxt}|${ffs}`, Math.ceil(ffs * 0.8 * ftxt.length + ffs) + m * 2, Math.ceil(ffs * 1.4) + m * 2, '#ff7a3d', gb, (c, w, h) => {
          c.textAlign = 'center'; c.textBaseline = 'middle'; numFont(c, 900, ffs); c.fillStyle = '#000'; c.fillText(ftxt, w / 2, h / 2);
        }), 0, 0);
      }
      ctx.fillText(ftxt, 0, 0);
      ctx.restore();
      plainFont(ctx);
    }
    drawCombo(L, this.fcAt ? 0 : this.combo, this.comboPop, now, judgeY);   // 풀콤보 글자가 뜨면 콤보 숫자는 숨김 (글자 아래에 콤보 수 표시)
    drawMilestone(L, this.fx, now, judgeY);
    drawJudgePopup(L, this.popup, now, judgeY);

    // 노트
    while (this.drawFrom < this.notes.length) {
      const n = this.notes[this.drawFrom];
      if (n.t + n.d < gt - 0.6 && n.head && (n.d === 0 || n.tail)) this.drawFrom++;
      else break;
    }
    const preStart = this.phase === 'loading' || this.phase === 'ready';   // 시작 전엔 노트를 안 보여 줌 (곧 빠질 앞부분 노트가 보이지 않게)
    for (let i = this.drawFrom; i < this.notes.length; i++) {
      const n = this.notes[i];
      if (preStart || n.t > tTop + 0.1) break;
      const holding = this.activeHold[n.l] === n;
      if (n.head && n.head !== 'miss' && !holding) continue; // 처리 끝난 노트
      let yHead = judgeY - (n.t - gt) * pps;
      const yTail = n.d > 0 ? judgeY - (n.t + n.d - gt) * pps : null;
      if (holding) yHead = judgeY;
      if (yTail !== null && yTail > h) continue;
      if (yTail === null && yHead > h + 20) continue;
      const state = n.head === 'miss' || n.tail === 'miss' ? 'dead' : holding ? 'hold' : 'live';
      if (n.pk && state === 'live') (this.spTheme === 'xmas' ? drawGiftNote : drawPumpkinNote)(L, n.l, yHead, now);
      else drawNote(L, n.l, yHead, yTail, state, n.a);
    }

    drawJudgeLine(L, judgeY, this.pressed, this.fx, now);
    drawFx(L, judgeY, this.fx, now);   // 타격 이펙트
    for (let l = 0; l < this.nl; l++) if (this.activeHold[l] && (this.phase === 'playing' || this.phase === 'preroll')) { fxHoldSpark(this.fx, l, now); drawHoldGlow(L, judgeY, l, now); }
    if (settings.skin.errorBar !== false) drawErrorBar(L, judgeY, this.errHist, now);
    drawPunch(L, judgeY, this.fx, now);
    drawGlints(L, judgeY, this.fx, now);
    if (this.candyPops && this.candyPops.length) {     // 🍬 +1 이 떠오름
      this.candyPops = this.candyPops.filter((c) => now - c.at < 800);
      ctx.save();
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (const c of this.candyPops) {
        const k = (now - c.at) / 800;
        const sc = k < 0.15 ? 0.7 + k * 3 : 1.15 - Math.min(0.15, (k - 0.15));
        ctx.globalAlpha = 1 - k * k;
        const cur = this.spCur || '🍬', xm = this.spTheme === 'xmas';
        const sp = spriteOf(`pop+1|${cur}`, 96, 44, (x, w, h) => {
          x.font = `900 23px ${UI_FONT}`; x.textAlign = 'center'; x.textBaseline = 'middle';
          x.lineWidth = 4; x.strokeStyle = xm ? 'rgba(10,40,20,0.85)' : 'rgba(60,20,0,0.85)'; x.shadowColor = xm ? '#ff3b4f' : '#ff7a1a'; x.shadowBlur = 12;
          x.strokeText(`${cur}+1`, w / 2, h / 2); x.fillStyle = xm ? '#fff3d6' : '#ffe9a8'; x.fillText(`${cur}+1`, w / 2, h / 2);
        });
        drawSprite(ctx, sp, x0 + c.lane * laneW + laneW / 2, judgeY - 40 - 52 * k, sc);
      }
      ctx.restore();
    }

    // 진행 바
    const p0 = this.startT, p1 = this.practice ? this.practice.end : (this.song.duration || this.lastEnd || 1);
    ctx.fillStyle = 'rgba(255,255,255,0.1)';
    ctx.fillRect(x0, 0, fieldW, 4);
    ctx.fillStyle = this.practice ? C_GOLD : C_BLUE;
    ctx.fillRect(x0, 0, fieldW * clamp((gt - p0) / (p1 - p0 || 1), 0, 1), 4);

    // 피버 게이지 (오른쪽 레일) — FEVER 글자는 노트 뒤에 그렸음
    const gh = judgeY - 20;
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(x0 + fieldW + 2, 10, 6, gh);
    const ratio = inFever ? clamp((fv.until - gt) / FEVER_SEC, 0, 1) : fv.gauge / 100;
    const gg = ctx.createLinearGradient(0, judgeY, 0, 10);
    gg.addColorStop(0, inFever ? '#ff7a3d' : C_BLUE); gg.addColorStop(1, inFever ? C_GOLD : C_CYAN);
    ctx.fillStyle = gg;
    ctx.fillRect(x0 + fieldW + 2, 10 + gh * (1 - ratio), 6, gh * ratio);
    if (this.practice) {
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.font = `800 11px ${UI_FONT}`;
      ctx.fillStyle = C_GOLD;
      ctx.fillText(this.hl ? 'HIGHLIGHT' : `PRACTICE x${this.rate}${this.practice.loop ? ' · LOOP' : ''}`, x0 + 6, 10);
    }

    // 점수 / 정확도: 글자 폭을 재서 기어 옆에 다 들어가면 바깥, 아니면 기어 안 오른쪽 위 (잘리지 않게)
    ctx.textBaseline = 'top';
    const scoreTxt = String(this.score()).padStart(7, '0');
    numFont(ctx, 800, 30, false);
    const w30 = ctx.measureText('0000000').width;          // 30px일 때 폭 → 자리에 맞게 글자 크기를 정함
    const spaceR = w - (x0 + fieldW) - 18 - 8, spaceL = x0 - 18 - 8;
    const fitR = Math.min(30, Math.floor(30 * spaceR / w30)), fitL = Math.min(30, Math.floor(30 * spaceL / w30));
    const roomR = fitR >= 20, roomL = !roomR && fitL >= 20;
    const outside = roomR || roomL;
    const sfs = roomR ? fitR : roomL ? fitL : 20;
    ctx.textAlign = roomR ? 'left' : 'right';
    const sx = roomR ? x0 + fieldW + 18 : roomL ? x0 - 18 : x0 + fieldW - 10;
    // 기어 옆 빈칸이 있으면 판정 글자와 같은 높이에 (노트를 가리지 않게), 없으면 기어 안 오른쪽 위
    const sy = outside ? (settings.skin.judgePos === 'top' ? 4 : Math.max(4, judgePopY(L, judgeY) - sfs * 0.55)) : 8;
    numFont(ctx, 800, sfs, false);
    ctx.lineWidth = 4; ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(3,6,16,0.55)';
    ctx.strokeText(scoreTxt, sx, sy);
    ctx.fillStyle = '#fff';
    ctx.fillText(scoreTxt, sx, sy);
    numFont(ctx, 700, outside ? Math.max(13, sfs * 0.55) : 13, false);
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.fillText(this.acc().toFixed(2) + '%', sx, outside ? sy + 4 + sfs : 30);
    plainFont(ctx);
    if (this.ghost && settings.ghost !== false && this.phase !== 'loading' && this.phase !== 'ready') this.drawGhost(ctx, sx, outside ? sy + 60 : 50, outside, roomR);   // 기어 안이면 오른쪽 맞춤 (잘리지 않게)

    const cx = x0 + fieldW / 2;
    if (this.stage) this.stage.draw({ beat: Math.max(0, Math.floor((gt - off) / bl)), fever: inFever && settings.skin.fever, label: settings.nick || '', cxr: this.ilOn ? 0.3 : 0.5 });
    this.drawFullCombo(L, now);
    ctx.restore();

    // 상태 문구
    ctx.textBaseline = 'middle';
    let msg = '';
    if (this.phase === 'loading') msg = '불러오는 중...';
    else if (this.phase === 'ready') msg = this.multi ? '다른 플레이어를 기다리는 중...' : '';
    else if (this.phase === 'countdown' || this.phase === 'preroll') msg = this.clickN ? String(this.clicks.length + 1 - this.clickN) : 'READY';
    else if (this.phase === 'waitVideo' && now - this.waitSince <= 600) msg = '1';
    else if (this.phase === 'waitVideo' && now - this.waitSince > 600) msg = '영상 시작 대기 중...';
    if (msg) {
      ctx.textAlign = 'center';
      if (msg.length <= 2) numFont(ctx, 900, 96); else ctx.font = '700 20px "Noto Sans KR", sans-serif';
      ctx.fillStyle = '#fff';
      ctx.fillText(msg, cx, h * 0.45);
      plainFont(ctx);
    }
  }

  renderLive() {
    if (!this.multi || !net.room) return;
    const rows = net.room.players.map((p) => {
      const me = p.id === net.id;
      const d = me ? { score: this.score(), combo: this.combo } : this.peers[p.id] || { score: 0, combo: 0 };
      const diff = me ? this.diff : p.diff, keys = me ? this.nl : p.keys;
      return { id: p.id, name: p.name, me, avatar: p.avatar, diff, keys, ...d };
    }).sort((a, b) => b.score - a.score);
    $('#liveBoard').innerHTML = rows.map((r) =>
      `<li class="${r.me ? 'me' : ''}" data-pl="${esc(r.id)}" title="눌러서 캐릭터·자주 하는 노래 보기"><span class="n">${typeof miniHtml === 'function' ? miniHtml(r.avatar, 24) : ''} ${esc(r.name)}${r.diff ? ` <small class="ld">${r.keys || 4}K ${(typeof DIFF_EN !== 'undefined' && DIFF_EN[r.diff]) || ''}</small>` : ''}</span><span class="s">${String(r.score).padStart(7, '0')}</span><span class="c">${r.combo}x</span></li>`
    ).join('');
    if (typeof paintMinis === 'function') paintMinis($('#liveBoard'));
  }

  /* ---------------- 일시정지 / 종료 */
  pause() {
    if (this.phase === 'ended' || this.phase === 'aborted') return;
    if (this.multi && !this.gotStart) {
      overlay('나가기', '아직 게임이 시작되기 전이에요.', [
        ['계속', () => { hideOverlay(); if (this.tapResolve) this.showTap(); }, 'primary'],
        ['방으로 나가기', () => { hideOverlay(); this.leaveBeforeStart(); }],
      ]);
      return;
    }
    if (this.multi) {
      overlay('나가기', '게임은 계속 진행 중이에요.', [
        ['계속하기', () => hideOverlay(), 'primary'],
        ['포기하고 나가기', () => { hideOverlay(); this.finish(true); }],
      ]);
      return;
    }
    if (!['playing', 'countdown', 'waitVideo', 'preroll', 'resuming'].includes(this.phase)) return;
    this.prevPhase = this.phase;
    this.phase = 'paused';          // 영상 멈춤 알림이 바로 와도 다시 일시정지를 부르지 않게 먼저 바꿈
    yt.pause();
    this.clock.stop();
    this.slew = null;
    // 누르고 있던 긴 노트는 일시정지하면 놓친 것으로 처리
    for (let l = 0; l < this.nl; l++) {
      const h = this.activeHold[l];
      if (h) { h.tail = 'miss'; this.judge('miss', l, 0, true, h.t + h.d); this.activeHold[l] = null; }
    }
    this.pressed.fill(false);
    this.touchMap.clear();
    if (this.place) { placePauseMenu(this); return; }
    overlay('일시정지', '', [
      ['계속하기', () => this.resume(), 'primary'],
      ['처음부터', () => { hideOverlay(); this.destroy(); startSolo(this.song.id, this.diff, this.nl, this.customNotes, this.practice); }],
      ['나가기', () => { hideOverlay(); this.destroy(); this.onExit && this.onExit(); }],
    ]);
  }

  restartPractice() {
    const acc = this.judged ? (this.sum / this.judged) * 100 : 0;
    this.loops = (this.loops || 0) + 1;
    toast(`${this.loops}회차 정확도 ${acc.toFixed(1)}% · 최대 콤보 ${this.maxCombo}`, 2200);
    this.phase = 'restarting';
    yt.pause();
    this.clock.stop();
    for (const n of this.notes) { n.head = null; n.tail = null; n.dt = undefined; }
    this.laneHead.fill(0);
    this.activeHold.fill(null);
    this.drawFrom = 0;
    this.resetStats();
    this.begin(1.5);
  }

  /* '딱 딱 딱'이 끝날 때까지 화면에 노트가 하나도 안 보이게:
     첫 노트가 노래 시작 뒤 LEAD_GAP초에 화면 맨 위로 들어오도록
     - 연습·하이라이트: 영상을 그만큼 앞에서부터 틀어 줌 (노트는 그대로)
     - 곡 처음부터: 영상을 더 앞에서 틀 수 없으니 그 전에 나오는 노트를 뺌
     → 영상이 켜지는 순간(유튜브 반응이 들쭉날쭉한 때)에는 화면에 노트가 없어서 멈칫해도 안 보이고, 그사이 노래와 정확히 맞춤 */
  makeLeadIn(later = false) {
    if (!this.notes.length || this.noLeadCut) return;
    const look = this.lookahead() + LEAD_GAP * this.rate;
    const off = settings.offset / 1000 * this.rate;
    const firstT = this.notes[0].t;
    if (!later && this.practice && firstT - look + off < this.startT) {
      const st = Math.max(0, firstT - look + off);
      this.startT = st;
      if (st > 0) return;          // 영상을 앞에서부터 틀면 충분 → 노트는 그대로
    }
    const cut = +(this.startT - off + look).toFixed(3);
    if (firstT >= cut - 0.002) return;       // 0.002: 반올림 오차로 딱 맞춘 첫 노트가 빠지지 않게 (관전 화면도 같은 기준)
    this.cutT = cut;
    this.notes = this.notes.filter((n) => n.t >= cut - 0.002);
    if (this.notes.length) this.lastEnd = this.notes.reduce((m, n) => Math.max(m, n.t + n.d), 0);
    this.lanes = Array.from({ length: this.nl }, () => []);
    this.notes.forEach((n, i) => this.lanes[n.l].push(i));
    this.laneHead.fill(0);
    this.drawFrom = 0;
    this.totalUnits = this.notes.length + this.notes.filter((n) => n.d > 0).length;
    this.feverMax = feverMaxSum(this.notes);
  }

  /* 이벤트: 노트 몇 개(약 3.5%)를 특별 노트(할로윈 호박·크리스마스 선물)로 — 치면 재화 +1 (점수와 상관없음). 같은 곡이면 늘 같은 노트 */
  markPumpkins() {
    this.pumpkins = 0;
    this.candyPops = [];
    const ev = typeof myGrow !== 'undefined' && myGrow && myGrow.event;
    if (!ev || this.noLeadCut || this.customNotes || (this.practice && !this.hl)) return;
    this.spTheme = ev.theme || 'hw';
    this.spCur = ev.cur || '🍬';
    let k = 0;
    for (const n of this.notes) {
      if (n.d > 0) continue;
      const hsh = (Math.imul(Math.round(n.t * 1000) + n.l * 7919, 2654435761) >>> 0) % 1000;
      if (hsh < 35) { n.pk = 1; k++; }
    }
    this.pkTotal = k;
  }

  /* 영상이 세 번째 '딱'보다 조금 먼저 켜졌을 때: 아직 안 울린 마지막 '딱'을 지금 울림 */
  finishClicks() {
    if (this.clicks && this.clickN < this.clicks.length) {
      this.clickN = this.clicks.length;
      this.clickAt = performance.now();
      sfx.stick(true);
    }
  }

  resume() {
    hideOverlay();
    if (this.prevPhase === 'countdown') { this.phase = 'countdown'; this.clock.start(); return; }
    if (this.prevPhase === 'preroll' || this.prevPhase === 'waitVideo') { this.begin(1.5); return; }
    if (this.prevPhase === 'resuming') this.prevPhase = 'playing';   // 시작 직전에 멈췄으면 카운트인부터 다시
    this.phase = 'resuming';
    this.waitSince = performance.now();
    this.retryAt = 0;
    this.clock.set(this.clock.now());   // 멈춘 자리에서 이어감
    yt.play();
  }

  stopSpec() { if (this.spec) { this.spec.destroy(); this.spec = null; } }

  finish(incomplete = false) {
    if (this.phase === 'ended') return;
    this.stopSpec();
    // 남은 노트는 미스 처리
    for (const n of this.notes) {
      if (!n.head) { n.head = 'miss'; this.counts.miss++; this.judged++; }
      if (n.d > 0 && !n.tail) {
        n.tail = n.head === 'miss' || incomplete ? 'miss' : 'perfect';
        this.counts[n.tail]++; this.judged++; this.sum += WEIGHT[n.tail];
      }
    }
    this.phase = 'ended';
    cancelAnimationFrame(this.raf);
    yt.pause();
    this.unsub();
    this.unbindTouch();
    const acc = this.totalUnits ? (this.sum / this.totalUnits) * 100 : 0;
    if (this.practice) yt.rate(1);
    const result = {
      score: this.score(), acc: +acc.toFixed(2), maxCombo: this.maxCombo, counts: { ...this.counts },
      rank: rankOf(acc), fc: this.counts.miss === 0 && this.totalUnits > 0, incomplete,
    };
    if (!incomplete && typeof skillAna === 'function') { try { result.ana = skillAna(this); } catch (e) { console.warn('실력 분석 오류', e); } }   // 실력 분석 요약
    if (!incomplete) {               // 고스트용 점수 흐름 (끝까지 채움)
      const g = this.curve.slice(0, 21);
      while (g.length < 21) g.push(result.score);
      g[20] = result.score;
      result.g = g;
    }
    if (this.multi) net.send(this.gotStart ? { type: 'finish', result } : { type: 'loaded', error: true });
    showResult(this, result);
  }

  abort(msg) {
    if (this.phase === 'aborted' || this.phase === 'ended') return;   // 두 번 불려도 한 번만
    this.phase = 'aborted';
    this.abortMsg = msg || '오류';
    this.stopSpec();
    if (this.practice) yt.rate(1);
    cancelAnimationFrame(this.raf);
    this.unsub();
    this.unbindTouch();
    try { yt.pause(); } catch { /* 무시 */ }
    hideOverlay();
    if (this.multi) net.send({ type: this.gotStart ? 'finish' : 'loaded', error: true, result: { score: 0, acc: 0, incomplete: true } });
    toast(msg || '게임을 진행할 수 없어요.', 4000);
    this.onExit && this.onExit();
  }

  destroy() {
    this.phase = 'aborted';
    this.stopSpec();
    cancelAnimationFrame(this.raf);
    this.unsub();
    this.unbindTouch();
    yt.pause();
    if (this.practice) yt.rate(1);
  }
}

/* ---------------- 오버레이 */
function overlay(title, text, buttons) {
  const note = $('#ovNote');
  if (note) note.remove();
  $('#ovTitle').textContent = title;
  $('#ovText').textContent = text;
  const box = $('#ovButtons');
  box.innerHTML = '';
  buttons.forEach(([label, fn, cls]) => {
    const b = document.createElement('button');
    b.textContent = label;
    if (cls) b.className = cls;
    b.onclick = fn;
    box.appendChild(b);
  });
  $('#gameOverlay').classList.remove('hidden');
}
function hideOverlay() { $('#gameOverlay').classList.add('hidden'); }

/* ============================================================ 상점 꾸미기: 🪐 별밤 · 💿 레코드 · 💧 유리 세트
   노트·판정선·기어·타격·풀콤보 — 모두 한 번 그려 둔 그림(sprite)을 다시 써서 가볍게 */
let BEAT_PH = 0, BEAT_AT = 0;           // 지금 박자 위치 (0 = 박자 순간 → 1) · 꾸미기 미리보기처럼 게임이 없으면 시간으로 흉내
function beatPhNow(now) { return now - BEAT_AT < 300 ? BEAT_PH : ((now / 500) % 1); }

/* 노트 그림 (paintRoundNote가 부름) */
function paintShopRound(c, st, col, C, r, cx, cy, dead, glow, disc) {
  const TAU = Math.PI * 2;
  if (st === 'saturn') {                 // 토성 링: 작은 행성 + 기울어진 고리 (고리 뒤쪽은 행성 뒤로)
    const tilt = -0.36;
    const ring = (front) => {
      const a0 = front ? 0 : Math.PI, a1 = front ? Math.PI : TAU;
      c.save(); c.translate(cx, cy); c.rotate(tilt);
      c.lineWidth = Math.max(2.2, r * 0.17); c.strokeStyle = dead ? 'rgba(150,158,180,0.55)' : mixHex(col, '#ffffff', 0.5);
      c.beginPath(); c.ellipse(0, 0, r * 1.22, r * 0.34, 0, a0, a1); c.stroke();
      c.lineWidth = Math.max(1, r * 0.05); c.strokeStyle = dead ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.85)';
      c.beginPath(); c.ellipse(0, 0, r * 1.02, r * 0.27, 0, a0, a1); c.stroke();
      c.restore();
    };
    ring(false);
    const pr = r * 0.66;
    glow(0.6, 0.55);
    const g = c.createRadialGradient(cx - pr * 0.35, cy - pr * 0.4, pr * 0.08, cx, cy, pr);
    g.addColorStop(0, dead ? '#9aa0b4' : mixHex(C, '#ffffff', 0.7)); g.addColorStop(0.55, C); g.addColorStop(1, mixHex(C, '#000000', 0.55));
    c.fillStyle = g; disc(pr); c.fill();
    c.shadowBlur = 0;
    c.save(); disc(pr); c.clip(); c.translate(cx, cy); c.rotate(tilt);       // 행성 줄무늬
    for (const [yy, hh, a] of [[-0.42, 0.13, 0.2], [0.02, 0.16, 0.14], [0.4, 0.1, 0.12]]) {
      c.fillStyle = `rgba(255,255,255,${dead ? a * 0.4 : a})`; c.fillRect(-pr, yy * pr, pr * 2, hh * pr);
    }
    c.restore();
    ring(true);
  } else if (st === 'vinyl') {           // LP판: 검은 판 + 홈 + 줄 색 라벨 (도는 건 drawRoundNote에서)
    glow(0.5, 0.45);
    const g = c.createRadialGradient(cx, cy, r * 0.3, cx, cy, r);
    g.addColorStop(0, '#20242f'); g.addColorStop(1, '#06070c');
    c.fillStyle = g; disc(r); c.fill();
    c.shadowBlur = 0;
    for (let k = 0.47, i = 0; k < 0.96; k += 0.065, i++) {      // 홈
      c.lineWidth = 0.7; c.strokeStyle = `rgba(255,255,255,${(0.05 + (i % 3) * 0.035).toFixed(3)})`; disc(r * k); c.stroke();
    }
    const lg = c.createRadialGradient(cx - r * 0.1, cy - r * 0.12, 0, cx, cy, r * 0.4);
    lg.addColorStop(0, mixHex(C, '#ffffff', dead ? 0.1 : 0.5)); lg.addColorStop(1, C);
    c.fillStyle = lg; disc(r * 0.4); c.fill();
    c.strokeStyle = dead ? 'rgba(255,255,255,0.25)' : 'rgba(255,255,255,0.8)'; c.lineWidth = Math.max(1, r * 0.07); c.lineCap = 'round';
    c.beginPath(); c.arc(cx, cy, r * 0.27, -1.1, 0.5); c.stroke();            // 라벨 무늬 (돌아가는 게 보이게)
    c.lineCap = 'butt';
    c.fillStyle = 'rgba(0,0,0,0.3)'; c.fillRect(cx - r * 0.2, cy + r * 0.13, r * 0.4, Math.max(1, r * 0.06));
    c.fillStyle = '#05060a'; disc(Math.max(1.2, r * 0.07)); c.fill();          // 가운데 구멍
    c.strokeStyle = 'rgba(255,255,255,0.28)'; c.lineWidth = 1; disc(r - 0.5); c.stroke();
  } else if (st === 'crystal') {         // 크리스털 링: 유리로 된 속 빈 링 — 테두리가 빛나고 프리즘 무지개가 비침
    const rr = r * 0.76, lw = Math.max(4, r * 0.4);
    glow(0.6, 0.6);
    c.lineWidth = lw; c.strokeStyle = rgba(C, dead ? 0.18 : 0.34); disc(rr); c.stroke();
    c.shadowBlur = 0;
    c.lineWidth = 1.5; c.strokeStyle = dead ? 'rgba(255,255,255,0.25)' : mixHex(col, '#ffffff', 0.62); disc(rr + lw / 2 - 0.8); c.stroke();
    c.lineWidth = 1.2; c.strokeStyle = dead ? 'rgba(255,255,255,0.18)' : 'rgba(255,255,255,0.75)'; disc(rr - lw / 2 + 0.7); c.stroke();
    c.strokeStyle = `rgba(255,255,255,${dead ? 0.08 : 0.2})`; c.lineWidth = 1;   // 깎은 면
    c.beginPath();
    for (let i = 0; i < 12; i++) { const a = i / 12 * TAU + 0.13; c.moveTo(cx + Math.cos(a) * (rr - lw / 2), cy + Math.sin(a) * (rr - lw / 2)); c.lineTo(cx + Math.cos(a) * (rr + lw / 2), cy + Math.sin(a) * (rr + lw / 2)); }
    c.stroke();
    c.lineCap = 'round';
    c.lineWidth = lw * 0.32; c.strokeStyle = `rgba(255,255,255,${dead ? 0.2 : 0.9})`;
    c.beginPath(); c.arc(cx, cy, rr, Math.PI * 1.08, Math.PI * 1.42); c.stroke();     // 위쪽 반사
    if (!dead) {
      ['#ff7ab6', '#ffd36b', '#7dffc8', '#7ab8ff'].forEach((k, i) => {                   // 아래쪽 프리즘
        c.strokeStyle = rgba(k, 0.6); c.lineWidth = Math.max(1, lw * 0.16);
        c.beginPath(); c.arc(cx, cy, rr - lw * 0.3 + i * lw * 0.2, Math.PI * 0.1, Math.PI * 0.42); c.stroke();
      });
      c.fillStyle = '#ffffff'; c.beginPath(); starPath(c, cx + rr * 0.66, cy - rr * 0.66, r * 0.28, r * 0.06, 4); c.fill();
    }
    c.lineCap = 'butt';
  }
}
/* LP판 위 반사광 (판이 돌아도 빛은 제자리) */
function vinylGloss(r, dead, gold = false) {
  const m = Math.ceil(r * 0.8) + 4;
  return spriteOf(`vgl|${r}|${dead}|${gold}`, r * 2 + m * 2, r * 2 + m * 2, (c, w, h) => {
    const cx = w / 2, cy = h / 2;
    c.save(); c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.clip();
    for (const a of [-2.3, 0.84]) {
      c.save(); c.translate(cx, cy); c.rotate(a);
      const g = c.createLinearGradient(0, -r * 0.3, 0, r * 0.3);
      const v = dead ? 0.05 : gold ? 0.32 : 0.17;
      g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, `rgba(255,255,255,${v})`); g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g; c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, r, -0.36, 0.36); c.closePath(); c.fill();
      c.restore();
    }
    c.restore();
  });
}

/* 판정선: 은하수 · 이퀄라이저 · 유리 */
const LINE_DECO = { milkyway: 1, eq: 1, glass: 1 };
const EQ_COLS = {};
function paintMilkyway(c, w, h) {
  const TAU = Math.PI * 2;
  for (let x = 0; x < w; x += 2) {                     // 일렁이는 빛 띠 (끝과 끝이 이어지게 주기 함수로)
    const k = 0.55 + 0.25 * Math.sin(x / w * TAU * 2) + 0.2 * Math.sin(x / w * TAU * 5 + 1);
    const off = Math.sin(x / w * TAU * 3) * h * 0.08;
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(120,110,255,0)');
    g.addColorStop(0.5 + off / h - 0.12, `rgba(130,120,255,${(0.22 * k).toFixed(3)})`);
    g.addColorStop(0.5 + off / h, `rgba(225,215,255,${(0.42 * k).toFixed(3)})`);
    g.addColorStop(0.5 + off / h + 0.12, `rgba(110,190,255,${(0.2 * k).toFixed(3)})`);
    g.addColorStop(1, 'rgba(110,190,255,0)');
    c.fillStyle = g; c.fillRect(x, 0, 2, h);
  }
  for (let i = 0; i < Math.round(w / 4); i++) {        // 작은 별
    const x = fcRand(i, 61) * w, y = h / 2 + (fcRand(i, 62) - 0.5) * h * 0.8 * fcRand(i, 63);
    c.fillStyle = `rgba(255,255,255,${(0.35 + 0.6 * fcRand(i, 64)).toFixed(3)})`;
    const s = 0.6 + fcRand(i, 65) * 1.1; c.fillRect(x, y, s, s);
  }
}
function paintGlassBar(c, w, h) {
  const g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, 'rgba(255,255,255,0.62)'); g.addColorStop(0.45, 'rgba(205,240,255,0.22)'); g.addColorStop(1, 'rgba(235,252,255,0.4)');
  c.fillStyle = g; roundRect(c, 0, 0, w, h, Math.min(6, h / 2)); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.95)'; c.fillRect(3, 1, w - 6, 1);
  c.fillStyle = 'rgba(140,225,255,0.7)'; c.fillRect(3, h - 1.5, w - 6, 1);
  c.strokeStyle = 'rgba(255,255,255,0.45)'; c.lineWidth = 1; roundRect(c, 0.5, 0.5, w - 1, h - 1, Math.min(6, h / 2)); c.stroke();
}
function drawLineDeco(ctx, L, judgeY, now, style, phase, pressed = null) {
  const { x0, fieldW, nl, laneW } = L;
  const line = settings.skin.line, ring = style === 'ring';
  const W = Math.max(40, Math.round(fieldW));
  if (line === 'milkyway') {
    if (phase === 'pre') {
      const bh = ring ? Math.round(receptorR(L) * 2 + 20) : 34;
      const sp = spriteOf(`mw|${W}|${bh}`, W, bh, paintMilkyway);
      const off = (now / 70) % W, k = sp.c.width / W;     // 천천히 흐름 (잘라 그리기: 자르기 영역 없이 두 조각)
      const y = judgeY - bh / 2, a = W - off;
      if (a > 0.5) ctx.drawImage(sp.c, off * k, 0, a * k, sp.c.height, x0, y, a, bh);
      if (off > 0.5) ctx.drawImage(sp.c, 0, 0, off * k, sp.c.height, x0 + a, y, off, bh);
    } else {
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 8; i++) {                    // 반짝이는 별 몇 개
        const tw = Math.sin(now / 280 + i * 2.1);
        if (tw < 0.2) continue;
        const x = x0 + fieldW * fcRand(i, 31), y = judgeY + (fcRand(i, 32) - 0.5) * (ring ? receptorR(L) * 2.2 : 22);
        ctx.globalAlpha = tw; ctx.fillStyle = i % 2 ? '#ffffff' : '#ddd0ff';
        ctx.beginPath(); starPath(ctx, x, y, 2.5 + 2.5 * tw, 0.8, 4); ctx.fill();
      }
      ctx.restore();
    }
  } else if (line === 'glass') {
    if (phase !== (ring ? 'pre' : 'post')) return;           // 원형 받침이면 받침 아래로
    const bh = ring ? 6 : 12;
    const sp = spriteOf(`gl|${W}|${bh}`, W, bh, paintGlassBar);
    ctx.drawImage(sp.c, x0, judgeY - bh / 2, W, bh);
    const gs = spriteOf(`glg|${bh}`, 70, bh + 10, (c, w, h) => {      // 비스듬히 지나가는 반사광
      const g = c.createLinearGradient(0, 0, w, 0);
      g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, 'rgba(255,255,255,0.75)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g; c.beginPath(); c.moveTo(w * 0.35, 0); c.lineTo(w * 0.75, 0); c.lineTo(w * 0.65, h); c.lineTo(w * 0.25, h); c.closePath(); c.fill();
    });
    const gx = ((now / 3.4) % (W + 260)) - 120;
    ctx.save(); ctx.beginPath(); ctx.rect(x0, judgeY - bh / 2 - 5, W, bh + 10); ctx.clip(); ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(gs.c, x0 + gx - 35, judgeY - bh / 2 - 5, 70, bh + 10);
    ctx.restore();
  } else if (line === 'eq') {
    if (phase !== 'post') return;
    const pulse = Math.exp(-beatPhNow(now) * 5);
    const bw = 4, gap = 3, n = Math.max(6, Math.floor(fieldW / (bw + gap)));
    const cols = EQ_COLS[n] || (EQ_COLS[n] = Array.from({ length: n }, (_, i) => hslHex(165 + (i / (n - 1)) * 155, 92, 66)));
    const base = ring ? judgeY - receptorR(L) - 5 : judgeY - 4, maxH = ring ? 14 : 22;
    const sx = x0 + (fieldW - (n * (bw + gap) - gap)) / 2;
    ctx.save(); ctx.globalAlpha = 0.85;
    for (let i = 0; i < n; i++) {
      const x = sx + i * (bw + gap);
      const lane = clamp(Math.floor((x - x0) / laneW), 0, nl - 1);
      const wv = 0.22 + 0.2 * Math.sin(i * 0.62 + now / 210) * Math.sin(i * 0.27 - now / 330);
      const v = clamp(wv + pulse * (0.45 + 0.3 * Math.sin(i * 1.7)) + (pressed && pressed[lane] ? 0.4 : 0), 0.08, 1);
      const hh = Math.max(2, maxH * v);
      ctx.fillStyle = cols[i]; ctx.fillRect(x, base - hh, bw, hh);
      ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.fillRect(x, base - hh - 3, bw, 1.5);       // 맨 위 점
    }
    ctx.restore();
  }
}

/* 기어 테두리: 밤하늘 · 턴테이블 · 프로스트 유리 */
function drawNightRail(ctx, rx, h, now, right) {
  const tile = spriteOf('nightrail', 8, 240, (c) => {
    for (let i = 0; i < 26; i++) {
      c.fillStyle = `rgba(${fcRand(i, 71) < 0.3 ? '210,200,255' : '255,255,255'},${(0.3 + 0.7 * fcRand(i, 72)).toFixed(3)})`;
      const s = fcRand(i, 73) < 0.2 ? 1.6 : 1; c.fillRect(1 + fcRand(i, 74) * 5.5, fcRand(i, 75) * 240, s, s);
    }
  });
  const off = ((now / 90) + (right ? 120 : 0)) % 240;
  for (let y = -off; y < h; y += 240) ctx.drawImage(tile.c, rx, y, 8, 240);
  for (let i = 0; i < 3; i++) {                          // 반짝이는 큰 별
    const yy = (fcRand(i + (right ? 7 : 0), 41) * h + now / 60) % h;
    const tw = 0.5 + 0.5 * Math.sin(now / 300 + i * 2 + (right ? 1 : 0));
    ctx.globalAlpha = tw; ctx.fillStyle = '#ffffff';
    ctx.beginPath(); starPath(ctx, rx + 4, yy, 4.5, 1, 4); ctx.fill();
  }
  ctx.globalAlpha = 1;
}
function drawTurntableRail(ctx, rx, h, now, right) {
  const hl = spriteOf('ttline', 8, 64, (c) => {          // 헤어라인 금속결
    for (let y = 0; y < 64; y += 2) { c.fillStyle = `rgba(255,255,255,${(0.04 + fcRand(y, 51) * 0.1).toFixed(3)})`; c.fillRect(0, y, 8, 1); }
  });
  for (let y = 0; y < h; y += 64) ctx.drawImage(hl.c, rx, y, 8, 64);
  ctx.fillStyle = '#5a3418'; ctx.fillRect(right ? rx + 6.5 : rx, 0, 1.5, h);       // 바깥쪽 호두나무 테
  const off = (now / 26) % 12;                            // 플래터 스트로브 점이 흘러감
  ctx.fillStyle = 'rgba(255,96,72,0.9)';
  for (let y = -12 + off; y < h; y += 12) ctx.fillRect(rx + 3, y, 2, 2);
}
function drawFrostRails(ctx, x0, fieldW, h, now) {
  const tile = spriteOf('frostrail', 10, 160, (c, w, hh) => {
    const g = c.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, 'rgba(225,248,255,0.1)'); g.addColorStop(0.5, 'rgba(235,252,255,0.26)'); g.addColorStop(1, 'rgba(225,248,255,0.1)');
    c.fillStyle = g; c.fillRect(0, 0, w, hh);
    for (let i = 0; i < 40; i++) {                        // 서리 알갱이
      c.fillStyle = `rgba(255,255,255,${(0.15 + 0.35 * fcRand(i, 81)).toFixed(3)})`;
      c.fillRect(fcRand(i, 82) * w, fcRand(i, 83) * hh, 1, 1);
    }
    c.fillStyle = 'rgba(255,255,255,0.7)'; c.fillRect(0, 0, 1, hh); c.fillRect(w - 1, 0, 1, hh);
  });
  const glint = spriteOf('frostglint', 10, 180, (c, w, hh) => {
    const g = c.createLinearGradient(0, 0, 0, hh);
    g.addColorStop(0, 'rgba(200,245,255,0)'); g.addColorStop(0.5, 'rgba(230,252,255,0.55)'); g.addColorStop(1, 'rgba(200,245,255,0)');
    c.fillStyle = g; c.fillRect(0, 0, w, hh);
  });
  for (const rx of [x0 - 11, x0 + fieldW + 1]) {
    for (let y = 0; y < h; y += 160) ctx.drawImage(tile.c, rx, y, 10, 160);
    const gy = ((now / 7 + (rx > x0 ? 260 : 0)) % (h + 360)) - 180;
    ctx.drawImage(glint.c, rx, gy, 10, 180);
  }
}

/* 타격: 별똥별 · 음표 팡 · 물결 파문 */
function fxShopParts(fx, lane, e, now) {
  const R = Math.random;
  if (e === 'meteor') {
    for (let i = 0; i < 3; i++) {
      const a = -Math.PI / 2 + (i - 1) * 0.5 + (R() - 0.5) * 0.35, sp = 300 + R() * 160;     // 위쪽으로 부채꼴
      fx.parts.push({ lane, at: now, kind: 'meteor', vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, gr: 120, life: 520 + R() * 180, s: 0.9 + R() * 0.5, dx: (R() - 0.5) * 0.3 });
    }
    for (let i = 0; i < 2; i++) fx.parts.push({ lane, at: now, kind: 'stardust', vx: (R() - 0.5) * 160, vy: -60 - R() * 160, gr: 120, s: 2 + R() * 2, ph: R() * 6, life: 600, c: R() < 0.5 ? '#ffffff' : '#d4c4ff' });
  } else if (e === 'notes') {
    const G = ['♪', '♫', '♬', '♩'];
    for (let i = 0; i < 3; i++) {
      fx.parts.push({ lane, at: now, kind: 'mnote', g: G[(i + Math.floor(R() * 4)) % 4], vx: (i - 1) * (40 + R() * 40), vy: -150 - R() * 90, gr: 90,
        sw: 2 + R() * 2, s: 20 + Math.round(R() * 6), r: (R() - 0.5) * 0.6, life: 800 + R() * 250, dx: (R() - 0.5) * 0.3 });
    }
  } else if (e === 'ripple') {
    fx.parts.push({ lane, at: now, kind: 'ripple', vx: 0, vy: 0, life: 760 });
    for (let i = 0; i < 4; i++) fx.parts.push({ lane, at: now, kind: 'drop', vx: (R() - 0.5) * 120, vy: -170 - R() * 110, gr: 620, s: 1.8 + R() * 1.6, life: 560, dx: (R() - 0.5) * 0.2 });
  }
}
function meteorSprite(col) {
  return spriteOf(`met2|${col}`, 56, 16, (c, w, h) => {     // 머리가 오른쪽 끝 · 꼬리는 왼쪽으로 가늘게 (빛 번짐이 잘리지 않게 여유)
    const g = c.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, rgba(col, 0)); g.addColorStop(0.6, rgba(col, 0.55)); g.addColorStop(1, '#ffffff');
    c.fillStyle = g;
    c.beginPath(); c.moveTo(0, h / 2); c.lineTo(w - 8, h / 2 - 2.6); c.arc(w - 8, h / 2, 2.6, -Math.PI / 2, Math.PI / 2); c.lineTo(0, h / 2); c.fill();
    c.shadowColor = col; c.shadowBlur = 4; c.fillStyle = '#ffffff';
    c.beginPath(); c.arc(w - 8, h / 2, 2, 0, Math.PI * 2); c.fill();
  });
}
function noteGlyphSprite(g, col, s) {
  return spriteOf(`mn|${g}|${col}|${s}`, s * 1.7, s * 1.9, (c, w, h) => {
    c.font = `800 ${s}px "Noto Sans KR", "Segoe UI Symbol", sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.lineJoin = 'round'; c.lineWidth = 4; c.strokeStyle = 'rgba(8,10,22,0.8)'; c.strokeText(g, w / 2, h / 2);
    c.shadowColor = col; c.shadowBlur = 10; c.fillStyle = mixHex(col, '#ffffff', 0.6); c.fillText(g, w / 2, h / 2);
    c.shadowBlur = 0; c.lineWidth = 1.2; c.strokeStyle = rgba(col, 0.9); c.strokeText(g, w / 2, h / 2);
  });
}
function drawShopPart(ctx, p, x, y, t, k, cx, judgeY, laneW, colors) {
  const col = colors[p.lane] || '#ffffff';
  if (p.kind === 'meteor') {
    const sp = meteorSprite(col);
    ctx.save(); ctx.translate(x, y); ctx.rotate(Math.atan2(p.vy + (p.gr || 0) * t * 2, p.vx)); ctx.scale(p.s, p.s);
    ctx.drawImage(sp.c, -sp.w + 8, -sp.h / 2, sp.w, sp.h);
    ctx.restore();
  } else if (p.kind === 'mnote') {
    const pop = k < 0.12 ? 0.6 + (k / 0.12) * 0.5 : 1.1 - (k - 0.12) * 0.2;
    ctx.save(); ctx.translate(x, y); ctx.rotate(p.r + Math.sin(t * 5) * 0.2); drawSprite(ctx, noteGlyphSprite(p.g, col, p.s), 0, 0, pop); ctx.restore();
  } else if (p.kind === 'ripple') {
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 3; i++) {
      const kk = k - i * 0.16;
      if (kk <= 0 || kk >= 1) continue;
      const rx = laneW * (0.22 + 0.62 * kk);
      ctx.globalAlpha = (1 - kk) * 0.9;
      ctx.strokeStyle = i ? mixHex(col, '#ffffff', 0.55) : '#ffffff';
      ctx.beginPath(); ctx.ellipse(cx, judgeY, rx, rx * 0.34, 0, 0, Math.PI * 2); ctx.stroke();
    }
  } else if (p.kind === 'drop') {
    ctx.fillStyle = mixHex(col, '#ffffff', 0.55);
    ctx.beginPath(); ctx.ellipse(x, y, p.s * 0.8, p.s * 1.15, 0, 0, Math.PI * 2); ctx.fill();
  }
}

/* 풀콤보: 유성우 · 골드 레코드 */
function drawMeteorFc(ctx, x0, fieldW, h, e, ms, now) {
  const fade = Math.min(1, e / 0.12) * (e > 0.82 ? (1 - e) / 0.18 : 1);
  ctx.fillStyle = `rgba(12,8,44,${(0.4 * fade).toFixed(3)})`; ctx.fillRect(x0, 0, fieldW, h);
  for (let i = 0; i < 28; i++) {                          // 밤하늘 별
    const tw = 0.5 + 0.5 * Math.sin(now / 170 + i * 1.9);
    ctx.globalAlpha = fade * tw; ctx.fillStyle = i % 3 ? '#ffffff' : '#cdbcff';
    ctx.fillRect(x0 + fieldW * fcRand(i, 91), h * 0.7 * fcRand(i, 92), 1.5, 1.5);
  }
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 26; i++) {                          // 비스듬히 쏟아지는 유성
    const t0 = fcRand(i, 21) * 0.62, k = (e - t0) / 0.3;
    if (k <= 0 || k >= 1) continue;
    const ang = 2.2 + (fcRand(i, 25) - 0.5) * 0.14;
    const sx = x0 + fieldW * (0.2 + fcRand(i, 22)), sy = -30 + h * 0.4 * fcRand(i, 23), len = h * (0.5 + 0.35 * fcRand(i, 24));
    const x = sx + Math.cos(ang) * len * k, y = sy + Math.sin(ang) * len * k;
    ctx.globalAlpha = (k < 0.12 ? k / 0.12 : 1) * (k > 0.7 ? (1 - k) / 0.3 : 1) * fade;
    const sp = meteorSprite(['#9fe3ff', '#c9b6ff', '#ffffff'][i % 3]);
    const sc = 1.3 + fcRand(i, 26) * 1.4;
    ctx.save(); ctx.translate(x, y); ctx.rotate(ang); ctx.scale(sc * 1.8, sc);
    ctx.drawImage(sp.c, -sp.w + 8, -sp.h / 2, sp.w, sp.h);
    ctx.restore();
  }
  ctx.restore();
  ctx.globalAlpha = 1;
}
function paintGoldDisc(c, R) {
  const cx = R + 4, cy = R + 4, TAU = Math.PI * 2;
  let g;
  if (c.createConicGradient) {
    g = c.createConicGradient(-0.6, cx, cy);
    ['#8a5a06', '#ffe9a0', '#c8901a', '#fff6cf', '#9a6a0a', '#ffd86b', '#8a5a06'].forEach((k, i) => g.addColorStop(i / 6, k));
  } else { g = c.createLinearGradient(0, 0, R * 2, R * 2); g.addColorStop(0, '#8a5a06'); g.addColorStop(0.5, '#ffe9a0'); g.addColorStop(1, '#8a5a06'); }
  c.fillStyle = g; c.beginPath(); c.arc(cx, cy, R, 0, TAU); c.fill();
  for (let k = 0.42, i = 0; k < 0.97; k += 0.045, i++) {
    c.strokeStyle = i % 2 ? 'rgba(90,55,0,0.22)' : 'rgba(255,250,220,0.18)'; c.lineWidth = 0.9;
    c.beginPath(); c.arc(cx, cy, R * k, 0, TAU); c.stroke();
  }
  const lg = c.createRadialGradient(cx - R * 0.08, cy - R * 0.1, 0, cx, cy, R * 0.36);
  lg.addColorStop(0, '#2a2f55'); lg.addColorStop(1, '#0c0f24');
  c.fillStyle = lg; c.beginPath(); c.arc(cx, cy, R * 0.36, 0, TAU); c.fill();
  c.fillStyle = '#ffd86b'; c.font = `900 ${Math.round(R * 0.11)}px ${UI_FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText('LINKBEAT', cx, cy - R * 0.17);
  c.beginPath(); starPath(c, cx, cy + R * 0.16, R * 0.08, R * 0.035, 5); c.fill();
  c.fillStyle = '#05060a'; c.beginPath(); c.arc(cx, cy, Math.max(2, R * 0.035), 0, TAU); c.fill();
  c.strokeStyle = 'rgba(255,240,190,0.7)'; c.lineWidth = 1.5; c.beginPath(); c.arc(cx, cy, R - 0.75, 0, TAU); c.stroke();
}
function drawGoldRecFc(ctx, cx, h, fieldW, e, ms, now) {
  const cy = h * 0.3, R = Math.round(Math.min(fieldW * 0.3, h * 0.17));
  const ease = 1 - Math.pow(1 - clamp(ms / 560, 0, 1), 3);
  const fade = e > 0.84 ? (1 - e) / 0.16 : 1;
  const rays = spriteOf(`grays|${R}`, R * 5, R * 5, (c, w, hh) => {      // 뒤에서 도는 금빛 줄기
    c.translate(w / 2, hh / 2);
    const g = c.createRadialGradient(0, 0, R * 0.6, 0, 0, w / 2);
    g.addColorStop(0, 'rgba(255,214,107,0.55)'); g.addColorStop(1, 'rgba(255,214,107,0)');
    c.fillStyle = g;
    for (let i = 0; i < 16; i++) { c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, w / 2, i / 16 * Math.PI * 2, (i + 0.42) / 16 * Math.PI * 2); c.closePath(); c.fill(); }
  });
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.8 * ease * fade;
  ctx.translate(cx, cy); ctx.rotate(now / 1600); drawSprite(ctx, rays, 0, 0, 0.6 + 0.4 * ease);
  ctx.restore();
  const disc = spriteOf(`gdisc|${R}`, R * 2 + 8, R * 2 + 8, (c) => paintGoldDisc(c, R));
  ctx.save(); ctx.globalAlpha = fade; ctx.translate(cx, cy);
  ctx.rotate((ms / 1000) * 3.2 + (1 - ease) * 5); ctx.scale(ease, ease); drawSprite(ctx, disc, 0, 0);
  ctx.restore();
  ctx.save(); ctx.globalAlpha = fade; ctx.translate(cx, cy); ctx.scale(ease, ease); drawSprite(ctx, vinylGloss(R, false, true), 0, 0); ctx.restore();
  for (let i = 0; i < 14; i++) {                           // 둘레 반짝이
    const a = i / 14 * Math.PI * 2 + now / 1100, rr = R * (1.25 + 0.15 * Math.sin(now / 240 + i));
    ctx.globalAlpha = fade * ease * (0.5 + 0.5 * Math.sin(now / 110 + i * 1.3));
    ctx.fillStyle = i % 2 ? '#fff6c8' : '#ffd36b';
    ctx.beginPath(); starPath(ctx, cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, 4, 1.2, 4); ctx.fill();
  }
  ctx.globalAlpha = 1;
}
