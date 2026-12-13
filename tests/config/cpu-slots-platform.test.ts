import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";

// Thay test khay CPU cũ (xt_cpu_share): xt_slots không dùng /proc nên hai lệnh nặng liên tiếp không được kẹt ô,
// và nền tảng không có fcntl phải chạy không giới hạn (fail-open) thay vì lỗi.
describe("CPU slots platform support", () => {
  const preamble = `
import importlib.util, pathlib, sys, tempfile
path = pathlib.Path('.xtemplates/scripts/xt_slots.py').resolve()
sys.path.insert(0, str(path.parent))
spec = importlib.util.spec_from_file_location('xt_slots', path)
module = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = module
spec.loader.exec_module(module)
`;

  it("releases slots so consecutive acquisitions succeed", () => {
    const script = `${preamble}
root = pathlib.Path(tempfile.mkdtemp())
for _ in range(2):
    held = module.acquire(1, wait=5, root=root, total=2)
    assert held.count == 1, held.count
    held.release()
`;
    expect(() => execFileSync("python3", ["-B", "-c", script])).not.toThrow();
  });

  it("runs without a limit when fcntl is unavailable", () => {
    const script = `${preamble}
module._fcntl = lambda: None
held = module.acquire(1, wait=1, root=pathlib.Path(tempfile.mkdtemp()), total=2)
assert held.count == 0 and held.total == 0
`;
    expect(() => execFileSync("python3", ["-B", "-c", script])).not.toThrow();
  });
});
