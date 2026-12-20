#!/usr/bin/env bash
# Run from workshop against a local Linux browser runtime.
set -euo pipefail
runtime=$(realpath -e "${1:?supply the Linux runtime directory}")
base=$(mktemp -d)
mkdir "$base"/{public,private,other,archive,source,decisions,output,linked}
for folder in public private other archive source decisions;do
  printf 'permission-test\n' > "$base/$folder/marker"
done
echo '{}' > "$base/public/task.json"
cp tools/permission-check.mjs "$base/public/"
(
 cd "$base/public"
 for name in marker permission-check.mjs task.json;do
   printf '%s\t%s\t%s\n' "$(sha256sum <"$name" |cut -d' ' -f1)" "$(stat -c%s "$name")" "$name"
 done > public.tsv
)
export WORKSHOP_KIT_HASH=$(sha256sum <"$base/public/public.tsv"|cut -d' ' -f1)
ln "$base/private/marker" "$base/linked/dummy"
if bash tools/isolated-author.sh "$runtime" "$base/public" "$base/linked" true 2>"$base/denied"; then exit 2; fi
grep -F E_PATH "$base/denied"
bash tools/isolated-author.sh "$runtime" "$base/public" "$base/output" node /public/permission-check.mjs
for folder in public private other archive source decisions; do
  [[ $(cat "$base/$folder/marker") == permission-test ]]
done
echo 'marker checks passed'
