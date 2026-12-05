import sys
exec(open('tools/playtest.py').read().split('def main():')[0])
from playwright.sync_api import sync_playwright
srv=serve(); port=srv.server_address[1]
q=sys.argv[1]
with sync_playwright() as p:
    b=p.chromium.launch(args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
    page=b.new_page(viewport={'width':1280,'height':720})
    page.goto(f'http://127.0.0.1:{port}/index.html?debug=1&q={q}')
    page.wait_for_function('window.__cc && window.__cc.G && window.__cc.G.view', timeout=60000)
    page.evaluate('window.__cc.startLevel(0)')
    page.wait_for_timeout(3000)
    print(page.evaluate('''(()=>{const c=__cc; const r=c.renderer; const t0=performance.now(); for(let i=0;i<3;i++) r.render(c.scene,c.camera); r.getContext().finish(); const t1=performance.now();
      const info=r.info.render; return {msPerRender:(t1-t0)/3, calls:info.calls, tris:info.triangles, pr:r.getPixelRatio(), progs:r.info.programs.length}})()'''))
    b.close()
srv.shutdown()
