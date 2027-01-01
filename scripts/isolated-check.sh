#!/usr/bin/env bash
# Linux, Docker cục bộ, CPython uv và Node 24. Chỉ dùng worktree sạch
# không chứa bí mật. Mọi tệp trong worktree đều có thể bị lệnh sửa.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
if [[ ! -f .git || $# == 0 ]]; then
  echo 'Chạy từ worktree liên kết riêng: bash scripts/isolated-check.sh <lệnh> [tham số...]' >&2
  exit 2
fi
common=$(git rev-parse --path-format=absolute --git-common-dir)
python_root=$(python3 -c 'import sys; print(sys.base_prefix)')
node_root=$(dirname "$(dirname "$(readlink -f "$(command -v node)")")")
# Dùng bộ công cụ Linux của máy ở chế độ chỉ đọc. Không chuyển môi trường,
# socket Docker, thư mục cá nhân hay quyền ghi kho Git vào container.
exec docker run --rm --entrypoint "" --network none --read-only \
  --user "$(id -u):$(id -g)" --cap-drop ALL --security-opt no-new-privileges \
  --tmpfs /tmp:rw,nosuid,nodev --env HOME=/tmp \
  --env PATH=/python/bin:/node/bin:/usr/bin:/bin \
  --mount type=bind,src=/usr,dst=/usr,readonly \
  --mount type=bind,src=/etc/ssl/openssl.cnf,dst=/etc/ssl/openssl.cnf,readonly \
  --mount "type=bind,src=$python_root,dst=/python,readonly" \
  --mount "type=bind,src=$node_root,dst=/node,readonly" \
  --mount "type=bind,src=$common,dst=$common,readonly" \
  --mount "type=bind,src=$PWD,dst=$PWD" --workdir "$PWD" \
  node@sha256:873f586f3794f52281bd039bf02c048a0be08fde619338f9941bad1eb6b34530 "$@"
