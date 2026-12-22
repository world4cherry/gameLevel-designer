from pathlib import Path
import numpy as np, json, struct
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
def load(name):
 b=(root/'compact'/(name+'.glb')).read_bytes()
 n=struct.unpack_from('<I',b,12)[0]
 return json.loads(b[20:20+n]),b[28+n:]
def acc(d,buf,idx):
 a=d['accessors'][idx];v=d['bufferViews'][a['bufferView']]
 return np.frombuffer(buf,dtype={5126:'<f4',5123:'<u2',5125:'<u4',5121:'u1'}[a['componentType']],count=a['count']*{'VEC3':3,'VEC2':2,'SCALAR':1}[a['type']],offset=v.get('byteOffset',0)+a.get('byteOffset',0)).reshape(a['count'],-1)
def groups(d,buf,node):
 p=d['meshes'][node['mesh']]['primitives'][0]
 pos=acc(d,buf,p['attributes']['POSITION'])
 idx=acc(d,buf,p['indices']).reshape(-1,3)
 _,links=np.unique(pos.round(6),axis=0,return_inverse=True)
 links=links.ravel()
 ix=links[idx]
 a,b=ix.flatten(),np.roll(ix,1,axis=1).flatten()
 _,v=connected_components(coo_matrix((np.ones(len(a)),(a,b)),shape=(max(links)+1,)*2),directed=False)
 ids=v[links]
 return pos,idx,ids

from scipy.spatial.transform import Rotation
import sys
root=Path(sys.argv[1])
out=root/'parts'
out.mkdir(exist_ok=True)
recipes={}
def extract(source,key,selection,color=None,align=False):
 d,b=load(source)
 parts=[];binary=bytearray()
 def view(chunk):
  address=len(binary)
  binary.extend(chunk)
  binary.extend(bytes(-len(binary)%4))
  views.append(dict(buffer=0,byteOffset=address,byteLength=len(chunk)))
  return len(views)-1
 views=[];arrays=[]
 def array(values,semantic):
  chunk=values.astype('<u4' if semantic=='indices' else '<f4')
  a=dict(bufferView=view(chunk.tobytes()),componentType=5125 if semantic=='indices' else 5126,
         count=len(values),type='SCALAR' if semantic=='indices' else 'VEC'+str(values.shape[1]))
  if semantic=='POSITION': a.update(min=chunk.min(0).tolist(),max=chunk.max(0).tolist())
  arrays.append(a)
  return len(arrays)-1
 rot=np.eye(3)
 for node,ids in selection.items():
  n=d['nodes'][node]
  assert not any(k in n for k in ('scale','matrix','rotation'))
  for p in d['meshes'][n['mesh']]['primitives']:
   if ids is not None:
    assert len(d['meshes'][n['mesh']]['primitives'])==1
    points,idx,labels=groups(d,b,n)
    idx=idx[np.isin(labels[idx[:,0]],ids)]
   else: idx=acc(d,b,p['indices'])
   chosen,indices=np.unique(idx,return_inverse=True)
   data={}
   for k,a in p['attributes'].items():
    assert k in ('POSITION','NORMAL','TEXCOORD_0')
    data[k]=acc(d,b,a)[chosen].astype(float)
   data['POSITION']+=n.get('translation',[0,0,0])
   if align and not parts:
    _,_,axis=np.linalg.svd(data['POSITION']-data['POSITION'].mean(0),full_matrices=False)
    v=axis[0]
    if source in ('book-stack','toy-blocks'):rot=Rotation.from_euler('y',np.arctan2(-v[0],v[2])).as_matrix()
    else:rot=Rotation.align_vectors([0,1,0],v*np.sign(v[1]))[0].as_matrix()
   for k in ('POSITION','NORMAL'):data[k]=data[k]@rot.T
   parts.append(dict(attributes={k:array(a,k) for k,a in data.items()},indices=array(indices.ravel(),'indices'),material=p['material']))
 if color:
  d['materials'][parts[0]['material']]={'pbrMetallicRoughness':{'baseColorFactor':[*color,1],'metallicFactor':0,'roughnessFactor':.64}}
 # Only keep textures actually used by this piece.
 mats=[];textures=[];images=[]
 def remap(items,v):
  if v not in items:items.append(v)
  return items.index(v)
 for p in parts:p['material']=remap(mats,p['material'])
 def scan(o):
  if isinstance(o,dict):
   for k,v in o.items():
    if k.endswith('Texture'):v['index']=remap(textures,v['index'])
    else:scan(v)
 materials=[d['materials'][i] for i in mats]
 for m in materials:scan(m)
 tx=[d['textures'][i] for i in textures]
 for t in tx:t['source']=remap(images,t['source'])
 imgs=[d['images'][i] for i in images]
 for image in imgs:
  v=d['bufferViews'][image['bufferView']]
  a=v.get('byteOffset',0)
  image['bufferView']=view(b[a:a+v['byteLength']])
 g=dict(asset=d['asset'],scene=0,scenes=[dict(nodes=[0])],nodes=[dict(name=key,mesh=0,extras=dict(license='CC0-1.0',source=source))],
  meshes=[dict(primitives=parts)],materials=materials,accessors=arrays,bufferViews=views,buffers=[dict(byteLength=len(binary))])
 if tx:
  g.update(images=imgs,textures=tx)
  if d.get('samplers'):g.update(samplers=d['samplers'])
 if 'extensionsUsed' in d:g.update(extensionsUsed=d['extensionsUsed'])
 raw=json.dumps(g,separators=(',',':')).encode()
 raw+=b' '*(-len(raw)%4)
 (out/(key+'.glb')).write_bytes(struct.pack('<4sIIII',b'glTF',2,28+len(raw)+len(binary),len(raw),0x4e4f534a)+raw+struct.pack('<II',len(binary),0x004e4942)+binary)
 recipes[key]=dict(source=source,nodes=selection,color=color,align=align)
