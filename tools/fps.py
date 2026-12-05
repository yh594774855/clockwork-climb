import sys, time
sys.argv=[sys.argv[0]]+sys.argv[1:]
exec(open('tools/playtest.py').read().split('def main():')[0])
from playwright.sync_api import sync_playwright
srv=serve(); port=srv.server_address[1]
q=sys.argv[1]
with sync_playwright() as p:
    b=p.chromium.launch(args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
    page=b.new_page(viewport={'width':int(sys.argv[2]),'height':int(sys.argv[3])})
    page.goto(f'http://127.0.0.1:{port}/index.html?debug=1&q={q}'+(sys.argv[4] if len(sys.argv)>4 else '')+'')
    page.wait_for_function('window.__cc && window.__cc.G && window.__cc.G.view', timeout=60000)
    page.evaluate('window.__cc.startLevel(0)')
    page.wait_for_timeout(12000)
    n=page.evaluate('new Promise(r=>{let n=0;const t0=performance.now();function f(){n++; if(performance.now()-t0<3000) requestAnimationFrame(f); else r(n/((performance.now()-t0)/1000));} requestAnimationFrame(f);})')
    print(q,'fps',n)
    b.close()
srv.shutdown()
