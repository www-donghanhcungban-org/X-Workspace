"""Ô CPU dùng chung giữa các tiến trình và phiên trên một máy (T-5338, ADR-0163): mỗi nhân một ô, không daemon.

Mỗi ô là một tệp khoá riêng người dùng (flock trên POSIX, một byte trên Windows); giữ ô = giữ
khoá, nhân hệ điều hành tự nhả khi tiến trình chết (kể cả `kill -9`) nên không có sổ phải dọn. Số ô = số nhân của tiến
trình (`os.process_cpu_count()`, như `nproc`); `XT_SLOTS` hạ trần (nguyên, không vượt số nhân) hoặc `0` = tắt. Ai muốn
ô phải giữ cửa xoay `turn.lock` trong lúc gom ô, nên việc nặng đang gom không bị việc nhẹ chen mãi.
Mặc định chờ đủ ô, kể cả khi mỗi dự án dùng TMPDIR riêng (D-1014). Chỉ phép thăm dò đặt hạn chờ.

Người giữ ô tính cho cả cây tiến trình con của nó (T-5339, ADR-0164): cây con thấy `XT_SLOTS=0` (`nested`) nên không
gom ô lần nữa — lồng nhau thì việc con chờ chính ô tổ tiên đang giữ. `dev-task.sh` giữ ô cho lệnh nặng qua
`python3 -I xt_slots.py hold N` (tiến trình con giữ ô tới khi ống stdin đóng — bash cha xong hoặc chết)."""

from __future__ import annotations

import errno
import importlib
import os
import re
import stat
import sys
import time
import types
from contextlib import contextmanager
from pathlib import Path
from typing import BinaryIO, Callable, Iterator, List, Mapping, MutableMapping, Optional, Sequence, TextIO

ENV = "XT_SLOTS"
JOBS = "XT_JOBS"  # số tiến trình con lệnh nặng được mở (dev-task.sh, xt.yaml)
SLOT_BASE = Path("/tmp")  # cùng thư mục với bản cũ ở cấu hình mặc định trên Linux
POLL = 0.2
LOADAVG = "/proc/loadavg"


def runnable_others(loadavg: str) -> Optional[int]:
    """Trường 4 của loadavg, trừ tiến trình đọc. Không đo được thì chỉ dùng khoá."""
    try:
        with open(loadavg, encoding="ascii", errors="replace") as f:
            fields = re.findall(r"[^ \t\n]+", f.readline())
    except OSError:
        return None
    m = re.fullmatch(r"([0-9]{1,9})/[0-9]+", fields[3]) if len(fields) > 3 else None
    return None if m is None else max(0, int(m.group(1)) - 1)


def _room(want: int) -> bool:
    # /proc/loadavg đo toàn máy. Trần riêng của tiến trình đã được tính khi đặt số ô.
    busy = runnable_others(LOADAVG)
    return busy is None or busy + want <= (os.cpu_count() or want)


def _fcntl() -> Optional[types.ModuleType]:
    """Backend khoá ô CPU. Khoá state của CLI vẫn yêu cầu fcntl."""
    try:
        import fcntl
    except ImportError:
        try:
            return importlib.import_module("msvcrt")
        except ImportError:
            return None
    return fcntl


def slot_count(env: Optional[Mapping[str, str]] = None) -> int:
    """Tổng số ô: số nhân; `XT_SLOTS` nguyên ≥ 0 hạ trần (`0` = tắt, vượt số nhân → số nhân); rác → số nhân."""
    cpus = os.process_cpu_count() or 1
    raw = (os.environ if env is None else env).get(ENV, "").strip()
    return min(cpus, int(raw)) if raw.isascii() and raw.isdigit() else cpus


def slot_dir() -> Path:
    """Windows không có uid, dùng hồ sơ người dùng để chia khoá giữa các dự án."""
    uid = getattr(os, "getuid", None)
    return SLOT_BASE / f"xt-slots-{uid()}" if uid else Path.home() / ".xt-slots"


class Held:
    """Các ô đang giữ (mỗi ô một fd đã khoá). Đóng fd để nhả khoá."""

    def __init__(self, fds: List[int], total: int) -> None:
        self.fds, self.total = fds, total

    @property
    def count(self) -> int:
        return len(self.fds)

    @property
    def exclusive(self) -> bool:
        """Giữ mọi ô (hoặc ô tắt): không việc nào khác của cơ chế ô giữ ô cùng lúc."""
        return self.count >= self.total

    def release(self) -> None:
        while self.fds:
            os.close(self.fds.pop())

    def __enter__(self) -> Held:
        return self

    def __exit__(self, *exc: object) -> None:
        self.release()


def _try_lock(fc: types.ModuleType, path: Path) -> Optional[int]:
    """fd đã khoá độc quyền không chờ, hoặc None khi đã có người giữ (kể cả fd khác của chính tiến trình này)."""
    windows = not hasattr(fc, "flock")
    fd = os.open(path, os.O_RDWR | os.O_CREAT, 0o600)
    try:
        if windows:
            fc.locking(fd, fc.LK_NBLCK, 1)  # fd mới mở ở byte 0, kể cả khi tệp trống
        else:
            fc.flock(fd, fc.LOCK_EX | fc.LOCK_NB)
    except OSError as exc:
        os.close(fd)
        if isinstance(exc, BlockingIOError) or (windows and exc.errno == errno.EACCES):
            return None
        raise
    return fd


def _always() -> bool:
    return True


