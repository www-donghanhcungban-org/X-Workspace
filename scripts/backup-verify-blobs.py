#!/usr/bin/env python3
"""Trích metadata blob từ pg_restore và đối chiếu archive theo một lượt tuần tự."""
import csv
import hashlib
import re
import sys
import tarfile
from pathlib import Path

COPY = re.compile(r'^COPY (?:public|"public")\.(?:evidence_blobs|"evidence_blobs") \(([^)]*)\) FROM stdin;$')


def verify(sql_path: Path, archive_path: Path, manifest_path: Path) -> None:
    expected: dict[str, int] = {}
    found = False
    with sql_path.open(encoding="utf-8") as source:
        for raw in source:
            match = COPY.fullmatch(raw.rstrip("\n"))
            if not match:
                continue
            if found:
                raise ValueError("Nhiều bảng metadata blob trong dump")
            found = True
            columns = [name.strip().strip('"') for name in match.group(1).split(",")]
            if len(set(columns)) != len(columns) or "sha256" not in columns or "size_bytes" not in columns:
                raise ValueError("Cột metadata blob không hợp lệ")
            for data in source:
                if data.rstrip("\n") == r"\.":
                    break
                fields = data.rstrip("\n").split("\t")
                if len(fields) != len(columns):
                    raise ValueError("Dòng metadata blob không hợp lệ")
                sha, raw_size = fields[columns.index("sha256")], fields[columns.index("size_bytes")]
                if not re.fullmatch(r"[0-9a-f]{64}", sha) or not raw_size.isdigit() or int(raw_size) < 1:
                    raise ValueError("Giá trị metadata blob không hợp lệ")
                size = int(raw_size)
                if sha in expected and expected[sha] != size:
                    raise ValueError("Một hash có nhiều kích thước")
                expected[sha] = size
            else:
                raise ValueError("Dump metadata blob chưa kết thúc")
    if not found:
        raise ValueError("Không tìm thấy metadata blob trong dump")

    names = {f"blobs/{sha[:2]}/{sha}": (sha, size) for sha, size in expected.items()}
    seen: set[str] = set()
    with tarfile.open(archive_path, "r|gz") as archive:
        for member in archive:
            if member.name not in names:
                continue
            sha, size = names[member.name]
            if member.name in seen or not member.isfile() or member.size != size:
                raise ValueError("Blob trùng, không phải tệp hoặc sai kích thước")
            stream = archive.extractfile(member)
            if stream is None:
                raise ValueError("Không đọc được blob")
            digest = hashlib.sha256()
            while chunk := stream.read(1024 * 1024):
                digest.update(chunk)
            if digest.hexdigest() != sha:
                raise ValueError("Blob sai hash")
            seen.add(member.name)
    if seen != set(names):
        raise ValueError("Blob được tham chiếu bị thiếu")
    with manifest_path.open("w", newline="", encoding="utf-8") as target:
        csv.writer(target).writerows(sorted(expected.items()))


if __name__ == "__main__":
    if len(sys.argv) != 4:
        raise SystemExit("Cách dùng: backup-verify-blobs.py <metadata.sql> <blobs.tgz> <manifest.csv>")
    try:
        verify(*(Path(arg) for arg in sys.argv[1:]))
    except (ValueError, OSError, tarfile.TarError) as error:
        print(f"Không xác minh được blob: {error}", file=sys.stderr)
        raise SystemExit(1)
