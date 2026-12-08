"""
새 AI(Mapperatorinator) 채보 — 지금 쓰는 MuG 도구·MuG 채보(out 폴더)는 그대로 두고, 새 AI로 만든 건 out_mapper 에 따로
 - --try <링크>     : 곡 하나를 새 AI로 만들어서 그 곡의 AI 채보로 올림
 - --all [--skip ..]: 서버의 곡 전부 (이미 새 AI로 만든 곡·지정 곡 빼고). 중간에 꺼도 다시 실행하면 이어서
 - --all-undo       : --all 로 바꾼 곡을 전부 원래 MuG 채보(out 폴더)로 다시 올림
 - --resend <링크>  : 새 AI로 만들어 둔 걸 다시 올림
 - --dry <링크>     : 시험 — 곡 하나를 지금 방식으로 만들어 보기만 함 (게임에는 안 올림), 걸린 시간을 예전 기록과 비교
 빠른 방식(2026-12, 기본): 모델을 한 번만 올려 두는 일꾼(mapper_runner.py)이 후보를 이어서 만들고, 안 쓰일 후보는 건너뜀.
   문제가 생기면 저절로 예전 방식(후보마다 프로그램을 새로 켬)으로 만듦. 방식은 20_AI채보방식바꾸기.bat 으로 바꿈
 실행기(✦ AI·새 곡)는 linkbeat_ai.py --gen 이 이 파일의 make_body 를 씀 (새 AI가 깔려 있으면)
 곡 하나 되돌리기: 14_원래AI채보로되돌리기.bat (= linkbeat_ai.py --upload <링크>)

Mapperatorinator: https://github.com/OliBomby/Mapperatorinator (MIT)
"""
import argparse
import json
import os
import queue
import random
import shutil
import subprocess
import sys
import threading
import time
import traceback
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import linkbeat_ai as L  # noqa: E402  (서버 연결·오디오 받기·.osu 읽기·난이도 고르기는 지금 도구 것을 그대로 씀)

ROOT = L.ROOT
M = ROOT / "mapper"
REPO = M / "repo"
MPY = M / "venv" / "Scripts" / "python.exe"
OUTM = ROOT / "out_mapper"
RUN_FILE = OUTM / "_last_run.json"     # 전체 바꾸기 진행 상황 (중간에 꺼져도 이어서)
# 새 AI에게 줄 osu! 별점 후보 (osu!mania 별점). 링크비트 ★로 바꿔 보고 기존 채보와 가까운 걸 고름
SRS = [1.3, 1.9, 2.5, 3.1, 3.8]
BY = "Mapperatorinator V32"
SAY = L.say


def ready():
    """새 AI가 깔려 있는지 (settings.json 의 "engine": "mug" 이면 안 씀)"""
    if str(L.load_settings().get("engine", "")).lower() == "mug":
        return False
    return MPY.exists() and (REPO / "inference.py").exists()


def mapper_mode():
    """settings.json 의 mapperMode (20_AI채보방식바꾸기.bat 으로 바꿈 · 없으면 tools\mapper_default.txt · 그것도 없으면 'reuse'):
      reuse    빠른 방식 — 모델을 한 번만 올려 두고 후보를 이어서 만듦 + 안 쓰일 후보 건너뛰기 (기본)
      seq      예전 방식 — 후보마다 프로그램을 새로 켬
      server   seq 와 같지만 동시에 도는 난이도들의 계산을 AI 하나가 묶어서 (시험용)
      parallel 조각을 32개씩 한꺼번에 (시험용)
    18_AI속도시험.bat 으로 방식별 시간을 같은 곡으로 재 볼 수 있음"""
    ok = ("reuse", "seq", "server", "parallel")
    v = os.environ.get("LB_MAPPER_MODE") or L.load_settings().get("mapperMode")      # 시험용 환경 변수 → 설정
    if v in ok:
        return v
    try:                                               # tools\mapper_default.txt 에 방식 이름이 적혀 있으면 그게 기본 (없으면 빠른 방식)
        v = (Path(__file__).resolve().parent / "mapper_default.txt").read_text(encoding="utf-8-sig").strip().lower()
    except OSError:
        v = ""
    return v if v in ok else "reuse"


def skip_enabled():
    """빠른 방식에서 안 쓰일 후보 건너뛰기 (settings.json 의 "mapperSkip": false 면 5개 다 만듦)"""
    return L.load_settings().get("mapperSkip") is not False


def mapper_overrides(audio, out_dir, sr, ref=None, super_timing=True, server=False, parallel=False, timing_only=False):
    """새 AI(inference.py)에 주는 값들 — 프로그램을 따로 켤 때도, 일꾼에게 맡길 때도 같은 값"""
    q = lambda p: "'" + str(p).replace("\\", "/") + "'"      # Hydra 값 (경로는 / 로)
    args = [f"audio_path={q(audio)}", f"output_path={q(out_dir)}",
            "gamemode=3", "keycount=4", f"difficulty={sr}", "year=2023",
            "hold_note_ratio=0.05", "scroll_speed_ratio=0", "max_batch_size=16"]
    if ref:
        args += [f"beatmap_path={q(ref)}", "in_context=[TIMING]", "output_type=[MAP]"]
    else:
        args += ["output_type=[TIMING]" if timing_only else "output_type=[TIMING,MAP]", f"super_timing={'true' if super_timing else 'false'}"]
    if server:
        args += ["use_server=true"]          # 동시에 도는 여러 난이도의 요청을 AI 하나가 묶어서 계산
    if parallel:
        args += ["parallel=true"]            # 곡 조각들을 차례로 말고 32개씩 한꺼번에 (앞 조각을 안 보고 씀)
    return args


def mapper_env():
    return dict(os.environ, PYTHONIOENCODING="utf-8", HF_HOME=str(M / "hf"),
                PATH=os.pathsep.join([str(ROOT / "bin"), os.environ.get("PATH", "")]))


def mapper_args(audio, out_dir, sr, ref=None, super_timing=True, server=False, parallel=False, timing_only=False):
    return ([str(MPY), str(REPO / "inference.py")]
            + mapper_overrides(audio, out_dir, sr, ref, super_timing, server, parallel, timing_only)), mapper_env()


def newest_osu(out_dir, before=()):
    new = [p for p in out_dir.glob("*.osu") if p not in before]
    return max(new, key=lambda p: p.stat().st_mtime) if new else None


def run_one(audio, out_dir, sr, ref=None, super_timing=True, parallel=False):
    """새 AI 한 번 돌리기 → 만든 .osu 경로 (실패하면 None). ref 가 있으면 그 박자(타이밍)를 그대로 씀"""
    out_dir.mkdir(parents=True, exist_ok=True)
    cmd, env = mapper_args(audio, out_dir, sr, ref, super_timing, parallel=parallel)
    before = set(out_dir.glob("*.osu"))
    t0 = time.time()
    r = subprocess.run(cmd, cwd=str(REPO), env=env)   # 콘솔·출력은 부모 것 그대로 (실행기 안에서는 창 없이)
    p = newest_osu(out_dir, before)
    if r.returncode != 0 or p is None:
        SAY(f"  ⚠ 별점 {sr} 실패 (코드 {r.returncode})")
        return None
    SAY(f"  별점 {sr} 완성 ({time.time() - t0:.0f}초)")
    return p


def gpu_free_mb():
    """그래픽카드 남은 메모리(MB) — 모르면 None"""
    try:
        flags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
        r = subprocess.run(["nvidia-smi", "--query-gpu=memory.free", "--format=csv,noheader,nounits"],
                           capture_output=True, text=True, timeout=15, creationflags=flags)
        return int(r.stdout.strip().splitlines()[0])
    except Exception:
        return None


BUSY_3D = 15.0      # 다른 프로그램들의 그래픽카드 3D 사용률 합(%)이 이 이상이면 '게임 중'
BUSY_UTIL = 25.0    # (윈도우 카운터를 못 읽을 때) 시작 전 그래픽카드 전체 사용률이 이 이상이면 '게임 중'


