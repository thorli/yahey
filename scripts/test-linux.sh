#!/bin/sh
# Runs the checks of .github/workflows/test.yml for a commit in a Linux container, with the Node of the image. Windows skips the tests for links.
# With a compiler, as on GitHub: npm then builds the native parts of ssh2, which the bundle must leave out.
# Usage: scripts/test-linux.sh [ref]   (default: HEAD; uncommitted changes are not included)
set -eu
cd "$(dirname "$0")/.."
IMAGE=$(sed -n 's/^FROM .*\(node:[^ ]*\).*/\1/p' Dockerfile | head -1)
git archive "${1:-HEAD}" | MSYS_NO_PATHCONV=1 docker run --rm -i "$IMAGE" sh -c '
  apk add -q python3 make g++ && mkdir /a && cd /a && tar x && npm ci --no-audit --no-fund --loglevel=error && adduser -D t && chown -R t /a &&
  su t -c "npm run typecheck && npm run build && npm run test --workspaces -- --testTimeout=30000"'
