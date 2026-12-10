"""Local-only demo viewer. No athlete records are modified."""
import json
from pathlib import Path
from http.server import BaseHTTPRequestHandler, HTTPServer
import argparse
import math
import re
from proven_motion_analysis import analyze

def load(project):
    d = json.loads((project / "proven-motion-demo.json").read_text())
    files = sorted((project / "pose-3d").glob("*_filt_butterworth.trc"))
    if len(files) != 1:
        raise ValueError("Expected one filtered TRC")
    lines = files[0].read_text().splitlines()
    i = next(i for i,l in enumerate(lines) if l.startswith("Frame#"))
    names = lines[i].split("\t")[2::3]
    names = [n.strip() for n in names if n.strip()]
    frames = []
    for line in lines[i+2:]:
        if not line.strip(): continue
        cells = line.split("\t")
        if len(cells) < 2+3*len(names): raise ValueError("Incomplete TRC row")
        points = []
        for j in range(len(names)):
            try:
                p = [float(v) for v in cells[2+3*j:5+3*j]]
                points.append(p if all(map(math.isfinite,p)) else None)
            except ValueError: points.append(None)
        frames.append({"t":float(cells[1]),"points":points})
    if not frames: raise ValueError("No trajectories")
    return {"motion":d["motion"],"units":d["units"],"names":names,"frames":frames,"analysis":analyze(d)}

