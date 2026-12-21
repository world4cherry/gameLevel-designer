#!/usr/bin/env bash
# Run the entire author shell (and its child processes) in a new Linux mount,
# user, PID and network namespace. Launch from a trusted integration account.
set -euo pipefail
if [ "$#" -lt 4 ]; then echo 'isolated-author.sh <readonly-runtime> <public-kit> <author-root> <command> [args...]' >&2; exit 2; fi
check_root() {
  local path links
  path=$(realpath -e -- "$1") || { echo "E_PATH $1" >&2; return 1; }
  if [[ ! -d "$path" || "$path" == / || "$path" != "$(realpath -ms -- "$1")" ]] ||
      ! links=$(find "$path" \( -type l -o \( -type f -links +1 \) -o \( ! -type d ! -type f \) \) -print -quit) || [[ -n "$links" ]]; then
    echo "E_PATH $1" >&2
    return 1
  fi
  printf '%s\n' "$path"
}
runtime=$(check_root "$1")
kit=$(check_root "$2")
out=$(check_root "$3")
shift 3
# A read-only mount must never be reachable via another, writable ancestor.
disjoint() {
  if [[ "$1/" == "$2/"* || "$2/" == "$1/"* ]]; then
    echo "E_OVERLAP $1 $2" >&2
    exit 1
  fi
}
disjoint "$out" "$runtime"
disjoint "$out" "$kit"
disjoint "$runtime" "$kit"
session=()
runner=()
channel=()
if [[ "$1" == --channel ]]; then
  [[ "$#" == 1 && -f "$kit/task.json" ]] || { echo 'E_SCOPE expected issued kit' >&2; exit 1; }
  here=$(realpath -e -- "$(dirname -- "$0")")
  channel=(--ro-bind "$here/author-channel.mjs" /author-channel.mjs
           --ro-bind "$here/kit-boundary.mjs" /kit-boundary.mjs)
  set -- node /author-channel.mjs
fi
if [[ -f "$kit/task.json" ]]; then
  # Only the integrator can supply this digest. Do not resolve it from author input.
  if [[ ! "${WORKSHOP_KIT_HASH:-}" =~ ^[a-f0-9]{64}$ ]] ||
     [[ "$(sha256sum < "$kit/public.tsv" | cut -d' ' -f1)" != "$WORKSHOP_KIT_HASH" ]]; then
    echo 'E_HASH expected externally issued WORKSHOP_KIT_HASH' >&2
    exit 1
  fi
  if [[ -n "$(find "$out" -mindepth 1 -print -quit)" ]]; then
    echo 'E_SCOPE a new task session requires an empty author root' >&2
    exit 1
  fi
  probe=$(realpath -e -- "$(dirname -- "$0")/kit-session.mjs")
  session=(--setenv WORKSHOP_KIT_HASH "$WORKSHOP_KIT_HASH" --ro-bind "$probe" /session.mjs)
  runner=(node /session.mjs)
fi
# WSL distributions without CJK fonts may render Chinese labels as boxes.
# Read one host font for the local rehearsal, never copy it into the kit.
font=()
if [[ -r /mnt/c/Windows/Fonts/msyh.ttc ]]; then
  font=(--ro-bind /mnt/c/Windows/Fonts/msyh.ttc /tmp/home/.local/share/fonts/msyh.ttc)
fi
exec bwrap --unshare-all --die-with-parent --new-session --clearenv \
  --ro-bind /usr /usr --symlink usr/bin /bin --symlink usr/lib /lib --symlink usr/lib64 /lib64 \
  --proc /proc --dev /dev --tmpfs /dev/shm --tmpfs /tmp --dir /tmp/home "${font[@]}" \
  --ro-bind-try /etc/ld.so.cache /etc/ld.so.cache --ro-bind-try /etc/fonts /etc/fonts \
  --ro-bind "$runtime" /runtime --ro-bind "$kit" /public --bind "$out" /author \
  --setenv PATH /runtime/node_modules/node-linux-x64/bin:/usr/bin:/bin \
  --setenv LANG C.UTF-8 --setenv HOME /tmp/home --setenv LD_LIBRARY_PATH /runtime/lib:/runtime \
  --setenv WORKSHOP_BROWSER_PATH /runtime/chromium --chdir /author "${session[@]}" "${channel[@]}" -- "${runner[@]}" "$@"
