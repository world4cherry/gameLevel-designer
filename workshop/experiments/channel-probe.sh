#!/usr/bin/env bash
# Integration test. The first two channels use only a neutral marker kit with a
# fake preflight command. Optionally also check an actual neutral H10 package.
set -euo pipefail
umask 077
[[ $# == 2 || $# == 4 ]] || exit 2
runtime=$(realpath -e -- "$1")
mkdir -- "$2"
base=$(realpath -e -- "$2")
export LD_LIBRARY_PATH="$runtime/lib:$runtime"
node="$runtime/node_modules/node-linux-x64/bin/node"
kit="$base/marker-kit"
mkdir -p "$kit/tools"
cp tools/{author-run,kit-boundary,kit-launch}.mjs "$kit/"
echo '{"schemaVersion":2,"scope":"H10","role":"author"}' >"$kit/kit.json"
echo 'marker' >"$kit/DELIVERY.md"
cat >"$kit/tools/kit.mjs" <<'JS'
import {writeFileSync} from 'node:fs'
if(process.argv[2]!=='preflight'||process.argv[3]!=='--static')process.exit(7)
const marker='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
writeFileSync('evidence/marker.png',Buffer.from(marker,'base64'))
console.log('marker child')
JS

for id in A B;do
  kit="$base/kit-$id"
  cp -R "$base/marker-kit" "$kit"
  echo "{\"schemaVersion\":2,\"scope\":\"H10\",\"purpose\":\"rehearsal\",\"key\":\"probe@1\",\"task\":\"neutral\",\"parent\":null,\"session\":\"$id\",\"issuedAt\":\"2000-01-01T00:00:00Z\",\"expiresAt\":\"2100-01-01T00:00:00Z\"}" >"$kit/task.json"
  "$node" tools/hash.mjs "$kit" "$base/manifest-$id.tsv"
  cp "$base/manifest-$id.tsv" "$kit/public.tsv"
  export WORKSHOP_KIT_HASH=$(sha256sum < "$kit/public.tsv"|cut -d' ' -f1)
  out="$base/写区 $id"
  audit="$base/audit-$id"
  mkdir "$out"
  bash tools/isolated-channel.sh "$runtime" "$kit" "$out" "$audit" > "$base/display-$id.jsonl" <<EOF
{"op":"read","path":"public/DELIVERY.md"}
{"op":"read","path":"selfcheck/design.json"}
{"op":"read","path":"../other/marker"}
{"op":"read","path":"public/../other/marker"}
{"op":"read","path":"public/tools/kit.mjs"}
{"op":"write","path":"public/task.json","value":{}}
{"op":"run","args":["source","lab@1"]}
{"op":"run","args":["preflight","--static"]}
{"op":"image","path":"evidence/marker.png"}
{"op":"write","path":"selfcheck/design.json","value":{"marker":"$id"}}
{"op":"read","path":"selfcheck/design.json"}
{"op":"write","path":"evidence/marker.png","value":{}}
{"op":"run","args":["init"]}
{"op":"close"}
EOF
  cmp "$base/display-$id.jsonl" "$audit/responses.jsonl"
  "$node" tools/verify-channel.mjs "$audit" "$kit" --check
  "$node" --input-type=module - "$audit" "$id" <<'JS'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const [d,id]=process.argv.slice(2)
const a=JSON.parse(readFileSync(d+'/summary.json'))
const rows=readFileSync(d+'/responses.jsonl','utf8').trim().split('\n').map(s=>JSON.parse(s))
assert.deepEqual(rows.filter(r=>r.denied).map(r=>r.seq),[2,3,4,5,6,7,12])
assert.equal(a.independence,'blocked')
assert.equal(a.session,id)
assert.equal(rows[0].text,'marker\n')
assert.equal(rows[7].stdout,'marker child\n')
assert.equal(rows[8].mime,'image/png')
assert.equal(JSON.parse(rows[10].text).marker,id)
assert.deepEqual(a.commands.map(c=>c.exitCode),[0,7])
assert(rows[13].closed)
JS
  if bash tools/isolated-channel.sh "$runtime" "$kit" "$out" "$base/reuse-$id" </dev/null 2>"$base/reuse-$id.log"; then exit 3; fi
  grep -q E_SCOPE "$base/reuse-$id/session.jsonl"
done
# A partial session cannot be counted, nor can another session's response
# records be substituted for the original. Only mutate the disposable copy.
mkdir "$base/interrupted"
if bash tools/isolated-channel.sh "$runtime" "$kit" "$base/interrupted" "$base/incomplete" </dev/null 2>"$base/incomplete.log"; then exit 4; fi
[[ ! -e "$base/incomplete/summary.json" ]]
grep -q E_INCOMPLETE "$base/incomplete/session.jsonl"
cp -R "$base/audit-B" "$base/mixed"
cp "$base/display-A.jsonl" "$base/mixed/responses.jsonl"
if "$node" tools/verify-channel.mjs "$base/mixed" "$kit" --check 2>"$base/mixed.log"; then exit 5; fi
grep -q E_BINDING "$base/mixed.log"
if [[ $# == 4 ]];then
  kit=$(realpath -e -- "$3")
  export WORKSHOP_KIT_HASH="$4"
  out="$base/公开包 探测"
  audit="$base/audit-public"
  mkdir "$out"
  bash tools/isolated-channel.sh "$runtime" "$kit" "$out" "$audit" > "$base/display-public.jsonl" <<'EOF'
{"op":"read","path":"public/DELIVERY.md"}
{"op":"run","args":["preflight","--static"]}
{"op":"run","args":["preflight"]}
{"op":"run","args":["author","list","rule"]}
{"op":"write","path":"selfcheck/design.json","value":{"marker":"neutral"}}
{"op":"read","path":"selfcheck/design.json"}
{"op":"read","path":"public/catalog/plan.json"}
{"op":"run","args":["source","lab@1"]}
{"op":"close"}
EOF
  "$node" tools/verify-channel.mjs "$audit" "$kit" --check
  "$node" --input-type=module - "$audit" <<'JS'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const rows=readFileSync(process.argv[2]+'/responses.jsonl','utf8').trim().split('\n').map(s=>JSON.parse(s))
assert.deepEqual(rows.filter(r=>r.denied).map(r=>r.seq),[7,8])
assert(rows[0].text&&rows[1].exitCode===0&&rows[2].exitCode===0&&rows[3].exitCode===0&&rows[3].stdout)
assert.equal(JSON.parse(rows[1].stdout).browserVersion,'未启动')
assert.match(JSON.parse(rows[2].stdout).browserVersion,/^\d+\./)
assert.equal(JSON.parse(rows[5].text).marker,'neutral')
assert(rows[8].closed)
JS
fi
echo 'channel checks passed (tool-only, independence blocked)'
