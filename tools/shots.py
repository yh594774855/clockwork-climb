"""Take named screenshots of specific states. Usage: shots.py quality name:levelIdx:x:y:z:yaw:pitch[:t] ..."""
import sys, os
exec(open(os.path.join(os.path.dirname(__file__),'playtest.py')).read().split('def main():')[0])
from playwright.sync_api import sync_playwright
srv=serve(); port=srv.server_address[1]
q=sys.argv[1]
with sync_playwright() as p:
    b=p.chromium.launch(args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
    page=b.new_page(viewport={'width':int(os.environ.get('VW',1280)),'height':int(os.environ.get('VH',720))})
    page.set_default_timeout(100000)
    errs=[]
    page.on('pageerror', lambda e: errs.append(str(e)))
    page.on('console', lambda m: errs.append(m.text) if m.type=='error' else None)
    page.goto(f'http://127.0.0.1:{port}/index.html?debug=1&q={q}')
    page.wait_for_function('window.__cc && window.__cc.G && window.__cc.G.view', timeout=90000)
    for spec in sys.argv[2:]:
        parts=spec.split(':')
        name=parts[0]
        if name=='title':
            page.wait_for_timeout(3000); page.screenshot(path=f'{OUT}/{name}.png'); continue
        if name.startswith('ui_'):
            page.evaluate(parts[1]); page.wait_for_timeout(int(parts[2]) if len(parts)>2 else 1500); page.screenshot(path=f'{OUT}/{name}.png'); continue
        li=int(parts[1]); x,y,z,yaw,pitch=map(float,parts[2:7]); wait=int(parts[7]) if len(parts)>7 else 3000
        page.evaluate(f'(()=>{{ if(__cc.G.levelIndex!=={li} || __cc.G.state!=="playing") __cc.startLevel({li}); }})()')
        page.wait_for_timeout(300)
        page.evaluate(f'(()=>{{const G=__cc.G; G.player.x={x};G.player.y={y};G.player.z={z};G.player.vx=0;G.player.vz=0;G.player.vy=0;G.camYaw={yaw};G.camPitch={pitch};G.camTarget.set({x},{y}+1.35,{z}); G.player.facing={yaw}+Math.PI; G.history.clear();}})()')
        page.wait_for_timeout(wait)
        page.screenshot(path=f'{OUT}/{name}.png')
        print('shot', name, flush=True)
    print('errors', errs)
    b.close()
srv.shutdown()
