/* 🎲 조건 랜덤 선곡: 별점 범위·안 해 본 곡·즐겨찾기 같은 조건으로 곡을 뽑아 줌 (곡 목록 위 '🎲 뽑기') */
'use strict';

const PICK_DEF = { lo: 1, hi: 10, any: false, unplayed: false, fav: false, noS: false, short: false };
let pickOpt = { ...PICK_DEF, ...(store.get('pick', null) || {}) };
let pickRecent = [], pickTimer = 0;

/* 조건에 맞는 (곡, 난이도) 목록. any 면 네 난이도 모두에서, 아니면 지금 고른 난이도에서 */
function pickList(o = pickOpt, nl = settings.mode) {
  const out = [], fav = settings.fav || {};
  for (const s of songs) {
    if (o.fav && !fav[s.id]) continue;
    if (o.short && (s.duration || 0) < 90) continue;
    if (o.unplayed && DIFFS.some((d) => myRecord(s, nl, d))) continue;        // '안 해본 곡' 탭과 같은 뜻 (어느 난이도든 쳤으면 뺌)
    for (const d of o.any ? DIFFS : [settings.diff]) {
      if (!countOf(s, nl, d)) continue;
      const st = starOf(s, nl, d);
      if (st < o.lo - 1e-6 || (o.hi < 10 && st > o.hi + 1e-6)) continue;      // 오른쪽 끝(10)은 '10 이상'
      if (o.noS) { const r = myRecord(s, nl, d); if (r && RANKS.indexOf(rankFor(r)) >= RANKS.indexOf('S')) continue; }
      out.push({ id: s.id, diff: d });
    }
  }
  return out;
}
function pickOne(list) {
  const keyOf = (x) => `${x.id}:${x.diff}`;
  const fresh = list.filter((x) => !pickRecent.includes(x.id) && x.id !== selId);      // 방금 뽑은 곡은 되도록 빼고
  const pool = fresh.length ? fresh : list.filter((x) => list.length < 2 || keyOf(x) !== `${selId}:${settings.diff}`);
  const r = pool[Math.floor(Math.random() * pool.length)];
  if (r) pickRecent = [r.id, ...pickRecent.filter((x) => x !== r.id)].slice(0, Math.min(8, Math.floor(songs.length / 2)));
  return r;
}

function renderPick() {
  const o = pickOpt;
  $('#pkLo').value = o.lo; $('#pkHi').value = o.hi;
  $('#pkStar').innerHTML = `★ <b>${o.lo.toFixed(1)}</b> ~ <b>${o.hi >= 10 ? '10 이상' : o.hi.toFixed(1)}</b>`;
  $('#pkRange').style.setProperty('--a', `${(o.lo - 1) / 9 * 100}%`);
  $('#pkRange').style.setProperty('--b', `${(o.hi - 1) / 9 * 100}%`);
  $$('#pickMenu .pk-opt').forEach((b) => { const on = !!o[b.dataset.k]; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
  const L = pickList(), n = new Set(L.map((x) => x.id)).size;
  $('#pkCount').innerHTML = n ? `${settings.mode}키 ${o.any ? '모든 난이도' : PL_DIFF_KO[settings.diff]} · 맞는 곡 <b>${n}곡</b>` : '조건에 맞는 곡이 없어요. 범위를 넓혀 보세요.';
  $('#pkGo').disabled = $('#pkPlay').disabled = !n || !!pickTimer;
  $('#pkPlay').classList.toggle('hidden', !!net.room);
}
function setPick(k, v) { pickOpt[k] = v; store.set('pick', pickOpt); renderPick(); }

function openPick() {
  const m = $('#pickMenu');
  if (!m.classList.contains('hidden')) { m.classList.add('hidden'); return; }
  renderPick();
  popAt(m, $('#btnPick'));
}
$('#btnPick').addEventListener('click', openPick);
$('#pkClose').addEventListener('click', () => $('#pickMenu').classList.add('hidden'));
$('#pkLo').addEventListener('input', (e) => { const v = +e.target.value; if (v > pickOpt.hi) pickOpt.hi = v; setPick('lo', v); });
$('#pkHi').addEventListener('input', (e) => { const v = +e.target.value; if (v < pickOpt.lo) pickOpt.lo = v; setPick('hi', v); });
$('#pickMenu').addEventListener('click', (e) => { const b = e.target.closest('.pk-opt'); if (b) setPick(b.dataset.k, !pickOpt[b.dataset.k]); });
document.addEventListener('click', (e) => { if (!pickTimer && !e.target.closest('#pickMenu, #btnPick')) $('#pickMenu').classList.add('hidden'); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') $('#pickMenu').classList.add('hidden'); });
$('#pickMenu').addEventListener('keydown', (e) => { if (['Enter', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Tab', ' '].includes(e.key)) e.stopPropagation(); });      // 창 안에서 누른 키가 곡 시작·난이도 바꾸기로 가지 않게

/* 뽑기: 제목이 빠르게 돌다가 멈춤 → 그 곡·난이도를 고름 (바로 시작이면 이어서 플레이) */
function doPick(play) {
  const L = pickList();
  if (!L.length || pickTimer) return;
  const hit = pickOne(L);
  if (!hit) return;
  const box = $('#pkSlot'), N = matchMedia('(prefers-reduced-motion: reduce)').matches || L.length < 2 ? 1 : 14;
  const show = (x, fin) => {
    const s = songById(x.id);
    if (!s) return;                      // 뽑는 사이 지워진 곡
    box.className = `pk-slot${fin ? ' fin' : ''}`;
    box.innerHTML = `<img src="https://i.ytimg.com/vi/${esc(x.id)}/default.jpg" alt=""><span><b>${esc(s.title)}</b><small>${esc(artistOf(s))} · ${PL_DIFF_KO[x.diff]}</small></span>${starHtml(starOf(s, settings.mode, x.diff))}`;
  };
  let i = 0;
  const step = () => {
    i++;
    if (i < N) {
      show(L[Math.floor(Math.random() * L.length)], false);
      sfx.tick(0.12, 900 + i * 40);
      pickTimer = setTimeout(step, 45 + i * i * 1.1);
      return;
    }
    show(hit, true);
    sfx.ding();
    pickTimer = setTimeout(() => {
      pickTimer = 0;
      renderPick();
      if (currentScreen !== 'lobby' || !songById(hit.id)) return;
      if (hit.diff !== settings.diff) setDiff(hit.diff);
      if (!view.some((s) => s.id === hit.id)) {        // 탭·검색에 가려진 곡이면 전체 목록으로
        $('#search').value = '';
        const t = $('#listTabs button[data-tab="all"]');
        if (t) t.click();
      }
      select(hit.id, { auto: !play });
      if (play && !net.room) { $('#pickMenu').classList.add('hidden'); playSelected(); }
    }, play ? 900 : 250);
  };
  pickTimer = 1;
  $('#pkGo').disabled = $('#pkPlay').disabled = true;
  step();
}
$('#pkGo').addEventListener('click', () => doPick(false));
$('#pkPlay').addEventListener('click', () => doPick(true));
