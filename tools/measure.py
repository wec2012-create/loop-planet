"""Speed and sound levels: python tools/measure.py speed|sound"""
import sys, base64, io, wave; what = sys.argv[1]; sys.argv = ['m', '.']
from shot import *; import numpy as np
with sync_playwright() as pw:
    b = pw.chromium.launch(channel='chrome', args=['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'])
    p = b.new_page(viewport={'width': 1440, 'height': 860}); watch(p, what); p.goto(URL); p.wait_for_timeout(600)
    if what == 'speed':
        print(p.evaluate("""async()=>{const g=loopPlanet.scene.gl,x=g.getExtension('WEBGL_debug_renderer_info');const m=await import('./js/scene.js');
          let t=performance.now();m.makeLand(5);const land=performance.now()-t;let n=0,s=performance.now();await new Promise(r=>{(function f(){++n;performance.now()-s<4000?requestAnimationFrame(f):r()})()});
          t=performance.now();for(let i=0;i<30;i++)loopPlanet.scene.draw(performance.now()/1000,.016);const px=new Uint8Array(4);g.readPixels(0,0,1,1,g.RGBA,g.UNSIGNED_BYTE,px);
          return {gpu:g.getParameter(x.UNMASKED_RENDERER_WEBGL),landMs:land,fps:n/4,drawMs:(performance.now()-t)/30,quality:loopPlanet.quality}}"""))
    else:
        w = p.evaluate("""async()=>{const L=loopPlanet,ps=[...L.STARTERS.map(s=>s.make()),...Array.from({length:4},L.surprise)];
          const o=await Promise.all(ps.map(async q=>{const u=new Uint8Array(await(await L.renderWav(q)).arrayBuffer());let s='';for(let i=0;i<u.length;i+=8192)s+=String.fromCharCode(...u.subarray(i,i+8192));return[q.name,q.bpm,q.cells.size,btoa(s),L.encode(L.decode(L.encode(q)))===L.encode(q)]}));return o}""")
        for name, bpm, n, d, same in w:
            f = wave.open(io.BytesIO(base64.b64decode(d))); a = np.frombuffer(f.readframes(f.getnframes()), '<i2').reshape(-1, 2) / 32768
            m = a.mean(1); S = np.abs(np.fft.rfft(m)) ** 2; fr = np.fft.rfftfreq(len(m), 1 / 44100); band = lambda lo, hi: 100 * S[(fr >= lo) & (fr < hi)].sum() / S.sum()
            seam = np.abs(a[0] - a[-1]).max(); step = np.abs(np.diff(a, axis=0)).max()
            print(f'{name:14} {bpm}bpm n={n:3} len={len(a)/44100:.3f}s want={480/bpm:.3f} peak={np.abs(a).max():.2f} rms={20*np.log10(np.sqrt((a**2).mean())):.1f}dB clip={(np.abs(a)>.985).mean()*100:.2f}% | <120 {band(0,120):.0f}% 120-500 {band(120,500):.0f}% .5-3k {band(500,3000):.0f}% >3k {band(3000,22050):.0f}% | seam {seam:.3f} maxstep {step:.3f} code-ok={same}')
    b.close()
