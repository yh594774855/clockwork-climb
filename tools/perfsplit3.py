import sys
exec(open('tools/playtest.py').read().split('def main():')[0])
from playwright.sync_api import sync_playwright
srv=serve(); port=srv.server_address[1]
FPS='new Promise(r=>{let n=0;const t0=performance.now();function f(){n++; if(performance.now()-t0<2500) requestAnimationFrame(f); else r(n/((performance.now()-t0)/1000));} requestAnimationFrame(f);})'
MU="__cc.scene.traverse(o=>{ if(o.material){ (Array.isArray(o.material)?o.material:[o.material]).forEach(m=>{%s; m.needsUpdate=true})}});"
variants={'base':'', 'nofog':'__cc.scene.fog=null;'+MU%'0', 'nobump':MU%'m.bumpMap=null', 'noenv':'__cc.scene.environment=null;'+MU%'0', 'nobump_noenv':'__cc.scene.environment=null;'+MU%'m.bumpMap=null', 'nobump_nosky':MU%'m.bumpMap=null'+';__cc.scene.children.forEach(c=>{ if(c.type==="Mesh") c.visible=false })', 'nobump_nofog':'__cc.scene.fog=null;'+MU%'m.bumpMap=null', 'nosky':'__cc.scene.children.forEach(c=>{ if(c.type==="Mesh") c.visible=false })'}
with sync_playwright() as p:
    b=p.chromium.launch(args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
    for name in sys.argv[1:]:
        page=b.new_page(viewport={'width':480,'height':270})
        page.goto(f'http://127.0.0.1:{port}/index.html?debug=1&q=low')
        page.wait_for_function('window.__cc && window.__cc.G && window.__cc.G.view', timeout=60000)
        page.evaluate('window.__cc.startLevel(0)')
        page.evaluate(variants[name])
        page.wait_for_timeout(6000)
        print(name, round(page.evaluate(FPS),2), flush=True)
        page.close()
    b.close()
srv.shutdown()
