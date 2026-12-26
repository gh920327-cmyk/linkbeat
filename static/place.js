/* 🎓 배치고사: 달마다 정해진 시험 곡 4개를 이어 치고, 평균 정확도로 티어를 받음
   - 창(#placeDlg): 과정 고르기 · 시험 곡 · 내 티어 · 순위
   - 치는 동안: 평균 · 예상 티어(#placePanel, 휴대폰 가로는 #placeChip)
   - 곡이 끝나면 결과 화면 위에 진행 띠(#rPlace)와 '다음 곡' 버튼, 네 곡이 끝나면 티어 발표(#placeEnd)
   규칙(점수·다시 치기 횟수·티어)은 모두 서버가 정함 (server.py '배치고사') */
'use strict';

const place = { info: null, run: null, keys: 4, diff: 'normal', tab: 'exam', busy: false, hudT: 0 };
const PL_COURSE_ICO = { easy: '🌱', normal: '🎵', hard: '🔥', extreme: '💀' };
const PL_DIFF_KO = { easy: '쉬움', normal: '보통', hard: '어려움', extreme: '극한' };
const PL_GROUPS = ['iron', 'bronze', 'silver', 'gold', 'plat', 'dia', 'master', 'gm', 'legend'];
const PL_NAMES = ['아이언', '브론즈', '실버', '골드', '플래티넘', '다이아', '마스터', '그랜드마스터', '레전드'];
const plGroup = (t) => t < 18 ? Math.floor(t / 3) : t - 12;
const plNum = (t) => t < 18 ? 3 - (t % 3) : 0;
const plName = (t) => t == null ? '불합격' : `${PL_NAMES[plGroup(t)]}${plNum(t) ? ` ${plNum(t)}` : ''}`;

/* 평균 정확도 → 티어 (서버의 place_tier와 같은 계산) */
function placeTier(diff, avg) {
  const cuts = place.info && place.info.courses[diff];
  if (!cuts || avg < cuts[0][0]) return { tier: null, pt: 0 };
  let i = 0;
  for (let k = 0; k < cuts.length; k++) if (avg >= cuts[k][0]) i = k;
  const lo = cuts[i][0], hi = i + 1 < cuts.length ? cuts[i + 1][0] : 100;
  return { tier: cuts[i][1], pt: Math.min(99, Math.floor((avg - lo) / Math.max(0.01, hi - lo) * 100 + 1e-6)), next: i + 1 < cuts.length ? cuts[i + 1] : null };
}
const plAvg = (res) => { const n = res.length; return n ? Math.floor((2 * res.reduce((s, r) => s + Math.round(r.acc * 100), 0) + n) / (2 * n)) / 100 : 0; };     // 서버의 _place_avg와 같은 계산

