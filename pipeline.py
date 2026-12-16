"""One local project per clip. Each solve is an immutable take."""
import hashlib, json, re, secrets, struct, subprocess, sys
from pathlib import Path
import cv2 as cv
import numpy as np
from exporter import normalize
from demo import mannequin, exercise

ROOT = Path(__file__).resolve().parent
TOOLS = ROOT/'vendor'/'raa'/'tools'
sys.path.insert(0,str(TOOLS))
from motion import track
from clip_glb import embed
WORK=ROOT/'work'


def dump(path,obj):
    tmp=path.with_suffix('.tmp')
    tmp.write_text(json.dumps(obj,indent=2,allow_nan=False),encoding='utf-8')
    tmp.replace(path)


def read(path):
    return json.loads(path.read_text(encoding='utf-8-sig'))


def inspect(rig):
    if rig[:4]!=b'glTF' or len(rig)<28:raise ValueError('Choose a rigged, self-contained GLB 2.0')
    v,total,size=struct.unpack_from('<III',rig,4)
    if v!=2 or len(rig)!=total:raise ValueError('Incomplete GLB 2.0')
    doc=json.loads(rig[20:20+size])
    if any('uri' in a for key in ['buffers','images'] for a in doc.get(key,[])):
        raise ValueError('Embed all textures and buffers in the GLB')
    nodes=doc['nodes']
    names=[n.get('name','') for n in nodes]
    edges=[]
    for n in nodes:
        for i in n.get('children',[]):
            a,b=n.get('name',''),names[i]
            if a and b and names.count(a)==names.count(b)==1 and any(nodes[i].get('translation',[])):
                edges.append([a,b])
    if not edges:raise ValueError('No named, articulated joints. Run Auto Rig and export a GLB with TRS transforms.')
    return edges


def new_project(source=None,rig=None,start=0,seconds=8):
    if not (0<=start<86400 and .15<=seconds<=60):raise ValueError('Select a 0.15–60 second shot.')
    WORK.mkdir(exist_ok=True)
    job=WORK/secrets.token_hex(6)
    job.mkdir()
    dest=job/'shot.mp4'
    keys={}
    if source is None:
        keys=exercise(dest)
    else:
        cmd=['ffmpeg','-loglevel','error','-nostdin','-protocol_whitelist','file','-ss',str(start),
            '-i',str(source),'-t',str(seconds),'-map','0:v:0','-an','-sn','-dn','-vf',
            "fps=24,scale='min(1280,iw)':'min(1280,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2",
            '-c:v','libx264','-preset','veryfast','-crf','16','-pix_fmt','yuv420p','-movflags','+faststart',str(dest)]
        subprocess.run(cmd,check=True,timeout=240)
    actor=normalize(rig) if rig is not None else mannequin()
    edges=inspect(actor)
    (job/'actor.glb').write_bytes(actor)
    cap=cv.VideoCapture(str(dest))
    palette=[];cuts=[];last=None;n=0
    while True:
        ok,im=cap.read()
        if not ok:break
        thumb=cv.resize(im,(60,40),interpolation=cv.INTER_AREA)
        if last is not None and cv.absdiff(thumb,last).mean()>71:cuts.append(n)
        if n%12==0:palette.append(thumb)
        last=thumb;n+=1
    cap.release()
    if n<3:raise ValueError('Shot too short. Check the start time and source.')
    samples=np.median(palette,axis=0)
    def color(band):
        return '#'+bytes(np.median(band,axis=(0,1)).astype('uint8')[::-1]).hex()
    spec=dict(id=job.name,frames=n,fps=24,start=start,keys=keys,cuts=cuts,views=[],holds=[],cape=False,
        sky=color(samples[:9]),ground=color(samples[-9:]),sparks='#ffbe68',events=[46] if keys else [],
        rig='Imported GLB' if rig else 'Training rig',edges=edges,example=source is None)
    dump(job/'project.json',spec)
    return job


def replace_rig(job,data):
    data=normalize(data)
    model=inspect(data)
    spec=read(job/'project.json')
    spec.update(edges=model,rig='Imported GLB',cape=False)
    spec.pop('mapping',None);spec.pop('take',None)
    (job/'input.tmp').write_bytes(data)
    (job/'input.tmp').replace(job/'actor.glb')
    dump(job/'project.json',spec)
    return spec


def save(job,changes):
    spec=read(job/'project.json')
    for k in ('keys','cuts','views','mapping','sky','ground','sparks','events','holds','cape'):
        if k in changes:
            if k in ('keys','cuts','mapping') and changes[k]!=spec.get(k):
                spec.pop('take',None)
            spec[k]=changes[k]
    for k in ('cuts','events','views'):
        if not all(isinstance(n,int) and 0<=n<spec['frames'] for n in spec[k]):
            raise ValueError('Frame outside this shot')
    previous=-1
    for start,end in sorted(spec.get('holds',[])):
        if not (type(start)==type(end)==int and previous<start<end<spec['frames']) or any(start<n<=end for n in spec['cuts']):
            raise ValueError('Holds must stay within one shot without overlaps.')
        previous=end
    if not isinstance(spec.get('cape',False),bool):raise ValueError('Invalid cape setting')
    if not all(re.fullmatch('#[a-fA-F0-9]{6}',spec[k]) for k in ('sky','ground','sparks')):
        raise ValueError('Expected hexadecimal colors')
    dump(job/'project.json',spec)
    return spec


def solve(job,changes):
    spec=save(job,changes)
    if not spec.get('mapping'):raise ValueError('Map at least one bone in Rig first.')
    take=job/('take-'+secrets.token_hex(4))
    take.mkdir()
    anchors=dict(keys=spec['keys'],cuts=spec['cuts'],maxGap=2)
    dump(take/'keys.json',anchors);dump(take/'scene.json',spec)
    ref=track(str(job/'shot.mp4'),take,anchors=take/'keys.json',threshold=1,every=6)
    rows=ref['frames']
    mapping={};stats={}
    for bone,edge in spec['mapping'].items():
        if [bone,edge['child']] not in spec['edges']:raise ValueError('Invalid rig link '+bone)
        a,b=edge['from'],edge['to']
        hits=[r for r in rows if a in r['points'] and b in r['points'] and r['points'][a]!=r['points'][b]]
        stats[bone]=dict(usable=len(hits),estimated=sum(bool({a,b}.intersection(r.get('estimated',[]))) for r in hits))
        if hits:mapping[bone]=edge
    if not mapping:raise ValueError('Mark both ends of a mapped limb on the same frame.')
    dump(take/'map.json',mapping)
    proc=subprocess.run(['node',str(TOOLS/'motion_clip.mjs'),str(take/'motion.json'),str(job/'actor.glb'),
         str(take/'map.json'),str(take/'take.clip.json')],capture_output=True,text=True,timeout=90)
    if proc.returncode:
        raise ValueError(next((s for s in proc.stderr.splitlines() if s.startswith('Error:')),proc.stderr[:390]))
    raw=(job/'actor.glb').read_bytes()
    baked=embed(raw,read(take/'take.clip.json'))
    (take/'animated.glb').write_bytes(baked)
    report=dict(bones=stats,tracked=len(mapping),frames=len(rows),lost=[r['frame'] for r in rows if r['lost']],
        rigSHA256=hashlib.sha256(raw).hexdigest(),videoSHA256=hashlib.sha256((job/'shot.mp4').read_bytes()).hexdigest())
    dump(take/'quality.json',report)
    spec.update(take=take.name)
    dump(job/'project.json',spec)
    return spec
