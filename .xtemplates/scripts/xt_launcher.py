#!/usr/bin/env python3
"""Tệp khởi động của khung khi dự án giữ công cụ trong `xt.pyz` (ADR-0193). `install.py --layout artifact` chép tệp này
thành `.xtemplates/scripts/xt.py` và điền băm. Mỗi lần chạy đều băm lại `xt.pyz`: thiếu hay lệch thì thoát 126, mã mà
`dev-task.sh` coi là chặn lệnh, không tìm mã ở nơi khác. `import xt` từ tệp cạnh nó cũng đi qua phép kiểm này."""

import hashlib
import os
import sys
import zipimport
from types import ModuleType

SHA256 = ""


def load(launcher: str, pin: str) -> ModuleType:
    home = os.path.dirname(os.path.realpath(launcher))
    artifact = os.path.join(home, "xt.pyz")
    try:
        with open(artifact, "rb") as handle:
            wrong = "" if hashlib.sha256(handle.read()).hexdigest() == pin else "khác băm đã ghim lúc cài"
    except OSError as exc:
        wrong = exc.strerror or "không đọc được"
    if wrong:
        print(
            f"✗ {artifact}: {wrong}, nên không chạy. Lấy lại bản đã commit (`git checkout -- .xtemplates/scripts`) "
            "hoặc chạy lại `install.py` của khung.",
            file=sys.stderr,
        )
        raise SystemExit(126)
    sys.path[:] = [artifact, *(entry for entry in sys.path if os.path.realpath(entry) != home)]
    source = zipimport.zipimporter(artifact)
    core = sys.modules["xt"] = ModuleType("xt")  # đúng `xt` trong artefact, không tìm theo sys.path
    core.__file__ = source.get_filename("xt")
    exec(source.get_code("xt"), vars(core))
    vars(core)["LAUNCHER"] = os.path.join(home, "xt.py")
    return core


main = load(__file__, SHA256).main
if __name__ == "__main__":
    sys.exit(main())
