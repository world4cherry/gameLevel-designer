#!/usr/bin/env bash
# Trusted integration entry only. The client receives the stdin/stdout protocol,
# never an interactive shell or the audit directory.
set -euo pipefail
umask 077
if [[ $# != 4 || ! "${WORKSHOP_KIT_HASH:-}" =~ ^[a-f0-9]{64}$ ]]; then
  echo 'E_ARGS supply external WORKSHOP_KIT_HASH and runtime kit output new-audit-root' >&2
  exit 2
fi
here=$(realpath -e -- "$(dirname -- "$0")")
runtime=$(realpath -e -- "$1")
kit=$(realpath -e -- "$2")
out=$(realpath -e -- "$3")
audit=$(realpath -m -- "$4")
for root in "$1" "$2" "$3" "$4"; do
  [[ "$(realpath -ms -- "$root")" == "$(realpath -m -- "$root")" ]] || { echo 'E_PATH' >&2; exit 2; }
done
for root in "$kit" "$runtime" "$out"; do
  [[ "$audit/" != "$root/"* && "$root/" != "$audit/"* ]] || { echo 'E_OVERLAP' >&2; exit 2; }
done
[[ -f "$kit/task.json" && -f "$kit/public.tsv" ]] || { echo 'E_SCOPE' >&2; exit 2; }
mkdir -- "$audit"
# Preserve malformed requests and failed attempts as well as successful reads.
# An interrupted run cannot produce a completion summary.
set +e
tee "$audit/requests.jsonl" | bash "$here/isolated-author.sh" "$runtime" "$kit" "$out" --channel \
  2>"$audit/session.jsonl" | tee "$audit/responses.jsonl"
codes=("${PIPESTATUS[@]}")
set -e
printf '%s\n' "${codes[*]}" >"$audit/status.txt"
if [[ "${codes[*]}" != '0 0 0' ]]; then echo 'E_INCOMPLETE' >&2; exit 1; fi
LD_LIBRARY_PATH="$runtime/lib:$runtime" "$runtime/node_modules/node-linux-x64/bin/node" \
  "$here/verify-channel.mjs" "$audit" "$kit" --record
