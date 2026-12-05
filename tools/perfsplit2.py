import sys
exec(open('tools/playtest.py').read().split('def main():')[0])
from playwright.sync_api import sync_playwright
srv=serve(); port=srv.server_address[1]
FPS='new Promise(r=>{let n=0;const t0=performance.now();function f(){n++; if(performance.now()-t0<2500) requestAnimationFrame(f); else r(n/((performance.now()-t0)/1000));} requestAnimationFrame(f);})'
with sync_playwright() as p:
    b=p.chromium.launch(args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
    page=b.new_page(viewport={'width':480,'height':270})
    page.goto(f'http://127.0.0.1:{port}/index.html?debug=1&q=low')
    page.wait_for_function('window.__cc && window.__cc.G && window.__cc.G.view', timeout=60000)
    page.evaluate('window.__cc.startLevel(0)')
    page.wait_for_timeout(1500)
    print('progs', page.evaluate('__cc.renderer.info.programs.length'))
    print('all', page.evaluate(FPS))
    print('progs', page.evaluate('__cc.renderer.info.programs.length'), 'textures', page.evaluate('__cc.renderer.info.memory.textures'))
    page.evaluate('__cc.scene.environment=null; __cc.scene.traverse(o=>{ if(o.material){ (Array.isArray(o.material)?o.material:[o.material]).forEach(m=>m.needsUpdate=true)}})')
    print('no env', page.evaluate(FPS))
    page.evaluate('__cc.scene.traverse(o=>{ if(o.material){ (Array.isArray(o.material)?o.material:[o.material]).forEach(m=>{m.bumpMap=null; m.needsUpdate=true})}})')
    print('no bump', page.evaluate(FPS))
    page.evaluate('__cc.scene.traverse(o=>{ if(o.material){ (Array.isArray(o.material)?o.material:[o.material]).forEach(m=>{m.map=null; m.needsUpdate=true})}})')
    print('no maps', page.evaluate(FPS))
    page.evaluate('__cc.scene.fog=null; __cc.scene.traverse(o=>{ if(o.material){ (Array.isArray(o.material)?o.material:[o.material]).forEach(m=>{m.needsUpdate=true})}})')
    print('no fog', page.evaluate(FPS))
    page.evaluate('__cc.scene.traverse(o=>{ if(o.isLight) o.visible=false }); __cc.scene.traverse(o=>{ if(o.material){ (Array.isArray(o.material)?o.material:[o.material]).forEach(m=>{m.needsUpdate=true})}})')
    print('no lights', page.evaluate(FPS))
    b.close()
srv.shutdown()
