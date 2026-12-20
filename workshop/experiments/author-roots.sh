#!/usr/bin/env bash
# Test the mount source checks without requiring a browser or starting an author session.
set -euo pipefail
launcher=$(realpath -e -- "$(dirname -- "$0")/../tools/isolated-author.sh")
work=$(mktemp -d)
cd "$work"
mkdir -p a/child b c bin
touch plain
ln -s a alias
printf '%s\n' '#!/bin/sh' 'echo reached-launch' > bin/bwrap
chmod +x bin/bwrap
export PATH="$work/bin:$PATH"
failures=0
expect() {
  local expected=$1 result status=0
  shift
  result=$(bash "$launcher" "$@" true 2>&1) || status=$?
  if [[ "$expected" == reached-launch && "$status" == 0 && "$result" == reached-launch ]] ||
     [[ "$expected" != reached-launch && "$status" == 1 && "$result" == "$expected"* ]]; then
    printf 'ok %s %s\n' "$*" "$expected"
  else
    printf 'fail %s expected %s got %s (%s)\n' "$*" "$expected" "$result" "$status"
    failures=$((failures+1))
  fi
}
expect reached-launch a b c
expect E_OVERLAP a b a/child
expect E_OVERLAP a/child b a
expect E_OVERLAP b a a/child
expect E_OVERLAP b a/child a
expect E_OVERLAP a a/child b
expect E_OVERLAP a/child a b
expect E_OVERLAP a a b
expect E_OVERLAP a b a
expect E_OVERLAP a b b
expect E_PATH plain b c
expect E_PATH a alias c
ln -s ../b c/linked
expect E_PATH a b c
[[ $failures == 0 ]]
