"""Pictures of the other worlds and screen shapes: python tools/looks.py <out-dir>"""
from shot import *
with sync_playwright() as pw:
    b = pw.chromium.launch(channel='chrome', args=['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'])
    for tag, (w, h), star, flat in (('dunes', (1440, 860), 1, 1), ('frost', (1000, 720), 2, 0), ('blossom', (844, 390), 3, 0), ('blossom-phone', (393, 780), 3, 0), ('small', (360, 600), 1, 0)):
        p = b.new_page(viewport={'width': w, 'height': h}); watch(p, tag); p.goto(URL); p.wait_for_timeout(500)
        if tag == 'blossom': p.wait_for_timeout(600); p.screenshot(path=out / 'side-intro.png')
        p.click('#start'); p.evaluate('i=>loopPlanet.open(loopPlanet.STARTERS[i].make())', star)
        if flat: p.click('#flat')
        p.wait_for_timeout(2300); p.screenshot(path=out / f'{tag}.png'); p.close()
    b.close()
