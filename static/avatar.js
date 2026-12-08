/* 링크비트 도트 캐릭터: 부품을 조합해 24×30 픽셀 스프라이트를 만들고 자동으로 외곽선을 그림 */
'use strict';

const AV_W = 24, AV_H = 30;
const AV_OPTS = {
  skin: ['#ffe0c4', '#f6c7a0', '#d99a6c', '#8d5a3b'],
  hairColor: ['#2b2233', '#6b4226', '#e8c15a', '#f27da6', '#5bb7ff', '#a98cff', '#eeeeee', '#ff6a3d'],
  hair: [['short', '짧은 머리'], ['long', '긴 머리'], ['twin', '양갈래'], ['spiky', '삐죽 머리'], ['bob', '단발']],
  eyes: [['dot', '동글'], ['happy', '웃음'], ['sparkle', '반짝'], ['sleepy', '졸린']],
  outfit: [['hoodie', '후드티'], ['jacket', '재킷'], ['dress', '원피스']],
  outfitColor: ['#3f8cff', '#ff5fa2', '#2fe0a8', '#ffc83d', '#8a93ad', '#ff3b55', '#b98cff', '#2b2f45'],
  acc: [['none', '없음'], ['phones', '헤드폰'], ['cap', '모자'], ['ribbon', '리본'], ['cat', '고양이 귀'], ['glasses', '안경']],
  gender: [['girl', '여자'], ['boy', '남자']],   // AI 그림에만 씀 (도트는 그대로)
};
const DEFAULT_AVATAR = { skin: 0, hair: 'twin', hairColor: 3, eyes: 'sparkle', outfit: 'hoodie', outfitColor: 0, acc: 'phones', gender: 'girl' };
const AV_OUT = '#1b1430';

function avatarValid(a) {
  const o = Object.assign({}, DEFAULT_AVATAR);
  if (!a || typeof a !== 'object') return o;
  const pick = (k, list, isIdx) => {
    const v = a[k];
    if (isIdx) { if (Number.isInteger(v) && v >= 0 && v < list.length) o[k] = v; }
    else if (list.some((x) => x[0] === v)) o[k] = v;
  };
  pick('skin', AV_OPTS.skin, true); pick('hairColor', AV_OPTS.hairColor, true); pick('outfitColor', AV_OPTS.outfitColor, true);
  pick('hair', AV_OPTS.hair); pick('eyes', AV_OPTS.eyes); pick('outfit', AV_OPTS.outfit); pick('acc', AV_OPTS.acc);
  pick('gender', AV_OPTS.gender);
  if (typeof a.ai === 'string' && /^[0-9a-f]{12}$/.test(a.ai)) {      // AI로 그린 캐릭터 (서버 /avatars/<ai>_p.png · _i.webp)
    o.ai = a.ai;
    o.aiUse = a.aiUse === 'off' ? 'off' : 'on';
  }
  return o;
}
settings.avatar = avatarValid(settings.avatar);

function avLighter(hex, f = 0.4) {
  const n = parseInt(hex.slice(1), 16);
  const c = (v) => Math.round(v + (255 - v) * f).toString(16).padStart(2, '0');
  return '#' + c(n >> 16) + c((n >> 8) & 255) + c(n & 255);
}
function avDarker(hex, f = 0.7) {
  const n = parseInt(hex.slice(1), 16);
  const c = (v) => Math.round(v * f).toString(16).padStart(2, '0');
  return '#' + c(n >> 16) + c((n >> 8) & 255) + c(n & 255);
}