for key,color in [('red',[.85,.09,.055]),('blue',[.045,.32,.76]),('green',[.035,.58,.32])]:
 extract('book-stack','book-'+key,{0:[2],1:[2]},color,True)
 extract('toy-blocks','block-'+key,{0:[6]},color)
extract('toy-blocks','block-yellow',{0:[6]},[1,.56,.04])
extract('toy-blocks','plank-gold',{0:[13]},[1,.52,.035],True)
extract('toy-blocks','plank-teal',{0:[13]},[.035,.48,.53],True)
extract('kids-desk-and-chair','tabletop',{0:[0]})
extract('wooden-train','locomotive',{0:list(range(2,16)),1:None,2:None,3:None,4:None})
extract('steam-train','railway',{3:None})
extract('coffee-cup-saucer','mug',{1:None})
extract('coffee-cup-saucer','saucer',{0:[0]})
extract('crayon-set','crayon-a',{0:[6]},align=True)
extract('crayon-set','crayon-b',{0:[15]},align=True)
extract('toothbrush-holder','pencil-pot',{0:[11]})
extract('ball-bearing','marble',{1:[20]},[.93,.045,.16])
extract('factory-conveyor-straight','carton',{1:[0]})
(out/'parts.json').write_text(json.dumps(recipes,indent=2))

# Unthemed physics demos use the same silhouettes without an external file dependency.
import base64
shapes={}
for label,key in [('sphere','marble'),('tile','tabletop'),('block','block-blue'),('book','book-blue')]:
 raw=(out/(key+'.glb')).read_bytes()
 length=struct.unpack_from('<I',raw,12)[0]
 g,blob=json.loads(raw[20:20+length]),raw[28+length:]
 for i,p in enumerate(g['meshes'][0]['primitives']):
  vertices=acc(g,blob,p['attributes']['POSITION'])
  indices=acc(g,blob,p['indices']).ravel()
  assert indices.max()<65536
  def encode(a):return base64.b64encode(a.tobytes()).decode()
  shapes[label if not i else 'pages']=dict(source=key,position=encode(vertices),index=encode(indices.astype('<u2')))
(Path(__file__).resolve().parents[2]/'workshop/player/cozy-shapes.json').write_bytes((json.dumps(shapes,indent=2)+'\n').encode())