def _gather(
    fc: types.ModuleType, d: Path, want: int, total: int, deadline: Optional[float], alive: Callable[[], bool] = _always
) -> List[int]:
    """Giữ cửa xoay rồi gom đủ ô. Ngừng khi bên đặt đã chết hoặc phép thăm dò tới hạn."""

    def due() -> bool:
        return (deadline is not None and time.monotonic() >= deadline) or not alive()

    def ready() -> bool:
        return len(held) == want and (deadline is not None or _room(want))

    held: List[int] = []
    turn = _try_lock(fc, d / "turn.lock")
    while turn is None and not due():
        time.sleep(POLL)
        turn = _try_lock(fc, d / "turn.lock")
    if turn is None:
        return held
    try:
        while True:
            for i in range(total):
                fd = _try_lock(fc, d / f"slot-{i}.lock") if len(held) < want else None
                held += [] if fd is None else [fd]
            if ready() or due():
                return held
            time.sleep(POLL)
    except BaseException:
        Held(held, total).release()  # không giữ ô mồ côi trong tiến trình sống lâu
        raise
    finally:
        os.close(turn)


def acquire(
    want: int,
    wait: Optional[float] = None,
    root: Optional[Path] = None,
    total: Optional[int] = None,
    alive: Callable[[], bool] = _always,
) -> Held:
    """Chờ đủ `want` ô (trong [1, tổng ô]). Chỉ truyền `wait` để thăm dò, có thể nhận ít ô hơn."""
    n = slot_count() if total is None else total
    fc = _fcntl()
    if n <= 0 or fc is None:
        return Held([], 0)
    d = root or slot_dir()
    d.mkdir(mode=0o700, exist_ok=True)
    deadline = None if wait is None else time.monotonic() + wait
    return Held(_gather(fc, d, max(1, min(want, n)), n, deadline, alive), n)


@contextmanager
def nested(jobs: Optional[int] = None, env: Optional[MutableMapping[str, str]] = None) -> Iterator[None]:
    """Trong khối: cây tiến trình con không gom ô lần nữa (`XT_SLOTS=0` — người giữ ô đã tính cả cây); `jobs` → đặt
    `XT_JOBS` = số tiến trình lệnh tự song song được mở. Ra khỏi khối → trả hai biến về giá trị cũ (vắng → xoá)."""
    e = os.environ if env is None else env
    saved = {k: e.get(k) for k in (ENV, JOBS)}
    e[ENV] = "0"
    if jobs is not None:
        e[JOBS] = str(jobs)
    try:
        yield
    finally:
        for k, v in saved.items():
            if v is None:
                e.pop(k, None)
            else:
                e[k] = v


def _windows_pipe_alive(stdin: BinaryIO) -> Optional[Callable[[], bool]]:
    """Quan sát đầu ghi của ống điều khiển mà không đọc hoặc mở thêm luồng."""
    try:
        fd = stdin.fileno()
        mode = os.fstat(fd).st_mode
    except OSError:
        return None
    if not stat.S_ISFIFO(mode):
        return None
    ctypes = importlib.import_module("ctypes")
    crt = importlib.import_module("msvcrt")
    handle = ctypes.c_void_p(crt.get_osfhandle(fd))
    peek = ctypes.WinDLL("kernel32", use_last_error=True).PeekNamedPipe

    def writer_alive() -> bool:
        if peek(handle, None, 0, None, None, None):
            return True
        error = ctypes.get_last_error()
        if error in (109, 232, 233):  # ERROR_BROKEN_PIPE, ERROR_NO_DATA, ERROR_PIPE_NOT_CONNECTED
            return False
        raise ctypes.WinError(error)

    return writer_alive


def hold(want: int, out: TextIO, stdin: BinaryIO, alive: Optional[Callable[[], bool]] = None) -> int:
    """`xt_slots.py hold N` cho `dev-task.sh` (T-5339): chờ đủ N ô (`0` = mọi ô), in MỘT dòng
    `giữ tổng giây_chờ` rồi giữ tới khi stdin hết (EOF: bash cha đóng ống hoặc chết). Khi còn chờ ô, theo dõi PID
    cha trên POSIX và đầu ghi ống trên Windows, nơi PID cha vẫn giữ nguyên sau khi cha chết."""
    parent = os.getppid()

    def parent_alive() -> bool:
        return os.getppid() == parent

    t0 = time.monotonic()
    n = slot_count()
    pipe_alive = _windows_pipe_alive(stdin) if alive is None and n and sys.platform == "win32" else None
    running = alive or pipe_alive or parent_alive
    with acquire(want or n, total=n, alive=running) as held:
        if not running():
            return 1
        print(f"{held.count} {held.total} {time.monotonic() - t0:.1f}", file=out, flush=True)
        stdin.read()
    return 0


def main(argv: Sequence[str]) -> int:
    """CLI: `hold N` (N nguyên ≥ 0); sai cú pháp → 2; ống hỏng → 1; Ctrl-C → 130 (ô nhả khi tiến trình thoát)."""
    if len(argv) != 2 or argv[0] != "hold" or not (argv[1].isascii() and argv[1].isdigit()):
        print("dùng: xt_slots.py hold N   (N = số ô muốn, 0 = mọi ô)", file=sys.stderr)
        return 2
    try:
        return hold(int(argv[1]), sys.stdout, sys.stdin.buffer)
    except KeyboardInterrupt:
        return 130
    except OSError as exc:
        print(f"[xt] ô CPU: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