/* state: { pose: idle|left|right|up|sad, eyes: null|closed, mouth: smile|open|sad, sweat } */
function buildAvatar(a, st = {}) {
  const g = Array.from({ length: AV_H }, () => new Array(AV_W).fill(null));
  const px = (x, y, c) => { if (x >= 0 && x < AV_W && y >= 0 && y < AV_H) g[y][x] = c; };
  const rect = (x0, y0, x1, y1, c) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) px(x, y, c); };
  const skin = AV_OPTS.skin[a.skin], hair = AV_OPTS.hairColor[a.hairColor], cloth = AV_OPTS.outfitColor[a.outfitColor];
  const hairD = avDarker(hair, 0.78), clothD = avDarker(cloth, 0.72);
  const pose = st.pose || 'idle';

  // ---- 뒤쪽 머리 (긴 머리, 양갈래)
  if (a.hair === 'long') { rect(3, 8, 5, 22, hairD); rect(18, 8, 20, 22, hairD); }
  if (a.hair === 'twin') {
    for (const sx of [0, 20]) { rect(sx, 9, sx + 3, 16, hair); rect(sx + 1, 8, sx + 2, 17, hair); px(sx + 1, 16, hairD); px(sx + 2, 16, hairD); }
    px(3, 8, '#ff3b55'); px(20, 8, '#ff3b55');
  }

  // ---- 몸
  rect(10, 17, 13, 17, skin);   // 목
  const legY = a.outfit === 'dress' ? 26 : 25;
  rect(9, legY, 10, 27, '#2b2f45'); rect(13, legY, 14, 27, '#2b2f45');
  rect(8, 28, 10, 28, AV_OUT); rect(13, 28, 15, 28, AV_OUT);
  if (a.outfit === 'dress') {
    rect(8, 18, 15, 21, cloth); rect(7, 22, 16, 22, cloth); rect(6, 23, 17, 23, cloth); rect(5, 24, 18, 25, cloth);
    rect(8, 21, 15, 21, clothD); px(11, 19, '#ffffff'); px(12, 19, '#ffffff');
  } else {
    rect(7, 18, 16, 24, cloth);
    if (a.outfit === 'hoodie') {
      rect(9, 22, 14, 22, clothD); px(10, 19, '#ffffff'); px(10, 20, '#ffffff'); px(13, 19, '#ffffff'); px(13, 20, '#ffffff');
      rect(7, 17, 9, 17, clothD); rect(14, 17, 16, 17, clothD);
    } else {
      rect(11, 18, 12, 24, '#f2f4ff'); px(10, 18, '#f2f4ff'); px(13, 18, '#f2f4ff'); rect(7, 24, 16, 24, clothD);
    }
  }
  // 팔 (포즈)
  const armDown = (x, inset) => { rect(x, 18, x + 1, 23, cloth); rect(x, 24, x + 1, 24, skin); if (inset) px(x, 18, clothD); };
  const leftUp = pose === 'left' || pose === 'up', rightUp = pose === 'right' || pose === 'up';
  if (pose === 'sad') { rect(6, 18, 6, 24, cloth); px(6, 25, skin); rect(17, 18, 17, 24, cloth); px(17, 25, skin); }
  else {
    if (!leftUp) armDown(5, false);
    if (!rightUp) armDown(17, false);
  }

  // ---- 머리(얼굴)
  rect(7, 4, 16, 4, skin); rect(6, 5, 17, 5, skin); rect(5, 6, 18, 14, skin); rect(6, 15, 17, 15, skin); rect(7, 16, 16, 16, skin);
  // 눈
  const E = '#1b1430';
  const eyes = st.eyes || a.eyes;
  if (eyes === 'closed') { rect(8, 11, 10, 11, E); rect(13, 11, 15, 11, E); }
  else if (eyes === 'happy') { px(8, 11, E); px(9, 10, E); px(10, 11, E); px(13, 11, E); px(14, 10, E); px(15, 11, E); }
  else if (eyes === 'sleepy') { rect(8, 11, 10, 11, E); rect(13, 11, 15, 11, E); px(8, 10, skin); }
  else if (eyes === 'sparkle') {
    rect(8, 9, 9, 11, E); rect(14, 9, 15, 11, E);
    px(8, 9, '#ffffff'); px(14, 9, '#ffffff'); px(9, 11, '#7fc8ff'); px(15, 11, '#7fc8ff');
  } else { rect(8, 10, 9, 11, E); rect(14, 10, 15, 11, E); px(8, 10, '#ffffff'); px(14, 10, '#ffffff'); }
  // 볼, 입
  px(7, 13, '#ff8fb1'); px(16, 13, '#ff8fb1');
  const M = '#a8324a';
  if (st.mouth === 'open') { rect(11, 13, 12, 14, M); px(11, 14, '#ff8fb1'); }
  else if (st.mouth === 'sad') { px(11, 14, M); px(12, 14, M); px(10, 15, M); px(13, 15, M); }
  else { px(11, 14, M); px(12, 14, M); px(10, 13, M); px(13, 13, M); }
  if (st.sweat) { px(19, 8, '#7fc8ff'); px(19, 9, '#7fc8ff'); px(18, 9, '#bfe6ff'); }

  // ---- 앞머리
  rect(7, 2, 16, 2, hair); rect(5, 3, 18, 3, hair); rect(4, 4, 19, 6, hair);
  if (a.hair === 'bob') { rect(4, 7, 19, 8, hair); rect(3, 8, 5, 15, hair); rect(18, 8, 20, 15, hair); rect(4, 15, 5, 15, hairD); rect(18, 15, 19, 15, hairD); }
  else {
    rect(4, 7, 8, 7, hair); rect(10, 7, 13, 7, hair); rect(15, 7, 19, 7, hair);
    px(5, 8, hair); px(11, 8, hair); px(12, 8, hair); px(18, 8, hair);
    rect(4, 8, 5, 11, hair); rect(18, 8, 19, 11, hair);
  }
  if (a.hair === 'spiky') { px(8, 0, hair); px(12, 0, hair); px(16, 0, hair); rect(7, 1, 9, 1, hair); rect(11, 1, 13, 1, hair); rect(15, 1, 17, 1, hair); px(3, 5, hair); px(20, 5, hair); }
  if (a.hair === 'long') { rect(3, 8, 4, 12, hair); rect(19, 8, 20, 12, hair); }
  const hairL = avLighter(hair);   // 머리 광택
  px(8, 3, hairL); px(9, 3, hairL); px(7, 4, hairL);

  // ---- 액세서리
  if (a.acc === 'phones') {
    rect(8, 1, 15, 1, '#2b2f45'); px(6, 2, '#2b2f45'); px(7, 2, '#2b2f45'); px(16, 2, '#2b2f45'); px(17, 2, '#2b2f45'); px(5, 3, '#2b2f45'); px(18, 3, '#2b2f45');
    rect(2, 8, 4, 12, '#2b2f45'); rect(19, 8, 21, 12, '#2b2f45'); rect(3, 9, 3, 11, cloth); rect(20, 9, 20, 11, cloth);
  } else if (a.acc === 'cap') {
    rect(6, 1, 17, 4, cloth); rect(3, 5, 14, 5, clothD); px(11, 2, '#ffffff'); px(12, 2, '#ffffff');
  } else if (a.acc === 'ribbon') {
    const R = '#ff3b55';
    rect(15, 1, 16, 3, R); px(17, 2, avDarker(R)); rect(18, 1, 19, 3, R); px(15, 1, '#ff8fa0');
  } else if (a.acc === 'cat') {
    for (const [x0, dir] of [[5, 1], [18, -1]]) {
      px(x0, 0, hair); px(x0, 1, hair); px(x0 + dir, 1, hair); px(x0, 2, hair); px(x0 + dir, 2, '#ff8fb1'); px(x0 + 2 * dir, 2, hair);
    }
  } else if (a.acc === 'glasses') {
    for (const x0 of [7, 13]) {
      rect(x0, 9, x0 + 3, 9, E); rect(x0, 12, x0 + 3, 12, E); px(x0, 10, E); px(x0, 11, E); px(x0 + 3, 10, E); px(x0 + 3, 11, E);
    }
    px(11, 10, E); px(12, 10, E);
  }

  // ---- 든 팔 (V자로 바깥쪽 위로, 액세서리보다 앞에)
  const armUpV = (m) => {   // m: 왼팔 0, 오른팔 1 (좌우 대칭)
    const X = (x) => (m ? AV_W - 1 - x : x);
    for (let y = 17; y <= 18; y++) { px(X(5), y, cloth); px(X(6), y, cloth); }
    for (let y = 13; y <= 16; y++) { px(X(3), y, cloth); px(X(4), y, cloth); }
    for (let y = 7; y <= 12; y++) { px(X(1), y, cloth); px(X(2), y, clothD); }
    for (let y = 4; y <= 6; y++) { px(X(1), y, skin); px(X(2), y, skin); }   // 머리 위로 올린 손
  };
  if (leftUp) armUpV(0);
  if (rightUp) armUpV(1);

  // ---- 자동 외곽선
  const out = g.map((r) => r.slice());
  for (let y = 0; y < AV_H; y++) for (let x = 0; x < AV_W; x++) {
    if (g[y][x]) continue;
    if ((g[y - 1] && g[y - 1][x]) || (g[y + 1] && g[y + 1][x]) || g[y][x - 1] || g[y][x + 1]) out[y][x] = AV_OUT;
  }
  return out;
}

