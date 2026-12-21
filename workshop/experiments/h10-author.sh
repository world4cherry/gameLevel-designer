#!/usr/bin/env bash
# From workshop in Linux or WSL. Integrator-only fixture transfer via stdin.
# E03 exercises are data fixtures and never count as independent authoring.
set -euo pipefail
[[ $# == 2 ]] || { echo "expected <Linux runtime> <issued exercise dir>" >&2; exit 2; }
runtime=$(realpath -e "$1")
dir=$(realpath -e "$2")
[[ -f "$dir/fixture.json" && -f "$dir/pack.json" && ! -e "$dir/author" ]]
tmp=$(mktemp -d)
mkdir "$tmp/out" "$tmp/kit" "$dir/author"
cp -R "$dir/kit/." "$tmp/kit"
export WORKSHOP_KIT_HASH
WORKSHOP_KIT_HASH=$(python3 -c 'import json,sys;print(json.load(open(sys.argv[1]))["digest"])' "$dir/pack.json")
trap 'cp -R "$tmp/out/." "$dir/author/"' EXIT
# The shell cannot see the integration tree. Only this controlled exercise
# receives a copy of the old example after issuing a kit without answers.
bash tools/isolated-author.sh "$runtime" "$tmp/kit" "$tmp/out" bash -ceu '
  test ! -e /mnt/e
  key=$(node -p "require(\"/public/task.json\").key")
  task=$(node -p "require(\"/public/task.json\").task")
  repair=$(node -p "Boolean(require(\"/public/task.json\").parent)")
  dir=data/levels/${key/@/\/}
  run(){
    echo RUN "$@" "$(date -u +%FT%T.%3NZ)"
    node /public/author-run.mjs "$@" </dev/null
  }
  run preflight
  run init
  run author list rule
  run author search "*" 关灯
  run author inspect drag@1 pointer@1
  run author assets 厨房
  node -e "
    const fs=require(\"node:fs\"),t=require(\"/public/task.json\")
    const design={task:t.task,key:t.key,catalog:t.base.approval,questions:[],
      budget:\"within\",permission:\"verified\",challenge:\"辨别物体与区域是否仍有接触\",
      controls:\"鼠标或单指拖动\",recovery:\"重新拖动或重置\",observation:\"首次操作能否理解移出并释放\",
      goals:[{id:\"clear\",requirement:\"物体完全离开区域并释放\",scope:\"data\",
        refs:[\"countInZone@1\",\"allReleased@1\",\"hold@1\"],basis:\"既有样例的判定条件\",
        positive:\"移出并释放\",negative:\"移出后仍持有\",measure:\"区域数量、释放及保持时间\",feedback:\"达标后显示成功\"}]}
    fs.writeFileSync(\"selfcheck/design.json\",JSON.stringify(design),{flag:\"wx\"})
  "
  run author assess selfcheck/design.json
  if [[ "$repair" == true ]]; then
    node /public/author-run.mjs diagnose "$key" </dev/null > selfcheck/diagnosis.json
  fi
  node -e "
    const fs=require(\"node:fs\"),task=require(\"/public/task.json\")
    const dir=process.argv[1]
    const save=(path,value,flag=\"wx\")=>fs.writeFileSync(path,JSON.stringify(value,null,2)+\"\\n\",{flag})
    const fixture=JSON.parse(fs.readFileSync(0))
    if(!task.parent){
      for(const [key,value] of Object.entries(fixture)){
        if(![\"level\",\"solution\",\"acceptance\",\"layout\"].includes(key))throw Error(key)
        save(dir+\"/\"+key+\".json\",value)
      }
    }else{
      const path=dir+\"/level.json\",level=JSON.parse(fs.readFileSync(path))
      const {order,template}=require(\"./selfcheck/diagnosis.json\")
      const item=order.items[0]
      if(item.paths[0]!==\"/scene/title\"||order.items.length!==1)throw Error(\"scope\")
      // Only the deliberately rejected first repair uses a draft marker.
      level.scene.title=item.expected+(task.key===\"gallery@203\"?\"（初稿）\":\"\")
      Object.assign(template.items[0],{
        reproduction:\"读取授权父版标题，核对样例开场\",
        cause:\"原题名未区分本轮交付\",confidence:\"父版场景字段与公开意见核对\",
        change:\"场景标题改为\"+level.scene.title,verification:\"复查标题并以原种子做局部与双端全检\"})
      save(\"data/repair.json\",template)
      save(path,level,\"w\")
    }
    save(\"data/changes.json\",{changes:task.parent?\"按复验轮次更新开场标题，保持玩法和判定\":\"旧样例跨视口复验，拖动终点改为世界坐标\",cost:\"未知\"})
  " "$dir"
  if [[ -e "$dir/layout.json" ]]; then
    run compose "$dir"
    run compose "$dir" --check
  fi
  run author refs "$dir/level.json"
  run validate Level "$dir/level.json"
  run draft "$key"
  run layout "$key"
  if [[ "$key" == lab@101 ]]; then
    # Controlled author error: use the edge counterexample as the first
    # solution. It must fail and its trace must survive a complete recheck.
    solution="$dir/solution.json"
    original=$(cat "$solution")
    node -e "
      const fs=require(\"node:fs\"),path=process.argv[1]
      const doc=JSON.parse(fs.readFileSync(path))
      doc.steps=JSON.parse(fs.readFileSync(process.argv[2])).cases.find(x=>x.id===\"edge\").steps
      fs.writeFileSync(path,JSON.stringify(doc))
    " "$solution" "$dir/acceptance.json"
    run cover "$key"
    if run check "$key" "$task"; then echo "unexpected success" >&2; exit 1; fi
    run diagnose "$key"
    printf "%s\\n" "$original" > "$solution"
    run refresh "$key"
  else
    run cover "$key"
  fi
  if [[ "$repair" == true ]]; then
    run recheck "$key" "$task"
  fi
  run check "$key" "$task"
  run usage "$key"
' < "$dir/fixture.json" > "$dir/author.log" 2> "$dir/session.log"