/* ------------------------------------------------------------ 티어 문장 그림 (SVG) — 위로 갈수록 날개·보석·왕관이 붙음 */
const PL_COL = {      // 밝은색 · 중간 · 어두운색 · 안쪽 바탕
  iron: ['#c9ced9', '#858d9e', '#454b59', '#252a35'], bronze: ['#f7c79b', '#c27a43', '#70391a', '#34190c'], silver: ['#ffffff', '#b4c0d2', '#66738a', '#28303f'],
  gold: ['#fff4b5', '#ffc02e', '#a86400', '#3d2300'], plat: ['#dcfff6', '#43d6bd', '#0d7d72', '#04332f'], dia: ['#e6f3ff', '#5cabff', '#1b55c4', '#0a1f52'],
  master: ['#f4e2ff', '#b26bff', '#6420bf', '#270b50'], gm: ['#ffe0dc', '#ff5a5f', '#a80f2c', '#430512'], legend: ['#ffffff', '#ffd86b', '#ff6fb5', '#1c1040'],
};
let plSvgN = 0;
function tierSvg(t, cls = '') {
  const none = t == null, g = none ? 0 : plGroup(t), k = PL_GROUPS[g], c = PL_COL[k], id = `pt${++plSvgN}`, n = none ? 0 : plNum(t);
  const leg = k === 'legend';
  const stops = leg ? '<stop offset="0" stop-color="#ff7ad9"/><stop offset=".3" stop-color="#ffe27a"/><stop offset=".55" stop-color="#6dffd0"/><stop offset=".78" stop-color="#74b8ff"/><stop offset="1" stop-color="#c78bff"/>'
    : `<stop offset="0" stop-color="${c[0]}"/><stop offset=".5" stop-color="${c[1]}"/><stop offset="1" stop-color="${c[2]}"/>`;
  // 날개: 실버부터 1장 → 플래티넘 2장 → 마스터 3장
  const wn = g < 2 ? 0 : g < 4 ? 1 : g < 6 ? 2 : 3;
  let wings = '';
  for (let i = 0; i < wn; i++) {
    const y = 34 + i * 15, len = 30 - i * 6 + (g - 2) * 1.6;
    const d = `M27 ${y + 4} L${27 - len} ${y - 14 + i * 3} L${27 - len + 9} ${y + 5} L27 ${y + 17} Z`;
    wings += `<path d="${d}" fill="url(#${id}m)" stroke="${c[2]}" stroke-width="1.4" stroke-linejoin="round"/><path d="${d}" transform="matrix(-1 0 0 1 120 0)" fill="url(#${id}m)" stroke="${c[2]}" stroke-width="1.4" stroke-linejoin="round"/>`;
  }
  const crown = g >= 6 ? `<path d="M40 20 L36 1 L49 10 L60 -4 L71 10 L84 1 L80 20 Z" fill="url(#${id}m)" stroke="${c[2]}" stroke-width="1.6" stroke-linejoin="round"/><circle cx="60" cy="10" r="3.4" fill="${g === 8 ? '#fff' : c[0]}"/>`
    : g >= 3 ? `<path d="M60 0 L67 9 L60 18 L53 9 Z" fill="url(#${id}m)" stroke="${c[2]}" stroke-width="1.4"/>` : '';
  const roman = { 1: [60], 2: [53, 67], 3: [47, 60, 73] }[n] || [];
  const mark = none ? `<text x="60" y="71" text-anchor="middle" font-size="34" font-weight="900" fill="#8d95a8">?</text>`
    : n ? roman.map((x) => `<rect x="${x - 4}" y="43" width="8" height="30" rx="2" fill="url(#${id}m)" stroke="${c[2]}" stroke-width="1"/>`).join('')
      + `<path d="M${roman[0] - 9} 40 H${roman[roman.length - 1] + 9} M${roman[0] - 9} 76 H${roman[roman.length - 1] + 9}" stroke="${c[1]}" stroke-width="3" stroke-linecap="round"/>`
      : k === 'master' ? `<path d="M60 36 L79 57 L60 82 L41 57 Z" fill="url(#${id}m)" stroke="${c[0]}" stroke-width="1.6"/><path d="M60 36 L67 57 L60 82 L53 57 Z M41 57 H79" fill="rgba(255,255,255,.28)" stroke="${c[0]}" stroke-width="1"/>`
        : `<path d="M60 33 L67.5 50 L86 52 L72 64.5 L76.5 83 L60 73 L43.5 83 L48 64.5 L34 52 L52.5 50 Z" fill="url(#${id}m)" stroke="${leg ? '#fff' : c[0]}" stroke-width="1.6" stroke-linejoin="round"/>`;
  return `<svg class="pl-tier t-${none ? 'none' : k} ${cls}" viewBox="-8 -8 136 124" role="img" aria-label="${plName(t)}">`
    + `<defs><linearGradient id="${id}m" x1="0" y1="0" x2="${leg ? 1 : 0.25}" y2="1">${stops}</linearGradient><radialGradient id="${id}b" cx=".5" cy=".35" r=".8"><stop offset="0" stop-color="${leg ? '#4a2f8f' : c[2]}" stop-opacity=".95"/><stop offset="1" stop-color="${c[3]}"/></radialGradient></defs>`
    + `${wings}<path d="M60 12 L98 33 V74 L60 104 L22 74 V33 Z" fill="url(#${id}m)" stroke="${c[2]}" stroke-width="2" stroke-linejoin="round"/>`
    + `<path d="M60 21 L90 38 V70 L60 94 L30 70 V38 Z" fill="url(#${id}b)" stroke="${c[2]}" stroke-width="1.4" stroke-linejoin="round"/>`
    + `<path d="M60 21 L90 38 L30 70 V38 Z" fill="#fff" opacity=".09"/>${mark}${crown}</svg>`;
}

