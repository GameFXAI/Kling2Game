"""Kling2Game local editor. Keep the loopback binding."""
from pathlib import Path
import argparse, json, mimetypes, re, secrets, shutil, subprocess, tempfile, threading, webbrowser
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from urllib.parse import urlsplit, parse_qs
from exporter import game_zip
from pipeline import ROOT,WORK,read,new_project,replace_rig,solve,save

TOKEN=secrets.token_urlsafe(24)
LOCK=threading.Lock()
mimetypes.add_type('text/javascript','.js')


def project(k):
    if not re.fullmatch('[a-f0-9]{12}',k):raise ValueError('Unknown project')
    return WORK/k


class App(BaseHTTPRequestHandler):
    def reply(self,status,data):
        body=json.dumps(data).encode()
        self.send_response(status)
        self.send_header('Content-Type','application/json')
        self.send_header('Content-Length',str(len(body)))
        self.send_header('Cache-Control','no-store')
        self.end_headers();self.wfile.write(body)

    def valid(self):
        return self.headers.get('Host')==self.server.host

    def do_GET(self):
        if not self.valid():return self.send_error(403)
        url=urlsplit(self.path).path
        if url=='/projects':
            items=sorted(WORK.glob('*/project.json'),key=lambda f:f.stat().st_mtime,reverse=True)
            return self.reply(200,dict(token=TOKEN,projects=[p.parent.name for p in items]))
        if url in ('/','/app.js','/stage.js','/cape.js','/style.css'):
            f=ROOT/'web'/('index.html' if url=='/' else url[1:])
        elif re.fullmatch('/three/(?:build|examples/jsm)/[a-zA-Z0-9_./-]+[.]js',url) and '..' not in url:
            f=ROOT/'node_modules'/'three'/url[7:]
        elif re.fullmatch('/work/[a-f0-9]{12}/(project.json|actor.glb|shot.mp4|Ring-Run.zip|take-[a-f0-9]{8}/(animated.glb|quality.json|take.clip.json|motion.json))',url):
            f=ROOT/url[1:]
        else:return self.send_error(404)
        if not f.is_file():return self.send_error(404)
        size=f.stat().st_size
        r=re.fullmatch(r'bytes=(\d+)-(\d*)',self.headers.get('Range',''))
        start,end=0,size-1
        if r:
            start=int(r[1]);end=min(int(r[2] or end),end)
            if start>end:return self.send_error(416)
        self.send_response(206 if r else 200)
        if r:self.send_header('Content-Range',f'bytes {start}-{end}/{size}')
        self.send_header('Accept-Ranges','bytes')
        self.send_header('Content-Type',mimetypes.guess_type(f.name)[0] or 'application/octet-stream')
        self.send_header('Content-Length',str(end-start+1))
        self.send_header('Cache-Control','no-store')
        self.send_header('Content-Security-Policy',"default-src 'self'; script-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self' blob: data:; frame-ancestors 'none'")
        self.end_headers()
        try:
            with f.open('rb') as stream:
                stream.seek(start);remaining=end-start+1
                while remaining:
                    data=stream.read(min(remaining,65536))
                    if not data:break
                    self.wfile.write(data);remaining-=len(data)
        except (BrokenPipeError,ConnectionResetError,ConnectionAbortedError):pass

    def do_POST(self):
        if not self.valid() or self.headers.get('Origin')!='http://'+self.server.host or self.headers.get('X-Editor')!=TOKEN:
            return self.send_error(403)
        path=urlsplit(self.path)
        q={k:v[0] for k,v in parse_qs(path.query).items()}
        try:
            size=int(self.headers['Content-Length'])
            if not 0<=size<=536870912:raise ValueError('Use files under 512 MiB')
            with LOCK:
                if path.path=='/import':
                    with tempfile.TemporaryDirectory() as tmp:
                        f=Path(tmp)/'input.mp4'
                        with f.open('wb') as out:
                            while size:
                                block=self.rfile.read(min(1048576,size))
                                if not block:raise ValueError('Incomplete video')
                                out.write(block);size-=len(block)
                        job=new_project(f,start=float(q['start']),seconds=float(q['seconds']))
                    result=read(job/'project.json')
                elif path.path=='/demo':
                    result=read(new_project()/'project.json')
                else:
                    job=project(q['id'])
                    data=self.rfile.read(size)
                    if path.path=='/rig':result=replace_rig(job,data)
                    elif path.path=='/solve':result=solve(job,json.loads(data))
                    elif path.path=='/game':result=game_zip(job,save(job,json.loads(data)))
                    elif path.path=='/save':result=save(job,json.loads(data))
                    else:return self.send_error(404)
            self.reply(200,result)
        except subprocess.CalledProcessError:
            self.reply(400,dict(error='FFmpeg could not read this shot. Check the video and time range.'))
        except Exception as exc:self.reply(400,dict(error=str(exc)[:420]))


if __name__=='__main__':
    args=argparse.ArgumentParser()
    args.add_argument('--port',type=int,default=7425)
    args.add_argument('--no-open',action='store_true')
    opt=args.parse_args()
    for tool in ('ffmpeg','node'):
        if not shutil.which(tool):args.error('Install '+tool+' and add it to PATH.')
    if not (ROOT/'node_modules/three').is_dir():args.error('Run npm ci first.')
    host='127.0.0.1'
    http=ThreadingHTTPServer((host,opt.port),App)
    http.host=f'{host}:{opt.port}'
    print('Local editor at http://'+http.host,flush=True)
    if not opt.no_open:webbrowser.open('http://'+http.host)
    http.serve_forever()