HTML = """<!doctype html><meta charset="utf-8"><title>PROVEN 3D Lab</title>
<style>body{background:#10151e;color:#eee;font:16px system-ui;margin:24px}h1{color:#ff8a36}main{display:flex;flex-wrap:wrap;gap:24px}canvas{background:#080d14;width:min(100%,640px);height:auto;border:1px solid #344052}aside{flex:1;min-width:260px}input,select,button{margin:8px;padding:8px}input{width:80%}small{color:#aab4c3}body{margin:0;padding:24px;max-width:1600px;margin:auto}main{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);align-items:start}section,aside{background:#151e2a;border:1px solid #303d4d;border-radius:14px;padding:18px;min-width:0;box-sizing:border-box}canvas{width:100%;border-radius:8px}button,select{background:#243347;color:#fff;border:1px solid #536175;border-radius:6px}button{cursor:pointer}th{color:#aab4c3}td{border-bottom:1px solid #344052;padding:5px}#stats{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}#stats div{background:#0c131e;padding:12px;border-radius:8px} @media(max-width:850px){main{grid-template-columns:1fr}}</style>
<h1>PROVEN / 3D BIO SCAN</h1><p>Demo reconstruction · requires review · drag to rotate</p>
<main><section><div><button id="front">Front</button><button id="side">Side</button><button id="back">Back</button><button id="reset">Reset</button></div><canvas id="view" width="640" height="520"></canvas><br><button id="play">Play</button><input id="time" type="range" min="0" step="1" value="0"><p id="stamp"></p><h3>Camera evidence</h3><div id="cameras"></div><small>Camera recordings use their original timelines; alignment requires review.</small></section><aside><h2>Joint coordinates</h2><select id="joint"></select><h2 id="value"></h2><div id="stats"></div><p id="selection"></p><canvas id="plot" width="400" height="180"></canvas><h3>Recorded bilateral excursion</h3><div id="bilateral"></div><p><small>Raw model coordinates; not verified clinical angles. Landmark skeleton, not a surface mesh.</small></p></aside></main>
<script>
fetch('/proven/bioscan/data').then(r=>r.json()).then(d=>{
const v=document.querySelector('#view'),c=v.getContext('2d'),s=document.querySelector('#time'),j=document.querySelector('#joint'),p=document.querySelector('#plot'),g=p.getContext('2d');
const table=document.createElement('table');table.style.cssText='width:100%;text-align:left;font-size:13px;border-spacing:8px';const head=table.insertRow();['Coordinate','Right','Left','Difference'].forEach(x=>{const cell=document.createElement('th');cell.textContent=x;head.append(cell)});Object.entries(d.analysis.bilateral).forEach(([name,a])=>{let row=table.insertRow();[name.replaceAll('_',' '),a.right.excursion.toFixed(1),a.left.excursion.toFixed(1),a.excursion_difference.toFixed(1)+' '+a.unit].forEach(x=>row.insertCell().textContent=x);row.style.cursor='pointer';row.onclick=()=>{j.value=d.motion.columns.indexOf(name+'_r');draw()}});document.querySelector('#bilateral').append(table);
fetch('/proven/bioscan/cameras').then(r=>r.json()).then(files=>{for(const file of files){const box=document.createElement('div'),label=document.createElement('p'),video=document.createElement('video');label.textContent=file;video.src='/proven/bioscan/camera/'+encodeURIComponent(file);video.controls=true;video.preload='metadata';video.style.width='100%';box.append(label,video);document.querySelector('#cameras').append(box)}});let yaw=0, pitch=0,drag=false,playing=false,last=0, projected=[], moved=0;
const edges=[['Head','Neck'],['Neck','Hip'],['Neck','RShoulder'],['Neck','LShoulder'],['RShoulder','RElbow'],['RElbow','RWrist'],['LShoulder','LElbow'],['LElbow','LWrist'],['Hip','RHip'],['Hip','LHip'],['RHip','RKnee'],['RKnee','RAnkle'],['LHip','LKnee'],['LKnee','LAnkle'],['RAnkle','RBigToe'],['LAnkle','LBigToe']];
s.max=d.frames.length-1;d.motion.columns.forEach((n,i)=>{if(i){let o=new Option(n,i);j.add(o)}});
function draw(){let f=d.frames[+s.value],pts=f.points.filter(Boolean);if(!pts.length)return;
let center=[0,1,2].map(k=>pts.reduce((a,b)=>a+b[k],0)/pts.length);
let scale=210/Math.max(1e-9,...d.frames.flatMap(frame=>{const ps=frame.points.filter(Boolean);if(!ps.length)return [];const mid=[0,1,2].map(k=>ps.reduce((a,b)=>a+b[k],0)/ps.length);return ps.map(q=>Math.hypot(...q.map((x,k)=>x-mid[k])))}));
let xy=f.points.map(q=>{if(!q)return null;let [x,y,z]=q.map((a,k)=>a-center[k]);let a=x*Math.cos(yaw)+z*Math.sin(yaw),b=-x*Math.sin(yaw)+z*Math.cos(yaw);return [320+a*scale,260-(y*Math.cos(pitch)-b*Math.sin(pitch))*scale]});
projected=xy;c.clearRect(0,0,640,520);c.strokeStyle='#55d6ed';c.lineWidth=8;c.lineCap='round';edges.forEach(([a,b])=>{let A=xy[d.names.indexOf(a)],B=xy[d.names.indexOf(b)];if(A&&B){c.beginPath();c.moveTo(...A);c.lineTo(...B);c.stroke()}});c.fillStyle='#ff913f';xy.forEach(q=>{if(q){c.beginPath();c.arc(...q,6,0,7);c.fill()}});
let rows=d.motion.samples,k=+j.value,idx=rows.reduce((best,r,i)=>Math.abs(r[0]-f.t)<Math.abs(rows[best][0]-f.t)?i:best,0),vals=rows.map(r=>r[k]),lo=Math.min(...vals),hi=Math.max(...vals),unit=d.units[d.motion.columns[k]]||'unverified';
document.querySelector('#stamp').textContent='Frame '+(+s.value+1)+' / '+d.frames.length+' · '+f.t.toFixed(3)+' s';
document.querySelector('#value').textContent=vals[idx].toFixed(2)+' '+unit;
document.querySelector('#stats').innerHTML=[['Minimum',lo],['Maximum',hi],['Excursion',hi-lo]].map(([label,n])=>'<div>'+label+'<br><strong>'+n.toFixed(2)+' '+unit+'</strong></div>').join('');g.clearRect(0,0,400,180);g.strokeStyle='#ff913f';g.beginPath();vals.forEach((x,i)=>{let X=10+380*i/(vals.length-1),Y=165-150*(x-lo)/(hi-lo||1);i?g.lineTo(X,Y):g.moveTo(X,Y)});g.stroke();g.strokeStyle='#55d6ed';g.beginPath();let X=10+380*idx/(vals.length-1);g.moveTo(X,0);g.lineTo(X,180);g.stroke();}
[['front',0],['side',Math.PI/2],['back',Math.PI],['reset',0]].forEach(([id,a])=>document.getElementById(id).onclick=()=>{yaw=a;pitch=0;draw()});s.oninput=j.onchange=draw;v.onpointerdown=e=>{moved=0;drag=true;v.setPointerCapture(e.pointerId)};v.onpointerup=e=>{drag=false;if(moved>5)return;const rect=v.getBoundingClientRect(),x=(e.clientX-rect.left)*640/rect.width,y=(e.clientY-rect.top)*520/rect.height;let best=-1,dist=18;projected.forEach((q,i)=>{if(q){let z=Math.hypot(q[0]-x,q[1]-y);if(z<dist){dist=z;best=i}}});if(best<0)return;let name=d.names[best];document.querySelector('#selection').textContent='Selected landmark: '+name;let side=name[0]==='R'?'r':'l',map={Shoulder:'arm_flex',Elbow:'elbow_flex',Wrist:'wrist_flex',Hip:'hip_flexion',Knee:'knee_angle',Ankle:'ankle_angle'};let coord=map[name.slice(1)];let idx=d.motion.columns.indexOf(coord+'_'+side);if(coord&&idx>0){j.value=idx;draw()}};v.onpointermove=e=>{if(drag){moved+=Math.abs(e.movementX)+Math.abs(e.movementY);yaw+=e.movementX*.01;pitch+=e.movementY*.01;draw()}};document.querySelector('#play').onclick=e=>{playing=!playing;e.target.textContent=playing?'Pause':'Play';last=performance.now()};function tick(t){if(playing&&t-last>=1000/60){s.value=(+s.value+1)%d.frames.length;last=t;draw()}requestAnimationFrame(tick)}draw();requestAnimationFrame(tick);
});
</script>"""

