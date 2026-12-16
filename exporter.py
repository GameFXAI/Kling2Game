"""Normalize imported rigs and bundle local time trials."""
import json, struct, subprocess, zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent


def normalize(data):
    if data[:4] != b'glTF' or len(data)<28:
        raise ValueError('Expected a GLB 2.0')
    v,total,size=struct.unpack_from('<III',data,4)
    if v!=2 or len(data)!=total or size+28>total:
        raise ValueError('Invalid GLB length or version')
    result=subprocess.run(['node',str(ROOT/'normalize.mjs')],input=data[20:20+size],capture_output=True,timeout=60)
    if result.returncode:
        message=result.stderr.decode(errors='replace').splitlines()
        raise ValueError(next((k for k in message if k.startswith('Error:')),'Could not read the rig hierarchy.'))
    meta=result.stdout+b' '*(-len(result.stdout)%4)
    binary=data[20+size:]
    return struct.pack('<4sIII4s',b'glTF',2,20+len(meta)+len(binary),len(meta),b'JSON')+meta+binary


def game_zip(job,spec):
    if 'take' not in spec:
        raise ValueError('Track and animate a take first.')
    take=job/spec['take']
    target=job/'Ring-Run.zip'
    with zipfile.ZipFile(job/'game.tmp','w',zipfile.ZIP_DEFLATED,compresslevel=2) as z:
        z.write(take/'animated.glb','actor.glb')
        z.write(ROOT/'web/game.html','index.html')
        z.write(ROOT/'web/cape.js','cape.js')
        z.write(ROOT/'web/stage.js','stage.js')
        z.write(ROOT/'LICENSE','LICENSE')
        z.writestr('scene.json',json.dumps({**{k:spec[k] for k in ['frames','fps','sky','ground','sparks','events']},'cape':spec.get('cape',False)}))
        z.writestr('README.txt','Extract all files. In this folder run python -m http.server 8080 --bind 127.0.0.1 and open http://127.0.0.1:8080/ in a browser. WASD to move, Space for a burst. Collect five rings. Model rights are separate from the source license.')
        for name in ['LICENSE','build/three.module.js','build/three.core.js','examples/jsm/loaders/GLTFLoader.js',
                     'examples/jsm/controls/OrbitControls.js','examples/jsm/utils/BufferGeometryUtils.js',
                     'examples/jsm/utils/SkeletonUtils.js']:
            z.write(ROOT/'node_modules/three'/name,'three/'+name)
    (job/'game.tmp').replace(target)
    return dict(file='Ring-Run.zip')
