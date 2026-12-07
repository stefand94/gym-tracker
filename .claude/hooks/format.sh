#!/bin/bash
# PostToolUse hook (Edit/Write): run Prettier on the file Claude just changed, so CI's
# `prettier --check` never fails. Files in .prettierignore are skipped by Prettier itself.
file=$(jq -r '.tool_input.file_path // ""')
root="${CLAUDE_PROJECT_DIR:-$(pwd)}"
prettier="$root/node_modules/.bin/prettier"
case "$file" in "$root"/*) ;; *) exit 0 ;; esac
[ -f "$file" ] && [ -x "$prettier" ] || exit 0
cd "$root" && "$prettier" --write --ignore-unknown --log-level warn "$file" >&2 || true
exit 0
