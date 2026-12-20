/* 링크비트 결과 카드: 결과 화면의 등급·점수·판정·내 일러스트(캐릭터)를 1080×1350 그림 한 장으로 — 저장 · 공유 · 복사 */
'use strict';

const CARD_W = 1080, CARD_H = 1350;
const RANK_COL = { MAX: '#ffd6f2', SSS: '#ffe9b0', SS: '#ff9628', S: '#ffc83d', AA: '#7cc4ff', A: '#4dffa6', B: '#e89a64', C: '#b98cff', D: '#8a93ab' };
/* 등급 글자 색: 위→아래 그라데이션 (결과 화면의 큰 등급과 같은 색) */
const RANK_FILL = {
  D: ['#c3cade', '#7b8399'], C: ['#ecdfff', '#b592ff', '#6f43dc'], B: ['#ffe9d6', '#f0a878', '#b5642e'], A: ['#e8fff0', '#57ffad', '#0fae66'],
  AA: ['#f2fbff', '#9fd8ff', '#4f9fe6', '#2a62b8'], S: ['#fffce6', '#ffe680', '#ffbd24', '#c97a00'],
  SS: ['#fffef2', '#ffec8f', '#ffb21f', '#ff6a00', '#b83600'], SSS: ['#ffffff', '#fff4b8', '#ffd448', '#ff9a3c', '#ff5fa2'],
};
const RANK_RAINBOW = ['#ff6bd5', '#ffd45e', '#5effc8', '#6bb8ff', '#c58bff'];
/* 등급 뒤 빛살(세기)과 반짝이 개수: S 이상만 */
const RANK_FX = { S: [0.34, 4], SS: [0.5, 6], SSS: [0.66, 9], MAX: [0.6, 11] };