const avCache = new Map();
function avatarSprite(a, st = {}) {
  const key = JSON.stringify([a, st.pose, st.eyes, st.mouth, !!st.sweat]);
  let c = avCache.get(key);
  if (c) return c;
  const grid = buildAvatar(a, st);
  c = document.createElement('canvas');
  c.width = AV_W; c.height = AV_H;
  const ctx = c.getContext('2d');
  for (let y = 0; y < AV_H; y++) for (let x = 0; x < AV_W; x++) {
    if (grid[y][x]) { ctx.fillStyle = grid[y][x]; ctx.fillRect(x, y, 1, 1); }
  }
  if (avCache.size > 400) avCache.clear();
  avCache.set(key, c);
  return c;
}
/* AI 도트 그림 (불러오는 중이면 null → 기존 도트로 그림) */
const avAiImgs = new Map();
function aiPixel(a) {
  if (!a || !a.ai || a.aiUse === 'off') return null;
  let e = avAiImgs.get(a.ai);
  if (!e) {
    e = { img: new Image(), ok: false };
    e.img.onload = () => { e.ok = true; paintMinis(); renderTopAvatar(); };
    e.img.src = `/avatars/${a.ai}_p.png`;
    avAiImgs.set(a.ai, e);
  }
  return e.ok ? e.img : null;
}
/* 동작 그림 (기본·치기 왼·치기 오른·점프·슬픔 5칸) — 없으면(예전에 그린 캐릭터) null */
const AV_FRAMES = { idle: 0, left: 1, right: 2, up: 3, sad: 4 };
const avAiSheets = new Map();
function aiSheet(a) {
  if (!a || !a.ai || a.aiUse === 'off') return null;
  let e = avAiSheets.get(a.ai);
  if (!e) {
    e = { img: new Image(), ok: false };
    e.img.onload = () => { e.ok = e.img.width >= e.img.height * 2; };
    e.img.src = `/avatars/${a.ai}_s.png`;
    avAiSheets.set(a.ai, e);
  }
  return e.ok ? e.img : null;
}
const aiIllustUrl = (a) => (a && a.ai && a.aiUse !== 'off' ? `/avatars/${a.ai}_i.webp` : '');
/* SD 스티커 (도트 대신): 흰 테두리 꼬마 그림 한 장 + 얼굴만 바꾼 표정 6칸 — 예전에 그린 캐릭터면 없음(null) */
const STK_EXPR = ['idle', 'smile', 'cheer', 'oops', 'sad', 'blink'];     // avatar_gen.py 의 EXPR 순서와 같게
const avStickers = new Map();
function aiSticker(a) {
  if (!a || !a.ai || a.aiUse === 'off') return null;
  let e = avStickers.get(a.ai);
  if (!e) {
    e = { img: new Image(), ok: false, fail: false };
    e.img.onload = () => { e.ok = e.img.width >= e.img.height * 2; e.fail = !e.ok; paintMinis(); renderTopAvatar(); if (typeof renderMyChar === 'function') renderMyChar(); };
    e.img.onerror = () => { e.fail = true; };
    e.img.src = `/avatars/${a.ai}_x.webp`;
    avStickers.set(a.ai, e);
  }
  return e.ok ? e.img : null;
}
const stickerPending = (a) => { const e = a && a.ai && avStickers.get(a.ai); return !!(e && !e.ok && !e.fail); };
/* 상황 → 표정 (기본·웃음·신남·놀람·슬픔·깜빡임) */
function stickerExpr(st, now) {
  if (st && st.expr) return st.expr;
  const pose = (st && st.pose) || 'idle';
  if (pose === 'sad') return st.sweat ? 'oops' : 'sad';
  if (pose === 'up') return 'cheer';
  if (st && st.eyes === 'happy') return st.mouth === 'open' ? 'cheer' : 'smile';
  if (st && st.eyes === 'closed') return 'blink';
  return now % 3700 < 130 ? 'blink' : 'idle';          // 가끔 눈 깜빡임
}
function drawSticker(ctx, img, st, cx, footY, scale) {
  const n = STK_EXPR.length;
  const fw = img.width / n, fh = img.height;
  const roomH = ctx.canvas.height / (window.devicePixelRatio || 1) - 24;     // 칸보다 커서 머리가 잘리지 않게
  const h = Math.max(24, Math.min(roomH, AV_H * scale * 1.3)), w = fw * h / fh;
  const now = performance.now();
  const ex = stickerExpr(st, now);
  const f = Math.max(0, STK_EXPR.indexOf(ex));
  const pose = (st && st.pose) || 'idle';
  // 움직임: 치기 = 살짝 기울기, 슬픔 = 조금 움츠림 (위아래 까딱·점프는 무대가 footY로 줌)
  const rot = pose === 'left' ? -0.075 : pose === 'right' ? 0.075 : 0;
  const sy = pose === 'sad' ? 0.96 : pose === 'up' ? 1.03 : 1, sx = pose === 'sad' ? 1.02 : 1;
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.translate(cx, footY);
  ctx.rotate(rot);
  ctx.scale(sx, sy);
  ctx.drawImage(img, f * fw, 0, fw, fh, -w / 2, -h, w, h);
  ctx.restore();
}
/* (cx, footY) 기준으로 scale배 크기로 그리기 */
function drawAvatar(ctx, a, st, cx, footY, scale) {
  const stk = aiSticker(a);
  if (stk) { drawSticker(ctx, stk, st, cx, footY, scale); return; }
  if (stickerPending(a)) return;          // 스티커를 받는 중이면 잠깐 비워 둠 (예전 그림이 깜빡 보이지 않게)
  const sheet = aiSheet(a);
  if (sheet) {          // 동작마다 따로 그린 그림
    const fw = Math.round(sheet.width / 5), fh = sheet.height;
    let s2 = Math.max(1, Math.round(AV_H * scale / fh));
    const roomH = ctx.canvas.height / (window.devicePixelRatio || 1) - 22;      // 칸보다 커서 머리가 잘리지 않게
    while (s2 > 1 && fh * s2 > roomH) s2--;
    const f = AV_FRAMES[(st && st.pose) || 'idle'] || 0;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(sheet, f * fw, 0, fw, fh, Math.round(cx - fw * s2 / 2), Math.round(footY - fh * s2), fw * s2, fh * s2);
    return;
  }
  const ai = aiPixel(a);
  if (ai) {
    let s2 = Math.max(1, Math.round(AV_H * scale / ai.height));
    const roomH = ctx.canvas.height / (window.devicePixelRatio || 1) - 22;
    while (s2 > 1 && ai.height * s2 > roomH) s2--;
    const w = ai.width * s2, h = ai.height * s2;
    const dx = st && st.pose === 'left' ? -s2 * 2 : st && st.pose === 'right' ? s2 * 2 : 0;
    ctx.imageSmoothingEnabled = false;
    ctx.save();
    if (st && st.pose === 'sad') ctx.globalAlpha = 0.8;
    ctx.drawImage(ai, Math.round(cx - w / 2 + dx), Math.round(footY - h), w, h);
    ctx.restore();
    return;
  }
  const img = avatarSprite(a, st);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, Math.round(cx - AV_W * scale / 2), Math.round(footY - AV_H * scale), AV_W * scale, AV_H * scale);
}
/* 작은 캔버스(목록용)에 그리기 */
function paintMini(cv, a) {
  const ctx = cv.getContext('2d');
  ctx.clearRect(0, 0, cv.width, cv.height);
  const stk = aiSticker(a);
  if (stk) {     // 스티커: 기본 표정의 머리 부분
    const fw = stk.width / STK_EXPR.length, sh = stk.height * 0.42, sc = Math.min(cv.width / (fw * 0.8), cv.height / sh);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(stk, fw * 0.1, 0, fw * 0.8, sh, (cv.width - fw * 0.8 * sc) / 2, (cv.height - sh * sc) / 2, fw * 0.8 * sc, sh * sc);
    return;
  }
  const ai = aiPixel(a);
  if (ai) {      // 얼굴 위주로 (위쪽 45%)
    const sh = Math.round(ai.height * 0.45), sc = Math.min(cv.width / ai.width, cv.height / sh);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(ai, 0, 0, ai.width, sh, Math.round((cv.width - ai.width * sc) / 2), Math.round((cv.height - sh * sc) / 2), ai.width * sc, sh * sc);
    return;
  }
  const s = Math.max(1, Math.floor(Math.min(cv.width / AV_W, cv.height / 20)));
  ctx.imageSmoothingEnabled = false;
  // 얼굴 위주로 잘라서 (위쪽 20줄)
  ctx.drawImage(avatarSprite(avatarValid(a), {}), 0, 0, AV_W, 20, Math.round((cv.width - AV_W * s) / 2), Math.round((cv.height - 20 * s) / 2), AV_W * s, 20 * s);
}
function miniHtml(a, size = 28) {
  return `<canvas class="mini-av" width="${size}" height="${size}" data-av="${esc(JSON.stringify(avatarValid(a)))}"></canvas>`;
}
function paintMinis(root = document) {
  $$('canvas.mini-av', root).forEach((cv) => { try { paintMini(cv, JSON.parse(cv.dataset.av)); } catch { /* 무시 */ } });
}