def gpu_3d_load(secs=1.0):
    """윈도우 성능 카운터: 모든 프로그램의 그래픽카드 3D 사용률 합(%) — 게임·링크비트 화면·3D 프로그램.
    AI 채보는 계산(Compute)만 써서 여기 안 잡힘 → 우리가 돌리는 중에도 다른 게임을 알아볼 수 있음. 못 읽으면 None"""
    if os.name != "nt":
        return None
    try:
        import ctypes
        from ctypes import wintypes as wt
        pdh = ctypes.WinDLL("pdh.dll")
        for f in ("PdhOpenQueryW", "PdhAddEnglishCounterW", "PdhCollectQueryData", "PdhGetFormattedCounterArrayW", "PdhCloseQuery"):
            getattr(pdh, f).restype = wt.DWORD

        class FMT(ctypes.Structure):
            _fields_ = [("CStatus", wt.DWORD), ("doubleValue", ctypes.c_double)]

        class ITEM(ctypes.Structure):
            _fields_ = [("szName", wt.LPWSTR), ("FmtValue", FMT)]
        q, c = wt.HANDLE(), wt.HANDLE()
        if pdh.PdhOpenQueryW(None, None, ctypes.byref(q)) != 0:
            return None
        try:
            # 영어 이름으로 추가 (한국어 윈도우에서도 됨)
            if pdh.PdhAddEnglishCounterW(q, "\\GPU Engine(*engtype_3D)\\Utilization Percentage", None, ctypes.byref(c)) != 0:
                return None
            pdh.PdhCollectQueryData(q)
            time.sleep(secs)
            pdh.PdhCollectQueryData(q)
            size, count = wt.DWORD(0), wt.DWORD(0)
            r = pdh.PdhGetFormattedCounterArrayW(c, 0x200, ctypes.byref(size), ctypes.byref(count), None)   # 0x200 = 실수
            if r == 0:
                return 0.0
            if r != 0x800007D2:          # PDH_MORE_DATA (버퍼 크기를 알려 줌)
                return None
            buf = ctypes.create_string_buffer(size.value)
            if pdh.PdhGetFormattedCounterArrayW(c, 0x200, ctypes.byref(size), ctypes.byref(count), buf) != 0:
                return None
            items = ctypes.cast(buf, ctypes.POINTER(ITEM))
            return sum(max(0.0, items[i].FmtValue.doubleValue) for i in range(count.value) if items[i].FmtValue.CStatus in (0, 1))
        finally:
            pdh.PdhCloseQuery(q)
    except Exception:
        return None


def gpu_util():
    """그래픽카드 전체 사용률(%) — 모르면 None (AI 채보를 돌리기 전에만 의미 있음)"""
    try:
        flags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
        r = subprocess.run(["nvidia-smi", "--query-gpu=utilization.gpu", "--format=csv,noheader,nounits"],
                           capture_output=True, text=True, timeout=15, creationflags=flags)
        return float(r.stdout.strip().splitlines()[0])
    except Exception:
        return None


def host_playing():
    """방장이 지금 링크비트에서 곡을 치는 중인지 (서버에 물어봄)"""
    try:
        srv = L.get_server(need_key=False)
        return bool(srv.key) and bool(srv.call("GET", "host/playing", timeout=5).get("playing"))
    except Exception:
        return False


def busy_reason(before_start=False):
    """'게임 중'이면 그 이유, 아니면 None — 링크비트 플레이 중이거나 다른 게임·3D 프로그램이 그래픽카드를 쓰는 중"""
    if host_playing():
        return "링크비트 플레이 중"
    load = gpu_3d_load()
    if load is not None:
        return f"게임 중 (그래픽 3D {load:.0f}%)" if load >= BUSY_3D else None
    if before_start:                                   # 윈도우 카운터를 못 읽으면 시작 전 전체 사용률로만
        u = gpu_util()
        if u is not None and u >= BUSY_UTIL:
            return f"그래픽카드 사용 중 ({u:.0f}%)"
    return None


