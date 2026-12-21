#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BUILD="$ROOT/build"

echo "Running OS Lab C++17 & POSIX verification suite..."
"$BUILD/scheduler" --test
"$BUILD/vm_sim" --test
"$BUILD/sync_deadlock" --test
"$BUILD/mini_fs" --test
"$BUILD/disk_sched" --test

# Lab 06: Test real POSIX fork/exec/pipe/redirection in msh
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

OUT_PIPE="$("$BUILD/msh" -c "printf 'cherry\napple\nbanana\n' | sort | head -n 1")"
if [[ "$OUT_PIPE" != "apple" ]]; then
  echo "[FAIL] Lab 06 msh pipeline expected 'apple', got '$OUT_PIPE'" >&2
  exit 1
fi

"$BUILD/msh" -c "echo os-lab-posix > $TMP_DIR/out.txt"
"$BUILD/msh" -c "echo line-two >> $TMP_DIR/out.txt"
LINES="$("$BUILD/msh" -c "wc -l < $TMP_DIR/out.txt" | tr -d ' ')"
if [[ "$LINES" != "2" ]]; then
  echo "[FAIL] Lab 06 msh redirection expected 2 lines, got '$LINES'" >&2
  exit 1
fi

echo "[PASS] Lab 06 Mini POSIX Shell (fork/execvp/pipe/dup2/redirection) verified."
echo "ALL 6 OS LAB SUITES PASSED!"
