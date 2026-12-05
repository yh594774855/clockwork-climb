import os
exec(open(os.path.join(os.path.dirname(__file__),'playtest.py')).read().split('def main():')[0])
from playwright.sync_api import sync_playwright
srv=serve(); port=srv.server_address[1]
with sync_playwright() as p:
    b=p.chromium.launch(args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required'])
    page=b.new_page(viewport={'width':480,'height':270})
    errs=[]
    page.on('pageerror', lambda e: errs.append(str(e)))
    page.on('console', lambda m: errs.append(m.text) if m.type=='error' else None)
    page.goto(f'http://127.0.0.1:{port}/index.html?debug=1&q=low')
    page.wait_for_function('window.__cc && window.__cc.G && window.__cc.G.view', timeout=90000)
    page.evaluate("""(()=>{ const a=__cc.audio; a.init(); ['jump','djump','land','step','gear','cog','checkpoint','power','spring','hit','bonk','crumble','death','respawn','empty','ui','complete','slam','rewindStart','rewindEnd'].forEach((n,i)=>setTimeout(()=>a.play(n,{speed:15}),i*100)); a.startMusic(2); setTimeout(()=>a.setRewind(true),400); setTimeout(()=>a.setRewind(false),1400); })()""")
    page.wait_for_timeout(5000)
    print(page.evaluate('({state:__cc.audio.ctx.state, step:__cc.audio.step, t:__cc.audio.ctx.currentTime})'))
    print('errors', errs)
    b.close()
srv.shutdown()