if __name__ == "__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("project",type=Path)
    parser.add_argument("--port",type=int,default=3105)
    args=parser.parse_args()
    data=json.dumps(load(args.project),allow_nan=False).encode()
    cameras = {p.name:p for p in (args.project / "pose").glob("*_pose.mp4") if p.is_file()}
    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            from urllib.parse import unquote
            if self.path == "/cameras":
                body=json.dumps(sorted(cameras)).encode()
                self.send_response(200);self.send_header("Content-Type","application/json");self.send_header("Content-Length",str(len(body)));self.end_headers();self.wfile.write(body);return
            if self.path.startswith("/camera/"):
                path=cameras.get(unquote(self.path[len("/camera/"):]))
                if path is None:
                    self.send_error(404);return
                size=path.stat().st_size
                start,end=0,size-1
                requested=self.headers.get("Range")
                if requested:
                    match=re.fullmatch(r"bytes=(\d+)-(\d*)",requested)
                    if not match:
                        self.send_error(416);return
                    start=int(match[1]);end=min(end,int(match[2])) if match[2] else end
                    if start>end:
                        self.send_error(416);return
                self.send_response(206 if requested else 200)
                self.send_header("Content-Type","video/mp4")
                self.send_header("Accept-Ranges","bytes")
                self.send_header("Content-Length",str(end-start+1))
                if requested:self.send_header("Content-Range",f"bytes {start}-{end}/{size}")
                self.end_headers()
                with path.open("rb") as stream:
                    stream.seek(start);remaining=end-start+1
                    while remaining:
                        chunk=stream.read(min(65536,remaining))
                        if not chunk:break
                        self.wfile.write(chunk);remaining-=len(chunk)
                return
            if self.path not in ("/","/data"):
                self.send_error(404);return
            body=data if self.path=="/data" else HTML.encode()
            self.send_response(200)
            self.send_header("Content-Type","application/json" if self.path=="/data" else "text/html; charset=utf-8")
            self.send_header("Content-Length",str(len(body)))
            self.end_headers();self.wfile.write(body)
    print(f"PROVEN preview: http://localhost:{args.port}",flush=True)
    HTTPServer(("127.0.0.1",args.port),Handler).serve_forever()