/* 등급 뒤의 빛살 (S 이상) */
function cardRankRays(ctx, rk, cx, cy) {
  const fx = RANK_FX[rk];
  if (!fx) return;
  const R = rk === 'S' ? 270 : 320, n = 24, half = Math.PI / 80;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + 0.13, col = rk === 'MAX' ? RANK_RAINBOW[i % RANK_RAINBOW.length] : RANK_COL[rk];
    const g = ctx.createRadialGradient(cx, cy, R * 0.1, cx, cy, R);
    g.addColorStop(0, cardRgba(col, fx[0])); g.addColorStop(0.5, cardRgba(col, fx[0] * 0.5)); g.addColorStop(1, cardRgba(col, 0));
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, R, a - half, a + half); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}
/* 등급 둘레의 네 갈래 반짝이 (S 이상) — 위쪽 반원에만 (아래 점수 글자를 가리지 않게) */
function cardRankSparks(ctx, rk, cx, cy, rx0, ry0) {
  const fx = RANK_FX[rk];
  if (!fx) return;
  ctx.save();
  ctx.fillStyle = '#fff'; ctx.shadowColor = 'rgba(255,255,255,.9)'; ctx.shadowBlur = 10;
  for (let i = 0; i < fx[1]; i++) {
    const a = Math.PI * (0.94 + 1.12 * i / (fx[1] - 1)), rx = rx0 + (i * 37) % 40, ry = ry0 + (i * 53) % 40;
    const px = cx + Math.cos(a) * rx, py = cy + Math.sin(a) * ry, s = 9 + (i * 7) % 9, t = s * 0.22;
    ctx.beginPath();
    ctx.moveTo(px, py - s); ctx.lineTo(px + t, py - t); ctx.lineTo(px + s, py); ctx.lineTo(px + t, py + t);
    ctx.lineTo(px, py + s); ctx.lineTo(px - t, py + t); ctx.lineTo(px - s, py); ctx.lineTo(px - t, py - t);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}
function cardRgba(c, a) { return `rgba(${parseInt(c.slice(1, 3), 16)},${parseInt(c.slice(3, 5), 16)},${parseInt(c.slice(5, 7), 16)},${a})`; }

/* 카드의 큰 등급 (배지 그림): 빛살 → 배지 → 반짝이. 칸 344×300 그림을 361×315로 — 곡 정보 칩과 점수 사이에 들어가는 크기 */
function drawCardBadge(ctx, img, rk) {
  const w = 361, h = 315, x = 38, y = 384, cx = x + w / 2, cy = y + h / 2;
  cardRankRays(ctx, rk, cx, cy);
  ctx.drawImage(img, x, y, w, h);
  cardRankSparks(ctx, rk, cx, cy, w * 0.46, h * 0.42);
}

/* 카드의 큰 등급 (글자 — 배지 그림을 못 받았을 때·중도 포기): 빛살 → 번지는 빛 → 그라데이션 글자 → 반짝이 */
function drawCardRank(ctx, txt, rk, x, base) {
  ctx.save();
  let fs = 250;
  ctx.font = `italic 900 ${fs}px Saira, sans-serif`;
  let w = ctx.measureText(txt).width;
  if (w > 490) { fs = Math.floor(fs * 490 / w); ctx.font = `italic 900 ${fs}px Saira, sans-serif`; w = ctx.measureText(txt).width; }   // 세 글자 등급이 캐릭터 그림을 덮지 않게
  const cx = x + w / 2, cy = base - fs * 0.35, fx = RANK_FX[rk];
  cardRankRays(ctx, rk, cx, cy);
  let fill;
  if (rk === 'MAX') {
    fill = ctx.createLinearGradient(x, 0, x + w, 0);
    RANK_RAINBOW.forEach((c, i) => fill.addColorStop(i / (RANK_RAINBOW.length - 1), c));
  } else {
    const st = RANK_FILL[rk] || ['#ffffff', '#c9cfe0'];
    fill = ctx.createLinearGradient(0, base - fs * 0.72, 0, base + fs * 0.02);
    st.forEach((c, i) => fill.addColorStop(i / (st.length - 1), c));
  }
  ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.fillText(txt, x + 2, base + 6);                    // 아래쪽 어두운 테두리 (입체감)
  ctx.shadowColor = cardRgba(RANK_COL[rk] || '#ffffff', fx ? 0.85 : 0.55); ctx.shadowBlur = fx ? 46 : 30;
  ctx.fillStyle = fill; ctx.fillText(txt, x, base);
  ctx.restore();
  cardRankSparks(ctx, rk, cx, cy, w * 0.5 + 34, fs * 0.4 + 26);
}
const JUDGE_COL = { perfect: '#ffe45e', great: '#5effa1', good: '#5ec8ff', miss: '#ff5a6e' };

function cardImg(src, cors) {
  return new Promise((resolve) => {
    const im = new Image();
    if (cors) im.crossOrigin = 'anonymous';
    im.onload = () => resolve(im);
    im.onerror = () => resolve(null);
    im.src = src;
    setTimeout(() => resolve(null), 6000);
  });
}
function cardRound(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
/* 줄이 넘치면 줄바꿈 (최대 lines줄, 넘치면 …) */
function cardWrap(ctx, text, x, y, maxW, lh, lines) {
  const words = String(text).split('');
  let line = '', n = 0;
  for (let i = 0; i < words.length; i++) {
    const test = line + words[i];
    if (ctx.measureText(test).width > maxW && line) {
      if (n === lines - 1) {
        while (line && ctx.measureText(line + '…').width > maxW) line = line.slice(0, -1);
        ctx.fillText(line + '…', x, y + n * lh);
        return n + 1;
      }
      ctx.fillText(line, x, y + n * lh);
      line = words[i]; n++;
    } else line = test;
  }
  ctx.fillText(line, x, y + n * lh);
  return n + 1;
}

async function drawResultCard(g, r, withThumb = true) {
  const cv = document.createElement('canvas');
  cv.width = CARD_W; cv.height = CARD_H;
  const ctx = cv.getContext('2d');
  try { await Promise.all(['900 italic 100px Saira', '800 60px Saira', '800 40px "Noto Sans KR"', '900 40px Orbitron'].map((f) => document.fonts.load(f))); } catch { /* 무시 */ }
  const a = avatarValid(settings.avatar);
  const rk = r.rank;
  const c = r.counts || {};
  const ap = !r.incomplete && c.miss === 0 && c.good === 0 && c.great === 0;

  // 바탕: 곡 썸네일을 흐리게 + 어두운 그라데이션
  const bg = ctx.createLinearGradient(0, 0, 0, CARD_H);
  bg.addColorStop(0, '#0d1430'); bg.addColorStop(1, '#04060d');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, CARD_W, CARD_H);
  if (withThumb) {
    const th = await cardImg(`https://i.ytimg.com/vi/${g.song.id}/hqdefault.jpg`, true);
    if (th) {
      ctx.save();
      ctx.filter = 'blur(26px) brightness(0.5) saturate(1.2)';
      const s = Math.max(CARD_W / th.width, CARD_H / th.height) * 1.15;
      ctx.drawImage(th, (CARD_W - th.width * s) / 2, (CARD_H - th.height * s) / 2, th.width * s, th.height * s);
      ctx.restore();
      ctx.fillStyle = 'rgba(4, 6, 13, .35)'; ctx.fillRect(0, 0, CARD_W, CARD_H);
    }
  }
  const glow = ctx.createRadialGradient(CARD_W * 0.75, CARD_H * 0.45, 40, CARD_W * 0.75, CARD_H * 0.45, 620);
  glow.addColorStop(0, rk === 'MAX' ? 'rgba(255,140,255,.28)' : 'rgba(77,225,255,.18)'); glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow; ctx.fillRect(0, 0, CARD_W, CARD_H);

  // 위: 로고 · 날짜
  ctx.textBaseline = 'alphabetic';
  const lg = ctx.createLinearGradient(60, 0, 420, 0);
  lg.addColorStop(0, '#3f8cff'); lg.addColorStop(1, '#4de1ff');
  ctx.fillStyle = lg; ctx.font = '900 46px Orbitron, Saira, sans-serif';
  ctx.fillText('LINKBEAT', 60, 100);
  const d = new Date();
  ctx.fillStyle = 'rgba(233,238,252,.6)'; ctx.font = '700 28px Saira, sans-serif'; ctx.textAlign = 'right';
  ctx.fillText(`${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`, CARD_W - 60, 100);
  ctx.textAlign = 'left';

  // 곡 제목 · 가수 · 칩
  ctx.fillStyle = '#ffffff'; ctx.font = '800 56px "Noto Sans KR", sans-serif';
  const tl = cardWrap(ctx, g.song.title, 60, 200, CARD_W - 120, 68, 2);
  let y = 200 + tl * 68 - 14;
  ctx.fillStyle = 'rgba(233,238,252,.65)'; ctx.font = '500 32px "Noto Sans KR", sans-serif';
  ctx.fillText(typeof artistOf === 'function' ? artistOf(songById(g.song.id) || g.song) : (g.song.artist || ''), 60, y + 10);
  y += 50;
  const chips = [`${g.nl}KEY`, DIFF_EN[g.diff] || g.diff, `★${(g.stars || 0).toFixed(1)}`];
  if (g.ai) chips.push('AI 채보');
  if (g.hl) chips.push('HIGHLIGHT');
  let cx = 60;
  ctx.font = '800 26px Saira, "Noto Sans KR", sans-serif';
  for (const t of chips) {
    const w = ctx.measureText(t).width + 30;
    ctx.fillStyle = t === `${g.nl}KEY` ? '#3f8cff' : 'rgba(255,255,255,.12)';
    cardRound(ctx, cx, y, w, 44, 6); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.fillText(t, cx + 15, y + 32);
    cx += w + 10;
  }

  // 오른쪽: 내 일러스트 (없으면 캐릭터)
  const artX = 560, artY = 420, artW = 470, artH = 600;
  const ilUrl = aiIllustUrl(a);
  let drew = false;
  if (ilUrl) {
    const il = await cardImg(ilUrl, false);
    if (il) {
      ctx.save();
      cardRound(ctx, artX, artY, artW, artH, 22); ctx.clip();
      const s = Math.max(artW / il.width, artH / il.height);
      ctx.drawImage(il, artX + (artW - il.width * s) / 2, artY, il.width * s, il.height * s);
      const fade = ctx.createLinearGradient(0, artY + artH * 0.6, 0, artY + artH);
      fade.addColorStop(0, 'rgba(4,6,13,0)'); fade.addColorStop(1, 'rgba(4,6,13,.75)');
      ctx.fillStyle = fade; ctx.fillRect(artX, artY, artW, artH);
      ctx.restore();
      ctx.strokeStyle = rk === 'MAX' ? '#ff9de0' : 'rgba(77,225,255,.6)'; ctx.lineWidth = 4;
      cardRound(ctx, artX, artY, artW, artH, 22); ctx.stroke();
      drew = true;
    }
  }
  if (!drew && a.ai && a.aiUse !== 'off') {       // 스티커 (등급에 따라 표정)
    const sk = await cardImg(`/avatars/${a.ai}_x.webp`, false);
    if (sk) {
      const n = STK_EXPR.length, good = ['MAX', 'SSS', 'SS', 'S', 'AA'].includes(rk), bad = r.incomplete || rk === 'C' || rk === 'D';
      const f = Math.max(0, STK_EXPR.indexOf(good ? 'cheer' : bad ? 'sad' : 'smile'));
      const fw = sk.width / n, s = Math.min(artW / fw, artH / sk.height);
      ctx.drawImage(sk, f * fw, 0, fw, sk.height, artX + (artW - fw * s) / 2, artY + artH - sk.height * s, fw * s, sk.height * s);
      drew = true;
    } else {
      const px = await cardImg(`/avatars/${a.ai}_p.png`, false);
      if (px) {
        ctx.imageSmoothingEnabled = false;
        const s = Math.min(artW / px.width, artH / px.height);
        ctx.drawImage(px, artX + (artW - px.width * s) / 2, artY + artH - px.height * s, px.width * s, px.height * s);
        ctx.imageSmoothingEnabled = true;
        drew = true;
      }
    }
  }
  if (!drew) {          // 직접 꾸민 도트
    try {
      const parts = Object.assign({}, a); delete parts.ai;
      const good = ['MAX', 'SSS', 'SS', 'S', 'AA'].includes(rk);
      const sp = avatarSprite(parts, good ? { pose: 'up', eyes: 'happy', mouth: 'open' } : { pose: 'idle' });
      ctx.imageSmoothingEnabled = false;
      const s = Math.floor(Math.min(artW / AV_W, artH / AV_H));
      ctx.drawImage(sp, artX + (artW - AV_W * s) / 2, artY + artH - AV_H * s, AV_W * s, AV_H * s);
      ctx.imageSmoothingEnabled = true;
    } catch { /* 무시 */ }
  }

  // 왼쪽: 등급 · 점수 · 정확도 · 콤보
  const badge = !r.incomplete && RANKS.includes(rk) ? await cardImg(rankImgUrl(rk), false) : null;
  if (badge) drawCardBadge(ctx, badge, rk);
  else drawCardRank(ctx, r.incomplete ? '-' : rk, r.incomplete ? '' : rk, 50, 640);
  ctx.fillStyle = '#fff'; ctx.font = '800 96px Saira, sans-serif';
  ctx.fillText((r.score || 0).toLocaleString(), 60, 760);
  ctx.font = '700 34px "Noto Sans KR", sans-serif'; ctx.fillStyle = 'rgba(233,238,252,.7)';
  ctx.fillText('정확도', 64, 830); ctx.fillText('최대 콤보', 300, 830);
  ctx.font = '800 54px Saira, sans-serif'; ctx.fillStyle = '#fff';
  ctx.fillText(`${(r.acc || 0).toFixed(2)}%`, 60, 892); ctx.fillText(String(r.maxCombo || 0), 296, 892);
  if (!r.incomplete && (ap || r.fc)) {
    ctx.font = 'italic 900 46px Saira, sans-serif';
    const bt = ap ? 'ALL PERFECT' : 'FULL COMBO';
    const bw = ctx.measureText(bt).width + 44;
    const bgc = ctx.createLinearGradient(60, 0, 60 + bw, 0);
    bgc.addColorStop(0, ap ? '#ffd45e' : '#4de1ff'); bgc.addColorStop(1, ap ? '#ff9de0' : '#3f8cff');
    ctx.fillStyle = bgc; cardRound(ctx, 60, 930, bw, 70, 10); ctx.fill();
    ctx.fillStyle = '#0b0618'; ctx.fillText(bt, 82, 983);
  }

  // 판정 개수
  const ks = ['perfect', 'great', 'good', 'miss'];
  const bx = 60, by = 1070, bw2 = (CARD_W - 120 - 30) / 4;
  ks.forEach((k, i) => {
    const x = bx + i * (bw2 + 10);
    ctx.fillStyle = 'rgba(255,255,255,.07)'; cardRound(ctx, x, by, bw2, 110, 12); ctx.fill();
    ctx.fillStyle = JUDGE_COL[k]; ctx.font = '800 24px Saira, sans-serif';
    ctx.fillText(k.toUpperCase(), x + 20, by + 40);
    ctx.fillStyle = '#fff'; ctx.font = '800 48px Saira, sans-serif';
    ctx.fillText(String(c[k] || 0), x + 20, by + 92);
  });

  // 아래: 이름 · 레벨 · 칭호
  const lv = typeof myLevel === 'function' ? myLevel() : 0;
  const title = typeof achTitle === 'function' ? achTitle() : '';
  let nx = 60;
  const ny = 1265;
  if (lv) {
    ctx.font = '800 30px Saira, sans-serif';
    const t = `Lv${lv}`, w = ctx.measureText(t).width + 22;
    ctx.strokeStyle = '#4de1ff'; ctx.lineWidth = 2; cardRound(ctx, nx, ny - 32, w, 42, 6); ctx.stroke();
    ctx.fillStyle = '#4de1ff'; ctx.fillText(t, nx + 11, ny);
    nx += w + 14;
  }
  if (title) {
    ctx.font = '800 28px "Noto Sans KR", sans-serif';
    const legend = typeof achIsLegend === 'function' && achIsLegend(title);
    const t = (legend ? '✦ ' : '') + title, w = ctx.measureText(t).width + 26;
    if (legend) { const tg = ctx.createLinearGradient(nx, 0, nx + w, 0); ['#ff4fd8', '#ffcf4d', '#4dffc3', '#4da6ff'].forEach((col, i) => tg.addColorStop(i / 3, col)); ctx.fillStyle = tg; }
    else ctx.fillStyle = '#ffc83d';
    cardRound(ctx, nx, ny - 32, w, 42, 6); ctx.fill();
    ctx.fillStyle = legend ? '#fff' : '#0b0618'; ctx.fillText(t, nx + 13, ny - 1);
    nx += w + 14;
  }
  ctx.fillStyle = '#fff'; ctx.font = '800 40px "Noto Sans KR", sans-serif';
  ctx.fillText(settings.nick || '이름없음', nx, ny + 2);
  ctx.fillStyle = 'rgba(233,238,252,.45)'; ctx.font = '600 24px "Noto Sans KR", sans-serif'; ctx.textAlign = 'right';
  ctx.fillText('LINKBEAT · 유튜브 링크 리듬게임', CARD_W - 60, ny + 2);
  ctx.textAlign = 'left';
  cardFrame(ctx, (settings.deco || {}).frame);
  return cv;
}
/* 결과 카드 테두리 (상점): 은 · 금 · 네온 · 무지개 · 전설 */
function cardStar(ctx, x, y, ro, ri) {
  for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4 - Math.PI / 2, r = i % 2 ? ri : ro; if (i) ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); else ctx.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r); }
  ctx.closePath();
}
function cardFrame(ctx, id) {
  if (!id || (typeof itemOwned === 'function' && !itemOwned(id))) return;
  const W = CARD_W, H = CARD_H, m = 14;
  ctx.save();
  let st;
  if (id === 'frame_silver' || id === 'frame_gold') {
    st = ctx.createLinearGradient(0, 0, W, H);
    const c = id === 'frame_gold' ? ['#7a5208', '#ffe27a', '#c8901a', '#fff3b8', '#7a5208'] : ['#6b7384', '#f4f7ff', '#9aa3b6', '#ffffff', '#6b7384'];
    c.forEach((x, i) => st.addColorStop(i / (c.length - 1), x));
  } else if (id === 'frame_neon') {
    st = '#4de1ff';
    ctx.shadowColor = '#4de1ff'; ctx.shadowBlur = 30;
  } else if (id === 'frame_dawn') {       // 해돋이 (시즌 3): 새벽 남색 → 분홍 노을 → 금빛 해
    st = ctx.createLinearGradient(0, H, W, 0);
    ['#3b2a7a', '#ff6f91', '#ff9a6b', '#ffd36b', '#fff3c4'].forEach((x, i) => st.addColorStop(i / 4, x));
    ctx.shadowColor = '#ff9a6b'; ctx.shadowBlur = 22;
  } else if (id === 'frame_star') {       // 별자리 (별밤 세트): 보랏빛 → 하양 → 하늘빛
    st = ctx.createLinearGradient(0, 0, W, H);
    ['#8a7dff', '#ffffff', '#7fd6ff', '#b49bff', '#8a7dff'].forEach((x, i) => st.addColorStop(i / 4, x));
    ctx.shadowColor = '#8a7dff'; ctx.shadowBlur = 24;
  } else if (id === 'frame_glass') {      // 유리 (유리 세트): 반투명 하양 + 민트빛
    st = 'rgba(255,255,255,0.75)';
    ctx.shadowColor = '#bff6ff'; ctx.shadowBlur = 20;
  } else if (id === 'frame_ice') {        // 얼음 (시즌 2): 하늘빛 + 서리
    st = ctx.createLinearGradient(0, 0, W, H);
    ['#bfeaff', '#ffffff', '#7fd0ff', '#e8f8ff', '#5ab4ff'].forEach((x, i) => st.addColorStop(i / 4, x));
    ctx.shadowColor = '#9fe0ff'; ctx.shadowBlur = 22;
  } else {
    st = ctx.createLinearGradient(0, 0, W, H);
    ['#ff4fd8', '#ffcf4d', '#4dffc3', '#4da6ff', '#b06bff', '#ff4fd8'].forEach((x, i) => st.addColorStop(i / 5, x));
    if (id === 'frame_legend') { ctx.shadowColor = '#ffcf4d'; ctx.shadowBlur = 24; }
  }
  ctx.strokeStyle = st;
  ctx.lineWidth = id === 'frame_legend' ? 16 : 12;
  cardRound(ctx, m, m, W - m * 2, H - m * 2, 26);
  ctx.stroke();
  ctx.shadowBlur = 0;
  if (id === 'frame_legend' || id === 'frame_gold') {      // 네 귀퉁이 장식
    ctx.fillStyle = id === 'frame_legend' ? '#fff6c8' : '#ffe27a';
    for (const [x, y] of [[m + 8, m + 8], [W - m - 8, m + 8], [m + 8, H - m - 8], [W - m - 8, H - m - 8]]) {
      ctx.beginPath(); ctx.moveTo(x, y - 22); ctx.lineTo(x + 9, y); ctx.lineTo(x, y + 22); ctx.lineTo(x - 9, y); ctx.closePath(); ctx.fill();
    }
  }
  if (id === 'frame_star') {               // 테두리를 따라 이어진 별자리
    const pts = [[m + 70, m], [m + 190, m], [W - m - 120, m], [W - m, m + 160], [W - m, H * 0.55], [W - m - 150, H - m], [m + 120, H - m], [m, H * 0.62], [m, m + 220]];
    ctx.fillStyle = '#ffffff'; ctx.shadowColor = '#b49bff'; ctx.shadowBlur = 14;
    pts.forEach(([x, y], i) => { ctx.beginPath(); cardStar(ctx, x, y, i % 3 ? 9 : 14, i % 3 ? 2.6 : 3.6); ctx.fill(); });
    ctx.shadowBlur = 0;
  } else if (id === 'frame_glass') {       // 안쪽 민트 줄 + 왼쪽 위 반사
    ctx.strokeStyle = 'rgba(143,245,220,0.7)'; ctx.lineWidth = 2;
    cardRound(ctx, m + 10, m + 10, W - m * 2 - 20, H - m * 2 - 20, 20); ctx.stroke();
    const gl = ctx.createLinearGradient(m, m, m + 260, m + 260);
    gl.addColorStop(0, 'rgba(255,255,255,0.75)'); gl.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.strokeStyle = gl; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(m + 4, m + 260); ctx.lineTo(m + 4, m + 30); ctx.quadraticCurveTo(m + 4, m + 4, m + 30, m + 4); ctx.lineTo(m + 260, m + 4); ctx.stroke();
  }
  ctx.restore();
}

