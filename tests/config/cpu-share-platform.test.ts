import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";

describe("CPU sharing platform support", () => {
  it("runs consecutive commands without a lease on macOS", () => {
    const script = `
import importlib.util, pathlib, sys
from unittest.mock import patch
path = pathlib.Path('.xtemplates/scripts/xt_cpu_share.py').resolve()
sys.path.insert(0, str(path.parent))
spec = importlib.util.spec_from_file_location('xt_cpu_share', path)
module = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = module
spec.loader.exec_module(module)
with patch.object(module.sys, 'platform', 'darwin'):
    assert not module.probe({})
    assert module.run([sys.executable, '-B', '-c', 'pass'], {}, False) == 0
    assert module.run([sys.executable, '-B', '-c', 'pass'], {}, False) == 0
`;
    expect(() => execFileSync("python3", ["-B", "-c", script])).not.toThrow();
  });
});
