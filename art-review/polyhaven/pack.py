import json,struct,io,hashlib
from pathlib import Path
from PIL import Image
base=Path('raw');out=Path('glb');manifest={'author':'Poly Haven contributors (see items)','source':'https://polyhaven.com/license','license':'CC0-1.0','pack':'Poly Haven / Interior and tabletop','notes':'Poly Haven CC0 1.0 models only; original files under raw/. Textures resized and re-encoded; all dependencies embedded. Public individual CDN downloads, no API client. Artist credit per item below. No site previews licensed or included in GLBs.','items':{}}
info={}
def pad(b,byte=b'\0'):return b+byte*((-len(b))%4)
selections={'tea_set_01':{'tea_cup':[1],'tea_saucer':[2],'tea_pot':[5,9]},'stationery_supplies':{'pen_holder':[1],'pen':[7]}}
for key,artist in json.loads(Path('credits.json').read_text(encoding='utf8')).items():
 for label,ids in selections.get(key,{key:[]}).items():
  path=base/(key+'_1k.gltf');g=json.loads(path.read_bytes());g['asset']['copyright']=artist+' / Poly Haven — CC0-1.0';g['asset']['extras']={'source':'https://polyhaven.com/a/'+key}
  assert len(g['buffers'])==1
  b=g['buffers'][0];payload=(base/b.pop('uri')).read_bytes();assert len(payload)==b['byteLength']
  if ids:
   nodes=[g['nodes'][i] for i in ids];meshes=[g['meshes'][n['mesh']] for n in nodes];offset=nodes[0]['translation'];access=[];views=[];new=b''
   for i,n in enumerate(nodes):
    n['mesh']=i;n['translation']=[x-y for x,y in zip(n['translation'],offset)]
    for pr in meshes[i]['primitives']:
     for d,k in [(pr,'indices')]+[(pr['attributes'],k) for k in pr['attributes']]:
      a=g['accessors'][d[k]].copy();v=g['bufferViews'][a['bufferView']].copy();d[k]=len(access);access.append(a);a['bufferView']=len(views);views.append(v);start=v.get('byteOffset',0);new=pad(new);v['byteOffset']=len(new);new+=payload[start:start+v['byteLength']]
   payload=new;g.update(nodes=nodes,meshes=meshes,accessors=access,bufferViews=views,scenes=[{'nodes':list(range(len(nodes)))}])
  for image in g['images']:
   p=base/image.pop('uri');im=Image.open(p);res=768 if key=='wooden_table_02' and '_diff' in p.name else 512 if '_diff' in p.name else 256
   im.thumbnail((res,res),Image.Resampling.LANCZOS);f=io.BytesIO();alpha='A' in im.getbands()
   if alpha: im.save(f,format='PNG',optimize=True)
   else: im.convert('RGB').save(f,format='JPEG',quality=86,subsampling=0,optimize=True)
   image['mimeType']='image/png' if alpha else 'image/jpeg';image['bufferView']=len(g['bufferViews']);payload=pad(payload);g['bufferViews'].append({'buffer':0,'byteOffset':len(payload),'byteLength':f.tell()});payload+=f.getvalue()
  b['byteLength']=len(payload);payload=pad(payload);j=pad(json.dumps(g,separators=(',',':'),ensure_ascii=False).encode(),b' ')
  glb=struct.pack('<4sIIII',b'glTF',2,28+len(j)+len(payload),len(j),0x4e4f534a)+j+struct.pack('<II',len(payload),0x004e4942)+payload
  name=label+'.glb';(out/name).write_bytes(glb);manifest['items'][name]={'source':'https://polyhaven.com/a/'+key,'author':artist};info[name]={'bytes':len(glb),'sha256':hashlib.sha256(glb).hexdigest(),'triangles':sum(g['accessors'][pr['indices']]['count']//3 for m in g['meshes'] for pr in m['primitives']),'boundsLocal':[[g['accessors'][pr['attributes']['POSITION']][p] for p in ('min','max')] for m in g['meshes'] for pr in m['primitives']]};print(name,len(glb),info[name]['triangles'])
for p,d in [('source.json',manifest),('metrics.json',info)]:Path(p).write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
