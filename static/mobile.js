/* ============================================================ 📱 휴대폰
   앱으로 설치(홈 화면 아이콘) · 플레이할 때 전체 화면 · 플레이 중 화면 꺼짐 방지 · 가로 화면 안내
   컴퓨터(터치 화면이 아닌 기기)에서는 아무것도 하지 않음 */
const mob = { prompt: null, lock: null };
const mobInstalled = () => matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches || navigator.standalone === true;
const mobIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const mobShort = () => isTouch && innerWidth > innerHeight && innerHeight < 520;   // 휴대폰 가로 화면

window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); mob.prompt = e; mobRender(); });
window.addEventListener('appinstalled', () => {
  mob.prompt = null;
  mobRender();
  toast('앱으로 설치했어요. 홈 화면의 링크비트 아이콘으로 열면 돼요.');
});

function mobRender() {
  $('#mobBox').classList.toggle('hidden', !isTouch);
  if (!isTouch) return;
  $('#mobInstall').classList.toggle('hidden', mobInstalled());
  $('#mobFullRow').classList.toggle('hidden', mobInstalled() || !document.documentElement.requestFullscreen);
  $('#mobFull').value = settings.playFull === false ? '0' : '1';
}

$('#mobInstall').addEventListener('click', async () => {
  if (mob.prompt) {                                     // 안드로이드 크롬: 설치 창을 바로 띄움
    const p = mob.prompt;
    mob.prompt = null;
    try { p.prompt(); await p.userChoice; } catch { /* 무시 */ }
    mobRender();
    return;
  }
  const how = $('#mobHow');                             // 설치 창을 띄울 수 없는 브라우저: 직접 하는 방법
  how.textContent = mobIOS
    ? '사파리 아래쪽 공유 버튼(네모에 위 화살표) → "홈 화면에 추가"를 누르세요.'
    : '크롬 오른쪽 위 ⋮ 메뉴 → "홈 화면에 추가" 또는 "앱 설치"를 누르세요. (삼성 인터넷은 아래 ≡ 메뉴 → "현재 페이지 추가" → 홈 화면)';
  how.classList.remove('hidden');
});
$('#mobFull').addEventListener('change', (e) => { settings.playFull = e.target.value === '1'; saveSettings(); });
$('#settingsDlg').addEventListener('close', () => $('#mobHow').classList.add('hidden'));

/* 플레이 시작 탭(손가락으로 누른 순간이라야 전체 화면·화면 켜 두기가 허락됨) */
function mobPlayStart() {
  if (!isTouch) return;
  const el = document.documentElement;
  if (settings.playFull !== false && !mobInstalled() && !document.fullscreenElement && el.requestFullscreen) {
    try { el.requestFullscreen({ navigationUI: 'hide' }).catch(() => {}); } catch { /* 무시 */ }
  }
  mobWake();
}
function mobWake() {
  if (!isTouch || mob.lock || !navigator.wakeLock || document.visibilityState !== 'visible') return;
  navigator.wakeLock.request('screen').then((l) => {
    mob.lock = l;
    l.addEventListener('release', () => { if (mob.lock === l) mob.lock = null; });
  }).catch(() => {});
}
function mobPlayEnd() {
  if (mob.lock) { mob.lock.release().catch(() => {}); mob.lock = null; }
}
document.addEventListener('visibilitychange', () => {   // 다른 앱 갔다 오면 화면 켜 두기가 풀리므로 플레이 중이면 다시
  if (document.visibilityState === 'visible' && currentScreen === 'game') mobWake();
});

/* 시작 전 '탭해서 시작' 창에 붙일 안내 */
function mobTapNote() {
  return mobShort() ? '📱 휴대폰을 세로로 돌리면 노트가 더 길게 보여요' : '';
}

mobRender();
