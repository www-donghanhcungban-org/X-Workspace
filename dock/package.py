"""Đóng gói Windows từ đúng bản Node, Cargo.lock và npm ci. Chạy bằng Python 3.11+."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import tempfile
import tomllib
from zipfile import ZIP_DEFLATED, ZipFile

ROOT = Path(__file__).resolve().parents[1]
DOCK = ROOT / "dock"
NODE = "node-v24.24.0-win-x64"
NODE_SHA = "97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc"
ENTRY = ["@playwright/test", "@puppeteer/browsers", "proxy-agent", "zod"]


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def runtime(out):
    locked = json.loads((ROOT / "package-lock.json").read_bytes())["packages"]
    picked = {}

    def select(pkg):
        if pkg in picked:
            return
        meta = locked[pkg]
        src = ROOT / pkg
        if json.loads((src / "package.json").read_bytes())["version"] != meta["version"]:
            raise ValueError(f"Sai phiên bản {pkg}. Chạy lại npm ci")
        picked[pkg] = {key: meta.get(key) for key in ("version", "license", "integrity")}
        shutil.copytree(src, out / pkg, dirs_exist_ok=True,
                        ignore=shutil.ignore_patterns("node_modules", ".bin", ".cache"))
        for name in meta.get("dependencies", {}):
            base = pkg
            while base and base + "/node_modules/" + name not in locked:
                base = base.rsplit("node_modules/", 1)[0].rstrip("/")
            select((base + "/" if base else "") + "node_modules/" + name)

    for name in ENTRY:
        select("node_modules/" + name)
    (out / "dependencies.json").write_text(json.dumps(picked, indent=2, sort_keys=True))


def licenses(out):
    cargo = Path(os.environ.get("CARGO_HOME", Path.home() / ".cargo"))
    folder = out / "licenses"
    folder.mkdir()
    for pkg in tomllib.loads((DOCK / "Cargo.lock").read_text(encoding="utf8"))["package"]:
        if "source" not in pkg:
            continue
        slug = pkg["name"] + "-" + pkg["version"]
        src = next((cargo / "registry/src").glob("*/" + slug))
        files = [x for x in src.iterdir() if x.name.lower().startswith("license")]
        if not files:
            raise ValueError(f"Không có giấy phép {slug}")
        for name in files:
            shutil.copyfile(name, folder / (slug + "-" + name.name + ".txt"))


def build(args):
    if digest(args.node) != NODE_SHA:
        raise ValueError("SHA-256 Node không khớp")
    version = tomllib.loads((DOCK / "Cargo.toml").read_text(encoding="utf8"))["package"]["version"]
    with tempfile.TemporaryDirectory() as tmp:
        out = Path(tmp) / "X-Workspace-Dock"
        binary = out / "dock/target/release/x-workspace-dock.exe"
        binary.parent.mkdir(parents=True)
        shutil.copyfile(args.exe, binary)
        with ZipFile(args.node) as node:
            (out / "node.exe").write_bytes(node.read(NODE + "/node.exe"))
            (out / "Node-LICENSE.txt").write_bytes(node.read(NODE + "/LICENSE"))
        runtime(out)
        licenses(out)
        (out / "package.json").write_text(json.dumps({
            "name": "x-workspace-dock-portable", "version": version,
            "type": "module", "private": True,
        }))
        for name in ("LICENSE", "dock/start.mjs", "dock/demo.json", "dock/Cargo.lock",
                     "dock/Cargo.toml", "dock/README.md"):
            shutil.copyfile(ROOT / name, out / name)
        for name in ("companion", "dock/src"):
            for src in (ROOT / name).glob("*.ts" if name == "companion" else "*.rs"):
                (out / name).mkdir(exist_ok=True)
                shutil.copyfile(src, out / name / src.name)
        shutil.copyfile(DOCK / "README.md", out / "HUONG-DAN.md")
        for name, commands in {
            "Start": ['cd /d "%~dp0"', r'"%~dp0node.exe" "%~dp0dock\start.mjs"', "if errorlevel 1 pause"],
            "Demo": [r'start "" "%~dp0dock\target\release\x-workspace-dock.exe" --demo'],
            "Test": ["chcp 65001 >nul", r'"%~dp0dock\target\release\x-workspace-dock.exe" --self-test',
                     'set "rc=%errorlevel%"', "pause", "exit /b %rc%"],
        }.items():
            (out / (name + ".cmd")).write_text("@echo off\n" + "\n".join(commands) + "\n", newline="\r\n")
        files = sorted(f for f in out.rglob("*") if f.is_file())
        (out / "SHA256SUMS.txt").write_text("".join(
            digest(f) + "  " + f.relative_to(out).as_posix() + "\n" for f in files
        ), encoding="utf8", newline="\n")
        with ZipFile(args.output, "x", ZIP_DEFLATED, compresslevel=3) as archive:
            for f in files + [out / "SHA256SUMS.txt"]:
                archive.write(f, f.relative_to(tmp))
        with ZipFile(args.output) as archive:
            if archive.testzip():
                raise ValueError("CRC của ZIP không hợp lệ")
        print(len(files) + 1, args.output.stat().st_size, digest(args.output))


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("node", type=Path, help=NODE + ".zip")
    cli.add_argument("output", type=Path, help="Đường dẫn ZIP mới")
    cli.add_argument("--exe", type=Path, default=DOCK / "target/release/x-workspace-dock.exe")
    build(cli.parse_args())
