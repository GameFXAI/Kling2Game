import {mantle,shotFrame} from './cape.js'
import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'

export function stage(canvas){
 const renderer=new T.WebGLRenderer({canvas,antialias:true})
 renderer.setPixelRatio(Math.min(window.devicePixelRatio,2))
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(36,1,.02,120)
 const orbit=new OrbitControls(camera,canvas)
 orbit.maxDistance=30; orbit.minDistance=1; orbit.maxPolarAngle=Math.PI*.49
 const actor=new T.Group(), sun=new T.DirectionalLight(0xffefd7,2.1)
 sun.position.set(3,6,3)
 scene.add(actor,sun,new T.HemisphereLight(0xfafaff,0x897079,1.8))
 const ground=new T.Mesh(new T.PlaneGeometry(200,200),new T.MeshStandardMaterial())
 ground.rotation.x=-Math.PI/2;scene.add(ground)
 scene.background=new T.Color()
 scene.fog=new T.FogExp2(0xaaaaaa,.046)
 const hills=new T.InstancedMesh(new T.ConeGeometry(1,1,7),new T.MeshStandardMaterial({flatShading:true}),80)
 const temp=new T.Object3D()
 let seed=3819
 const rand=()=>((seed=seed*16807%2147483647)/2147483647)
 for(let i=0;i<80;i++){
  const t=rand()*6.28,r=16+rand()*19
  temp.position.set(r*Math.cos(t),-.2,r*Math.sin(t))
  temp.scale.set(2+rand()*6,1+rand()*13,4+rand()*6)
  temp.rotation.y=t;temp.updateMatrix();hills.setMatrixAt(i,temp.matrix)
 }
 scene.add(hills)
 const grass=new T.InstancedMesh(new T.ConeGeometry(.035,.22,4),new T.MeshStandardMaterial(),4100)
 for(let i=0;i<grass.count;i++){
  temp.rotation.set(rand()*.7,rand()*3,.25)
  temp.position.set(rand()*26-13,0,rand()*26-13);temp.scale.setScalar(.3+rand())
  temp.updateMatrix();grass.setMatrixAt(i,temp.matrix)
 }
 scene.add(grass)
 const disc=new T.Mesh(new T.CircleGeometry(.47,40),new T.MeshBasicMaterial({color:0x10121a,transparent:true,opacity:.32}))
 disc.rotation.x=-Math.PI/2;disc.position.y=.006;actor.add(disc)
 const ring=new T.Mesh(new T.RingGeometry(.94,1,72),new T.MeshBasicMaterial({side:T.DoubleSide,transparent:true}))
 ring.rotation.x=-Math.PI/2;ring.position.y=.025;actor.add(ring)
 const sparks=new T.InstancedMesh(new T.OctahedronGeometry(.044),new T.MeshBasicMaterial(),100)
 const vel=Array.from({length:100},()=>new T.Vector3(rand()-.5,rand()*.9,rand()-.5).multiplyScalar(5))
 actor.add(sparks)
 const target=new T.Mesh(new T.TorusGeometry(.45,.065,8,48),new T.MeshStandardMaterial({color:0xddff88,emissive:0x6a741a}))
 target.visible=false;scene.add(target)
 let cape,root,model,mixer,action,project,game=false,score=0,elapsed=0,burst=-10
 function reset(){
  camera.position.set(0,1.2,Math.max(3.9,3.55/camera.aspect))
  orbit.target.set(0,.94,0);orbit.update()
 }
 function resize(){
  const {clientWidth:w,clientHeight:h}=canvas
  if(!w||!h)return
  camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h,false)
 }
 new ResizeObserver(resize).observe(canvas)
 function paint(p){
  project=p
  scene.background.set(p.sky);scene.fog.color.set(p.sky)
  ground.material.color.set(p.ground);hills.material.color.set(p.ground).lerp(scene.background,.22)
  grass.material.color.set(p.ground).offsetHSL(.01,.08,.105)
  ring.material.color.set(p.sparks);sparks.material.color.set(p.sparks)
 }
 // Supply a stride only where the take has no lower-body animation.
 let stride=[],phase=0,weight=0,restY=0
 function findLegs(clip){
  stride=[];restY=root.position.y
  const animated=new Set(clip?.tracks.map(t=>t.name.split('.')[0]))
  const nodes=new Map()
  model.traverse(o=>nodes.set(o.name.toLowerCase().replace(/^mixamorig[\W_0-9]*/,''),o))
  model.updateWorldMatrix(true,true)
  const inv=actor.getWorldQuaternion(new T.Quaternion()).invert()
  for(const [side,key] of [['left','l'],['right','r']]){
   const leg=[nodes.get(side+'upleg')??nodes.get('hip'+key),nodes.get(side+'leg')??nodes.get('knee'+key),nodes.get(side+'foot')??nodes.get('foot'+key)]
   if(leg.some(o=>!o||animated.has(o.name))||leg[1].parent!==leg[0]||leg[2].parent!==leg[1]){
    stride=[];return
   }
   stride.push(leg.map(joint=>{
    const world=joint.getWorldQuaternion(new T.Quaternion()).premultiply(inv)
    const axis=new T.Vector3(1,0,0).applyQuaternion(world.invert())
    const rest=joint.quaternion.clone(),q=new T.Quaternion()
    return angle=>joint.quaternion.copy(rest).multiply(q.setFromAxisAngle(axis,angle))
   }))
  }
 }
 function step(distance,dt){
  if(!stride.length)return
  phase+=distance*Math.PI/1.17
  weight=T.MathUtils.damp(weight,Number(distance>0),20,dt)
  for(const [i,[thigh,shin,foot]] of stride.entries()){
   const t=phase+i*Math.PI, swing=Math.max(0,-Math.sin(t))
   const bend=(.2+.89*swing)*weight
   const aim=-.62*Math.cos(t)*weight
   thigh(aim-bend*.5);shin(bend);foot(-aim-bend*.5+.32*swing*weight)
  }
  root.position.y=restY+weight*(.01-.054*Math.cos(2*phase))
 }
 async function load(p,url){
  const gltf=await new GLTFLoader().loadAsync(url)
  cape?.dispose()
  if(root){
   actor.remove(root)
   root.traverse(o=>{if(o.isMesh){o.geometry.dispose();for(const m of [o.material].flat()){m.map?.dispose();m.dispose()}}})
  }
  root=new T.Group();model=gltf.scene;root.add(model);actor.add(root)
  const box=new T.Box3().setFromObject(model),center=box.getCenter(new T.Vector3())
  if(box.isEmpty())throw Error('The model has no visible mesh.')
  root.scale.setScalar(1.82/Math.max(.001,box.max.y-box.min.y))
  root.position.set(-center.x,-box.min.y,-center.z).multiplyScalar(root.scale.x)
  mixer=new T.AnimationMixer(model)
  action=gltf.animations[0]&&mixer.clipAction(gltf.animations[0])
  if(action)action.setLoop(T.LoopOnce,1).play(),action.clampWhenFinished=true
  cape=mantle(actor,model)
  findLegs(gltf.animations[0]);paint(p);resize();reset()
 }
 function toggle(on){
  phase=weight=0;step(0,0)
  keys.clear();game=on;orbit.enabled=!on;score=0;elapsed=0;burst=-10
  target.position.set(.56,.78,-3);target.visible=on
  actor.position.set(0,0,0);actor.rotation.y=on?Math.PI:0
  resize();reset()
 }
 const keys=new Set()
 window.addEventListener('keydown',e=>{if(game){
  keys.add(e.code)
  if(e.code==='Space'){e.preventDefault();if(!e.repeat)burst=elapsed}
 }})
 window.addEventListener('keyup',e=>keys.delete(e.code))
 window.addEventListener('blur',()=>keys.clear())
 const arrow=new T.ArrowHelper(new T.Vector3(0,0,-1),new T.Vector3(),.81,0xd4ff71,.28,.25)
 scene.add(arrow)
 const dir=new T.Vector3()
 function render(frame,dt){
  if(!project||!model)return
  elapsed+=dt
  arrow.visible=game
  let age
  if(game){
   dir.set(+keys.has('KeyD')-keys.has('KeyA'),0,+keys.has('KeyS')-keys.has('KeyW')).normalize()
   const x=actor.position.x,z=actor.position.z
   actor.position.addScaledVector(dir,dt*3.6).clampScalar(-10,10)
   step(Math.hypot(x-actor.position.x,z-actor.position.z),dt)
   if(dir.lengthSq()){
    const yaw=Math.atan2(dir.x,dir.z)-actor.rotation.y
    actor.rotation.y+=T.MathUtils.clamp(Math.atan2(Math.sin(yaw),Math.cos(yaw)),-dt*13,dt*13)
   }
   camera.position.copy(actor.position).add(new T.Vector3(0,2.4,4.9))
   camera.lookAt(actor.position.x,.75,actor.position.z-1)
   target.rotation.y=.46*Math.sin(elapsed*2)
   if(Math.hypot(actor.position.x-target.position.x,actor.position.z-target.position.z)<.72){
    score++;burst=elapsed
    target.position.set(4*Math.sin(score*2),.78,4*Math.cos(score*2))
   }
   arrow.position.copy(actor.position);arrow.position.y=.08
   arrow.setDirection(dir.subVectors(target.position,actor.position).setY(0).normalize())
   frame=Math.floor(elapsed*24)%project.frames;age=elapsed-burst
  }else{
   frame=shotFrame(frame,project.holds)
   const previous=project.events.filter(x=>x<=frame)
   age=previous.length?(frame-Math.max(...previous))/24:10
  }
  if(action){action.reset().play();mixer.setTime(frame/24)}
  cape?.update(frame,project.cape)
  ring.visible=sparks.visible=age>=0&&age<1
  if(ring.visible){
   ring.scale.setScalar(.12+age*3.2);ring.material.opacity=1-age
   for(let i=0;i<vel.length;i++){
    temp.position.copy(vel[i]).multiplyScalar(age);temp.position.y+=.55-3*age*age
    temp.scale.setScalar((1-age)*1.45);temp.updateMatrix();sparks.setMatrixAt(i,temp.matrix)
   }
   sparks.instanceMatrix.needsUpdate=true
  }
  renderer.render(scene,camera)
  return score
 }
 return {load,paint,toggle,render,reset,hasCape:()=>!!cape}
}
