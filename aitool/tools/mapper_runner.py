"""
새 AI(Mapperatorinator) 일꾼 — 모델을 한 번만 올려 두고 후보 채보를 이어서 만들어요 (mapper_test.py 가 켜고 끔)
 예전에는 후보 하나마다 프로그램을 새로 켜서 모델을 다시 올렸음 (한 번에 20초쯤). 이 일꾼은 켜진 채로 일을 계속 받음.

 - 새 AI 전용 파이썬(mapper\\venv)으로, 새 AI 코드 폴더(mapper\\repo)에서 실행됨
 - 일은 표준입력으로 한 줄에 하나씩(JSON) 받음:
     {"id": 1, "overrides": ["audio_path='..'", "difficulty=1.9", ...]}   후보 하나 만들기 (inference.py 에 주던 값 그대로)
     {"cmd": "warm", "overrides": [...]}                                   모델만 미리 올려 두기
     {"cmd": "drop_base"}                                                  박자 찾기용 모델 내리기 (박자를 찾은 뒤엔 안 씀)
     {"cmd": "quit"}                                                       끝내기 (입력이 닫혀도 끝남)
 - 결과는 표준출력에 '@@LB@@ {JSON}' 한 줄로 알림: ready / warm / done(path) / fail(err) / dropped
 - 채보를 만드는 순서와 값은 새 AI의 inference.py main() 과 똑같음 (모델을 다시 올리지 않는 것만 다름)
"""
import gc
import json
import os
import sys
import time
import traceback

MARK = "@@LB@@ "


def emit(**kw):
    sys.stdout.write(MARK + json.dumps(kw, ensure_ascii=True) + "\n")
    sys.stdout.flush()


