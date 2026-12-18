import * as T from '../../workshop/node_modules/three/build/three.module.js'
import {FBXLoader} from '../../workshop/node_modules/three/examples/jsm/loaders/FBXLoader.js'
import {GLTFExporter} from '../../workshop/node_modules/three/examples/jsm/exporters/GLTFExporter.js'
import {GLTFLoader} from '../../workshop/node_modules/three/examples/jsm/loaders/GLTFLoader.js'
import fs from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
globalThis.window={URL};globalThis.self=globalThis
globalThis.FileReader=class { readAsArrayBuffer(blob){blob.arrayBuffer().then(data=>{this.result=data;this.onloadend()})} }
const hash=b=>createHash('sha256').update(b).digest('hex')
const files=JSON.parse(fs.readFileSync('fbx-list.json','utf8'))
const inventory=[]
for(const [id,file] of Object.entries(files)){
 const name=file.slice(0,-4),out=name+'.glb'; if(!fs.existsSync('original/'+file))continue
 const raw=fs.readFileSync('original/'+file),model=new FBXLoader().parse(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.length),'');model.updateMatrixWorld(true)
 const group=new T.Group();group.name=name
 const matMap=new Map()
 function standard(m){if(!matMap.has(m)){assert(!m.map);matMap.set(m,new T.MeshStandardMaterial({name:m.name,color:m.color.clone().convertLinearToSRGB(),metalness:0,roughness:.82,opacity:m.opacity,transparent:m.transparent,side:m.side,vertexColors:m.vertexColors}))}return matMap.get(m)}
 model.traverse(item=>{if(!item.isMesh)return;const geometry=item.geometry.clone().applyMatrix4(item.matrixWorld);const unit=(model.userData.unitScaleFactor??1)/100;geometry.scale(unit,unit,unit);if(!geometry.attributes.normal)geometry.computeVertexNormals();const mesh=new T.Mesh(geometry,Array.isArray(item.material)?item.material.map(standard):standard(item.material));mesh.name=item.name;group.add(mesh)})
 const bounds=new T.Box3().setFromObject(group,true),center=bounds.getCenter(new T.Vector3());assert(!bounds.isEmpty());const size=bounds.getSize(new T.Vector3());for(const m of group.children)m.geometry.translate(-center.x,-bounds.min.y,-center.z)
 const result=await new GLTFExporter().parseAsync(group,{binary:true});const bytes=Buffer.from(result);assert.equal(bytes.readUInt32LE(8),bytes.length);const meta=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)).toString());assert(!meta.buffers.some(b=>b.uri));assert(!(meta.images??[]).some(b=>b.uri));assert(meta.meshes.length>0)
 const gltf=await new GLTFLoader().parseAsync(result,'');const check=new T.Box3().setFromObject(gltf.scene,true);assert(Math.abs(check.min.y)<.00001 && size.distanceTo(check.getSize(new T.Vector3()))<.00001)
 fs.writeFileSync('glb/'+out,bytes);inventory.push({name:out,source:file,sourceURL:'https://drive.google.com/file/d/'+id+'/view',sizeXYZ:size.toArray().map(x=>+x.toFixed(5)),materials:meta.materials.map(m=>m.name),triangles:meta.meshes.flatMap(m=>m.primitives).reduce((n,p)=>n+meta.accessors[p.indices??p.attributes.POSITION].count/3,0),sourceHash:hash(raw),sha256:hash(bytes),bytes:bytes.length})
}
fs.writeFileSync('files.json',JSON.stringify(inventory,null,2));fs.writeFileSync('files.txt',inventory.map(m=>m.name).join('\n')+'\n');console.log(inventory.length,inventory.reduce((n,m)=>n+m.bytes,0));assert.equal(inventory.length,123)
