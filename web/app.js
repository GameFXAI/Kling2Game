import {stage} from './stage.js'
const $=id=>document.getElementById(id)
const video=$('video'),canvas=$('marks'),ctx=canvas.getContext('2d')
const scene=stage($('view'))
const info=await fetch('/projects').then(r=>r.json())
const path=()=>'/work/'+p.id+'/'
const edges=[],joints=new Set()
for(const [side,label] of [['L','Left'],['R','Right']]){
 for(const [a,b,aliases] of [['shoulder','elbow',['arm','upperarm']],['elbow','wrist',['elbow','forearm','lowerarm']],['hip','knee',['hip','upleg','upperleg','thigh']],['knee','ankle',['knee','leg','lowerleg','shin']]]){
  edges.push({from:a+side,to:b+side,aliases:aliases.flatMap(s=>[s+side,side+s,label+s,s+label]).map(n=>n.toLowerCase())})
  joints.add(a+side);joints.add(b+side)
 }
}
for(const k of joints)$('point').add(new Option((k.endsWith('L')?'Left ':'Right ')+k.slice(0,-1),k))
let holdStart=null
let p,track=[],game=false,busy=false,last=0,dirty=false
function note(t){$('status').textContent=t}
function job(fn){return async e=>{
 e?.preventDefault()
 if(busy)return
 busy=true;note('Working locally…')
 try{await fn(e);if($('status').textContent==='Working locally…')note('')}
 catch(err){note(err.message);console.error(err)}
 finally{busy=false}
}}
async function post(route,body=''){
 const r=await fetch('/'+route,{method:'POST',headers:{'X-Editor':info.token},body})
 const data=await r.json()
 if(!r.ok)throw Error(data.error||'Request failed')
 return data
}
function recent(id){
 if(![...$('history').options].some(o=>o.value===id))$('history').add(new Option('Shot '+id,id))
}
info.projects.forEach(recent)
function mapRig(){
 const list=$('mapping');list.replaceChildren()
 const clean=s=>s.toLowerCase().replace(/^mixamorig[\W_0-9]*/,'').replace(/[^a-z]/g,'')
 for(const e of edges){
  const label=document.createElement('label')
  label.textContent=e.from+' → '+e.to
  const picker=document.createElement('select')
  picker.add(new Option('Skip',''))
  for(const [i,[bone,child]] of p.edges.entries())picker.add(new Option(bone+' → '+child,''+i))
  const idx=p.edges.findIndex(([bone,child])=>p.mapping?p.mapping[bone]?.from===e.from&&p.mapping[bone]?.child===child:e.aliases.includes(clean(bone)))
  picker.value=idx<0?'':String(idx)
  picker.onchange=()=>{dirty=true;note('Rebuild motion to apply mapping changes.')}
  label.append(picker);list.append(label)
 }
}
function settings(){
 const mapping={}
 document.querySelectorAll('#mapping select').forEach((el,i)=>{
  if(el.value==='')return
  const [name,child]=p.edges[+el.value]
  if(Object.hasOwn(mapping,name))throw Error('Choose a different bone for each limb.')
  mapping[name]={child,from:edges[i].from,to:edges[i].to}
 })
 return JSON.stringify({...p,mapping})
}
function view(n){
 const link=document.createElement('a'),img=document.createElement('img')
 const capture=document.createElement('video');capture.muted=true;capture.preload='auto'
 link.textContent='F'+n+' ↓';link.download='view-'+n+'.png';link.prepend(img)
 capture.onloadedmetadata=()=>capture.currentTime=(n+.25)/24
 capture.onseeked=()=>{
  const c=document.createElement('canvas');c.width=capture.videoWidth;c.height=capture.videoHeight
  c.getContext('2d').drawImage(capture,0,0)
  img.src=link.href=c.toDataURL();capture.removeAttribute('src');capture.load()
 }
 capture.src=path()+'shot.mp4'
 $('views').append(link)
}
function markers(){
 $('timeline').replaceChildren()
 for(const [a,b] of p.holds??[]){
  const el=document.createElement('button');el.textContent='Hold '+a+'–'+b
  el.onclick=()=>seek(a);$('timeline').append(el)
 }
 for(const [label,keys] of [['Cut',p.cuts],['Burst',p.events],['Key',Object.keys(p.keys)]]){
  for(const f of keys){
   const b=document.createElement('button');b.textContent=label+' · '+f
   b.onclick=()=>seek(+f);$('timeline').append(b)
  }
 }
}
function display(f){
 $('seek').value=f;$('frame').textContent='F '+String(f).padStart(4,'0')+' / '+(p.frames-1)
 $('cut').textContent=p.cuts.includes(f)?'Remove cut':'Mark cut'
 $('burst').textContent=p.events.includes(f)?'Remove burst':'Add burst'
 $('viewKey').textContent=p.views.includes(f)?'Remove view':'Save view'
 ctx.clearRect(0,0,canvas.width,canvas.height)
 const points={...(!dirty&&track[f]?.points),...p.keys[f]}
 const pixel=canvas.width/Math.max(1,canvas.clientWidth)
 for(const edge of edges){
  const a=points[edge.from],b=points[edge.to]
  if(a&&b){
   ctx.lineWidth=pixel*2;ctx.strokeStyle='#d2ff88cc';ctx.beginPath()
   ctx.moveTo(a[0]*canvas.width,a[1]*canvas.height);ctx.lineTo(b[0]*canvas.width,b[1]*canvas.height);ctx.stroke()
  }
 }
 for(const [name,pt] of Object.entries(points)){
  if(!pt)continue
  ctx.beginPath();ctx.arc(pt[0]*canvas.width,pt[1]*canvas.height,4.2*pixel,0,7)
  ctx.fillStyle=p.keys[f]?.[name]?'#ffbf6a':'#d0ff8d';ctx.fill()
  ctx.strokeStyle='#181b16';ctx.lineWidth=1.3*pixel;ctx.stroke()
 }
}
function seek(f){
 video.pause();f=Math.max(0,Math.min(p.frames-1,f))
 video.currentTime=(f+.25)/24;display(f)
}
function mode(on){
 game=on;video.pause();$('studio').classList.toggle('playing',on)
 $('review').classList.toggle('selected',!on);$('game').classList.toggle('selected',on)
 $('guide').textContent=on?'WASD to move • Run through rings • Space for a burst • Compare to return':'Drag the 3D view to orbit. Click the reference to mark a joint. Arrow keys step one frame.'
 $('tag').textContent='LIVE 3D';scene.toggle(on)
}
async function open(data){
 holdStart=null;$('hold').textContent='Start hold'
 p=data;p.holds??=[];track=[];dirty=false
 $('welcome').hidden=true;$('studio').hidden=false
 recent(p.id);$('history').value=p.id
 $('name').textContent='SHOT / '+p.id+'   •   24 FPS'
 $('rigName').textContent=p.rig
 $('seek').max=p.frames-1
 $('views').replaceChildren();p.views.forEach(view)
 for(const k of ['sky','ground','sparks'])$(k).value=p[k]
 mapRig();markers()
 $('quality').replaceChildren();$('download').hidden=!p.take
 const folder=path()+p.take+'/'
 if(p.take){
  const stats=await fetch(folder+'quality.json').then(r=>r.json())
  track=(await fetch(folder+'motion.json').then(r=>r.json())).frames
  $('download').href=folder+'animated.glb'
  const zip=document.createElement('button');zip.textContent='Export game ZIP ↓'
  zip.onclick=job(async()=>{
   if(dirty)throw Error('Rebuild motion to include your new keys or rig mapping.')
   const {file}=await post('game?id='+p.id,settings())
   const link=document.createElement('a');link.href=path()+file;link.download=file;link.click()
   note('Game exported. Extract the ZIP and open README.txt for local play.')
  })
  $('quality').append(zip)
  const q=document.createElement('p')
  const reviewFrames=new Map()
  for(const [bone,edge] of Object.entries(p.mapping)){
   if(!stats.bones[bone]?.usable)continue
   for(const [i,row] of track.entries()){
    const points=[edge.from,edge.to]
    const missing=points.filter(k=>!row.points[k])
    const est=points.filter(k=>row.estimated?.includes(k))
    const [a,b]=points.map(k=>row.points[k])
    if(a&&b&&a[0]===b[0]&&a[1]===b[1])missing.push(edge.to)
    if(!missing.length&&!est.length)continue
    const list=reviewFrames.get(i)??new Set()
    for(const k of [...missing,...est])list.add(k)
    reviewFrames.set(i,list)
   }
  }
  q.textContent=stats.tracked+' animated bones • '+reviewFrames.size+' frames to review • '+p.take
  $('quality').append(q)
  if(reviewFrames.size){
   const jump=document.createElement('button')
   jump.textContent='Review next gap or estimate →'
   const frames=[...reviewFrames.keys()].sort((a,b)=>a-b)
   jump.onclick=()=>{
    if(game)mode(false)
    const f=frames.find(n=>n>+$('seek').value)??frames[0]
    const points=[...reviewFrames.get(f)]
    seek(f);$('point').value=points[0]
    note('Last take, frame '+f+' • Missing or estimated: '+points.join(', ')+'. Re-mark visible joints and rebuild.')
   }
   $('quality').append(jump)
  }
  const details=document.createElement('details'),summary=document.createElement('summary')
  summary.textContent='Bone coverage'
  details.append(summary)
  for(const [bone,stat] of Object.entries(stats.bones)){
   const row=document.createElement('p')
   row.textContent=bone+' • '+stat.usable+'/'+stats.frames+' usable • '+stat.estimated+' estimated'
   details.append(row)
  }
  $('quality').append(details)
  for(const [label,file] of [['Clip JSON','take.clip.json'],['Tracking','motion.json'],['Coverage','quality.json']]){
   const link=document.createElement('a');link.textContent=label+' ↓';link.href=folder+file;link.download=file
   $('quality').append(link)
  }
 }
 const ready=new Promise((yes,no)=>{
  video.onloadeddata=yes;video.onerror=()=>no(Error('Could not decode the working video'))
  video.src=path()+'shot.mp4'
 })
 await Promise.all([ready,scene.load(p,p.take?folder+'animated.glb':path()+'actor.glb')])
 $('cape').disabled=!scene.hasCape()
 $('cape').checked=!!p.cape&&scene.hasCape()
 $('capeHint').textContent=scene.hasCape()?'Use on rigs without an existing cloak.':'Requires Mixamo LeftArm and RightArm joints or the training rig.'
 canvas.width=video.videoWidth;canvas.height=video.videoHeight
 $('pair').style.setProperty('--aspect',canvas.width+'/'+canvas.height)
 seek(0);mode(false)
}
$('demo').onclick=job(async()=>{await open(await post('demo'));await solve()})
$('upload').onsubmit=job(async()=>open(await post('import?start='+$('start').value+'&seconds='+$('duration').value,$('file').files[0])))
$('rig').onchange=job(async e=>{
 await post('save?id='+p.id,settings())
 const data=await post('rig?id='+p.id,e.target.files[0]);e.target.value='';await open(data)
})
$('history').onchange=job(async e=>{if(e.target.value)await open(await fetch('/work/'+e.target.value+'/project.json').then(r=>r.json()))})
$('new').onclick=()=>{video.pause();$('studio').hidden=true;$('welcome').hidden=false;$('history').value='';game=false;note('')}
$('save').onclick=job(async()=>{p=await post('save?id='+p.id,settings());scene.paint(p);note('Saved locally. '+(dirty?'Track again to update the animation.':''))})
async function solve(){
 video.pause();note('Tracking joints and baking the rig…')
 const data=await post('solve?id='+p.id,settings());await open(data)
 note('Take saved. Check the motion and correct any missing points.');await video.play()
}
$('solve').onclick=job(solve)
$('play').onclick=()=>video.paused?video.play():video.pause()
video.onended=()=>display(p.frames-1)
video.onplay=()=>$('play').textContent='Pause'
video.onpause=()=>$('play').textContent='Play'
$('prev').onclick=()=>seek(+$('seek').value-1)
$('next').onclick=()=>seek(+$('seek').value+1)
$('seek').oninput=e=>seek(+e.target.value)
$('review').onclick=()=>mode(false)
$('game').onclick=()=>mode(true)
$('reset').onclick=scene.reset
for(const [button,key] of [['cut','cuts'],['burst','events'],['viewKey','views']]){
 $(button).onclick=()=>{
  const f=+$('seek').value
  if(p[key].includes(f))p[key]=p[key].filter(x=>x!==f)
  else p[key].push(f)
  if(key==='views'){$('views').replaceChildren();p.views.forEach(view)}
  if(key==='cuts'){dirty=true;p.holds=p.holds.filter(([a,b])=>!p.cuts.some(n=>a<n&&n<=b))}
  markers();display(f)
 }
}
for(const key of ['sky','ground','sparks'])$(key).oninput=e=>{p[key]=e.target.value;scene.paint(p)}
$('cape').onchange=()=>{p.cape=$('cape').checked;scene.paint(p)}
$('hold').onclick=()=>{
 video.pause()
 const f=+$('seek').value
 if(holdStart===null){
  holdStart=f;$('hold').textContent='End hold'
  note('Choose the final frozen frame. Remove hold cancels.');return
 }
 const a=Math.min(f,holdStart),b=Math.max(f,holdStart)
 if(a===b||p.cuts.some(n=>n>a&&n<=b)||p.holds.some(([x,y])=>a<=y&&b>=x)){
  note('Choose distinct frames within a single shot, outside other holds.');return
 }
 p.holds.push([a,b]);holdStart=null;$('hold').textContent='Start hold'
 markers();scene.paint(p);note('Hold set. Save to keep the preview timing.')
}
$('release').onclick=()=>{
 const f=+$('seek').value
 if(holdStart===null)p.holds=p.holds.filter(([a,b])=>f<a||f>b)
 holdStart=null;$('hold').textContent='Start hold';markers();scene.paint(p);note('Save to keep preview changes.')
}
function mark(pt){
 video.pause()
 const f=+$('seek').value,name=$('point').value
 if(pt===undefined){
  if(p.keys[f]){delete p.keys[f][name];if(!Object.keys(p.keys[f]).length)delete p.keys[f]}
 }else{
  p.keys[f]??={};p.keys[f][name]=pt
  $('point').selectedIndex=($('point').selectedIndex+1)%joints.size
 }
 dirty=true;markers();display(f);note('Key updated. Choose Track & animate to rebuild.')
}
canvas.onpointerdown=e=>{
 if(busy||video.seeking)return
 const b=canvas.getBoundingClientRect()
 const x=(e.clientX-b.left)/b.width,y=(e.clientY-b.top)/b.height
 if(x>=0&&x<1&&y>=0&&y<1)mark([x,y])
}
$('hide').onclick=()=>mark(null)
$('remove').onclick=()=>mark()
document.onkeydown=e=>{
 if(!p||game||$('studio').hidden||e.target.matches('input,select'))return
 if(e.key==='ArrowRight')$('next').click()
 if(e.key==='ArrowLeft')$('prev').click()
}
function tick(t){
 if(p&&!$('studio').hidden){
  const f=video.paused?+$('seek').value:Math.min(p.frames-1,Math.floor(video.currentTime*24))
  if(!game&&!video.paused)display(f)
  const score=scene.render(f,Math.min(.06,(t-last)/1000))
  if(game)$('tag').textContent='RINGS  '+score
 }
 last=t;requestAnimationFrame(tick)
}
requestAnimationFrame(tick)