/* ---------------- 플레이 중 리액션하는 캐릭터 (오른쪽 정보 칸의 무대) */
class AvatarStage {
  constructor(cv) { this.cv = cv; this.hitAt = -9999; this.missAt = -9999; this.jumpAt = -9999; this.side = 0; }
  onHit(combo) {
    this.hitAt = performance.now();
    this.side ^= 1;
    if (combo > 0 && combo % 50 === 0) this.jumpAt = performance.now();
  }
  onMiss() { this.missAt = performance.now(); }
  draw({ beat = 0, fever = false, a = settings.avatar, label = '', force = null, bounce = false, cxr = 0.5 } = {}) {
    const cv = this.cv;
    if (!cv || !cv.offsetParent) return;
    const dpr = window.devicePixelRatio || 1;
    const r = cv.getBoundingClientRect();
    const w = Math.max(50, Math.floor(r.width)), h = Math.max(50, Math.floor(r.height));
    const pxW = Math.floor(w * dpr), pxH = Math.floor(h * dpr);      // 정수로 맞춰 비교 (화면 배율 125%·150%에서 매 프레임 캔버스를 새로 만들지 않게)
    if (cv.width !== pxW || cv.height !== pxH) { cv.width = pxW; cv.height = pxH; }
    const ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const now = performance.now();
    const scale = Math.max(2, Math.min(7, Math.floor((h - 34) / AV_H)));
    const cx = Math.round(w * cxr), floor = h - 18;
    // 바닥 무대
    const fg = ctx.createRadialGradient(cx, floor, 4, cx, floor, AV_W * scale * 0.9);
    fg.addColorStop(0, fever ? 'rgba(255,190,60,0.55)' : 'rgba(77,225,255,0.35)'); fg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = fg;
    ctx.fillRect(cx - AV_W * scale, floor - 20, AV_W * scale * 2, 40);
    let st = { pose: 'idle', mouth: 'smile' };
    let dy = (beat % 2) * scale;               // 박자에 맞춰 까딱
    let dx = 0;
    const miss = now - this.missAt, hit = now - this.hitAt, jump = now - this.jumpAt;
    if (force) { st = force; dy = bounce ? -Math.abs(Math.sin(now / 230)) * scale * 3 : 0; }
    else if (miss < 450) { st = { pose: 'sad', eyes: 'closed', mouth: 'sad', sweat: true }; dx = Math.sin(miss / 25) * scale * 0.6; dy = scale; }
    else if (jump < 500) { st = { pose: 'up', eyes: 'happy', mouth: 'open' }; dy = -Math.sin((jump / 500) * Math.PI) * scale * 8; }
    else if (fever) { st = { pose: beat % 2 ? 'left' : 'right', eyes: 'happy', mouth: 'open' }; }
    else if (hit < 130) { st = { pose: this.side ? 'left' : 'right', mouth: 'open' }; }
    if (fever) {
      for (let i = 0; i < 6; i++) {   // 반짝이
        const t = now / 700 + i;
        const x = cx + Math.cos(t * 1.7 + i) * AV_W * scale * 0.7;
        const y = floor - AV_H * scale * 0.5 + Math.sin(t * 2.3 + i * 2) * AV_H * scale * 0.45;
        ctx.fillStyle = i % 2 ? '#ffc83d' : '#ffffff';
        ctx.fillRect(Math.round(x), Math.round(y), scale, scale);
      }
    }
    drawAvatar(ctx, a, st, cx + dx, floor + dy, scale);
    if (label) {
      ctx.font = '700 12px "Noto Sans KR", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillStyle = 'rgba(220,230,255,0.85)';
      ctx.fillText(label, cx, h - 1);
    }
  }
}

