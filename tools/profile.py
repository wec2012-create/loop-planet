"""Where a frame's time goes: python tools/profile.py"""
import sys; sys.argv = ['m', '.']
from shot import *
with sync_playwright() as pw:
    b = pw.chromium.launch(channel='chrome', args=['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'])
    p = b.new_page(viewport={'width': 1440, 'height': 860}); watch(p, 'profile'); p.goto(URL); p.wait_for_timeout(1200)
    print(p.evaluate("""()=>{const s=loopPlanet.scene,g=s.gl,px=new Uint8Array(4),out={};loopPlanet.T.on=false;
      const run=(name,skip)=>{const da=g.drawArrays,di=g.drawArraysInstanced;let i=0;
        g.drawArrays=(...a)=>{const id='a'+(i++);if(!skip.includes(id))da.apply(g,a)};g.drawArraysInstanced=(...a)=>{if(!skip.includes('inst'))di.apply(g,a)};
        const go=n=>{for(let k=0;k<n;k++){i=0;s.draw(performance.now()/1000,.016)}g.readPixels(0,0,1,1,g.RGBA,g.UNSIGNED_BYTE,px)};
        go(3);let t=performance.now();go(20);out[name]=+((performance.now()-t)/20).toFixed(2);delete g.drawArrays;delete g.drawArraysInstanced};
      run('all',[]);run('no sky',['a0']);run('no planet',['a1']);run('no things',['inst']);run('nothing',['a0','a1','a2','inst']);
      out.verts=s.models.map(m=>m.count);return out}"""))
    b.close()
