#!/usr/bin/env bash
# [LAYER: UI]
# MEOW96 IDE Runtime Wrapper for the MEOW/ACC VS Code extension (`meowacc.runtimePath`).
# Routes `heav3ns-micro`'s `IJoyEngine` to this workspace's compiled `crates/meow-joy`
# daemon (`MEOW_JOY_TRANSPORT=external`) so `@/*` TypeScript path aliases from
# `frontend/tsconfig.json` resolve accurately in the IDE Problems panel.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
LOCAL_JOY_BIN="$REPO_ROOT/crates/meow-joy/target/release/meow-joy"

if [[ -x "$LOCAL_JOY_BIN" ]]; then
  export MEOW_JOY_TRANSPORT="external"
  export MEOW_JOY_BIN="$LOCAL_JOY_BIN"
fi

resolve_micro_bin() {
  if [[ -n "${HEAV3NS_MICRO_BIN:-}" && -x "${HEAV3NS_MICRO_BIN}" ]]; then
    printf '%s\n' "$HEAV3NS_MICRO_BIN"
    return 0
  fi

  local best=""
  local candidate=""
  for dir in "$HOME/.vscode/extensions" "$HOME/.antigravity/extensions"; do
    [[ -d "$dir" ]] || continue
    while IFS= read -r candidate; do
      [[ -x "$candidate" ]] && best="$candidate"
    done < <(find "$dir" -maxdepth 3 -path "*/meowacc.meowacc-vs-*/bin/heav3ns-micro" 2>/dev/null | sort -V)
  done

  if [[ -n "$best" ]]; then
    printf '%s\n' "$best"
    return 0
  fi

  if command -v heav3ns-micro >/dev/null 2>&1; then
    command -v heav3ns-micro
    return 0
  fi

  return 1
}

MICRO_BIN="$(resolve_micro_bin)" || {
  echo "[meow96] Unable to locate heav3ns-micro binary for MEOWACC extension." >&2
  exit 1
}

exec "$MICRO_BIN" "$@"
