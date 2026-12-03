import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  writeFileSync,
  mkdirSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

function run(services: string, stopped = "1", fail = "0") {
  const dir = mkdtempSync(join(tmpdir(), "xw-compose-backup-test-"));
  const bin = join(dir, "bin");
  const out = join(dir, "out");
  mkdirSync(bin);
  mkdirSync(out);
  writeFileSync(
    join(bin, "docker"),
    '#!/usr/bin/env bash\nif [ "$FAKE_FAIL" = 1 ]; then exit 1; fi\nprintf "%s\\n" "$FAKE_SERVICES"\n',
    { mode: 0o755 },
  );
  const result = spawnSync("bash", ["scripts/backup-compose-experimental.sh"], {
    env: {
      ...process.env,
      PATH: `${bin}:${process.env.PATH}`,
      BACKUP_DIR: out,
      BACKUP_WRITERS_STOPPED: stopped,
      FAKE_SERVICES: services,
      FAKE_FAIL: fail,
    },
    encoding: "utf8",
  });
  return { result, out };
}
describe("sao lưu Compose fail-closed", () => {
  it("không bắt đầu khi chưa xác nhận dừng writer", () => {
    expect(run("db", "").result.status).not.toBe(0);
  });
  it("không sao lưu khi app vẫn chạy", () => {
    const { result, out } = run("db\napp");
    expect(result.status).not.toBe(0);
    expect(readdirSync(out)).toEqual([]);
  });
  it("không coi lỗi kiểm trạng thái Compose là app đã dừng", () => {
    const { result, out } = run("", "1", "1");
    expect(result.status).not.toBe(0);
    expect(readdirSync(out)).toEqual([]);
  });
  it("không sao lưu khi CSDL không chạy", () => {
    const { result, out } = run("");
    expect(result.status).not.toBe(0);
    expect(readdirSync(out)).toEqual([]);
  });
});

describe("công bố backup", () => {
  it("không tạo marker COMPLETE khi fsync thư mục đích thất bại", () => {
    const dir = mkdtempSync(join(tmpdir(), "xw-backup-publish-"));
    const bin = join(dir, "bin"),
      out = join(dir, "out"),
      fixture = join(dir, "fixture");
    mkdirSync(bin);
    mkdirSync(out);
    mkdirSync(fixture);
    mkdirSync(join(fixture, "blobs"));
    writeFileSync(
      join(bin, "docker"),
      `#!/usr/bin/env bash
case "$*" in
  *"ps --status running --services"*) printf 'db\\n' ;;
  *"pg_dump"*) printf 'synthetic-dump' ;;
  *"pg_restore --list"*) cat >/dev/null ;;
  *"pg_restore --data-only"*) printf 'COPY public.evidence_blobs (sha256, size_bytes) FROM stdin;\\n\\\\.\\n' ;;
  *"-czf - -C /data blobs"*) tar -czf - -C "$FAKE_FIXTURE" blobs ;;
  *"-tzf -"*) tar -tzf - ;;
  *) exit 1 ;;
esac
`,
      { mode: 0o755 },
    );
    const realPython = spawnSync("which", ["python3"], {
      encoding: "utf8",
    }).stdout.trim();
    expect(realPython).not.toBe("");
    writeFileSync(
      join(bin, "python3"),
      `#!/usr/bin/env bash
count=0
if [ -f "$PY_COUNT_FILE" ]; then read -r count < "$PY_COUNT_FILE"; fi
count=$((count + 1)); printf '%s\\n' "$count" > "$PY_COUNT_FILE"
if [ "$count" -eq 3 ]; then exit 1; fi
exec "$REAL_PYTHON" "$@"
`,
      { mode: 0o755 },
    );
    const result = spawnSync(
      "bash",
      ["scripts/backup-compose-experimental.sh"],
      {
        env: {
          ...process.env,
          PATH: `${bin}:${process.env.PATH}`,
          BACKUP_DIR: out,
          BACKUP_WRITERS_STOPPED: "1",
          FAKE_FIXTURE: fixture,
          PY_COUNT_FILE: join(dir, "count"),
          REAL_PYTHON: realPython,
        },
        encoding: "utf8",
      },
    );
    expect(result.status).not.toBe(0);
    const published = readdirSync(out).filter((name) => !name.startsWith("."));
    expect(published).toHaveLength(1);
    expect(existsSync(join(out, published[0]!, "COMPLETE"))).toBe(false);
  });
});

describe("đối chiếu blob từ dump", () => {
  function verify(mode: string) {
    const dir = mkdtempSync(join(tmpdir(), "xw-verify-blob-"));
    const create = String.raw`
import hashlib, io, pathlib, sys, tarfile
p=pathlib.Path(sys.argv[1]); mode=sys.argv[2]
items=[b'first',b'second']
rows=[(hashlib.sha256(b).hexdigest(),len(b)) for b in items]
with (p/'metadata.sql').open('w') as f:
 f.write('COPY public.evidence_blobs (id, sha256, size_bytes, content_type) FROM stdin;\n')
 for i,(h,n) in enumerate(rows): f.write(f'{i}\t{h}\t{n}\ttext/plain\n')
 f.write(f'3\t{rows[0][0]}\t{rows[0][1]}\ttext/plain\n')
 if mode != 'truncated': f.write('\\.\n')
with tarfile.open(p/'blobs.tgz','w:gz') as a:
 for i,b in enumerate(reversed(items)):
  if mode == 'missing' and i == 0: continue
  sha=hashlib.sha256(b).hexdigest()
  content=(b'X'+b[1:]) if mode == 'corrupt' and i == 0 else b
  info=tarfile.TarInfo(f'blobs/{sha[:2]}/{sha}'); info.size=len(content); a.addfile(info,io.BytesIO(content))
`;
    const setup = spawnSync("python3", ["-c", create, dir, mode], {
      encoding: "utf8",
    });
    expect(setup.status).toBe(0);
    return spawnSync(
      "python3",
      [
        "scripts/backup-verify-blobs.py",
        join(dir, "metadata.sql"),
        join(dir, "blobs.tgz"),
        join(dir, "manifest.csv"),
      ],
      { encoding: "utf8" },
    );
  }
  it("chấp nhận blob đúng, thứ tự đảo và hash trùng giữa workspace", () => {
    expect(verify("valid").status).toBe(0);
  });
  it.each(["missing", "corrupt", "truncated"])("từ chối %s", (mode) => {
    expect(verify(mode).status).not.toBe(0);
  });
});
