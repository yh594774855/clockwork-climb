"""Headless play-test: serves dist/, loads the game in Chromium (software GL), collects console
errors, takes screenshots, drives the controls and checks resize behaviour."""
import functools, http.server, json, sys, threading, time, os
from playwright.sync_api import sync_playwright

ROOT = os.path.join(os.path.dirname(__file__), '..', 'dist-test')
OUT = os.path.join(os.path.dirname(__file__), '..', 'shots')
os.makedirs(OUT, exist_ok=True)

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass

def serve():
    h = functools.partial(Quiet, directory=ROOT)
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), h)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv

def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else 'basic'
    q = sys.argv[2] if len(sys.argv) > 2 else 'high'
    srv = serve()
    port = srv.server_address[1]
    url = f'http://127.0.0.1:{port}/index.html?debug=1&q={q}'
    errors, logs = [], []
    with sync_playwright() as p:
        b = p.chromium.launch(args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'])
        page = b.new_page(viewport={'width': int(os.environ.get('VW', 1280)), 'height': int(os.environ.get('VH', 720))})
        page.set_default_timeout(90000)
        page.on('console', lambda m: (errors if m.type == 'error' else logs).append(f'[{m.type}] {m.text}'))
        page.on('pageerror', lambda e: errors.append(f'[pageerror] {e}'))
        frame_info = '''(()=>{
          const G=__cc.G,c=__cc.camera,p=G.player;
          c.updateMatrixWorld();
          const project=(y)=>{
            const a=c.matrixWorldInverse.elements,b=c.projectionMatrix.elements;
            const x=p.x,z=p.z;
            const vx=a[0]*x+a[4]*y+a[8]*z+a[12],vy=a[1]*x+a[5]*y+a[9]*z+a[13],vz=a[2]*x+a[6]*y+a[10]*z+a[14];
            const cx=b[0]*vx+b[4]*vy+b[8]*vz+b[12],cy=b[1]*vx+b[5]*vy+b[9]*vz+b[13],cw=b[3]*vx+b[7]*vy+b[11]*vz+b[15];
            return [cx/cw,cy/cw];
          };
          const foot=project(p.y),hat=project(p.y+2.2);
          return {alive:G.dead<=0,visible:__cc.hero.root.visible,dead:G.dead,dist:G.camDist,foot,hat,center:(foot[1]+hat[1])/2};
        })()'''
        def assert_framing(label):
            info = page.evaluate(frame_info)
            print(f'{label} framing', info)
            if (not info['alive'] or not info['visible'] or abs(info['foot'][0]) > 0.55
                    or abs(info['hat'][0]) > 0.55 or info['foot'][1] < -0.85
                    or info['hat'][1] > 0.55 or not -0.45 <= info['center'] <= 0.1):
                raise AssertionError(f'{label} hero is outside the lower-middle frame: {info}')
        def assert_rendered_hero(label):
            pixels = page.evaluate('''(()=>{
              const {G,camera,renderer,scene,hero}=__cc;
              const gl=renderer.getContext(),root=hero.root,wasVisible=root.visible;
              camera.updateMatrixWorld(true);
              root.updateMatrixWorld(true);
              const view=camera.matrixWorldInverse.elements,projection=camera.projectionMatrix.elements;
              const project=(x,y,z)=>{
                const vx=view[0]*x+view[4]*y+view[8]*z+view[12];
                const vy=view[1]*x+view[5]*y+view[9]*z+view[13];
                const vz=view[2]*x+view[6]*y+view[10]*z+view[14];
                const nx=projection[0]*vx+projection[4]*vy+projection[8]*vz+projection[12];
                const ny=projection[1]*vx+projection[5]*vy+projection[9]*vz+projection[13];
                const nw=projection[3]*vx+projection[7]*vy+projection[11]*vz+projection[15];
                return [nx/nw,ny/nw];
              };
              const points=[];
              for(const x of [root.position.x-0.52,root.position.x+0.52])
                for(const z of [root.position.z-0.52,root.position.z+0.52])
                  for(const y of [root.position.y+0.02,root.position.y+1.85]) points.push(project(x,y,z));
              const sx=gl.drawingBufferWidth/innerWidth,sy=gl.drawingBufferHeight/innerHeight;
              const xs=points.map(p=>(p[0]+1)*innerWidth/2);
              const ys=points.map(p=>(1-p[1])*innerHeight/2);
              const left=Math.max(0,Math.floor((Math.min(...xs)-8)*sx));
              const right=Math.min(gl.drawingBufferWidth,Math.ceil((Math.max(...xs)+8)*sx));
              const top=Math.max(0,Math.floor((Math.min(...ys)-8)*sy));
              const bottom=Math.min(gl.drawingBufferHeight,Math.ceil((Math.max(...ys)+8)*sy));
              const width=right-left,height=bottom-top,originY=gl.drawingBufferHeight-bottom;
              const read=(visible)=>{
                root.visible=visible;
                renderer.render(scene,camera);
                gl.finish();
                const data=new Uint8Array(width*height*4);
                gl.readPixels(left,originY,width,height,gl.RGBA,gl.UNSIGNED_BYTE,data);
                return data;
              };
              const shown=read(true),hidden=read(false);
              let changed=0;
              for(let i=0;i<shown.length;i+=4){
                if(Math.abs(shown[i]-hidden[i])+Math.abs(shown[i+1]-hidden[i+1])+Math.abs(shown[i+2]-hidden[i+2])>24) changed++;
              }
              root.visible=wasVisible;
              renderer.render(scene,camera);
              return {changed,width,height,visible:wasVisible,box:[left,originY,width,height],rewinding:G.rewinding,dead:G.dead,player:[G.player.x,G.player.y,G.player.z],root:root.position.toArray(),camera:camera.position.toArray(),target:G.camTarget.toArray(),distance:G.camDist,pivotScale:__cc.hero.pivot.scale.toArray()};
            })()''')
            print(f'{label} rendered hero pixels', pixels)
            if max(abs(v) for v in pixels['pivotScale']) > 1.5:
                raise AssertionError(f'{label} hero squash spring blew up: {pixels}')
            if not pixels['visible'] or pixels['changed'] < 250:
                raise AssertionError(f'{label} screenshot contains no rendered hero body: {pixels}')
        t0 = time.time()
        print('opening test page', flush=True)
        page.goto(url, wait_until='domcontentloaded')
        print('page document loaded', flush=True)
        page.wait_for_function('window.__cc && window.__cc.G && window.__cc.G.view', timeout=30000)
        print('boot to world built: %.2fs' % (time.time() - t0))
        page.wait_for_timeout(2500)
        page.screenshot(path=f'{OUT}/title.png')
        if mode == 'title':
            pass
        elif mode == 'fall':
            page.evaluate('window.__cc.startLevel(0)')
            page.wait_for_timeout(1500)
            page.evaluate('''(()=>{
              const G=__cc.G;
              G.player.y=G.W.killY+1;
              G.player.vy=-8;
              G.player.grounded=false;
              G.player.groundId=-1;
              G.fallT=0;
            })()''')
            page.wait_for_timeout(500)
            view = page.evaluate('''(()=>{
              const {G,renderer,scene,camera}=__cc,gl=renderer.getContext();
              renderer.render(scene,camera);
              gl.finish();
              const w=gl.drawingBufferWidth,h=gl.drawingBufferHeight,data=new Uint8Array(w*h*4);
              gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,data);
              let black=0;
              for(let i=0;i<data.length;i+=4) if(data[i]<5&&data[i+1]<5&&data[i+2]<5) black++;
              return {cameraY:camera.position.y,targetY:G.camTarget.y,minY:G.W.minY,blackFraction:black/(w*h),fallT:G.fallT,state:G.state,dead:G.dead,py:G.player.y};
            })()''')
            print('fall camera', view)
            if view['state'] != 'playing' or (view['fallT'] <= 0 and view['dead'] <= 0):
                raise AssertionError(f'fall mode did not reach an in-level fall: {view}')
            if view['cameraY'] < view['minY'] + 2 or view['blackFraction'] > 0.12:
                raise AssertionError(f'fall camera clips through level geometry: {view}')
            page.screenshot(path=f'{OUT}/play_fall.png')
        elif mode == 'levels':
            for i in range(8):
                page.evaluate(f'window.__cc.startLevel({i})')
                page.wait_for_timeout(2500)
                page.screenshot(path=f'{OUT}/level{i+1}.png')
                st = page.evaluate('({x:__cc.G.player.x,y:__cc.G.player.y,z:__cc.G.player.z,g:__cc.G.player.grounded,state:__cc.G.state})')
                print('level', i + 1, st)
        elif mode == 'shot':
            # args: level index, x,y,z, yaw, pitch
            li = int(sys.argv[3]); x, y, z, yaw, pitch = map(float, sys.argv[4:9])
            page.evaluate(f'window.__cc.startLevel({li})')
            page.wait_for_timeout(800)
            page.evaluate(f'(()=>{{const G=__cc.G; G.player.x={x};G.player.y={y};G.player.z={z};G.camYaw={yaw};G.camPitch={pitch};G.camTarget.set({x},{y}+1.35,{z});}})()')
            page.wait_for_timeout(2500)
            name = sys.argv[9] if len(sys.argv) > 9 else f'shot_{li}'
            page.screenshot(path=f'{OUT}/{name}.png')
        elif mode == 'play':
            page.evaluate('window.__cc.startLevel(0)')
            page.wait_for_timeout(1500)
            # walk forward and jump using real keyboard input
            page.keyboard.down('KeyW')
            page.wait_for_timeout(200)
            page.keyboard.down('Space')
            page.wait_for_timeout(250)
            page.keyboard.up('Space')
            page.keyboard.up('KeyW')
            page.wait_for_timeout(250)
            st = page.evaluate('({x:__cc.G.player.x,y:__cc.G.player.y,z:__cc.G.player.z,timer:__cc.G.timer,hist:__cc.G.history.count})')
            print('after walking', st)
            if st['z'] < -4.2 or st['y'] < -0.1:
                raise AssertionError(f'framing shot left the safe starting platforms: {st}')
            assert_framing('walk')
            assert_rendered_hero('walk')
            page.screenshot(path=f'{OUT}/play_walk.png')
            # rewind with R
            page.keyboard.down('KeyR')
            page.wait_for_timeout(700)
            assert_framing('rewind')
            page.screenshot(path=f'{OUT}/play_rewind.png')
            assert_rendered_hero('rewind')
            page.keyboard.up('KeyR')
            st2 = page.evaluate('({x:__cc.G.player.x,y:__cc.G.player.y,z:__cc.G.player.z,meter:__cc.G.meter,rew:__cc.G.rewinds})')
            print('after rewind', st2)
            page.wait_for_timeout(300)
            echo_state = page.evaluate('({active:__cc.G.echo.active,samples:__cc.G.echo.count,alpha:__cc.G.echo.alpha,x:__cc.G.echo.x,y:__cc.G.echo.y,z:__cc.G.echo.z})')
            print('echo after rewind', echo_state)
            assert_framing('echo')
            assert_rendered_hero('echo')
            if st2['rew'] != 1 or not echo_state['active'] or echo_state['samples'] < 2:
                raise AssertionError(f'one held rewind should create one echo path, got rewinds={st2["rew"]}, echo={echo_state}')
            page.screenshot(path=f'{OUT}/play_echo.png')
            # pause via Escape
            page.keyboard.press('Escape')
            page.wait_for_timeout(400)
            print('state after esc', page.evaluate('__cc.G.state'))
            page.screenshot(path=f'{OUT}/play_pause.png')
            page.keyboard.press('Escape')
            page.wait_for_timeout(300)
            print('state after esc2', page.evaluate('__cc.G.state'))
            # resize
            for (w, h) in [(1920, 1080), (1024, 640), (3440, 1440), (1366, 768)]:
                page.set_viewport_size({'width': w, 'height': h})
                page.wait_for_timeout(600)
                cw = page.evaluate('[document.getElementById("c").width, document.getElementById("c").height, innerWidth, innerHeight, devicePixelRatio]')
                print('resize', w, h, '-> canvas', cw)
            page.screenshot(path=f'{OUT}/resize_1366.png')
            # complete level via debug key
            page.keyboard.press('KeyK')
            page.wait_for_timeout(2500)
            print('state after complete', page.evaluate('__cc.G.state'))
            page.screenshot(path=f'{OUT}/complete.png')
        print('\nconsole errors:', len(errors))
        for e in errors[:30]:
            print(' ', e)
        warn = [l for l in logs if l.startswith('[warning]')]
        print('warnings:', len(warn))
        for w in warn[:15]:
            print(' ', w)
        b.close()
    srv.shutdown()

main()