/* ---------------- 캐릭터 만들기 창 */
let avPreview = null, avPrevRaf = 0;
function renderAvatarEditor() {
  const a = settings.avatar;
  const sw = (key, colors) => colors.map((c, i) => `<button class="av-sw${a[key] === i ? ' on' : ''}" data-k="${key}" data-i="${i}" style="--c:${c}"></button>`).join('');
  const opts = (key) => AV_OPTS[key].map(([v, n]) => `<button class="${a[key] === v ? 'on' : ''}" data-k="${key}" data-v="${v}">${esc(n)}</button>`).join('');
  $('#avSkin').innerHTML = sw('skin', AV_OPTS.skin);
  $('#avHair').innerHTML = opts('hair');
  $('#avHairColor').innerHTML = sw('hairColor', AV_OPTS.hairColor);
  $('#avEyes').innerHTML = opts('eyes');
  $('#avOutfit').innerHTML = opts('outfit');
  $('#avOutfitColor').innerHTML = sw('outfitColor', AV_OPTS.outfitColor);
  $('#avAcc').innerHTML = opts('acc');
  $('#avGender').innerHTML = opts('gender');
  renderAiAvatar();
  $('#avName').textContent = settings.nick || '닉네임을 정해 주세요';
  renderTopAvatar();
}
function renderTopAvatar() {
  const cv = $('#topAvatar');
  if (cv) paintMini(cv, settings.avatar);
}
function avatarChanged() {
  settings.avatar = avatarValid(settings.avatar);
  saveSettings();
  renderAvatarEditor();
  if (typeof renderMyChar === 'function') renderMyChar();
  net.send(helloMsg());
}
function openAvatar() {
  renderAvatarEditor();
  $('#avatarDlg').showModal();
  if (!avPreview) avPreview = new AvatarStage($('#avCanvas'));
  const t0 = performance.now();
  let lastBeat = -1;
  cancelAnimationFrame(avPrevRaf);
  const step = () => {
    if (!$('#avatarDlg').open) return;
    const t = (performance.now() - t0) / 1000;
    const beat = Math.floor(t / 0.42);
    if (beat !== lastBeat) {      // 데모: 박자마다 치는 동작, 가끔 점프·피버·미스
      lastBeat = beat;
      const ph = beat % 24;
      if (ph === 11) avPreview.onMiss();
      else if (ph === 5) avPreview.jumpAt = performance.now();
      else if (ph < 16 || ph > 20) avPreview.onHit(1);
    }
    avPreview.draw({ beat, fever: beat % 24 >= 16 && beat % 24 <= 20 });
    avPrevRaf = requestAnimationFrame(step);
  };
  avPrevRaf = requestAnimationFrame(step);
}
$('#btnAvatar').addEventListener('click', openAvatar);
$('#avClose').addEventListener('click', () => $('#avatarDlg').close());
$('#avatarDlg').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-k]');
  if (!b) return;
  const k = b.dataset.k;
  settings.avatar[k] = b.dataset.i !== undefined ? +b.dataset.i : b.dataset.v;
  avatarChanged();
});
$('#avRandom').addEventListener('click', () => {
  const r = (n) => Math.floor(Math.random() * n);
  const pickV = (k) => AV_OPTS[k][r(AV_OPTS[k].length)][0];
  const keep = settings.avatar.ai ? { ai: settings.avatar.ai, aiUse: settings.avatar.aiUse } : {};
  settings.avatar = {
    skin: r(AV_OPTS.skin.length), hair: pickV('hair'), hairColor: r(AV_OPTS.hairColor.length), eyes: pickV('eyes'),
    outfit: pickV('outfit'), outfitColor: r(AV_OPTS.outfitColor.length), acc: pickV('acc'), gender: settings.avatar.gender || 'girl', ...keep,
  };
  avatarChanged();
});
renderTopAvatar();

