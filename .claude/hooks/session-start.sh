#!/bin/bash
# SessionStart hook for Claude Code cloud sessions.
# package.json requires Node >=26 (engines + devEngines, onFail: error), but the
# cloud image defaults to Node 22, where every npm script and the git hooks fail.
# This installs the Node version in .nvmrc, puts it first on the session PATH,
# and installs dependencies (whose `prepare` script enables .githooks).
set -euo pipefail

if [ "${CLAUDE_CODE_REMOTE:-}" != "true" ]; then
  exit 0
fi

cd "${CLAUDE_PROJECT_DIR:-.}"

required="$(tr -d '[:space:]v' < .nvmrc)"
current_major() { node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0; }

# Node: install only if the active node is older than required
if [ "$(current_major)" -lt "$required" ]; then
  export NVM_DIR="${NVM_DIR:-/opt/nvm}"
  if [ ! -s "$NVM_DIR/nvm.sh" ]; then
    echo "session-start: Node $required required but nvm not found at $NVM_DIR" >&2
    exit 1
  fi
  # nvm.sh is not written for `set -u`
  set +u
  # shellcheck disable=SC1091
  . "$NVM_DIR/nvm.sh"
  nvm install "$required" --no-progress >/dev/null
  node_bin="$(dirname "$(nvm which "$required")")"
  set -u
  export PATH="$node_bin:$PATH"
  # Make it the node for every later shell in this session (Bash tool, git hooks)
  if [ -n "${CLAUDE_ENV_FILE:-}" ]; then
    echo "export PATH=\"$node_bin:\$PATH\"" >> "$CLAUDE_ENV_FILE"
  fi
fi
echo "session-start: using Node $(node -v)"

# Dependencies: install only if a listed file changed since the last success
hashes=node_modules/.session-start.sha256
if ! sha256sum --check --status "$hashes" 2>/dev/null; then
  rm -f "$hashes"
  # npm ci keeps package-lock.json untouched; prepare sets core.hooksPath=.githooks
  npm ci --no-audit --no-fund
  sha256sum .claude/hooks/session-start.sh .nvmrc package.json package-lock.json \
    > "$hashes" || rm -f "$hashes"
fi
