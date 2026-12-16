"""Generate an original articulated training model and a tracked motion exercise."""
import json, math, struct, subprocess
import numpy as np
import cv2 as cv


def mannequin():
    doc = dict(asset=dict(version="2.0"), scene=0, scenes=[dict(nodes=[0])],
               nodes=[], meshes=[], materials=[], accessors=[], bufferViews=[])
    buf = bytearray()

    def attr(arr):
        a = np.array(arr, dtype="<f4")
        doc["bufferViews"].append(dict(buffer=0, byteOffset=len(buf), byteLength=a.nbytes))
        buf.extend(a.tobytes())
        doc["accessors"].append(dict(bufferView=len(doc["bufferViews"])-1, count=len(a),
            componentType=5126, type="VEC3", min=a.min(0).tolist(), max=a.max(0).tolist()))
        return len(doc["accessors"])-1

    for rgb in [(0.055,0.07,0.11),(0.96,0.24,0.07),(0.88,0.8,0.63),(0.15,0.83,0.81)]:
        doc["materials"].append(dict(doubleSided=True,pbrMetallicRoughness=dict(
            baseColorFactor=[*rgb,1],metallicFactor=.15,roughnessFactor=.56)))

    def part(parent,name,offset,tip,radius,mat):
        node=dict(name=name,translation=offset,children=[])
        i=len(doc['nodes'])
        if parent is not None:
            doc['nodes'][parent]['children'].append(i)
        doc['nodes'].append(node)
        p=np.array(tip)
        axis=p/np.linalg.norm(p)
        u=np.cross(axis,[0,0,1])
        v=np.cross(axis,u)
        verts=[];normals=[]
        def ring(t,r):
            return [t*p+radius*r*(u*math.cos(j*math.pi/4)+v*math.sin(j*math.pi/4)) for j in range(8)]
        rings=[ring(-.05,0),ring(.06,1),ring(.78,.85),ring(.99,.52),ring(1,0)]
        for a,b in zip(rings,rings[1:]):
            for j in range(8):
                for tri in [(a[j-1],a[j],b[j]),(a[j-1],b[j],b[j-1])]:
                    n=np.cross(tri[1]-tri[0],tri[2]-tri[0])
                    if np.linalg.norm(n)>1e-8:
                        verts.extend(tri);normals.extend([n/np.linalg.norm(n)]*3)
        node['mesh']=len(doc['meshes'])
        doc['meshes'].append(dict(primitives=[dict(attributes=dict(POSITION=attr(verts),
            NORMAL=attr(normals)),material=mat)]))
        return i

    part(None,'hips',[0,.89,0],[0,.58,0],.25,0)
    head=part(0,'head',[0,.58,0],[0,.34,0],.185,2)
    part(head,'visor',[-.14,.18,.142],[.28,0,0],.055,3)
    for side,k in [('L',1),('R',-1)]:
        arm=part(0,'arm'+side,[.248*k,.46,0],[.34*k,0,0],.085,1)
        fore=part(arm,'elbow'+side,[.34*k,0,0],[.31*k,0,0],.075,2)
        part(fore,'hand'+side,[.31*k,0,0],[.125*k,0,0],.071,0)
        thigh=part(0,'hip'+side,[.14*k,0,0],[0,-.4,0],.111,1)
        shin=part(thigh,'knee'+side,[0,-.4,0],[0,-.395,0],.086,0)
        part(shin,'foot'+side,[0,-.395,0],[0,-.091,0],.12,2)
    for node in doc['nodes']:
        if not node['children']: del node['children']
    doc['buffers']=[dict(byteLength=len(buf))]
    data=json.dumps(doc).encode()
    data+=b' '*(-len(data)%4)
    return struct.pack('<4sIII4s',b'glTF',2,28+len(buf)+len(data),len(data),b'JSON')+data+struct.pack('<I4s',len(buf),b'BIN\0')+buf


def exercise(path):
    keys={}
    with subprocess.Popen(['ffmpeg','-loglevel','error','-y','-f','rawvideo','-pix_fmt','bgr24',
        '-s','800x450','-r','24','-i','-','-an','-vcodec','libx264','-pix_fmt','yuv420p',str(path)],stdin=subprocess.PIPE) as p:
        for i in range(96):
            im=np.full((450,800,3),(46,33,26),np.uint8)
            for x in range(0,800,40):cv.line(im,(x,0),(x,450),(59,46,38))
            for y in range(0,450,40):cv.line(im,(0,y),(800,y),(59,46,38))
            t=i*math.pi/48
            pts={}
            cv.circle(im,(400,92),32,(163,216,238),-1,cv.LINE_AA)
            cv.line(im,(380,92),(420,92),(46,33,26),10)
            cv.rectangle(im,(361,138),(439,232),(110,86,66),-1)
            for side,k in [('L',1),('R',-1)]:
                phase=t if k==1 else t+math.pi
                for arm in (True,False):
                    pos=np.array([400+43*k,145] if arm else [400+25*k,234])
                    names=['shoulder','elbow','wrist'] if arm else ['hip','knee','ankle']
                    angles=[.57+.87*math.sin(phase),-.6+1.05*math.sin(phase)] if arm else [1.32+.25*math.sin(phase),1.57+.26*math.sin(phase)]
                    for j,name in enumerate(names):
                        xy=tuple(pos.astype(int))
                        pts[name+side]=[xy[0].item()/800,xy[1].item()/450]
                        if j:
                            cv.line(im,prev,xy,(67,111,250) if j==1 else (158,208,224),18,cv.LINE_AA)
                        prev=xy
                        if j!=2:pos=pos+(60 if arm else 72)*np.array([k*math.cos(angles[j]),math.sin(angles[j])])
            for x,y in pts.values():
                cv.circle(im,(round(x*800),round(y*450)),7,(243,245,210),-1,cv.LINE_AA)
            if i%24==0:keys[str(i)]=pts
            p.stdin.write(im.tobytes())
    if p.returncode:raise RuntimeError('FFmpeg demo generation failed')
    return keys
