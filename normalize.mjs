// Convert glTF node transforms for the RAA solver. Mesh buffers stay untouched.
import {Matrix4,Quaternion,Vector3} from 'three'
import {readFileSync} from 'node:fs'
const doc=JSON.parse(readFileSync(0,'utf8'))
const nodes=doc.nodes, world=new Map()
function walk(i,parent){
 if(world.has(i))throw Error('Hierarchy is cyclic or has shared child nodes')
 const node=nodes[i], t=new Vector3(), q=new Quaternion(), s=new Vector3(1,1,1)
 if(node.matrix){
  const m=new Matrix4().fromArray(node.matrix)
  m.decompose(t,q,s)
  if(Math.min(...s.toArray())<=0)throw Error('Apply negative scales in Blender before exporting.')
  q.normalize()
  const check=new Matrix4().compose(t,q,s)
  if(check.elements.some((x,j)=>Math.abs(x-m.elements[j])>1e-5*Math.max(1,Math.abs(x))))
    throw Error('Remove shear from the armature before exporting.')
  delete node.matrix
  node.rotation=q.toArray();node.translation=t.toArray();node.scale=s.toArray()
 }else{
  if(node.translation)t.fromArray(node.translation)
  if(node.scale)s.fromArray(node.scale)
  if(node.rotation)q.fromArray(node.rotation)
 }
 // Ignore only exporter roundoff in otherwise uniform node scales.
 if(node.scale && s.x>0 && Math.max(Math.abs(s.y-s.x),Math.abs(s.z-s.x))<s.x*.00001){
  s.setScalar((s.x+s.y+s.z)/3);node.scale=s.toArray()
 }
 const m=parent.clone().multiply(new Matrix4().compose(t,q,s))
 world.set(i,m)
 for(const j of node.children??[])walk(j,m)
}
const scene=doc.scenes[doc.scene??0]
for(const i of scene.nodes)walk(i,new Matrix4())
const position=label=>{
 const i=nodes.findIndex(node=>node.name?.toLowerCase().replace(/^mixamorig[\W_0-9]*/,'')===label)
 return world.has(i)?new Vector3().setFromMatrixPosition(world.get(i)):null
}
const left=position('leftarm'),right=position('rightarm')
if(left && right && left.x<right.x && right.x-left.x>Math.abs(right.z-left.z)){
 const root=nodes.length
 nodes.push({name:'K2G_Orientation',rotation:[0,1,0,0],children:[...scene.nodes]})
 scene.nodes=[root]
}
process.stdout.write(JSON.stringify(doc))