/* ---------------- AI 캐릭터 (호스트 PC의 ComfyUI가 지금 캐릭터 설정으로 일러스트·도트를 그림) */
let aiAv = { job: null, worker: null, timer: 0, busy: false, ref: '', pending: null, shown: '', stage: '' };
const aiOpt = () => (settings.avatarAi = Object.assign({ desc: '', strength: 'mid', useLook: true }, settings.avatarAi || {}));
async function aiAvFetch() {
  if (!profile.tok) return;
  try {
    const r = await fetch('/api/avatar/ai', { headers: profile.headers() });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error || r.status);
    aiAv.job = j.job; aiAv.worker = j.worker;
    const wasBusy = aiAv.busy;
    if (j.token && j.token !== settings.avatar.ai && (!j.job || j.job.stage === 'done')) {   // 처음 그린 그림(또는 다른 기기에서 고른 그림)은 바로 씀
      const first = !settings.avatar.ai;
      settings.avatar.ai = j.token;
      if (first || !settings.avatar.aiUse) settings.avatar.aiUse = 'on';
      avatarChanged();
      if (wasBusy && !j.pending) toast('AI 캐릭터가 완성됐어요!');
    }
    aiAv.pending = j.pending || null;      // 다시 그린 그림: 예전 것과 나란히 보고 고름
    const wasStage = aiAv.stage;
    aiAv.stage = j.job ? j.job.stage : '';
    aiAv.busy = !!(j.job && ['approve', 'waitpc', 'claimed', 'working'].includes(j.job.stage));
    if (wasStage === 'approve' && aiAv.stage === 'waitpc') toast('방장이 AI 캐릭터 그리기를 승인했어요! 곧 그려요.');
    if (wasStage === 'approve' && aiAv.stage === 'rejected') toast('방장이 이번 AI 캐릭터 그리기 신청을 거절했어요.');
    if (aiAv.pending && aiAv.shown !== aiAv.pending && (wasBusy || $('#avatarDlg').open)) {
      aiAv.shown = aiAv.pending;
      openAvPick();
    }
  } catch { /* 무시 */ }
  renderAiAvatar();
  clearTimeout(aiAv.timer);
  if (aiAv.busy) aiAv.timer = setTimeout(aiAvFetch, 4000);
}
function renderAiAvatar() {
  const box = $('#avAi');
  if (!box) return;
  const a = settings.avatar;
  const il = $('#avAiIllust'), px = $('#avAiPixel');
  il.classList.toggle('hidden', !a.ai); px.classList.toggle('hidden', !a.ai);
  if (a.ai) { il.src = `/avatars/${a.ai}_i.webp`; px.src = `/avatars/${a.ai}_p.png`; }
  $('#avAiUse').classList.toggle('hidden', !a.ai);
  $('#avAiUse').classList.toggle('on', !!a.ai && a.aiUse !== 'off');
  $('#avAiUse').innerHTML = a.aiUse === 'off' ? 'AI 그림 쓰기<small>꺼짐</small>' : 'AI 그림 쓰기<small>켜짐</small>';
  const msg = $('#avAiMsg'), go = $('#avAiGo');
  const j = aiAv.job, w = aiAv.worker;
  const o = aiOpt();
  if (document.activeElement !== $('#avAiDesc')) $('#avAiDesc').value = o.desc;
  $$('#avAiStr button').forEach((b) => b.classList.toggle('on', b.dataset.s === o.strength));
  $('#avAiStr').closest('.av-ai-opts').querySelector('span').classList.toggle('dim', !aiAv.ref);
  $('#avAiLook').checked = o.useLook !== false;
  $('#avAiRefImg').classList.toggle('hidden', !aiAv.ref);
  $('#avAiRefDel').classList.toggle('hidden', !aiAv.ref);
  if (aiAv.ref && $('#avAiRefImg').getAttribute('src') !== aiAv.ref) $('#avAiRefImg').src = aiAv.ref;
  go.disabled = !profile.tok || (aiAv.busy && !(j && j.stage === 'approve'));   // 승인 기다리는 중엔 다시 눌러 내용 바꾸기 가능
  const host = typeof isHost !== 'undefined' && isHost;
  go.textContent = (a.ai ? '✦ 다시 그리기' : '✦ AI로 그리기') + (host ? '' : ' 신청');
  $('#avAiPx').classList.toggle('hidden', !a.ai);
  $('#avAiPend').classList.toggle('hidden', !(aiAv.pending && a.ai));
  $('#avAiPx').disabled = !profile.tok || (aiAv.busy && !(j && j.stage === 'approve'));
  if (!profile.tok) msg.textContent = '프로필에 로그인해야 그릴 수 있어요.';
  else if (aiAv.busy && j.stage === 'approve') {
    msg.innerHTML = '<span class="spin"></span>방장 승인을 기다리는 중이에요. 승인되면 호스트 PC가 그려요. <span class="muted">· 그동안 설정을 바꾸고 다시 누르면 신청 내용이 바뀌어요</span>';
  } else if (aiAv.busy) {
    const where = j.stage === 'waitpc' ? (w && w.online && w.avatar ? `차례를 기다리는 중... (${j.pos || 1}번째)` : '호스트 PC가 꺼져 있어요. 켜지면 그려요.') : (j.msg || '그리는 중...');
    msg.innerHTML = `<span class="spin"></span>${esc(where)} <span class="muted">· 보통 1~3분</span>`;
  } else if (j && j.stage === 'error') msg.textContent = '그리기 실패: ' + (j.msg || '');
  else if (j && j.stage === 'rejected') msg.textContent = '방장이 이번 신청을 거절했어요. 설정을 바꿔서 다시 신청할 수 있어요.';
  else msg.textContent = a.ai ? '지금 캐릭터 설정(머리·옷·액세서리…)으로 다시 그릴 수 있어요. 결과 화면엔 일러스트, 플레이·목록엔 표정이 바뀌는 꼬마 캐릭터가 나와요.'
    : '지금 캐릭터 설정(머리·옷·액세서리…)으로 호스트 PC의 AI가 일러스트와 표정이 바뀌는 꼬마 캐릭터를 그려 줘요.';
}
async function aiAvRequest(mode) {
  if (!profile.tok) return;
  $('#avAiGo').disabled = true; $('#avAiPx').disabled = true;
  try {
    const o = aiOpt();
    const h = profile.headers();
    if (typeof hostKey !== 'undefined' && hostKey) h['X-Host-Key'] = hostKey;     // 방장 본인 요청은 승인 없이 바로
    const r = await fetch('/api/avatar/ai', {
      method: 'POST', headers: h,
      body: JSON.stringify({ avatar: settings.avatar, desc: o.desc, strength: o.strength, useLook: o.useLook !== false, ref: aiAv.ref || undefined, mode }),
    });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error || r.status);
    aiAv.job = j; aiAv.busy = true;
    if (j.stage === 'approve') toast('신청했어요! 방장이 승인하면 호스트 PC가 그려요.', 3000);
  } catch (e) { toast(e.message); }
  aiAvFetch();
}
/* ---------------- 크게 보기: 일러스트 · 캐릭터(표정 6개) — 화면 가득. 바깥·ESC·✕로 닫힘 (플레이 중에도 키를 막지 않게 창이 아닌 덮개) */
const bigView = { a: null, view: 'char', face: 0, force: false };
function bigHasIl(a, force) { return !!(a && a.ai && (force || a.aiUse !== 'off')); }
function openBigView(a, view = 'char', name = '', { force = false, face = 0 } = {}) {
  a = avatarValid(a);
  Object.assign(bigView, { a, force, face });
  const hasIl = bigHasIl(a, force);
  bigView.view = view === 'il' && hasIl ? 'il' : 'char';
  const box = $('#bigView');
  $('.bv-name', box).textContent = name;
  $$('.bv-tabs button', box).forEach((b) => { b.classList.toggle('hidden', !hasIl); });
  box.classList.remove('hidden');
  renderBigView();
}
function renderBigView() {
  const box = $('#bigView'), a = bigView.a, hasIl = bigHasIl(a, bigView.force);
  const il = $('.bv-il', box), ch = $('.bv-char', box), px = $('.bv-px', box), dot = $('.bv-dot', box), faces = $('.bv-faces', box);
  $$('.bv-tabs button', box).forEach((b) => b.classList.toggle('on', b.dataset.v === bigView.view));
  [il, ch, px, dot].forEach((x) => x.classList.add('hidden'));
  faces.innerHTML = '';
  if (bigView.view === 'il') {
    il.onerror = () => il.classList.add('hidden');
    il.src = `/avatars/${a.ai}_i.webp`;
    il.classList.remove('hidden');
    return;
  }
  if (hasIl) {        // AI 캐릭터: 스티커(표정 6개)가 있으면 그것, 없으면 예전 도트
    const tok = a.ai, sk = new Image();
    sk.onload = () => {
      if (bigView.a !== a || bigView.view !== 'char') return;
      const n = STK_EXPR.length, bg = `url('/avatars/${tok}_x.webp')`;
      Object.assign(ch.style, { backgroundImage: bg, backgroundSize: `${n * 100}% 100%`, backgroundPosition: `${(bigView.face / (n - 1)) * 100}% 0`, aspectRatio: `${sk.width / n} / ${sk.height}` });
      ch.classList.remove('hidden');
      const names = { idle: '기본', smile: '웃음', cheer: '신남', oops: '놀람', sad: '슬픔', blink: '깜빡' };
      faces.innerHTML = STK_EXPR.map((e, i) => `<span role="button" tabindex="0" class="bv-face${i === bigView.face ? ' on' : ''}" data-i="${i}" title="${names[e] || e}"
        style="background-image:${bg};background-size:${n * 100}% 100%;background-position:${(i / (n - 1)) * 100}% 0;aspect-ratio:${sk.width / n} / ${sk.height}"></span>`).join('');
    };
    sk.onerror = () => {
      if (bigView.a !== a || bigView.view !== 'char') return;
      px.src = `/avatars/${tok}_p.png`;
      px.classList.remove('hidden');
    };
    sk.src = `/avatars/${tok}_x.webp`;
    return;
  }
  // 직접 꾸민 도트 캐릭터
  const parts = Object.assign({}, a);
  delete parts.ai;
  dot.classList.remove('hidden');
  const ctx = dot.getContext('2d');
  ctx.clearRect(0, 0, dot.width, dot.height);
  try { drawAvatar(ctx, parts, { pose: 'idle' }, dot.width / 2, dot.height - 10, 14); } catch { /* 무시 */ }
}
function closeBigView() { $('#bigView').classList.add('hidden'); }
$('#bigView').addEventListener('click', (e) => {
  const tab = e.target.closest('.bv-tabs button');
  if (tab) { bigView.view = tab.dataset.v; renderBigView(); return; }
  const f = e.target.closest('.bv-face');
  if (f) {
    bigView.face = +f.dataset.i;
    const n = STK_EXPR.length;
    $$('#bigView .bv-face').forEach((x) => x.classList.toggle('on', x === f));
    $('#bigView .bv-char').style.backgroundPosition = `${(bigView.face / (n - 1)) * 100}% 0`;
    return;
  }
  if (e.target.closest('.bv-x') || !e.target.closest('.bv-il, .bv-char, .bv-px, .bv-dot, .bv-top, .bv-faces')) closeBigView();
});
document.addEventListener('keydown', (e) => {
  if ($('#bigView').classList.contains('hidden')) return;
  if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); closeBigView(); return; }
  if (bigView.view === 'char' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {     // 표정 넘기기
    const fs = $$('#bigView .bv-face');
    if (!fs.length) return;
    e.stopPropagation(); e.preventDefault();
    const i = (bigView.face + (e.key === 'ArrowRight' ? 1 : fs.length - 1)) % fs.length;
    fs[i].click();
  }
}, true);
// 내 캐릭터 창의 AI 일러스트·도트를 누르면 크게
$('#avAiIllust').addEventListener('click', () => openBigView(settings.avatar, 'il', settings.nick || '내 캐릭터', { force: true }));
$('#avAiPixel').addEventListener('click', () => openBigView(settings.avatar, 'char', settings.nick || '내 캐릭터', { force: true }));

