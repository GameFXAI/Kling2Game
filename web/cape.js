import * as T from 'three'

// Shot-local holds keep a single clock for the actor, cloth and burst age.
// A cut resumes the authored source time. Gameplay always accepts input.
export function shotFrame(frame,holds=[]){
 for(const [first,last] of holds)if(frame>=first&&frame<=last)return first
 return frame
}

// Bake a body-local, wind-driven train on demand. A cached frame can be
// revisited from either direction. Units are metres on a 1.82 m actor.
export function capeCache(width){
 const cols=13,rows=19,n=cols*rows
 const points=[],old=[],edges=[],frames=[]
 const length=1.09
 const vec=()=>new T.Vector3()
 const delta=vec(),vel=vec()
 for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
  const u=i/(cols-1)-.5,t=j/(rows-1),k=points.length
  const p=new T.Vector3(u*(width+t*.6),-length*t,-.11-.19*t+.063*u*u)
  points.push(p);old.push(p.clone())
  const edge=(b,factor)=>{
   if(j===0)return
   const d=p.distanceTo(points[b])
   edges.push([k,b,d,factor/(b<cols?1:2)])
  }
  if(j)edge(k-cols,1)
  if(i)edge(k-1,.92)
  if(i&&j)edge(k-cols-1,.55)
  if(i+1<cols&&j)edge(k-cols+1,.55)
  if(j>=2)edge(k-2*cols,.25)
  if(i>=2)edge(k-2,.2)
 }
 function advance(frame){
  for(let sub=0;sub<4;sub++){
   const t=(frame+sub*.25)/24
   for(let i=cols;i<n;i++){
    const p=points[i],v=old[i],u=i%cols/(cols-1)
    vel.subVectors(p,v).multiplyScalar(.976).clampLength(0,.035)
    v.copy(p);p.add(vel)
    p.y-=9.81/9216
    p.x+=.00049*Math.sin(4*t+2*p.y)
    p.z-=.00058+.00036*Math.sin(6*t+4*p.y+u*5)+.00027*Math.sin(19*u+2*p.y-3*t)
   }
   for(let pass=0;pass<6;pass++){
    for(let i=0;i<edges.length;i++){
     const [a,b,d,w]=edges[pass%2?edges.length-1-i:i]
     delta.subVectors(points[b],points[a])
     delta.multiplyScalar((1-d/Math.max(1e-8,delta.length()))*w)
     points[a].add(delta)
     if(b>=cols)points[b].sub(delta)
    }
    // A conservative back plane keeps folds clear of a neutral torso.
    for(let i=cols;i<n;i++){
     const p=points[i]
     p.z=Math.min(p.z,-.105-.052*Math.min(1,-p.y*4))
    }
   }
  }
  const sample=new Float32Array(3*n)
  points.forEach((v,i)=>v.toArray(sample,i*3))
  frames.push(sample)
 }
 return {cols,rows,at(frame){
  if(!Number.isInteger(frame)||frame<0||frame>1439)throw Error('Cape frame out of range')
  while(frames.length<=frame)advance(frames.length)
  return frames[frame]
 }}
}

export function mantle(actor,model){
 const nodes=new Map()
 model.traverse(o=>nodes.set(o.name.toLowerCase().replace(/^mixamorig[\W_0-9]*/,''),o))
 const left=nodes.get('leftarm')??nodes.get('arml'),right=nodes.get('rightarm')??nodes.get('armr')
 if(!left||!right)return null
 const a=new T.Vector3(),b=a.clone(),axis=a.clone(),center=a.clone(),up=a.clone(),back=a.clone()
 const basis=new T.Matrix4()
 function anchors(){
  actor.worldToLocal(left.getWorldPosition(a));actor.worldToLocal(right.getWorldPosition(b))
  center.lerpVectors(a,b,.5);axis.subVectors(a,b).normalize()
  up.set(0,1,0);back.crossVectors(axis,up).normalize();up.crossVectors(back,axis)
  basis.makeBasis(axis,up,back)
 }
 anchors()
 const width=a.distanceTo(b)
 if(width<.05||width>.95)return null
 const cache=capeCache(width),g=new T.PlaneGeometry(1,1,cache.cols-1,cache.rows-1)
 const mat=new T.MeshStandardMaterial({color:0xaf182e,roughness:.89,side:T.DoubleSide})
 const mesh=new T.Mesh(g,mat)
 actor.add(mesh);mesh.frustumCulled=false;mesh.visible=false
 let last=-1
 return {
  update(frame,on){
   mesh.visible=!!on
   if(!on)return
   anchors();mesh.position.copy(center);mesh.quaternion.setFromRotationMatrix(basis)
   mesh.scale.x=a.distanceTo(b)/width
   if(last===frame)return
   g.attributes.position.array.set(cache.at(frame));g.attributes.position.needsUpdate=true
   g.computeVertexNormals();last=frame
  },
  dispose(){actor.remove(mesh);g.dispose();mat.dispose()}
 }
}