/* ------------------------------------------------------------ 로비 버튼 */
function renderPlaceBar() {
  const b = $('#gbPlace');
  if (!b) return;
  const P = myGrow && myGrow.place;
  b.classList.toggle('hidden', !P);
  if (!P) return;
  const me = P.me;
  b.classList.toggle('run', P.run != null);
  b.innerHTML = `${tierSvg(me ? me.tier : null, me && me.old ? 'old' : '')}<span class="gp-h">🎓 배치고사</span>`
    + `<b>${P.run != null ? `이어서 치기 ${P.run}/4` : me && !me.old ? esc(plName(me.tier)) : '시험 보기'}</b>`;
  b.title = me ? `${me.old ? '지난 시즌' : P.season} ${plName(me.tier)} · 평균 ${me.acc.toFixed(2)}% · 눌러서 배치고사 열기` : `${P.season} 배치고사 — 네 곡을 이어 치고 티어를 받아 보세요`;
}
$('#gbPlace').addEventListener('click', () => openPlace());

/* ------------------------------------------------------------ 창 */
async function openPlace() {
  if (typeof loggedIn !== 'function' || !loggedIn()) { toast('배치고사는 로그인하면 볼 수 있어요.'); return; }
  const dlg = $('#placeDlg');
  if (!place.info) $('#plBody').innerHTML = '<p class="muted">불러오는 중...</p>';
  if (!dlg.open) dlg.showModal();
  try {
    place.info = await api('/place');
    place.run = place.info.run;
    if (place.run && place.run.live && store.get('placeFresh', '') === `${place.run.id}:${place.run.res.length}`) {      // 영상 오류였는데 그때 못 알린 곡: 지금 알림
      if (await placeCall('cancel', { idx: place.run.res.length })) store.set('placeFresh', '');
    }
    if (place.run) { place.keys = place.run.keys; place.diff = place.run.diff; }
    else if (!place.opened) { place.keys = settings.mode === 6 ? 6 : 4; if (DIFFS.includes(settings.diff)) place.diff = settings.diff; }
    place.opened = true;
    renderPlace();
  } catch (e) { $('#plBody').innerHTML = `<p class="muted">불러오지 못했어요 (${esc(e.message)})</p>`; }
}
$('#plClose').addEventListener('click', () => $('#placeDlg').close());

