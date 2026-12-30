"""Draws the app icons and the link preview picture from the real planet: python tools/art.py"""
import sys, io; sys.argv = ['art', '.']
from shot import *; from PIL import Image
POSE = """([dawn,center,lat,zoom,hide])=>{const {scene,T,V}=loopPlanet;T.on=false;T.queue.length=0;V.follow=false;V.center=center;V.lat=lat;V.zoom=scene.zoom=zoom;scene.dawn=dawn;
 if(hide){document.querySelector('#hello').style.display='none';Object.defineProperty(HTMLElement.prototype,'offsetWidth',{get(){return 0}})}}"""
with sync_playwright() as pw:
    b = pw.chromium.launch(channel='chrome', args=['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'])
    p = b.new_page(viewport={'width': 1200, 'height': 630}, device_scale_factor=2); p.goto(URL); p.wait_for_timeout(700)
    p.evaluate(POSE, [1.5, 1.05, .16, 1.02, 0]); p.add_style_tag(content='.go{display:none!important}')
    p.wait_for_timeout(1200); Image.open(io.BytesIO(p.screenshot())).convert('RGB').resize((1200, 630), 1).save(root / 'og.jpg', quality=88)
    p = b.new_page(viewport={'width': 1000, 'height': 1000}, device_scale_factor=1); p.goto(URL); p.wait_for_timeout(700)
    p.evaluate(POSE, [1.5, 1.05, .16, 1.0, 1]); p.wait_for_timeout(1500)
    im = Image.open(io.BytesIO(p.screenshot())).convert('RGB')
    for n, s in (('icon-512', 512), ('icon-192', 192), ('apple-touch-icon', 180)): im.resize((s, s), 1).save(root / f'{n}.png')
    b.close()