def parallel_jobs():
    """나머지 난이도를 동시에 몇 개까지 만들지 → (개수, 고정인지)
    settings.json 의 "mapperJobs"(1~4)가 있으면 그 값으로 고정, 없으면 그래픽카드 남은 메모리로 (한 개에 약 2GB, 다른 프로그램 몫 1.5GB)
    — 게임 중(링크비트·다른 게임)이면 이 개수와 상관없이 하나씩 (run_many 가 수시로 확인)"""
    v = L.load_settings().get("mapperJobs")
    if v is not None:
        try:
            return max(1, min(4, int(v))), True
        except (TypeError, ValueError):
            pass
    free = gpu_free_mb()
    return (2 if free is None else max(1, min(4, (free - 1500) // 2000))), False


def run_many(audio, odir, srs, ref, jobs, auto=True, server=False):
    """박자(ref)가 정해진 뒤 나머지 난이도를 jobs 개씩 동시에 — 그래픽카드가 한 번에 한 글자씩 쓰느라 놀고 있는 시간을 채움.
    auto: 새로 시작하기 전마다 게임 중인지 다시 봄 → 게임 중이면 하나씩 (이미 돌던 건 마저 끝냄), 끝나면 다시 동시에
    실패한 건(메모리 부족 등) 끝나고 하나씩 다시 → {별점: .osu 경로}"""
    flags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
    pending, running, got, failed = list(srs), {}, {}, []
    t0 = time.time()
    busy = busy_reason(before_start=True) if auto else None
    checked, said = time.time(), busy
    if busy:
        SAY(f"  {busy}이라 하나씩 만들어요 (게임이 끝나면 다음 것부터 동시에)")
    while pending or running:
        if auto and pending and running and time.time() - checked > 5:     # 하나 이상 돌고 있을 때 더 늘려도 되는지
            busy, checked = busy_reason(), time.time()
            if busy != said:
                SAY(f"  {busy}이라 지금 것만 마저 하고 하나씩 만들어요" if busy else "  게임이 끝나서 다시 동시에 만들어요")
                said = busy
        limit = 1 if busy else jobs
        while pending and len(running) < limit:
            sr = pending.pop(0)
            d = odir / f"sr{sr:.1f}"
            d.mkdir(parents=True, exist_ok=True)
            cmd, env = mapper_args(audio, d, sr, ref, server=server)
            log = open(d / "run.log", "wb")
            proc = subprocess.Popen(cmd, cwd=str(REPO), env=env, stdout=log, stderr=subprocess.STDOUT, creationflags=flags)
            running[sr] = (proc, log, d, time.time())
        time.sleep(0.5)
        for sr, (proc, log, d, t1) in list(running.items()):
            if proc.poll() is None:
                continue
            log.close()
            del running[sr]
            p = newest_osu(d)
            if proc.returncode == 0 and p is not None:
                got[sr] = p
                SAY(f"AI가 채보 쓰는 중... 새 AI {1 + len(got)}/{len(SRS)} 완성 (별점 {sr} · {time.time() - t1:.0f}초)")
            else:
                tail = (d / "run.log").read_bytes()[-600:].decode("utf-8", "replace").strip().splitlines()[-1:] if (d / "run.log").exists() else []
                SAY(f"  ⚠ 별점 {sr} 동시 만들기 실패 (코드 {proc.returncode}) {tail[0][:120] if tail else ''}")
                failed.append(sr)
    for sr in failed:                                  # 동시에 하다 실패한 것만 하나씩 (예전 방식)
        SAY(f"AI가 채보 쓰는 중... 별점 {sr} 다시 (혼자)")
        p = run_one(audio, odir / f"sr{sr:.1f}", sr, ref=ref)
        if p is not None:
            got[sr] = p
    SAY(f"  나머지 {len(srs)}개 난이도 {time.time() - t0:.0f}초")
    return got


def timing_ref(wav, odir):
    """박자(타이밍)만 먼저 찾기 → 박자만 든 .osu (실패하면 None) — 'parallel' 방식에서 모든 난이도가 이걸 씀"""
    d = odir / "timing"
    d.mkdir(parents=True, exist_ok=True)
    cmd, env = mapper_args(wav, d, SRS[0], timing_only=True)
    before = set(d.glob("*.osu"))
    t0 = time.time()
    r = subprocess.run(cmd, cwd=str(REPO), env=env)
    p = newest_osu(d, before)
    if r.returncode != 0 or p is None:
        SAY(f"  ⚠ 박자만 찾기 실패 (코드 {r.returncode}) — 지금 방식으로 할게요")
        return None
    SAY(f"  박자 찾기 {time.time() - t0:.0f}초")
    return p


# ------------------------------------------------------------------ 빠른 방식 ① 모델을 한 번만 올려 두는 일꾼
RUNNER = Path(__file__).resolve().parent / "mapper_runner.py"
RMARK = b"@@LB@@ "
STALL = 15 * 60          # 일하던 일꾼이 이만큼(초) 아무 소식이 없으면 멈춘 걸로 보고 끔
MAX_LOADS = 8            # 곡 하나에 일꾼을 이보다 많이 켜게 되면(자꾸 죽음) 남은 건 예전 방식으로
PREWARM_FREE_MB = 0      # 0 = 안 함. 그래픽카드 남은 메모리가 이 이상이면 박자 찾는 동안 두 번째 일꾼의 모델을 미리 올려 둠


class Runner:
    """새 AI 일꾼 하나 — mapper_runner.py 를 켜 두고 후보를 하나씩 맡김 (모델은 일꾼마다 한 번만 올림)"""

    def __init__(self, name, logdir, events):
        self.name, self.events = name, events
        self.job = None            # 지금 하는 일 {"id", "sr", "t"} (쉬는 중이면 None)
        self.alive = True
        self.done = 0
        self.last = time.time()
        logdir.mkdir(parents=True, exist_ok=True)
        self.log = open(logdir / f"runner{name}.log", "wb")
        flags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
        self.proc = subprocess.Popen([str(MPY), "-u", str(RUNNER)], cwd=str(REPO), env=mapper_env(),
                                     stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                                     creationflags=flags)
        threading.Thread(target=self._read, daemon=True).start()

    def _read(self):
        """일꾼이 내는 글자를 기록 파일에 적고, '@@LB@@ {..}' 소식만 골라 줄 세움"""
        try:
            for raw in self.proc.stdout:
                self.last = time.time()
                try:
                    self.log.write(raw)
                    self.log.flush()
                except Exception:
                    pass
                k = raw.rfind(RMARK)
                if k < 0:
                    continue
                try:
                    ev = json.loads(raw[k + len(RMARK):].decode("utf-8", "replace"))
                except ValueError:
                    continue
                if isinstance(ev, dict):
                    self.events.put((self, ev))
        except Exception:
            pass
        code = None
        try:
            code = self.proc.wait(timeout=30)
        except Exception:
            pass
        self.events.put((self, {"ev": "exit", "code": code}))

    def send(self, obj):
        try:
            self.proc.stdin.write((json.dumps(obj, ensure_ascii=True) + "\n").encode("utf-8"))
            self.proc.stdin.flush()
            return True
        except (OSError, ValueError):
            return False

    def stop(self):
        """입력을 닫음 → 하던 일이 없으면 스스로 끝남 (그래픽카드 메모리 비움). 기다리지 않음"""
        self.alive = False
        try:
            self.proc.stdin.close()
        except Exception:
            pass


def close_runners(runners, wait=20):
    """일꾼을 모두 끝냄: 입력을 닫고 잠깐 기다렸다가, 안 끝난 건 끔"""
    for r in runners:
        r.stop()
    end = time.time() + wait
    for r in runners:
        try:
            r.proc.wait(timeout=max(0.1, end - time.time()))
        except Exception:
            try:
                r.proc.kill()
            except Exception:
                pass
        try:
            r.log.close()
        except Exception:
            pass


def reuse_jobs(loaded=1):
    """일꾼 loaded 개가 이미 모델을 올려 둔 상태에서, 동시에 몇 개까지 만들지 → (개수, 고정인지)
    parallel_jobs 와 같은 셈: 한 개에 약 2GB, 다른 프로그램 몫 1.5GB — 다만 켜 둔 일꾼 몫은 이미 쓰고 있으니 남은 메모리로 '더 켤 수'를 셈"""
    v = L.load_settings().get("mapperJobs")
    if v is not None:
        try:
            return max(1, min(4, int(v))), True
        except (TypeError, ValueError):
            pass
    free = gpu_free_mb()
    return (2 if free is None else max(1, min(4, loaded + (free - 1500) // 2000))), False


# ------------------------------------------------------------------ 빠른 방식 ② 안 쓰일 후보 건너뛰기
# 후보는 5개를 만들지만 난이도는 4개라 하나는 늘 안 쓰임 (121곡 전부 그랬음). 어느 게 안 쓰일지는 곡마다 달라서,
# 먼저 만든 후보(1.3, 그다음 1.9)의 ★·스트림으로 나머지를 가늠해 보고 '안 쓰일 후보'를 맨 뒤로 미뤘다가 건너뜀.
#  - 1.3·1.9 후보의 ★가 붙어 있으면(쉬움·보통이 비슷해짐) 건너뛰지 않고 예전처럼 5개 중에서 고름
#  - 가늠이 애매하면(이미 만들고 있는 후보가 안 쓰일 것 같으면) 5개 다 만듦
#  - 다 만든 뒤 못 쓸 후보(통째로 빈 것·실패)가 있으면 건너뛴 후보도 만듦
# 121곡으로 따져 보니: 약 92곡에서 하나를 건너뛰고(뒤쪽 시간 약 21% 절약), 난이도 사이 간격·목표 ★와의 차이는 5개 다 만들 때와 같은 수준
# 아래 숫자는 2026-12-07 까지 만든 121곡에서 구한 것 — SRS 가 SKIP_SRS 와 같을 때만 맞음 (다르면 건너뛰기 안 함)
SKIP_SRS = [1.3, 1.9, 2.5, 3.1, 3.8]
# 1.3 후보만 보고:   ★ = a + b×(1.3의 ★),               스트림 = c + d×(1.3의 스트림)
SKIP_T1 = {1.9: (1.716, 0.818, 0.26, 0.72), 2.5: (4.066, 0.901, 0.551, 0.365),
           3.1: (4.327, 1.22, 0.552, 0.43), 3.8: (4.045, 1.759, 0.574, 0.411)}
# 1.3·1.9 를 보고:  ★ = a + b×(1.3의 ★) + c×(1.9의 ★),  스트림 = d + e×(1.3의 스트림) + f×(1.9의 스트림)
SKIP_T2 = {2.5: (2.719, 0.259, 0.785, 0.415, -0.009, 0.519), 3.1: (2.957, 0.567, 0.799, 0.423, 0.075, 0.493),
           3.8: (1.353, 0.475, 1.569, 0.442, 0.043, 0.511)}
SKIP_RANGE = {1.3: (1.8, 5.0), 1.9: (2.2, 6.8)}   # 지금까지 본 ★ 범위(1.3: 2.2~4.3 · 1.9: 2.7~5.8)를 크게 벗어난 곡은 가늠하지 않음
SKIP_NEAR = 0.8          # 1.3·1.9 후보의 ★ 차이가 이보다 작으면 다 만듦
N_DIFFS = 4


def _pick_names(cands, targets):
    """L.pick_for_diffs 와 같은 규칙을 (★, 스트림, 이름)만으로 → 쓰이는 이름들
    (가늠용: 아직 안 만든 후보는 노트가 없어서 스트림 비율을 숫자로 받음. pick_for_diffs 를 고치면 여기도 같이)"""
    c = sorted(cands, key=lambda x: x[0])
    used, lo = set(), -1.0
    for d in L.DIFF_ORDER:
        if d not in targets:
            continue
        tgt = targets[d]
        pool = [i for i, x in enumerate(c) if x[0] >= lo and i not in used] or \
               [i for i in range(len(c)) if i not in used] or list(range(len(c)))
        best = min(abs(c[j][0] - tgt) for j in pool)
        near = [j for j in pool if abs(c[j][0] - tgt) <= best + 0.5]
        i = max(near, key=lambda j: (c[j][1], -abs(c[j][0] - tgt)))
        used.add(i)
        lo = c[i][0]
    return {c[i][2] for i in used}


def skip_guess(targets, known):
    """known: {별점: (★, 스트림)} — 이미 만든 후보 (1.3 은 꼭, 1.9 가 있으면 더 정확). 나머지는 표로 가늠
    → '안 쓰일 후보'의 별점 (가늠할 수 없으면 None)"""
    if list(SRS) != SKIP_SRS or not targets or sum(1 for d in L.DIFF_ORDER if d in targets) != N_DIFFS:
        return None
    if 1.3 not in known:
        return None
    for sr, (lo, hi) in SKIP_RANGE.items():
        if sr in known and not lo <= known[sr][0] <= hi:
            return None
    s13, m13 = known[1.3]
    cands = []
    for sr in SRS:
        if sr in known:
            cands.append((known[sr][0], known[sr][1], sr))
        elif 1.9 in known:
            a, b, c, d, e, f = SKIP_T2[sr]
            s19, m19 = known[1.9]
            cands.append((a + b * s13 + c * s19, min(1.0, max(0.0, d + e * m13 + f * m19)), sr))
        else:
            a, b, c, d = SKIP_T1[sr]
            cands.append((a + b * s13, min(1.0, max(0.0, c + d * m13)), sr))
    used = _pick_names(cands, L.relative_targets(targets))
    left = [sr for sr in SRS if sr not in used]
    return left[0] if len(left) == 1 else None


def cand_stats(path, duration):
    """만든 후보 → (★, 스트림 비율, 노트들)"""
    import chartgen
    notes = [n for n in L.osu_to_notes(path) if duration is None or n["t"] <= duration + 1]
    return chartgen.star_rating(notes, 4), L.stream_ratio(notes), notes


def cands_usable(stats, duration):
    """고를 때(choose) 실제로 쓸 수 있는 후보 수: 노트 20개 이상 + 곡에서 쳐야 할 곳의 85% 이상을 찍은 것"""
    cl = [(s[0], s[2], str(sr)) for sr, s in stats.items() if len(s[2]) >= 20]
    if not cl:
        return 0
    active = L.active_secs(cl, duration)
    return sum(1 for c in cl if L.coverage(c[1], active) >= L.MIN_COVER)


def generate_reuse(wav, odir, targets=None, duration=None):
    """빠른 방식 → ({별점: .osu 경로}, 기록). 일꾼을 못 쓰면 예외를 냄 (generate 가 예전 방식으로 처음부터 다시 만듦)
     1) 일꾼 A 가 첫 후보(박자 찾기 포함)를 만듦 — 만드는 내용은 예전과 같음
     2) 나머지 후보는 일꾼들이 모델을 올려 둔 채로 이어서 (그래픽카드 메모리에 맞춰 일꾼 수 · 게임 중이면 하나씩)
     3) 안 쓰일 후보는 맨 뒤로 미뤘다가 건너뜀 (애매하면 다 만듦)
     일꾼에서 실패한 후보만 끝나고 예전 방식(프로그램을 따로 켜서)으로 다시 만듦"""
    if not RUNNER.exists():
        raise RuntimeError("mapper_runner.py 가 없어요")
    events = queue.Queue()
    runners, made, failed, stats = [], {}, [], {}
    info = {"skip": None, "why": "", "loads": 0}
    names = iter("ABCDEFGHIJKLMNOP")
    seq = [0]
    rng = random.SystemRandom()
    first, second = SRS[0], SRS[1]
    plan = {"held": None, "decided": True}
    pending = []

    def spawn():
        r = Runner(next(names), odir, events)
        runners.append(r)
        info["loads"] += 1
        return r

    def give(r, sr, ref=None, super_timing=True):
        d = odir / f"sr{sr:.1f}"
        d.mkdir(parents=True, exist_ok=True)
        seq[0] += 1
        ov = mapper_overrides(wav, d, sr, ref, super_timing) + [f"seed={rng.randint(0, 65535)}"]
        r.job = {"id": seq[0], "sr": sr, "t": time.time()}
        r.last = time.time()
        if r.send({"id": seq[0], "overrides": ov}):
            return True
        r.job, r.alive = None, False
        return False

    def pump(timeout=0.5):
        """일꾼 소식 하나 → (종류, 일꾼, 그 일, 내용). 없으면 None"""
        try:
            r, ev = events.get(timeout=timeout)
        except queue.Empty:
            now = time.time()
            for r in runners:                              # 멈춘 일꾼은 끔 (끄면 'exit' 소식이 옴)
                if r.alive and r.job and now - r.last > STALL:
                    SAY(f"  ⚠ 일꾼 {r.name} 이 {STALL // 60}분째 소식이 없어서 꺼요")
                    r.last = now
                    try:
                        r.proc.kill()
                    except Exception:
                        pass
            return None
        kind = ev.get("ev")
        job = None
        if kind in ("done", "fail"):
            if not r.job or ev.get("id") != r.job["id"]:   # 미리 올리기 같은, 후보 만들기가 아닌 일의 소식
                return ("note", r, None, ev)
            job, r.job = r.job, None
            r.done += kind == "done"
        elif kind == "exit":
            r.alive = False
            job, r.job = r.job, None
        return (kind, r, job, ev)

    def release(why):
        """미뤄 둔 후보도 만들기로"""
        held = plan["held"]
        if held is None:
            return
        SAY(f"  별점 {held} 후보도 만들어요 ({why})")
        pending.append(held)
        pending.sort()
        plan["held"] = None
        info["skip"], info["why"] = None, why

    def decide():
        """별점 1.9 가 끝난 뒤: 건너뛸 후보를 다시 가늠"""
        held = plan["held"]
        if held is None:
            return
        if second not in made:
            return release("앞 후보를 못 만들어서")
        try:
            for sr in made:
                if sr not in stats:
                    stats[sr] = cand_stats(made[sr], duration)
            if stats[second][0] - stats[first][0] < SKIP_NEAR:
                return release("쉬움·보통 후보가 비슷해서 5개 중에서 고르려고")
            u = skip_guess(targets, {sr: stats[sr][:2] for sr in stats})
            if u == held:
                SAY(f"  별점 {held} 후보는 안 쓰일 걸로 보여서 건너뛰어요")
                info["why"] = "1.3·1.9 로 가늠"
                return
            if u is not None and u in pending:             # 아직 시작 안 한 다른 후보가 안 쓰일 것 같으면 그쪽을 건너뜀
                SAY(f"  별점 {u} 후보는 안 쓰일 걸로 보여서 건너뛰어요 (대신 {held} 를 만들어요)")
                pending.remove(u)
                pending.append(held)
                pending.sort()
                plan["held"] = u
                info["skip"], info["why"] = u, "1.3·1.9 로 가늠"
                return
            release("어느 후보가 안 쓰일지 애매해서")
        except Exception as e:
            release(f"가늠을 못 해서: {str(e)[:80]}")

    clean = False
    try:
        t0 = time.time()
        a = spawn()
        SAY(f"AI가 채보 쓰는 중... 새 AI 1/{len(SRS)} (osu 별점 {first} · 박자 찾는 중)")
        ref = None
        for super_timing in (True, False):
            if not a.alive or not give(a, first, None, super_timing):
                break
            if super_timing and PREWARM_FREE_MB:           # 박자 찾는 동안 두 번째 일꾼의 모델을 미리 올려 둠 (메모리가 넉넉할 때만)
                try:
                    j0, f0 = parallel_jobs()
                    free = gpu_free_mb()
                    if j0 > 1 and free is not None and free >= PREWARM_FREE_MB and not (None if f0 else busy_reason(before_start=True)):
                        spawn().send({"cmd": "warm", "overrides": mapper_overrides(wav, odir / f"sr{second:.1f}", second) + ["seed=0"]})
                except Exception:
                    pass
            res = None
            while res is None:
                x = pump()
                if x and x[1] is a and x[0] in ("done", "fail", "exit"):
                    res = x
            if res[0] == "done" and res[3].get("path") and Path(res[3]["path"]).is_file():
                ref = Path(res[3]["path"])
                info["mem_first"] = res[3].get("mem")
                break
            if res[0] == "exit":
                break
            if super_timing:
                SAY("  박자 찾기를 빠른 방식으로 바꿔서 다시 해 볼게요")
        if ref is None:
            raise RuntimeError("일꾼이 첫 후보(박자)를 만들지 못했어요")
        made[first] = ref
        info["first"] = round(time.time() - t0)
        SAY(f"  별점 {first} 완성 ({time.time() - t0:.0f}초)")
        if a.send({"cmd": "drop_base"}):                   # 박자 찾기용 모델은 이제 안 씀 → 내리고 나서 남은 메모리를 잼
            end = time.time() + 15
            while time.time() < end:
                x = pump(0.2)
                if x and x[1] is a and (x[0] == "exit" or x[3].get("ev") == "dropped" or x[3].get("cmd") == "drop_base"):
                    info["mem_after_drop"] = x[3].get("mem")
                    break

        # 건너뛸 후보 가늠 (첫 후보로) — 그 후보는 맨 뒤로 미뤄 둠
        pending[:] = list(SRS[1:])
        try:
            if skip_enabled() and targets and duration:
                stats[first] = cand_stats(ref, duration)
                held = skip_guess(targets, {first: stats[first][:2]})
                if held is not None and held not in (first, second):
                    pending[:] = [sr for sr in SRS[1:] if sr != held]
                    plan["held"], plan["decided"] = held, False
                    info["skip"], info["why"] = held, "1.3 으로 가늠"
        except Exception as e:
            pending[:] = list(SRS[1:])
            plan["held"], plan["decided"] = None, True
            info["skip"] = None
            SAY(f"  (건너뛸 후보는 가늠하지 못했어요: {str(e)[:80]})")

        jobs, fixed = reuse_jobs(max(1, sum(1 for r in runners if r.alive)))
        auto = not fixed
        busy = busy_reason(before_start=True) if auto else None
        checked, said = time.time(), busy
        if busy:
            SAY(f"  {busy}이라 하나씩 만들어요 (게임이 끝나면 다음 것부터 동시에)")
        else:
            SAY(f"AI가 채보 쓰는 중... 나머지 {len(pending)}개 난이도 (한가하면 {min(jobs, len(pending))}개씩 동시에)")
        t1 = time.time()
        while True:
            while pending or any(r.job for r in runners):
                now = time.time()
                if auto and pending and now - checked > 5:
                    busy, checked = busy_reason(), time.time()
                    if busy != said:
                        SAY(f"  {busy}이라 지금 것만 마저 하고 하나씩 만들어요" if busy else "  게임이 끝나서 다시 동시에 만들어요")
                        said = busy
                limit = 1 if busy else jobs
                working = [r for r in runners if r.alive and r.job]
                idle = [r for r in runners if r.alive and not r.job]
                if busy and len(working) + len(idle) > 1:      # 게임 중: 쉬는 일꾼은 꺼서 그래픽카드 메모리를 비움 (하나는 남김)
                    for r in idle[(0 if working else 1):]:
                        r.stop()
                    idle = idle[:(0 if working else 1)]
                while pending and len(working) < limit:
                    if idle:
                        r = idle.pop(0)
                    elif info["loads"] < MAX_LOADS:
                        r = spawn()
                    else:
                        break
                    sr = pending.pop(0)
                    if give(r, sr, ref):
                        working.append(r)
                    else:
                        pending.insert(0, sr)
                if pending and not working and info["loads"] >= MAX_LOADS and not any(r.alive for r in runners):
                    SAY("  ⚠ 일꾼이 자꾸 꺼져서 남은 후보는 예전 방식으로 만들어요")
                    failed.extend(pending)
                    del pending[:]
                    break
                x = pump()
                if not x:
                    continue
                kind, r, job, ev = x
                if not job:
                    continue
                sr = job["sr"]
                p = Path(ev["path"]) if kind == "done" and ev.get("path") else None
                if p is not None and p.is_file():
                    made[sr] = p
                    count = len(made) + len(pending) + len(failed) + sum(1 for q in runners if q.job)
                    SAY(f"AI가 채보 쓰는 중... 새 AI {len(made)}/{count} 완성 (별점 {sr} · {time.time() - job['t']:.0f}초)")
                else:
                    why = str(ev.get("err") or ("일꾼이 꺼짐" if kind == "exit" else "결과 파일 없음"))[:120]
                    SAY(f"  ⚠ 별점 {sr} 실패: {why}")
                    failed.append(sr)
                if not plan["decided"] and sr == second:
                    plan["decided"] = True
                    decide()
            if plan["held"] is None:
                break
            # 마지막 확인: 못 쓸 후보(통째로 비었거나 실패)가 있으면 건너뛴 후보도 만듦
            try:
                for sr in made:
                    if sr not in stats:
                        stats[sr] = cand_stats(made[sr], duration)
                ok = cands_usable({sr: stats[sr] for sr in made}, duration)
            except Exception:
                ok = 0
            if failed or ok < N_DIFFS:
                release("못 쓸 후보가 있어서")
                if info["loads"] >= MAX_LOADS and not any(r.alive for r in runners):
                    failed.extend(pending)
                    del pending[:]
                    break
                continue
            SAY(f"  별점 {plan['held']} 후보는 만들지 않았어요 (안 쓰일 후보)")
            break
        info["rest"] = round(time.time() - t1)
        SAY(f"  나머지 난이도 {time.time() - t1:.0f}초 (일꾼 {info['loads']}개)")
        clean = not failed
    finally:
        if clean:                                          # 다 잘 끝남: 일꾼은 뒤에서 알아서 끝나게 (기다리지 않음)
            for r in runners:
                r.stop()
            threading.Thread(target=close_runners, args=(runners,), daemon=True).start()
        else:                                              # 다시 만들 게 있거나 문제가 생김: 그래픽카드 메모리부터 비움
            close_runners(runners)
    for sr in sorted(set(failed)):                         # 일꾼에서 실패한 것만 예전 방식(프로그램을 따로 켜서)으로 다시
        if sr in made:
            continue
        SAY(f"AI가 채보 쓰는 중... 별점 {sr} 다시 (혼자)")
        p = run_one(wav, odir / f"sr{sr:.1f}", sr, ref=ref)
        if p is not None:
            made[sr] = p
    if failed:
        info["retried"] = sorted(set(failed))
    return made, info


def generate(wav, odir, mode=None, targets=None, duration=None):
    """별점 단계마다 새 AI로 채보 → [.osu 경로]. 첫 채보의 박자를 나머지 난이도에도 그대로 씀 (난이도끼리 박자가 같게)
    mode (없으면 settings 의 mapperMode):
      reuse    빠른 방식: 일꾼이 모델을 올려 둔 채로 후보를 이어서 만듦 + 안 쓰일 후보 건너뛰기 (문제가 생기면 아래 seq 로)
      seq      첫 채보(박자 찾기 포함)는 혼자, 나머지는 그래픽카드 메모리에 맞춰 동시에 (예전 방식 · 후보마다 프로그램을 새로 켬)
      server   위와 같지만 동시에 도는 난이도들의 계산을 AI 하나가 묶어서
      parallel 박자만 먼저 찾고, 난이도마다 곡 조각들을 32개씩 한꺼번에 (조각이 앞 조각을 안 보고 씀)
    targets(기존 채보 ★)·duration 은 빠른 방식에서 안 쓰일 후보를 가늠할 때만 씀 (없으면 5개 다 만듦)"""
    mode = mode or mapper_mode()
    if odir.exists():
        shutil.rmtree(odir, ignore_errors=True)
    odir.mkdir(parents=True, exist_ok=True)
    t_start = time.time()
    made, ref = {}, None
    rest = list(SRS)
    note = {}
    if mode == "reuse":
        try:
            made, note = generate_reuse(wav, odir, targets, duration)
            rest = []
        except Exception as e:
            traceback.print_exc()
            SAY(f"  ⚠ 빠른 방식에서 문제가 생겨서 예전 방식으로 만들어요: {str(e)[:200]}")
            made, ref, rest = {}, None, list(SRS)
            note = {"fallback": str(e)[:200]}
    if mode == "parallel":
        SAY(f"AI가 채보 쓰는 중... 박자 찾는 중 (빠른 방식)")
        tref = timing_ref(wav, odir)
        if tref is not None:
            for k, sr in enumerate(SRS):
                SAY(f"AI가 채보 쓰는 중... 새 AI {k + 1}/{len(SRS)} (osu 별점 {sr} · 한꺼번에)")
                p = run_one(wav, odir / f"sr{sr:.1f}", sr, ref=tref, parallel=True)
                if p is not None:
                    made[sr] = p
            rest = []
            ref = tref
    while rest and ref is None:                        # 박자를 찾을 때까지 (보통 첫 번째에서 끝남)
        sr = rest.pop(0)
        SAY(f"AI가 채보 쓰는 중... 새 AI {len(made) + 1}/{len(SRS)} (osu 별점 {sr} · 박자 찾는 중)")
        p = run_one(wav, odir / f"sr{sr:.1f}", sr, ref=None)
        if p is None:
            SAY("  박자 찾기를 빠른 방식으로 바꿔서 다시 해 볼게요")
            p = run_one(wav, odir / f"sr{sr:.1f}", sr, ref=None, super_timing=False)
        if p is not None:
            ref = p
            made[sr] = p
    if rest and ref is not None and mode == "server":
        SAY(f"AI가 채보 쓰는 중... 나머지 {len(rest)}개 난이도 (AI 하나가 묶어서 동시에)")
        made.update(run_many(wav, odir, rest, ref, len(rest), auto=True, server=True))
        rest = []
    if rest and ref is not None:
        jobs, fixed = parallel_jobs()
        if jobs > 1:
            SAY(f"AI가 채보 쓰는 중... 나머지 {len(rest)}개 난이도 (한가하면 {min(jobs, len(rest))}개씩 동시에)")
            made.update(run_many(wav, odir, rest, ref, jobs, auto=not fixed))
        else:
            for k, sr in enumerate(rest):
                SAY(f"AI가 채보 쓰는 중... 새 AI {len(made) + 1}/{len(SRS)} (osu 별점 {sr})")
                p = run_one(wav, odir / f"sr{sr:.1f}", sr, ref=ref)
                if p is not None:
                    made[sr] = p
    out = []
    for sr in SRS:
        if sr in made:
            dst = odir / f"sr{sr:.1f}_m.osu"
            shutil.copy2(made[sr], dst)
            out.append(dst)
    try:
        rec = dict({"mode": mode, "secs": round(time.time() - t_start), "made": [sr for sr in SRS if sr in made]}, **note)
        (odir / "mode.json").write_text(json.dumps(rec, ensure_ascii=False), encoding="utf-8")
    except Exception:
        (odir / "mode.json").write_text(json.dumps({"mode": mode, "secs": round(time.time() - t_start)}), encoding="utf-8")
    return out


def ai_end_of(made, duration=None):
    """새 AI 후보 전부 중 가장 늦게 시작하는 노트 (초) — 그 뒤는 노래가 끝난 걸로 봄 (마지막 긴 화음의 울림은 노래 끝)"""
    end = None
    for p in made:
        for n in L.osu_to_notes(p):
            if duration and n["t"] > duration + 1:
                continue
            end = n["t"] if end is None else max(end, n["t"])
    return end


def choose(made, targets, duration, quiet=()):
    """만든 후보 → 난이도마다 기존 채보 ★에 가까운 것 (위 난이도가 더 쉬워지지 않게) → (body, chosen, cands)
    quiet: 소리 없는 구간 — 그 안의 노트는 빼고 고름 (서버도 같은 구간을 모든 채보에 적용)"""
    import chartgen
    cands = []
    for p in made:
        notes = [n for n in L.osu_to_notes(p) if n["t"] <= duration + 1 and not L.in_spans(n["t"], quiet)]
        if len(notes) >= 20:
            cands.append((chartgen.star_rating(notes, 4), notes, p.stem))
    if not cands:
        raise RuntimeError("새 AI가 만든 채보가 비어 있어요.")
    active = L.active_secs(cands, duration)
    chosen = L.pick_for_diffs(cands, L.relative_targets(targets), active)
    ds = [d for d in L.DIFF_ORDER if d in chosen]           # 후보가 모자라서 위 난이도가 더 쉬워지면 별 순서대로 다시 배치
    chosen = dict(zip(ds, sorted((chosen[d] for d in ds), key=lambda c: c[0])))
    body = {"charts": {d: c[1] for d, c in chosen.items()}, "by": BY, "style": "rc"}
    if quiet:
        body["quiet"] = [list(x) for x in quiet]
    return body, chosen, cands


def find_quiet(wav, made, duration):
    """소리 없는 구간 (실패해도 채보는 그대로 만듦)"""
    try:
        q = L.quiet_spans(wav, duration, ai_end_of(made, duration))
        if q:
            SAY(f"  소리 없는 구간 {len(q)}곳 ({sum(min(b, duration) - max(a, 0) for a, b in q):.1f}초) — 노트를 넣지 않아요")
        return q
    except Exception as e:
        SAY(f"  (소리 없는 구간은 못 찾았어요: {e})")
        return []


def save(odir, vid, title, targets, body, chosen, cands, secs=None):
    (odir / "upload.json").write_text(json.dumps(body, ensure_ascii=False), encoding="utf-8")
    summary = {"vid": vid, "title": title, "at": time.time(), "model": BY, "targets": targets,
               "secs": round(secs) if secs else None, "quiet": body.get("quiet") or [],
               "chosen": {d: {"file": c[2], "stars": c[0], "notes": len(c[1])} for d, c in chosen.items()},
               "candidates": [{"file": c[2], "stars": c[0], "notes": len(c[1])} for c in sorted(cands, key=lambda c: c[0])]}
    (odir / "summary.json").write_text(json.dumps(summary, ensure_ascii=False, indent=1), encoding="utf-8")


def make_body(vid, wav, targets, duration, title=""):
    """실행기(채보 엔진)용: 받은 오디오(wav) + 기존 채보 ★ → 서버에 보낼 body (올리는 건 실행기가 함)"""
    odir = OUTM / vid
    t0 = time.time()
    made = generate(wav, odir, targets=targets, duration=duration)
    if not made:
        raise RuntimeError("새 AI가 채보를 하나도 못 만들었어요.")
    quiet = find_quiet(wav, made, duration)
    body, chosen, cands = choose(made, targets, duration, quiet)
    save(odir, vid, title, targets, body, chosen, cands, time.time() - t0)
    SAY(f"  {len(cands)}개 만들었어요 ({time.time() - t0:.0f}초)")
    return body


def make_song(srv, vid):
    """곡 하나: 서버에서 곡 정보 → 오디오 받기 → 새 AI → 서버에 올림 → (targets, basic, chosen)"""
    import chartgen
    song = srv.call("GET", f"songs/{vid}")
    title = song.get("title", vid)
    basic = song.get("charts") or {}
    targets = {d: chartgen.star_rating(basic[d], 4) for d in L.DIFF_ORDER if basic.get(d)}
    if not targets:
        raise SystemExit("이 곡에는 4키 기본 채보가 없어요.")
    duration = float(song.get("duration") or 900)
    SAY(f"\n곡: {title}")
    SAY("오디오 받는 중")
    wdir = L.WORK / ("mp_" + vid)
    try:
        wav, _ = L.download_audio(vid, wdir)
        odir = OUTM / vid
        t0 = time.time()
        made = generate(wav, odir, targets=targets, duration=duration)
        if not made:
            raise RuntimeError("새 AI가 채보를 하나도 못 만들었어요.")
        quiet = find_quiet(wav, made, duration)
        body, chosen, cands = choose(made, targets, duration, quiet)
        save(odir, vid, title, targets, body, chosen, cands, time.time() - t0)
        SAY("서버에 'AI 채보'로 올리는 중 (기본 채보는 그대로)")
        L.upload(srv, vid, body)
    finally:
        shutil.rmtree(wdir, ignore_errors=True)
    return targets, basic, chosen


def say_table(targets, basic, chosen):
    SAY("  난이도      기본 채보          새 AI 채보")
    for d in L.DIFF_ORDER:
        if d in chosen:
            SAY(f"  {L.DIFF_KO[d]:<6}  ★{targets[d]:4.1f} {len(basic[d]):5d}노트   ★{chosen[d][0]:4.1f} {len(chosen[d][1]):5d}노트")


def need_installed():
    if not MPY.exists() or not (REPO / "inference.py").exists():
        raise SystemExit("새 AI가 아직 안 깔려 있어요. 12_새AI설치.bat 을 먼저 실행해 주세요.")


def cmd_try(link):
    need_installed()
    srv = L.get_server(need_key=True)
    vid = L.parse_vid(link) or link.strip()
    targets, basic, chosen = make_song(srv, vid)
    SAY("\n완료! 난이도별 비교 (★ = 링크비트 별점)")
    say_table(targets, basic, chosen)
    SAY("\n게임을 새로고침하고 이 곡을 쳐 보세요. 원래 AI 채보로 돌리려면 14_원래AI채보로되돌리기.bat")


def cmd_dry(link):
    """시험: 곡 하나를 지금 방식으로 만들어 보기만 함 — 게임·서버에는 아무것도 안 올림. 걸린 시간을 예전 기록과 비교
    결과는 out_mapper\\_dry\\<곡ID>\\ 에 (summary.json · mode.json · runner*.log)"""
    import chartgen
    need_installed()
    srv = L.get_server(need_key=False)                 # 곡 정보만 읽음
    vid = L.parse_vid(link) or link.strip()
    song = srv.call("GET", f"songs/{vid}")
    title = song.get("title", vid)
    basic = song.get("charts") or {}
    targets = {d: chartgen.star_rating(basic[d], 4) for d in L.DIFF_ORDER if basic.get(d)}
    if not targets:
        raise SystemExit("이 곡에는 4키 기본 채보가 없어요.")
    duration = float(song.get("duration") or 900)
    SAY(f"\n시험 (게임에는 안 올림): {title}")
    SAY(f"방식: {dict(MODES)[mapper_mode()]}" + ("" if mapper_mode() != "reuse" or skip_enabled() else " (후보는 5개 다 만듦)"))
    SAY("오디오 받는 중")
    wdir = L.WORK / ("dry_" + vid)
    odir = OUTM / "_dry" / vid
    try:
        wav, _ = L.download_audio(vid, wdir)
        t0 = time.time()
        made = generate(wav, odir, targets=targets, duration=duration)
        if not made:
            raise RuntimeError("새 AI가 채보를 하나도 못 만들었어요.")
        quiet = find_quiet(wav, made, duration)
        body, chosen, cands = choose(made, targets, duration, quiet)
        secs = time.time() - t0
        save(odir, vid, title, targets, body, chosen, cands, secs)
    finally:
        shutil.rmtree(wdir, ignore_errors=True)
    say_table(targets, basic, chosen)
    old = None
    try:
        old = json.loads((OUTM / vid / "summary.json").read_text(encoding="utf-8")).get("secs")
    except Exception:
        pass
    SAY(f"\n걸린 시간: {secs / 60:.1f}분 ({secs:.0f}초)" + (f" · 이 곡의 예전 기록: {old / 60:.1f}분 ({old}초)" if old else ""))
    SAY(f"게임에는 아무것도 올리지 않았어요. 결과 폴더: {odir}")


def cmd_all(skip):
    """서버의 곡 전부를 새 AI로 (지정 곡·이미 새 AI로 만든 곡 빼고). 곡마다 끝나면 기록 → 다시 실행하면 이어서"""
    need_installed()
    srv = L.get_server(need_key=True)
    skip = {L.parse_vid(x) or x for x in skip}
    run = {}
    if RUN_FILE.exists():
        try:
            run = json.loads(RUN_FILE.read_text(encoding="utf-8"))
        except Exception:
            run = {}
    if not run or run.get("finished"):
        lst = srv.call("GET", "songs").get("songs", [])
        ids = [s["id"] for s in lst if s.get("id") not in skip]
        already = [v for v in ids if (OUTM / v / "upload.json").exists()]
        run = {"ids": [v for v in ids if v not in already], "done": [], "failed": {}, "kept": already, "at": time.time()}
        if already:
            SAY(f"이미 새 AI로 만든 곡 {len(already)}개는 건너뛰어요. (다시 만들려면 13번으로 곡마다)")
    else:
        SAY("지난번에 하다 만 게 있어서 이어서 해요.")
    OUTM.mkdir(parents=True, exist_ok=True)

    def save_run():
        RUN_FILE.write_text(json.dumps(run, ensure_ascii=False, indent=1), encoding="utf-8")
    save_run()
    todo = [v for v in run["ids"] if v not in run["done"] and v not in run["failed"]]
    SAY(f"새 AI로 바꿀 곡: {len(todo)}곡 (곡마다 4~6분) — 중간에 창을 닫아도 다시 실행하면 이어서 해요")
    t0 = time.time()
    for k, vid in enumerate(todo):
        SAY(f"\n========== {k + 1}/{len(todo)}: {vid} ==========")
        try:
            targets, basic, chosen = make_song(srv, vid)
            say_table(targets, basic, chosen)
            run["done"].append(vid)
        except SystemExit as e:
            run["failed"][vid] = str(e)[:200]
            SAY(f"  건너뜀: {e}")
        except Exception as e:
            traceback.print_exc()
            run["failed"][vid] = str(e)[:200]
            SAY(f"  건너뜀: {e}")
        save_run()
        left = len(todo) - k - 1
        if left:
            SAY(f"  남은 곡 {left}개 · 예상 {int((time.time() - t0) / (k + 1) * left / 60) + 1}분")
    run["finished"] = True
    save_run()
    SAY(f"\n끝! {len(run['done'])}곡을 새 AI로 바꿨어요. 게임을 새로고침하면 반영돼요.")
    if run["failed"]:
        SAY(f"못 만든 곡 {len(run['failed'])}개 (원래 AI 채보 그대로):")
        for v, e in run["failed"].items():
            SAY(f"  {v}: {e[:100]}")
    SAY("되돌리려면 16_전체원래AI채보로되돌리기.bat (곡 하나는 14번)")


def cmd_all_undo():
    """--all 로 바꾼 곡을 전부 원래 MuG 채보(out 폴더)로 다시 올림"""
    srv = L.get_server(need_key=True)
    run = json.loads(RUN_FILE.read_text(encoding="utf-8")) if RUN_FILE.exists() else {}
    ids = run.get("done") or []
    if not ids:
        SAY("새 AI로 전체 바꾸기를 한 곡이 없어요.")
        return
    n = 0
    for vid in ids:
        p = L.OUT / vid / "upload.json"
        if not p.exists():
            SAY(f"  원래 AI 채보가 없어서 그대로 둬요: {vid}")
            continue
        try:
            L.upload(srv, vid, json.loads(p.read_text(encoding="utf-8")))
            n += 1
            SAY(f"  되돌렸어요: {vid}")
        except SystemExit:
            raise
        except Exception as e:
            SAY(f"  건너뜀: {vid} ({e})")
    SAY(f"\n{n}곡을 원래 AI 채보로 되돌렸어요. 게임을 새로고침하면 반영돼요.")


def cmd_resend(link):
    vid = L.parse_vid(link) or link.strip()
    p = OUTM / vid / "upload.json"
    if not p.exists():
        raise SystemExit("이 곡은 새 AI로 만든 게 없어요.")
    r = L.upload(L.get_server(need_key=True), vid, json.loads(p.read_text(encoding="utf-8")))
    SAY(f"새 AI 채보를 다시 올렸어요: {r.get('counts')}")


SPEED = OUTM / "_speed"
SPEED_BACKUP = ROOT / "backup_speed"
MODES = [("reuse", "빠른 방식"), ("seq", "예전 방식"), ("server", "2번 (난이도 묶어서)"), ("parallel", "1번 (조각 한꺼번에)")]
WORKING = ("claimed", "info", "download", "analyze", "ai", "upload")


def wait_idle(srv):
    """엔진이 채보를 만드는 중이거나 게임 중이면 끝날 때까지 기다림 (같이 돌면 시간이 섞여서 비교가 안 됨)"""
    said = ""
    while True:
        try:
            busy = [j for j in srv.call("GET", "jobs", timeout=15).get("jobs", []) if j.get("stage") in WORKING]
        except Exception:
            busy = []
        why = f"엔진이 '{(busy[0].get('title') or '')[:30]}' 채보를 만드는 중" if busy else busy_reason(before_start=True)
        if not why:
            return
        if why != said:
            SAY(f"  {why}이라 끝날 때까지 기다려요... (30초마다 다시 봐요)")
            said = why
        time.sleep(30)


def chart_stats(chosen):
    return {d: {"stars": round(c[0], 1), "notes": len(c[1])} for d, c in chosen.items()}


def cmd_speed(ids):
    """속도 시험: 같은 곡을 방식마다(빠른 / 예전 / 2번 / 1번) 만들어 걸린 시간·별점·노트 수 비교 → 1번 방식 채보는 게임에 잠깐 올림"""
    import chartgen
    need_installed()
    srv = L.get_server(need_key=True)
    ids = [L.parse_vid(x) or x.strip() for x in ids if x.strip()]
    if not ids:                                        # 비우면 최근에 AI 채보를 만든 곡 2개
        sums = sorted((p for p in OUTM.glob("*/summary.json") if not p.parent.name.startswith("_")),
                      key=lambda p: -p.stat().st_mtime)
        ids = [p.parent.name for p in sums][:2]
    SAY(f"속도 시험: {len(ids)}곡 × {len(MODES)}가지 방식 (곡마다 20~27분쯤)")
    rows = []
    for vid in ids:
        song = srv.call("GET", f"songs/{vid}")
        title = song.get("title", vid)
        basic = song.get("charts") or {}
        targets = {d: chartgen.star_rating(basic[d], 4) for d in L.DIFF_ORDER if basic.get(d)}
        duration = float(song.get("duration") or 900)
        wdir = L.WORK / ("speed_" + vid)
        res = {}
        try:
            SAY(f"\n========== {title} ==========")
            SAY("오디오 받는 중")
            wav, _ = L.download_audio(vid, wdir)
            for mode, name in MODES:
                wait_idle(srv)
                SAY(f"\n--- {name} ---")
                odir = SPEED / vid / mode
                t0 = time.time()
                try:
                    made = generate(wav, odir, mode, targets=targets, duration=duration)
                except Exception as e:
                    traceback.print_exc()
                    made = []
                    SAY(f"  ⚠ {name} 실패: {e}")
                secs = time.time() - t0
                if not made:
                    res[mode] = {"secs": round(secs), "fail": True}
                    continue
                quiet = find_quiet(wav, made, duration)
                body, chosen, cands = choose(made, targets, duration, quiet)
                save(odir, vid, title, targets, body, chosen, cands, secs)
                res[mode] = {"secs": round(secs), "charts": chart_stats(chosen)}
                SAY(f"  {name}: {secs / 60:.1f}분")
        finally:
            shutil.rmtree(wdir, ignore_errors=True)
        rows.append({"vid": vid, "title": title, "targets": {d: round(v, 1) for d, v in targets.items()}, "res": res})
        pb = SPEED / vid / "parallel" / "upload.json"
        bk, cur = SPEED_BACKUP / vid, OUTM / vid
        if pb.exists() and (cur / "upload.json").exists():   # 1번 방식 채보를 게임에 잠깐 올려서 직접 쳐 보게 (지금 AI 채보는 보관)
            if not bk.exists():
                shutil.copytree(cur, bk)
            L.upload(srv, vid, json.loads(pb.read_text(encoding="utf-8")))
            SAY("  1번 방식 채보를 게임에 올렸어요 (지금 AI 채보는 보관해 뒀어요)")
    SPEED.mkdir(parents=True, exist_ok=True)
    (SPEED / "report.json").write_text(json.dumps({"at": time.time(), "rows": rows}, ensure_ascii=False, indent=1), encoding="utf-8")
    lines = ["", "=" * 60, "속도 시험 결과 (분)", f"{'곡':<28} " + " ".join(f"{n:>14}" for _, n in MODES)]
    for r in rows:
        cells = [("실패" if r["res"].get(m, {}).get("fail") else f"{r['res'][m]['secs'] / 60:.1f}") if m in r["res"] else "-" for m, _ in MODES]
        lines.append(f"{r['title'][:28]:<28} " + " ".join(f"{c:>14}" for c in cells))
        for m, name in MODES:                          # 난이도별 ★·노트 수 (기존 채보 ★ 대비)
            ch = r["res"].get(m, {}).get("charts")
            if ch:
                lines.append(f"    {name:<16} " + " · ".join(f"{L.DIFF_KO.get(d, d)} ★{c['stars']}/{c['notes']}" for d, c in ch.items()))
    lines += ["", "1번 방식 채보를 그 곡들에 올려 뒀어요. 게임을 새로고침하고 AI 채보로 쳐 보세요.",
              "마음에 안 들면 19_AI속도시험되돌리기.bat 으로 원래 AI 채보로 돌아가요.",
              "결과 파일: out_mapper\\_speed\\report.json"]
    (SPEED / "report.txt").write_text("\n".join(lines), encoding="utf-8")
    for x in lines:
        SAY(x)


def cmd_speed_undo():
    bks = [bk for bk in sorted(SPEED_BACKUP.glob("*")) if (bk / "upload.json").exists()] if SPEED_BACKUP.exists() else []
    if not bks:
        SAY("되돌릴 곡이 없어요.")
        return
    srv = L.get_server(need_key=True)
    n = 0
    for bk in bks:
        up = bk / "upload.json"
        L.upload(srv, bk.name, json.loads(up.read_text(encoding="utf-8")))
        cur = OUTM / bk.name
        if cur.exists():
            shutil.rmtree(cur)
        shutil.copytree(bk, cur)
        shutil.rmtree(bk)
        n += 1
        SAY(f"  되돌렸어요: {bk.name}")
    SAY(f"\n{n}곡을 원래 AI 채보로 되돌렸어요. 게임을 새로고침하면 반영돼요." if n else "되돌릴 곡이 없어요.")


def cmd_mode(mode):
    names = dict(MODES)
    skip = None
    if mode not in names:
        cur = mapper_mode()
        SAY(f"지금 방식: {names[cur]}" + (" (후보는 5개 다 만듦)" if cur == "reuse" and not skip_enabled() else ""))
        SAY("  1 = 빠른 방식 (모델을 한 번만 올려 두고, 안 쓰일 후보는 건너뜀) ← 기본")
        SAY("  2 = 빠른 방식인데 후보는 5개 다 만들기")
        SAY("  3 = 예전 방식 (후보마다 프로그램을 새로 켬)")
        SAY("  4 = 난이도 묶어서 (시험용) · 5 = 조각 한꺼번에 (시험용)")
        pick = input("번호: ").strip()
        mode = {"1": "reuse", "2": "reuse", "3": "seq", "4": "server", "5": "parallel"}.get(pick, "")
        if mode not in names:
            SAY("바꾸지 않았어요.")
            return
        skip = pick != "2"
    st = L.load_settings()
    st["mapperMode"] = mode
    if skip is not None:
        st["mapperSkip"] = skip
    L.save_settings(st)
    SAY(f"앞으로 새 곡 AI 채보는 '{names[mode]}'으로 만들어요. (실행기를 다시 켤 필요 없어요)")


def main():
    ap = argparse.ArgumentParser(description="새 AI(Mapperatorinator) 채보")
    ap.add_argument("--try", dest="try_", default="")
    ap.add_argument("--resend", default="")
    ap.add_argument("--dry", default="", help="시험: 만들어 보기만 하고 게임에는 안 올림")
    ap.add_argument("--all", action="store_true")
    ap.add_argument("--all-undo", action="store_true")
    ap.add_argument("--skip", nargs="*", default=[])
    ap.add_argument("--speed", nargs="*", default=None, help="속도 시험 (곡 링크/ID, 비우면 최근 2곡)")
    ap.add_argument("--speed-undo", action="store_true")
    ap.add_argument("--mode", nargs="?", const="", default=None, help="AI 채보 방식 바꾸기 (reuse/seq/server/parallel)")
    argv = sys.argv[1:]
    for i, x in enumerate(argv[:-1]):                 # '-'로 시작하는 곡 ID
        if x in ("--try", "--resend", "--dry") and argv[i + 1].startswith("-"):
            argv[i:i + 2] = [f"{x}={argv[i + 1]}"]
            break
    tail, speed = [], None
    if "--speed" in argv:                              # 그 뒤는 전부 곡 링크/ID (띄어쓰기·쉼표로 여러 개, '-'로 시작해도 됨)
        k = argv.index("--speed")
        argv, speed = argv[:k + 1], [y for x in argv[k + 1:] for y in x.replace(",", " ").split()]
    if "--skip" in argv:                               # 그 뒤는 전부 곡 ID ('-'로 시작하는 ID도 그대로)
        k = argv.index("--skip")
        argv, tail = argv[:k + 1], argv[k + 1:]
    a = ap.parse_args(argv)
    if tail:
        a.skip = tail
    if speed is not None:
        a.speed = speed
    try:
        if a.speed is not None:
            cmd_speed(a.speed)
            return
        if a.speed_undo:
            cmd_speed_undo()
            return
        if a.mode is not None:
            cmd_mode(a.mode)
            return
        if a.dry:
            cmd_dry(a.dry)
            return
        if a.all_undo:
            cmd_all_undo()
            return
        if a.all:
            cmd_all(a.skip)
            return
        if a.resend:
            cmd_resend(a.resend)
            return
        link = a.try_ or input("새 AI로 만들어 볼 곡의 유튜브 링크 (게임에 있는 곡): ").strip()
        cmd_try(link)
    except SystemExit:
        raise
    except KeyboardInterrupt:
        SAY("\n멈췄어요.")
    except Exception as e:
        traceback.print_exc()
        SAY(f"\n문제가 생겼어요: {e}\n위 메시지를 캡처해서 보내 주세요.")
        sys.exit(1)


if __name__ == "__main__":
    main()
