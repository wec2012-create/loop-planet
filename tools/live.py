"""Checks the published site, then again with the network off: python tools/live.py"""
from playwright.sync_api import sync_playwright
U = 'https://wec2012-create.github.io/loop-planet/?test'
with sync_playwright() as pw:
    b = pw.chromium.launch(channel='chrome'); c = b.new_context(viewport={'width': 393, 'height': 780}, has_touch=True, is_mobile=True); c.set_default_timeout(8000)
    p = c.new_page(); errs = []; p.on('pageerror', lambda e: errs.append(str(e))); p.on('console', lambda m: m.type == 'error' and errs.append(m.text))
    p.goto(U); p.click('#start'); p.wait_for_timeout(1500); print('online: music running', p.evaluate('loopPlanet.T.audio && !!loopPlanet.T.cur'), 'errors', errs)
    p.evaluate('navigator.serviceWorker.ready.then(()=>1)'); p.wait_for_timeout(1500)
    c.set_offline(True); p.reload(); p.click('#start'); p.wait_for_timeout(1000); print('offline: music running', p.evaluate('loopPlanet.T.audio && !!loopPlanet.T.cur'))
    b.close()
