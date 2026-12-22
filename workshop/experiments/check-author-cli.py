"""Internal D03-D11 smoke matrix on a trusted, freshly extracted author ZIP.
Never ship this driver or reference projects with the author distribution.
"""
import json, os, subprocess, sys, time, traceback
from collections import Counter
from pathlib import Path
if not __debug__ or len(sys.argv)!=2:
 raise SystemExit('python -X utf8 check-author-cli.py <freshly extracted author directory>')
out=Path(sys.argv[1]).resolve()
base,name=out.parent,out.name
source=Path(__file__).resolve().parents[2]
assert (out/'CONTENTS.sha256').is_file() and not (out/'.git').exists()
assert not any((out/d).exists() for d in ['projects','output'])
def read(f):return json.loads(f.read_bytes())
def write(f,d):f.write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
log=base/(name+'-cli.json')
assert not log.exists(), 'Use a fresh extraction directory'
events=[]
def call(*args,fail=None,env=None):
 t=time.time()
 r=subprocess.run(['node','tools/level.mjs',*args],cwd=out,text=True,encoding='utf8',capture_output=True,env=env,timeout=400)
 ok=(r.returncode==0 if not fail else r.returncode!=0 and fail in (r.stderr+r.stdout))
 e={'command':list(args),'exit':r.returncode,'pass':ok,'expectedRejection':fail,'sec':round(time.time()-t,2),'stderr':r.stderr[-1200:]}
 try:e['result']=json.loads(r.stdout)
 except:e['stdout']=r.stdout[-900:]
 events.append(e);write(log,events)
 print(len(events),args,ok,r.returncode,round(time.time()-t,1),flush=True)
 assert ok,(r.stdout[-380:],r.stderr[-980:])
 return e.get('result')
def run(key):
 id,rev=key.split('@')
 work=out/'projects'/id
 src=source/'production'/'levels'/id/rev
 payload_y=next(o['size'][1]/2 for o in read(src/'level.json')['objects'] if o['id']=='payload') if id=='gallery' else None
 first=call('create',id,'42')
 dst=out/first['path']
 if rev!='1':
  dst.rename(dst.parent/rev)
  dst=dst.parent/rev
 for f in ['level.json','solution.json','acceptance.json','layout.json']:
  if not (src/f).exists():continue
  d=read(src/f)
  if id in ['lab','gallery']:
   for steps in [d.get('steps',[]),*[c['steps'] for c in d.get('cases',[])]]:
    for step in steps:
     if 'x' in step:
      step['world']=[(step.pop('x')-195)*9.5/390,0.6 if id=='lab' else payload_y,0]
      del step['y']
  write(dst/f,d)
 if id=='lab':
  call('create',id,fail='已存在')
  call('export',key,fail='E_')
  (work/'budget.json').write_text('{')
  call('draft',key,fail='JSON')
  write(work/'budget.json',{'level':1})
  call('draft',key,fail='E_BUDGET')
  write(work/'budget.json',{})
  path=dst/'acceptance.json';valid=read(path)
  bad=read(path)
  for item in bad['cases']:item['expected']['settlements']=1
  write(path,bad);call('draft',key,fail='E_NEGATIVE')
  write(path,valid)
  call('diagnose',key)
 if (dst/'layout.json').exists():
  call('compose',key)
  if id=='gallery':
   path=dst/'layout.json';valid=read(path)
   bad=read(path);bad['title']='changed';write(path,bad)
   call('preview',key,fail='E_STALE')
   write(path,valid)
 call('draft',key)
 call('layout',key)
 call('cover',key)
 report=call('check',key)
 assert report==call('verified',key)
 if id=='lab':
  doc=dst/'level.json'
  saved=doc.read_bytes();doc.write_bytes(saved+b' ')
  call('export',key,fail='E_')
  doc.write_bytes(saved)
  proof=work/report['selfcheck']['path']
  saved=proof.read_bytes();proof.write_bytes(saved+b' ')
  call('export',key,fail='E_STALE')
  proof.write_bytes(saved)
  call('verified',key)
  call('cover',key)
  call('verified',key,fail='E_STALE')
  report=call('check',key)
  assert report==call('verified',key)
 game=call('export',key)
 assert Path(game['html']).exists()
 call('export',key,fail='E_EXISTS')
 call('revise',key)
 call('list')
for key in ['doctor','lab@1','gallery@1','L01@6','L02@6','L03@6']:
 try:
  if key=='doctor':
   call('doctor','--static')
   call('doctor',fail='browserType',env={**os.environ,'WORKSHOP_BROWSER_PATH':str(out/'missing-browser.exe')})
   call('doctor')
  else:run(key)
 except Exception as e:traceback.print_exc()
print('TOTAL',len(events),'failed',len([x for x in events if not x['pass']]),flush=True)
print([x['command'] for x in events if not x['pass']])
assert not any(not x['pass'] for x in events)
assert Counter(x['command'][0] for x in events if x['exit']==0)['export']==5

assert len(events)==71 and sum(bool(e['expectedRejection']) for e in events)==15
assert sum(len(e['result']['selfcheck']['cases']) for e in events if e['command'][0]=='check')==46