const plRange = (diff) => { const c = place.info.courses[diff]; return [c[0][1], c[c.length - 1][1]]; };
function renderPlace() {
  const I = place.info;
  if (!I) return;
  const K = I.keys[place.keys], run = place.run, S = I.season;
  $('#plSeason').textContent = `${S.name} · ${S.month}`;
  $('#plLeft').textContent = `${fmtDur(S.endsIn)} 남음${S.early ? ' · 1월 시즌을 미리 열었어요' : ''}`;
  $$('#plKeys button').forEach((b) => { b.classList.toggle('on', +b.dataset.k === place.keys); b.disabled = !!run && +b.dataset.k !== run.keys; });
  $$('#plTabs button').forEach((b) => b.classList.toggle('on', b.dataset.t === place.tab));
  const me = K.me;
  $('#plMe').innerHTML = `${tierSvg(me ? me.tier : null)}<div class="pm-t"><small>${place.keys}키 · 내 티어</small><b>${me ? esc(plName(me.tier)) : '아직 없음'}</b>`
    + `<span class="pm-bar"><i style="width:${me ? me.pt : 0}%"></i></span>`
    + `<small class="muted">${me ? `${me.pt}점 · 평균 ${me.acc.toFixed(2)}% · ${PL_DIFF_KO[me.diff]} 과정${K.rank ? ` · ${K.rank}위` : ''}` : '과정을 골라 네 곡을 쳐 보세요'}</small>`
    + `${K.prev ? `<small class="muted">지난 시즌: ${esc(plName(K.prev.tier))}</small>` : ''}</div>`;
  $('#plBody').innerHTML = place.tab === 'rank' ? placeRankHtml(K) : placeExamHtml(I, K, run);
}
function placeExamHtml(I, K, run) {
  if (!K.songs.length) return '<p class="muted pl-none">시험을 보려면 네 난이도가 모두 있는 곡이 4개 이상 있어야 해요.</p>';
  const diff = run ? run.diff : place.diff;
  const courses = DIFFS.map((d) => {
    const [a, b] = plRange(d), best = K.byDiff[d];
    return `<button type="button" class="pc${d === diff ? ' on' : ''}" data-d="${d}"${run && d !== run.diff ? ' disabled' : ''}><span class="pc-n">${PL_COURSE_ICO[d]} ${PL_DIFF_KO[d]}</span>`
      + `<span class="pc-r">${tierSvg(a)}<i>~</i>${tierSvg(b)}</span><small>${esc(plName(a))} ~ ${esc(plName(b))}</small>`
      + `<small class="pc-b">${best ? `내 최고 ${best.acc.toFixed(2)}% · ${esc(plName(best.tier))}` : '&nbsp;'}</small></button>`;
  }).join('');
  const list = (run ? run.songs.map((r) => K.songs.find((s) => s.id === r.id) || { id: r.id, title: (songById(r.id) || {}).title || '지워진 곡', artist: artistOf(songById(r.id)), ai: r.ai, stars: {}, duration: (songById(r.id) || {}).duration || 0 }) : K.songs);
  const songsH = list.map((s, i) => {
    const r = run && run.res[i], now = run && i === run.res.length;
    return `<li class="${r ? 'done' : ''}${now ? ' now' : ''}"><span class="ps-i">${r ? '✓' : i + 1}</span><img src="https://i.ytimg.com/vi/${esc(s.id)}/default.jpg" alt="" loading="lazy">`
      + `<span class="ps-t"><b>${esc(s.title)}</b><small>${esc(s.artist || '')}${s.duration ? ` · ${fmtTime(s.duration)}` : ''}</small></span><span class="ps-s">${s.ai ? '<span class="tag ai-tag">AI 채보</span>' : ''}${s.stars[diff] ? starHtml(s.stars[diff]) : ''}</span>`
      + `<span class="ps-r">${r ? `${r.acc.toFixed(2)}%${r.fc ? ' <em>FC</em>' : ''}` : now ? (run.live ? '치다가 나감' : '다음 차례') : ''}</span></li>`;
  }).join('');
  let act;
  if (run) {
    const done = run.res.length, left = run.retry;
    const warn = run.live ? `<p class="small warn">치다가 나간 곡이 있어요. ${left ? '이어서 치면 \'다시 치기\' 한 번을 써요.' : '다시 치기를 이미 써서, 이 시험은 여기까지예요. 새로 시작해 주세요.'}</p>` : '';
    act = `${warn}<div class="pa-row">${done < 4 ? (run.live && !left ? '' : `<button type="button" class="primary" data-act="go">이어서 치기 (${done + 1}번째 곡)</button>`) : '<button type="button" class="primary" data-act="finish">시험 결과 보기</button>'}`
      + `<button type="button" class="ghost" data-act="quit">그만두고 새로 시작</button><span class="muted small">지금까지 평균 ${done ? plAvg(run.res).toFixed(2) + '%' : '–'} · 다시 치기 ${left}번 남음</span></div>`;
  } else act = `<div class="pa-row"><button type="button" class="primary" data-act="start">${PL_COURSE_ICO[diff]} ${PL_DIFF_KO[diff]} 과정 시험 시작</button><span class="muted small">약 ${Math.round(list.reduce((s, x) => s + (x.duration || 0), 0) / 60)}분 · 몇 번이든 볼 수 있고 가장 높은 티어가 남아요</span></div>`;
  const cuts = I.courses[diff].map(([a, t]) => `<span>${tierSvg(t)}<b>${a}%</b></span>`).join('');
  return `<div class="pc-row">${courses}</div><ol class="ps-list">${songsH}</ol>${act}`
    + `<details class="pl-how"><summary>${PL_DIFF_KO[diff]} 과정 합격 기준과 규칙</summary><div class="pl-cuts">${cuts}</div>`
    + `<p class="muted small">네 곡 평균 정확도로 티어가 정해져요. 시험 곡은 이번 시즌 동안 모두에게 같아요. 한 시험에서 한 곡만 다시 칠 수 있고, 치다가 나가도 그 한 번을 써요(첫 노트 전에 나가면 괜찮아요). 레인 랜덤과 고스트는 꺼지고 미러는 쓸 수 있어요.</p>`
    + `<p class="muted small">시즌마다 처음 오른 티어 묶음 보상: ${PL_NAMES.map((n, i) => `<span class="${I.got.includes(i) ? 'pz got' : 'pz'}">${n} ${I.prize[i]}♪</span>`).join(' ')}</p></details>`;
}
function placeRankHtml(K) {
  if (!K.top.length) return '<p class="muted pl-none">이번 시즌은 아직 아무도 시험을 보지 않았어요. 첫 번째로 도전해 보세요!</p>';
  return `<ol class="pr-list">${K.top.map((r, i) => `<li class="${r.me ? 'me' : ''}"><span class="lg-r">${i < 3 ? MEDALS[i + 1] : i + 1}</span>${tierSvg(r.tier)}<span class="pr-n">${nameDeco(r, r.nick)}</span>`
    + `<span class="pr-t"><b>${esc(plName(r.tier))}</b><small>${r.pt}점</small></span><span class="pr-a">${r.acc.toFixed(2)}%<small>${PL_DIFF_KO[r.diff]} 과정</small></span></li>`).join('')}</ol>`;
}
$('#plKeys').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b && !b.disabled) { place.keys = +b.dataset.k; renderPlace(); } });
$('#plTabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { place.tab = b.dataset.t; renderPlace(); } });
$('#plBody').addEventListener('click', (e) => {
  const c = e.target.closest('.pc');
  if (c && !c.disabled) { place.diff = c.dataset.d; renderPlace(); return; }
  const a = e.target.closest('[data-act]');
  if (!a) return;
  if (a.dataset.act === 'start') placeStart();
  else if (a.dataset.act === 'go') placeNext();
  else if (a.dataset.act === 'finish') placeFinish();
  else if (a.dataset.act === 'quit' && confirm('지금 보는 시험을 그만둘까요? 지금까지 친 곡은 시험 점수로 남지 않아요. (평소 기록은 그대로 있어요)')) placeCall('quit').then(() => { renderPlace(); loadMe(); });
});

/* ------------------------------------------------------------ 시험 진행 */
async function placeCall(act, body = {}) {
  if (place.busy) return null;
  place.busy = true;
  try {
    const j = await api(`/place/${act}`, { method: 'POST', body: { ...(place.run ? { run: place.run.id } : {}), ...body } });
    place.run = j.run;
    return j;
  } catch (e) {
    toast(e.message, 3500);
    if ($('#placeDlg').open) setTimeout(openPlace, 50);      // 다른 창에서 끝난 시험이면 지금 상태로 다시
    return null;
  } finally { place.busy = false; }
}
async function placeStart() {
  if (net.room) { toast('방에서 나온 뒤에 시험을 볼 수 있어요.'); return; }
  const j = await placeCall('start', { keys: place.keys, diff: place.diff });
  if (j) placeNext();
}
/* 다음 차례 곡 시작. left: 치다가 멈춤 메뉴에서 '다시 치기'를 누름 (치다가 나간 곡이면 서버가 다시 치기 한 번을 씀) */
async function placeNext(left = false) {
  if (place.starting) return;            // 곡을 불러오는 사이 또 눌러도 한 번만
  place.starting = true;
  let ok = false;
  for (const b of [$('#btnPlNext'), $('#btnPlRetry')]) b.disabled = true;
  try { ok = await placeStartSong(left); } finally { place.starting = false; for (const b of [$('#btnPlNext'), $('#btnPlRetry')]) b.disabled = false; }
  if (!ok && currentScreen === 'game' && !(game && game.phase !== 'aborted')) {      // 시작하지 못했는데 게임 화면에 남았으면 로비로
    placeHudStop();
    backFromGame();
    openPlace();
  }
}
async function placeStartSong(left) {
  if (net.room) { toast('방에서 나온 뒤에 시험을 볼 수 있어요.'); return false; }
  const fresh = !!place.run && store.get('placeFresh', '') === `${place.run.id}:${place.run.res.length}`;      // 영상 오류였는데 서버에 못 알린 곡
  const j = await placeCall('play', { left: !!left, fresh });
  if (!j) return false;
  store.set('placeFresh', '');
  if (j.over || !j.run) {
    toast('다시 치기를 모두 써서 이번 시험은 끝났어요. 새로 도전해 보세요.', 4000);
    if (currentScreen !== 'game') openPlace();
    return false;
  }
  if (j.usedRetry) toast('다시 치기 한 번을 썼어요.');
  if (!place.info) { try { place.info = await api('/place'); } catch { /* 예상 티어만 안 보임 */ } }
  const run = j.run, i = run.res.length, s = run.songs[i];
  $('#placeDlg').close();
  if ($('#placeEnd').open) $('#placeEnd').close();
  const pl = { run: run.id, idx: i, began: false };
  await startSolo(s.id, run.diff, run.keys, null, null, { ai: !!s.ai, place: pl });
  if (!pl.began && currentScreen === 'lobby') openPlace();       // 곡을 못 불러옴 (첫 노트를 치기 전이라 세지 않음)
  return pl.began;
}
/* 치다가 나감 (멈춤 메뉴 · 영상 오류) */
async function placeExit(g) {
  placeHudStop();
  backFromGame();
  if (g && g.abortMsg) {                          // 영상 문제면 안 친 것으로 (지금 못 알리면 기억했다가 다음에 알림)
    if (g.judged) { store.set('placeFresh', `${g.place.run}:${g.place.idx}`); if (await placeCall('cancel', { idx: g.place.idx })) store.set('placeFresh', ''); }
  } else if (!g || !g.judged) { /* 첫 노트 전에 나감: 세지 않음 */ } else if (place.run && place.run.retry > 0) await placeLive(g, true);
  else if (place.run) { await placeCall('quit'); toast('이번 시험은 여기서 끝났어요. 언제든 새로 볼 수 있어요.', 3500); }
  await openPlace();
  loadMe();
}
/* 첫 노트를 친 순간 서버에 알림 → 이제부터 새로고침·창 닫기로 나가도 다시 치기를 씀 */
async function placeLive(g, wait = false) {
  if (g.place.live && !wait) return;
  g.place.live = true;
  try { const j = await api('/place/live', { method: 'POST', body: { run: g.place.run, idx: g.place.idx } }); if (j.run && place.run && j.run.id === place.run.id) place.run = j.run; } catch { g.place.live = false; }
}
/* 멈춤 메뉴 (game.js pause에서 부름) */
function placePauseMenu(g) {
  const left = place.run ? place.run.retry : 0, fresh = !g.judged;
  const quit = () => { hideOverlay(); g.destroy(); placeExit(g); };
  overlay('일시정지', fresh ? '아직 첫 노트 전이라 나가도 괜찮아요.' : left ? '지금 나가면 이 곡은 처음부터 다시 쳐야 하고, 다시 치기 한 번을 써요.' : '다시 치기를 이미 썼어요. 지금 나가면 이번 시험은 끝나요.', [
    ['계속하기', () => g.resume(), 'primary'],
    ...(left && !fresh ? [['이 곡 다시 치기 (1번 남음)', () => { hideOverlay(); g.destroy(); placeNext(true); }]] : []),
    ['나가기', quit],
  ]);
}

/* ------------------------------------------------------------ 치는 동안: 평균 · 예상 티어 */
function placeHud(g) {
  const run = place.run;
  if (!g || !g.place || !run) return;
  if (g.judged && !g.place.live && g.phase === 'playing') placeLive(g);
  const res = run.res, n = g.judged, part = n >= 8 ? [...res, { acc: g.acc() }] : res;
  const avg = plAvg(part), e = part.length ? placeTier(run.diff, avg) : null;
  const key = `${run.id}-${res.length}-${e ? e.tier : 'x'}`;
  const box = $('#placePanel'), chip = $('#placeChip');
  if (box.dataset.key !== key) {
    const up = box.dataset.key && box.dataset.key.startsWith(`${run.id}-`);
    box.dataset.key = key;
    box.innerHTML = `<div class="pp-e">${tierSvg(e ? e.tier : null)}</div><div class="pp-t"><small>🎓 ${res.length + 1}/4곡 · ${PL_DIFF_KO[run.diff]} 과정</small><b>${e ? esc(plName(e.tier)) : '예상 티어'}</b><span class="pp-a"></span></div>`
      + `<div class="pp-d">${[0, 1, 2, 3].map((i) => `<i class="${i < res.length ? 'done' : i === res.length ? 'now' : ''}">${res[i] ? res[i].acc.toFixed(1) : i === res.length ? '♪' : ''}</i>`).join('')}</div>`;
    chip.innerHTML = `${tierSvg(e ? e.tier : null)}<b>${e ? esc(plName(e.tier)) : `${res.length + 1}/4곡`}</b>`;
    if (up && e) { box.classList.remove('bump'); void box.offsetWidth; box.classList.add('bump'); }
  }
  const nx = e && e.next ? ` · ${plName(e.next[1])}까지 ${Math.max(0.01, e.next[0] - avg).toFixed(2)}%` : '';
  $('.pp-a', box).textContent = part.length ? `평균 ${avg.toFixed(2)}%${nx}` : '노트를 치면 나와요';
}
function placeHudStart(g) {
  place.starting = false;                // 게임 화면으로 넘어옴
  placeHudStop();
  $('#placePanel').dataset.key = '';
  $('#screen-game').classList.add('placing');
  placeHud(g);
  place.hudT = setInterval(() => { if (game !== g || currentScreen !== 'game') { placeHudStop(); return; } placeHud(g); }, 400);
}
function placeHudStop() { clearInterval(place.hudT); place.hudT = 0; $('#screen-game').classList.remove('placing'); }

/* ------------------------------------------------------------ 곡 하나가 끝난 결과 화면 */
function placeResult(g, r, res) {       // res: 서버 답 (아직이면 undefined, 못 보냈으면 null)
  const box = $('#rPlace'), on = !!(g && g.place);
  box.classList.toggle('hidden', !on);
  for (const id of ['#btnPlNext', '#btnPlRetry']) $(id).classList.toggle('hidden', true);
  if (!on) return;
  for (const id of ['#btnRetry', '#btnResRank', '#btnChal']) $(id).classList.add('hidden');
  $('#btnToLobby').textContent = '나중에 이어서';
  const got = res && res.place;
  if (got && got.run) place.run = got.run;
  const run = place.run, ok = !!(got && got.run && got.run.res.length > g.place.idx);        // 서버가 이 곡을 적었나 (다시 보내서 '이미 있음'이어도)
  const bad = res === null || (res && !got), lost = got && !ok;
  const view = ok ? got.run.res : run ? [...run.res.slice(0, g.place.idx), { acc: r.acc, fc: r.fc }] : [];
  const avg = plAvg(view), diff = g.diff, e = placeTier(diff, avg), done = view.length >= 4;
  box.innerHTML = `<div class="rp-e">${tierSvg(e.tier)}</div><div class="rp-m"><small>🎓 배치고사 ${PL_DIFF_KO[diff]} 과정 · ${view.length}/4곡</small><b>${done ? '네 곡을 모두 쳤어요!' : `예상 티어 ${esc(plName(e.tier))}`}</b>`
    + `<small class="muted">${lost ? '<span class="warn">이 시험은 이미 끝났거나 차례가 맞지 않아 점수로 세지 못했어요.</span>' : bad ? '<span class="warn">기록을 보내지 못했어요.</span> <button type="button" class="small-btn" id="rpSend">다시 보내기</button>' : `평균 ${avg.toFixed(2)}%${e.next && !done ? ` · ${esc(plName(e.next[1]))}까지 ${(e.next[0] - avg).toFixed(2)}%` : ''}`}</small></div>`
    + `<ol class="rp-l">${[0, 1, 2, 3].map((i) => `<li class="${view[i] ? 'done' : ''}${i === g.place.idx ? ' now' : ''}"><i>${i + 1}</i>${view[i] ? `${view[i].acc.toFixed(2)}%` : '–'}</li>`).join('')}</ol>`;
  if (!ok) return;           // 서버가 적은 다음에만 다음 곡으로
  const nx = $('#btnPlNext'), rt = $('#btnPlRetry');
  nx.textContent = done ? '🎓 시험 결과 보기' : `다음 곡 ▶ (${view.length + 1}/4)`;
  nx.classList.remove('hidden');
  if (run && run.retry > 0) rt.classList.remove('hidden');
}
async function placeResend() {
  const g = lastResult && lastResult.g, b = $('#rpSend');
  if (!g || !g.scoreBody || place.sending) return;
  place.sending = true;
  if (b) { b.disabled = true; b.textContent = '보내는 중...'; }
  try { const res = await api('/scores', { method: 'POST', body: g.scoreBody }), r = lastResult.r; if (typeof growOnResult === 'function') growOnResult(g, r, res); placeResult(g, r, res); }
  catch (e) { toast(`아직 보낼 수 없어요 (${e.message})`); if (b) { b.disabled = false; b.textContent = '다시 보내기'; } } finally { place.sending = false; }
}
$('#rPlace').addEventListener('click', (e) => { if (e.target.closest('#rpSend')) placeResend(); });
$('#btnPlNext').addEventListener('click', () => { if (place.run && place.run.res.length >= 4) placeFinish(); else placeNext(); });
$('#btnPlRetry').addEventListener('click', async () => {
  if (!confirm('방금 친 곡을 다시 칠까요? 방금 점수는 시험에서 빠지고, 이번 시험에서는 더 다시 칠 수 없어요.')) return;
  const j = await placeCall('retry');
  if (j) placeNext();
});

/* ------------------------------------------------------------ 티어 발표 */
async function placeFinish() {
  const j = await placeCall('finish');
  if (!j) return;
  if ($('#placeDlg').open) $('#placeDlg').close();
  const D = $('#placeEnd'), diff = j.diff, was = j.old ? j.old.tier : null, up = j.best && (was == null || j.tier > was);
  const info = place.info && place.info.keys[j.keys], title = (id) => { const s = info && info.songs.find((x) => x.id === id); return s ? s.title : (songById(id) || {}).title || id; };
  const nx = placeTier(diff, j.avg).next;
  D.className = `place-end g-${j.tier == null ? 'none' : PL_GROUPS[plGroup(j.tier)]}${up ? ' up' : ''}${up && was != null ? ' had' : ''}`;
  $('#peBody').innerHTML = `<small class="pe-h">🎓 ${j.keys}키 ${PL_DIFF_KO[diff]} 과정 결과</small>`
    + `<div class="pe-stage"><span class="pe-rays"></span>${up && was != null ? `<span class="pe-old">${tierSvg(was)}</span>` : ''}<span class="pe-new">${tierSvg(j.tier)}</span></div>`
    + `<b class="pe-name">${esc(plName(j.tier))}</b><p class="pe-sub">${j.tier == null ? `합격선(평균 ${place.info ? place.info.courses[diff][0][0] : 65}%)에 못 미쳤어요.${diff !== 'easy' ? '<br>한 단계 쉬운 과정부터 도전해 보세요.' : ''}` : up ? (was == null ? '이번 시즌 첫 티어예요!' : `${esc(plName(was))}에서 승급했어요!`)
      : j.best ? `${j.pt}점으로 최고 기록을 올렸어요!` : `내 최고는 ${esc(plName(was))}예요. 가장 높은 티어가 남아요.`}</p>`
    + `<ol class="pe-l">${j.res.map((r, i) => `<li><span>${esc(title(j.songs[i].id))}</span><b>${r.acc.toFixed(2)}%</b></li>`).join('')}</ol>`
    + `<div class="pe-sum"><span>평균 <b>${j.avg.toFixed(2)}%</b></span>${j.tier != null ? `<span>티어 점수 <b>${j.pt}점</b></span>` : ''}${j.best && j.rank ? `<span>이번 시즌 <b>${j.rank}위</b> / ${j.total}명</span>` : ''}</div>`
    + `${nx ? `<p class="muted small">다음 티어 ${esc(plName(nx[1]))}까지 평균 ${(nx[0] - j.avg).toFixed(2)}% 남았어요.</p>` : j.tier != null && diff !== 'extreme' ? `<p class="muted small">이 과정의 가장 높은 티어예요. 더 올리려면 ${PL_DIFF_KO[DIFFS[DIFFS.indexOf(diff) + 1]]} 과정에 도전해 보세요!</p>` : ''}`
    + `${j.coins ? `<p class="pe-coin">처음 오른 티어 보상 <b>+${fmtN(j.coins)}♪</b></p>` : ''}`;
  if (!D.open) D.showModal();
  if (up) { setTimeout(() => sfx.ding(), was != null ? 950 : 350); if (currentScreen === 'result' && typeof startConfetti === 'function') setTimeout(() => startConfetti(plGroup(j.tier) >= 6), was != null ? 950 : 350); }
  loadMe();
}
function placeEndClose(reopen) {
  $('#placeEnd').close();
  if (currentScreen !== 'lobby') { game = null; backFromGame(); }
  if (reopen) openPlace();
}
$('#peOk').addEventListener('click', () => placeEndClose(false));
$('#peAgain').addEventListener('click', () => placeEndClose(true));
$('#placeEnd').addEventListener('cancel', (e) => { e.preventDefault(); placeEndClose(false); });

/* 프로필 카드 칩 */
function placeChipHtml(j) {
  const p = j && j.grow && j.grow.place;
  if (!p) return '';
  return `<span class="pl-chip pt${p.old ? ' old' : ''}" title="${p.old ? '지난 시즌' : '이번 시즌'} 배치고사 · ${p.keys}키 ${PL_DIFF_KO[p.diff]} 과정 평균 ${(+p.acc).toFixed(2)}%"><small>${p.old ? '지난 시즌' : '배치고사'}</small>${tierSvg(p.tier)}<b>${esc(plName(p.tier))}</b></span>`;
}
