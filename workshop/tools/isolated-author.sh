#!/usr/bin/env bash
# Run the entire author shell (and its child processes) in a new Linux mount,
# user, PID and network namespace. Launch from a trusted integration account.
set -euo pipefail
if [ "$#" -lt 4 ]; then echo 'isolated-author.sh <readonly-runtime> <public-kit> <author-root> <command> [args...]' >&2; exit 2; fi
runtime=$(realpath -e -- "$1")
kit=$(realpath -e -- "$2")
out=$(realpath -e -- "$3")
shift 3
for path in "$kit" "$out" "$runtime"; do
  if [[ "$path" == / || -n "$(find "$path" -type l -print -quit)" ]]; then echo "E_PATH $path" >&2; exit 1; fi
done
case "$out/" in "$kit/"*|"$runtime/"*) echo E_OVERLAP >&2; exit 1;; esac
case "$kit/" in "$out/"*) echo E_OVERLAP >&2; exit 1;; esac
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
  --setenv WORKSHOP_BROWSER_PATH /runtime/chromium --chdir /author -- "$@"