let cardBlob = null;
async function openResultCard() {
  if (!lastResult) return;
  const { g, r } = lastResult;
  $('#cardMsg').textContent = '카드를 만드는 중...';
  $('#cardImg').removeAttribute('src');
  if (!$('#cardDlg').open) $('#cardDlg').showModal();
  let cv = await drawResultCard(g, r, true);
  try { cv.toDataURL(); } catch { cv = await drawResultCard(g, r, false); }      // 썸네일 때문에 저장이 막히면 썸네일 없이
  cardBlob = await new Promise((res) => cv.toBlob(res, 'image/png'));
  $('#cardImg').src = URL.createObjectURL(cardBlob);
  const file = new File([cardBlob], 'linkbeat.png', { type: 'image/png' });
  $('#cardShare').classList.toggle('hidden', !(navigator.canShare && navigator.canShare({ files: [file] })));
  $('#cardCopy').classList.toggle('hidden', !(navigator.clipboard && window.ClipboardItem));
  $('#cardMsg').textContent = '저장해서 단톡방에 올려 보세요!';
}
function cardName() {
  const { g, r } = lastResult;
  return `LINKBEAT_${String(g.song.title).replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 40)}_${r.rank}.png`;
}
$('#btnCard').addEventListener('click', openResultCard);
$('#cardClose').addEventListener('click', () => $('#cardDlg').close());
$('#cardSave').addEventListener('click', () => {
  if (!cardBlob) return;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(cardBlob);
  a.download = cardName();
  document.body.appendChild(a); a.click(); a.remove();
  $('#cardMsg').textContent = '저장했어요.';
});
$('#cardShare').addEventListener('click', async () => {
  if (!cardBlob) return;
  try { await navigator.share({ files: [new File([cardBlob], cardName(), { type: 'image/png' })], title: 'LINKBEAT 결과' }); } catch { /* 취소 */ }
});
$('#cardCopy').addEventListener('click', async () => {
  if (!cardBlob) return;
  try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': cardBlob })]); $('#cardMsg').textContent = '복사했어요. 채팅창에 붙여넣기(Ctrl+V) 하면 돼요.'; } catch { $('#cardMsg').textContent = '복사하지 못했어요. 저장을 눌러 주세요.'; }
});
