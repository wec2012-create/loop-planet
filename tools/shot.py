"""Local checks: python tools/shot.py <out-dir> [pc|phone]. Serves the folder and drives it in Chrome and WebKit."""
import sys, threading, http.server, functools, pathlib
from playwright.sync_api import sync_playwright
root = pathlib.Path(__file__).resolve().parent.parent; out = pathlib.Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True)
class H(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.js': 'text/javascript'}
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(H, directory=str(root)))
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = f'http://127.0.0.1:{srv.server_port}/?test'
def watch(p, tag):
    p.on('console', lambda m: m.type in ('error', 'warning') and print(tag, m.type, m.text[:600])); p.on('pageerror', lambda e: print(tag, 'PAGEERROR', e))
if __name__ == '__main__':
    with sync_playwright() as pw:
        b = pw.chromium.launch(channel='chrome', args=['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'])
        for tag, kw in {'pc': dict(viewport={'width': 1440, 'height': 860}), 'phone': dict(viewport={'width': 393, 'height': 780}, device_scale_factor=2, has_touch=True, is_mobile=True)}.items():
            if len(sys.argv) > 2 and sys.argv[2] != tag: continue
            c = b.new_context(**kw); c.set_default_timeout(6000); p = c.new_page(); watch(p, tag)
            p.goto(URL); p.wait_for_timeout(2600); p.screenshot(path=out / f'{tag}-1-intro.png')
            p.click('#start'); p.wait_for_timeout(3000); p.screenshot(path=out / f'{tag}-2-play.png')
            p.click('#flat'); p.wait_for_timeout(450); p.screenshot(path=out / f'{tag}-3-unroll.png')
            p.wait_for_timeout(1500); p.screenshot(path=out / f'{tag}-4-map.png')
            p.click('#flat'); p.click('#settings'); p.wait_for_timeout(1500); p.screenshot(path=out / f'{tag}-5-panel.png')
            c.close()
        b.close()