/* 예전 캐릭터 · 새 캐릭터 고르기: 일러스트 + 꼬마 캐릭터 + 표정 6개를 나란히 */
function fillAvPick(card, tok) {
  const il = card.querySelector('.avp-il'), big = card.querySelector('.avp-big'), faces = card.querySelector('.avp-faces');
  il.src = `/avatars/${tok}_i.webp`;
  il.onerror = () => il.classList.add('hidden');
  il.onload = () => il.classList.remove('hidden');
  faces.innerHTML = '';
  big.style.backgroundImage = '';
  big.style.backgroundPosition = '0 0';      // 기본 표정부터
  const sk = new Image();
  sk.onload = () => {      // 표정 줄 (기본·웃음·신남·놀람·슬픔·깜빡임)
    const n = STK_EXPR.length, url = `url('/avatars/${tok}_x.webp')`;     // 작은따옴표 (style="..." 안에 들어감)
    big.style.backgroundImage = url;
    big.style.backgroundSize = `${n * 100}% 100%`;
    big.style.aspectRatio = `${sk.width / n} / ${sk.height}`;
    const names = { idle: '기본', smile: '웃음', cheer: '신남', oops: '놀람', sad: '슬픔', blink: '깜빡' };
    faces.innerHTML = STK_EXPR.map((e, i) => `<span role="button" tabindex="0" class="avp-face${i ? '' : ' on'}" data-i="${i}" title="${names[e] || e}"
      style="background-image:${url};background-size:${n * 100}% 100%;background-position:${(i / (n - 1)) * 100}% 0;aspect-ratio:${sk.width / n} / ${sk.height}"></span>`).join('');
  };
  sk.onerror = () => {     // 스티커가 없는 예전 캐릭터 (도트)
    big.style.backgroundImage = `url("/avatars/${tok}_p.png")`;
    big.style.backgroundSize = 'contain';
    big.style.backgroundPosition = 'center bottom';
    big.style.aspectRatio = '3 / 4';
  };
  sk.src = `/avatars/${tok}_x.webp`;
}
function openAvPick() {
  if (!aiAv.pending || !settings.avatar.ai) return;
  fillAvPick($('#avPickDlg .avp-card[data-pick="old"]'), settings.avatar.ai);
  fillAvPick($('#avPickDlg .avp-card[data-pick="new"]'), aiAv.pending);
  if (!$('#avPickDlg').open) $('#avPickDlg').showModal();
}
$('#avPickDlg').addEventListener('click', async (e) => {
  const f = e.target.closest('.avp-face');
  if (f) {        // 표정 하나 크게 보기
    const card = f.closest('.avp-card'), n = STK_EXPR.length;
    card.querySelectorAll('.avp-face').forEach((x) => x.classList.toggle('on', x === f));
    card.querySelector('.avp-big').style.backgroundPosition = `${(+f.dataset.i / (n - 1)) * 100}% 0`;
    return;
  }
  const go = e.target.closest('.avp-go');
  if (!go) return;
  const pick = go.closest('.avp-card').dataset.pick;
  $$('#avPickDlg .avp-go').forEach((b) => { b.disabled = true; });
  try {
    const r = await fetch('/api/avatar/ai/choose', { method: 'POST', headers: profile.headers(), body: JSON.stringify({ pick }) });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error || r.status);
    aiAv.pending = null;
    if (j.token && j.token !== settings.avatar.ai) {
      settings.avatar.ai = j.token;
      settings.avatar.aiUse = 'on';
      avatarChanged();
    }
    $('#avPickDlg').close();
    toast(pick === 'new' ? '새 캐릭터로 바꿨어요!' : '예전 캐릭터를 그대로 쓸게요.');
  } catch (err) { toast(err.message); }
  $$('#avPickDlg .avp-go').forEach((b) => { b.disabled = false; });
  renderAiAvatar();
});
$('#avPickLater').addEventListener('click', () => $('#avPickDlg').close());
$('#avAiPick').addEventListener('click', openAvPick);
$('#avAiGo').addEventListener('click', () => aiAvRequest('all'));
$('#avAiPx').addEventListener('click', () => aiAvRequest('pixel'));
$('#avAiUse').addEventListener('click', () => {
  settings.avatar.aiUse = settings.avatar.aiUse === 'off' ? 'on' : 'off';
  avatarChanged();
});
$('#btnAvatar').addEventListener('click', aiAvFetch);
if (typeof net !== 'undefined' && net.on) net.on('avjobs', () => { if (aiAv.busy) aiAvFetch(); });
setTimeout(aiAvFetch, 1500);   // 다른 기기에서 그린 그림도 가져오기
/* 원하는 모습 · 참고 사진 · 옵션 */
$('#avAiDesc').addEventListener('input', (e) => { aiOpt().desc = e.target.value.slice(0, 200); saveSettings(); });
$('#avAiStr').addEventListener('click', (e) => { const b = e.target.closest('[data-s]'); if (b) { aiOpt().strength = b.dataset.s; saveSettings(); renderAiAvatar(); } });
$('#avAiLook').addEventListener('change', (e) => { aiOpt().useLook = e.target.checked; saveSettings(); });
$('#avAiRefDel').addEventListener('click', () => { aiAv.ref = ''; $('#avAiFile').value = ''; renderAiAvatar(); });
$('#avAiFile').addEventListener('change', (e) => {
  const f = e.target.files && e.target.files[0];
  if (!f) return;
  const img = new Image();
  img.onload = () => {             // 긴 쪽 768px로 줄여서 jpg로 (서버에는 그림이 끝날 때까지만 남음)
    const k = Math.min(1, 768 / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    aiAv.ref = c.toDataURL('image/jpeg', 0.88);
    URL.revokeObjectURL(img.src);
    renderAiAvatar();
  };
  img.onerror = () => toast('사진을 열 수 없어요.');
  img.src = URL.createObjectURL(f);
});

/* ---------------- 곡 선택 화면 왼쪽 아래 '내 캐릭터' 칸 — 누르면 도트 ↔ 일러스트 */
let mcStage = null, mcRaf = 0;
function myCharView() {
  const a = settings.avatar;
  return settings.myCharView === 'illust' && aiIllustUrl(a) ? 'illust' : 'dot';
}
function renderMyChar() {
  const box = $('#myChar');
  if (!box) return;
  const a = settings.avatar, url = aiIllustUrl(a), view = myCharView();
  $('#myCharIl').classList.toggle('hidden', view !== 'illust');
  $('#myCharCv').classList.toggle('hidden', view !== 'dot');
  if (view === 'illust' && $('#myCharIl').getAttribute('src') !== url) $('#myCharIl').src = url;
  const what = aiSticker(a) ? '캐릭터' : '도트';
  $('#myCharMode').textContent = url ? (view === 'illust' ? `일러스트 · 누르면 ${what}` : `${what} · 누르면 일러스트`) : '';
  $('#myCharHint').textContent = url ? '' : "'내 캐릭터'에서 AI 캐릭터를 그리면 일러스트도 볼 수 있어요";
  box.classList.toggle('can-flip', !!url);
  if (!mcStage) mcStage = new AvatarStage($('#myCharCv'));
  cancelAnimationFrame(mcRaf);
  if (view !== 'dot') return;
  const t0 = performance.now();
  let lastBeat = -1;
  const step = () => {
    mcRaf = requestAnimationFrame(step);
    if (typeof currentScreen !== 'undefined' && currentScreen !== 'lobby') return;
    if (document.hidden || !$('#myCharCv').offsetParent) return;
    const beat = Math.floor((performance.now() - t0) / 480);
    if (beat !== lastBeat) {         // 박자마다 까딱, 가끔 치기·점프·피버
      lastBeat = beat;
      const ph = beat % 32;
      if (ph === 13) mcStage.jumpAt = performance.now();
      else if (ph % 4 === 1 || ph % 4 === 3) mcStage.onHit(1);
    }
    mcStage.draw({ beat, fever: beat % 32 >= 24 && beat % 32 <= 28 });
  };
  mcRaf = requestAnimationFrame(step);
}
$('#myCharBig').addEventListener('click', (e) => {
  e.stopPropagation();
  openBigView(settings.avatar, myCharView() === 'illust' ? 'il' : 'char', settings.nick || '내 캐릭터');
});
$('#myChar').addEventListener('click', () => {
  if (!aiIllustUrl(settings.avatar)) { openAvatar(); return; }
  settings.myCharView = myCharView() === 'illust' ? 'dot' : 'illust';
  saveSettings();
  renderMyChar();
});
renderMyChar();
