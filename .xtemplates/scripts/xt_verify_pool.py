"""Bể luồng của `loop verify` (T-5335, D-788): chạy các nhóm Gate cùng lúc, giữ thứ tự kết quả và dòng in.

Mỗi Gate vẫn là một tiến trình con riêng (`run_gate_shell` của `xt.py`, cùng `timeout`); luồng chỉ chờ tiến trình nên
không vướng GIL. Số luồng: `XT_VERIFY_JOBS` (nguyên dương, `1` = tuần tự như trước T-5335), không đặt thì số nhân còn
trống (`free_cores`, T-5338) — đo MỘT lần khi khởi động bể, trước khi tạo luồng. Chỉ stdlib, CPython ≥ 3.13 (ADR-0094)."""

from __future__ import annotations

import os
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing, contextmanager
from typing import Any, Callable, Dict, Generator, Iterator, List, Mapping, Optional, Sequence, Tuple, TypeVar

import xt_slots

ENV = "XT_VERIFY_JOBS"
T = TypeVar("T")
R = TypeVar("R")


def free_cores(cpus: Optional[int] = None, loadavg: str = xt_slots.LOADAVG) -> int:
    """Số nhân còn trống (T-5338, D-788): `cpus` (mặc định `os.process_cpu_count()`, như `nproc`) trừ số tiến trình đang
    chạy ở trường 4 `chạy/tổng` của `loadavg` — không kể chính tiến trình đang đo — trong `[1, cpus]`. Không đọc được hoặc
    trường 4 không phải `số/số` (không phải Linux, tệp rác) → nửa số nhân, ít nhất 1. Cùng công thức với `free_jobs` của
    `dev-task.sh` (bash thuần, không gọi Python; test đối chiếu hai đường trên cùng dữ liệu giả)."""
    n = max(1, cpus if cpus is not None else (os.process_cpu_count() or 1))
    busy = xt_slots.runnable_others(loadavg)
    return max(1, n // 2 if busy is None else n - busy)


def default_jobs() -> int:
    """Số luồng mặc định của `loop verify`: số nhân còn trống lúc gọi (`free_cores`)."""
    return free_cores()


def verify_jobs(env: Optional[Mapping[str, str]] = None) -> Optional[int]:
    """Số luồng của `loop verify`: `XT_VERIFY_JOBS` nguyên dương, không đặt → `default_jobs()`; rác/≤ 0 → báo stderr và
    None (bên gọi exit 2, như `XT_RECORD_TIMEOUT`)."""
    raw = (os.environ if env is None else env).get(ENV)
    if raw is None:
        return default_jobs()
    try:
        value = int(raw)
    except ValueError:
        value = 0
    if value > 0:
        return value
    print(f"✗ {ENV} phải là số nguyên dương (1 = chạy Gate tuần tự), nhận {raw!r}", file=sys.stderr)
    return None


@contextmanager
def interruptible_pool(workers: int, name: str, stop: Optional[threading.Event] = None) -> Iterator[ThreadPoolExecutor]:
    """Báo dừng và huỷ việc xếp hàng trước khi đợi các luồng đang chạy."""
    pool = ThreadPoolExecutor(max_workers=workers, thread_name_prefix=name)
    try:
        yield pool
    finally:
        if stop is not None:
            stop.set()
        pool.shutdown(cancel_futures=True)


def ordered(
    fn: Callable[[T], R], items: Sequence[T], jobs: int, stop: Optional[threading.Event] = None
) -> Generator[R, None, None]:
    """`fn(item)` theo đúng thứ tự `items`: phần tử thứ i trả ra khi nó và mọi phần tử trước đã xong. `jobs` ≤ 1 hoặc
    ≤ 1 phần tử → chạy tuần tự trong luồng gọi (hành vi trước T-5335). Lỗi của `fn` ném lại ở vị trí của phần tử đó."""
    if jobs <= 1 or len(items) <= 1:
        yield from map(fn, items)
        return
    with interruptible_pool(min(jobs, len(items)), "xt-verify", stop) as pool:
        futures = [pool.submit(fn, item) for item in items]
        for future in futures:
            yield future.result()


def collect(
    fn: Callable[[T], Tuple[R, str]], items: Sequence[T], jobs: int, stop: Optional[threading.Event] = None
) -> List[R]:
    """Kết quả `fn(item) = (bản ghi, dòng in)` theo thứ tự `items`; in từng dòng ngay khi tới lượt (không đan xen)."""
    out: List[R] = []
    with closing(ordered(fn, items, jobs, stop)) as results:
        for rec, line in results:
            out.append(rec)
            print(line, flush=True)
    return out


Task = Dict[str, Any]


class Turns:
    """Khoá đọc-ghi giữa các luồng của một bể: Gate thường chạy chung (`shared`), lần chạy lại độc quyền (`alone`) chờ
    mọi Gate đang chạy xong và chặn Gate mới (ưu tiên người ghi — không bị chen mãi)."""

    def __init__(self) -> None:
        self.cv, self.active, self.alone_on = threading.Condition(), 0, False

    @contextmanager
    def shared(self) -> Iterator[None]:
        with self.cv:
            self.cv.wait_for(lambda: not self.alone_on)
            self.active += 1
        try:
            yield
        finally:
            with self.cv:
                self.active -= 1
                self.cv.notify_all()

    @contextmanager
    def alone(self) -> Iterator[None]:
        with self.cv:
            self.cv.wait_for(lambda: not self.alone_on)
            self.alone_on = True
            self.cv.wait_for(lambda: self.active == 0)
        try:
            yield
        finally:
            with self.cv:
                self.alone_on = False
                self.cv.notify_all()


def verify_groups(
    groups: Sequence[List[Task]],
    why: Mapping[str, str],
    run: Callable[[str], Tuple[int, str]],
    tail: Callable[[str], str],
    jobs: int,
) -> List[Task]:
    """Bản ghi `results` của `loop verify` cho các nhóm task cùng lệnh Gate (`xt._verify_gates`): nhóm không task nào có
    lý do chạy lại (`why` rỗng) → giữ (`kept`, exit 0 của evidence, không chạy); còn lại `run(gate)` = (exit, output) —
    mỗi nhóm một tiến trình con giữ một ô CPU (`xt_slots`, ADR-0163), `jobs` nhóm cùng lúc; `tail(output)` = đuôi đã che
    bí mật. Gate đỏ khi chạy song song được chạy lại ĐỘC QUYỀN (không Gate nào của bể chạy cùng, giữ mọi ô) và chỉ kết
    quả độc quyền được tính: xanh → ghi nhiễu (`noise`) vào bản ghi và dòng in; đỏ lần nữa → đỏ thật như tuần tự.
    Gate con thấy `XT_SLOTS=0` (`xt_slots.nested`, T-5339): ô của bể đã tính cho chúng — `dev-task.sh` lồng trong Gate
    không chờ ô mà chính bể đang giữ."""
    turns, parallel, total = Turns(), jobs > 1 and len(groups) > 1, xt_slots.slot_count()
    stop = threading.Event()

    @contextmanager
    def slots(want: int) -> Iterator[xt_slots.Held]:
        with xt_slots.acquire(want, total=total, alive=lambda: not stop.is_set()) as held:
            if stop.is_set():
                raise KeyboardInterrupt
            yield held

    def one(group: List[Task]) -> Tuple[Task, str]:
        t = group[0]
        reason = next((why[task["id"]] for task in group if why[task["id"]]), "")
        if not reason:
            line = f"[xt] verify {t['id']}: giữ — evidence v2 khớp lệnh, phạm vi, yêu cầu, digest file"
            return {"task": t["id"], "gate": t["gate"], "exit_code": 0, "kept": True, "output_tail": ""}, line
        with turns.shared(), slots(1):
            code, out = run(t["gate"])
        rec: Task = {"task": t["id"], "gate": t["gate"], "exit_code": code, "rerun": reason}
        note = ""
        if code and parallel:
            with turns.alone(), slots(total) as held:
                first, alone, (code, out) = code, held.exclusive, run(t["gate"])
            if not code:
                rec["noise"] = {"parallel_exit": first, "exclusive": alone}
                note = f"; đỏ khi song song (exit {first}), xanh khi độc quyền → nhiễu"
        rec.update(exit_code=code, output_tail=tail(out))
        return rec, f"[xt] verify {t['id']}: exit {code} ({reason}{note})"

    with xt_slots.nested(1 if total else None):
        return collect(one, groups, jobs, stop)


@contextmanager
def whole_machine(on: bool) -> Iterator[None]:
    """Lệnh chạy SAU bể (lệnh sàn của `loop verify` — `collect` đã chờ mọi Gate xong nên không chồng Gate nào của bể;
    T-5339) chờ đủ MỌI ô máy vì lệnh sàn thường tự song song (`test`, coverage), in số ô
    giữ và giây chờ. Cây con thấy `XT_JOBS` = số ô giữ (≥ 1) và `XT_SLOTS=0`. `on` sai (không lệnh nào) → không gì."""
    if not on:
        yield
        return
    total, t0 = xt_slots.slot_count(), time.monotonic()
    with xt_slots.acquire(total, total=total) as held, xt_slots.nested(held.count or None):
        print(
            f"[xt] verify sàn Gate: giữ {held.count}/{held.total} ô CPU, chờ {time.monotonic() - t0:.1f} s", flush=True
        )
        yield