def main():
    repo = os.getcwd()                                   # 새 AI 코드 폴더 (mapper_test.py 가 여기서 켬)
    here = os.path.dirname(os.path.abspath(__file__))
    # 이 파일이 있는 tools 폴더는 빼고(같은 이름 파일이 섞이지 않게) 새 AI 코드 폴더를 맨 앞에
    sys.path[:] = [p for p in sys.path if os.path.abspath(p or os.curdir) != here]
    sys.path.insert(0, repo)
    for s in (sys.stdout, sys.stderr):
        try:
            s.reconfigure(encoding="utf-8", errors="replace", line_buffering=True)
        except Exception:
            pass
    t0 = time.time()
    import torch
    from accelerate.utils import set_seed
    from hydra import compose, initialize_config_dir
    from omegaconf import DictConfig, OmegaConf
    import inference as inf

    initialize_config_dir(config_dir=os.path.join(repo, "configs", "inference"), version_base="1.1")
    models = {}                 # (종류, 모델 경로, ...) → (모델, 토크나이저)
    state = {"env": False}

    def mem():
        """그래픽카드 메모리 (MB): 지금 / 가장 많이 썼을 때"""
        try:
            if torch.cuda.is_available():
                return [int(torch.cuda.memory_allocated() / 1048576), int(torch.cuda.max_memory_allocated() / 1048576)]
        except Exception:
            pass
        return None

    def prepare(job):
        cfg = compose(config_name=job.get("config") or "v32", overrides=list(job.get("overrides") or []))
        args = OmegaConf.to_object(cfg) if isinstance(cfg, DictConfig) else cfg
        inf.compile_args(args)
        if args.use_server or args.generate_positions:
            raise RuntimeError("일꾼은 use_server·generate_positions 를 쓰지 않는 설정만 받아요")
        if not state["env"]:
            inf.setup_inference_environment(args.seed)
            state["env"] = True
        else:
            set_seed(args.seed)
        return args

    def get_model(args, base=False):
        """inference.py main() 과 같은 값으로 모델 올리기 — 한 번 올린 건 다시 안 올림
        base: 박자 찾기용 기본 모델 (게임 모드 전용 모델이 따로 있을 때 main() 이 하나 더 올리는 그것)"""
        key = ("base" if base else "main", str(args.model_path), args.gamemode,
               False if base else bool(args.auto_select_gamemode_model), str(args.precision),
               str(args.attn_implementation), str(args.device), None if base else str(args.lora_path),
               bool(args.fast_decoder_loop))
        if key not in models:
            t = time.time()
            if base:
                models[key] = inf.load_model_with_server(
                    args.model_path, args.train, args.device,
                    max_batch_size=args.max_batch_size, use_server=args.use_server,
                    precision=args.precision, attn_implementation=args.attn_implementation,
                    gamemode=args.gamemode, auto_select_gamemode_model=False,
                    fast_decoder_loop=args.fast_decoder_loop)
            else:
                models[key] = inf.load_model_with_server(
                    args.model_path, args.train, args.device,
                    max_batch_size=args.max_batch_size, use_server=args.use_server,
                    precision=args.precision, attn_implementation=args.attn_implementation,
                    lora_path=args.lora_path, gamemode=args.gamemode,
                    auto_select_gamemode_model=args.auto_select_gamemode_model,
                    fast_decoder_loop=args.fast_decoder_loop)
            print(f"[runner] 모델 올림 ({'박자용' if base else '채보용'}) {time.time() - t:.1f}초", flush=True)
        return models[key]

    def drop_base():
        """박자 찾기용 모델을 메모리에서 내림 (못 내려도 채보에는 문제 없음)"""
        n = 0
        for key in [k for k in models if k[0] == "base"]:
            m, _tok = models.pop(key)
            try:
                from osuT5.osuT5.inference import compiled_decode as cd
                for k in [k for k in list(cd._decoder_cache) if k[0] == id(m)]:
                    del cd._decoder_cache[k]
            except Exception:
                pass
            del m, _tok
            n += 1
        gc.collect()
        try:
            if torch.cuda.is_available():
                torch.cuda.empty_cache()
        except Exception:
            pass
        return n

    def run(job):
        args = prepare(job)
        model, tokenizer = get_model(args)
        timing_model, timing_tokenizer = None, None
        sep = bool(inf.should_load_separate_timing_model(args))
        if sep:
            print("Using base model for timing generation.")
            timing_model, timing_tokenizer = get_model(args, base=True)
        generation_config, beatmap_config = inf.get_config(args)
        _result, result_path = inf.generate(
            args,
            generation_config=generation_config,
            beatmap_path=args.beatmap_path,
            beatmap_config=beatmap_config,
            model=model,
            tokenizer=tokenizer,
            timing_model=timing_model,
            timing_tokenizer=timing_tokenizer,
            diff_model=None,
            diff_tokenizer=None,
            refine_model=None,
        )
        return str(result_path), sep

    emit(ev="ready", secs=round(time.time() - t0, 1), cuda=bool(torch.cuda.is_available()))
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            job = json.loads(line)
        except ValueError:
            continue
        cmd = job.get("cmd") or "gen"
        if cmd == "quit":
            break
        t = time.time()
        try:
            if cmd == "drop_base":
                emit(ev="dropped", n=drop_base(), mem=mem())
            elif cmd == "warm":
                get_model(prepare(job))
                emit(ev="warm", secs=round(time.time() - t, 1), mem=mem())
            else:
                path, sep = run(job)
                emit(ev="done", id=job.get("id"), path=path, secs=round(time.time() - t, 1), mem=mem(), sep=sep)
        except KeyboardInterrupt:
            raise
        except BaseException as e:                       # 무엇이든 잡아서 알리고, 다음 일을 기다림
            traceback.print_exc()
            try:
                gc.collect()
                if torch.cuda.is_available():
                    torch.cuda.empty_cache()
            except Exception:
                pass
            emit(ev="fail", id=job.get("id"), cmd=cmd, err=(type(e).__name__ + ": " + str(e))[:300],
                 secs=round(time.time() - t, 1))


if __name__ == "__main__":
    main()
