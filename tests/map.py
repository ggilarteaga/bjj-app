'''Checks My map, filter, path view, technique card and the class date, at phone size.
Run: python3 tests/map.py   Pictures of each screen go to /tmp/m_*.png'''
import subprocess,time,pathlib,datetime
ROOT=str(pathlib.Path(__file__).resolve().parent.parent)
from playwright.sync_api import sync_playwright
srv=subprocess.Popen(['python3','-m','http.server','8124','-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
time.sleep(1)
def ok(c,m): print(('PASS ' if c else 'FAIL ')+m)
try:
  with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    g=b.new_context(viewport={'width':412,'height':760},has_touch=True,is_mobile=True,device_scale_factor=1.5,service_workers='block').new_page(); errs=[]
    g.on('pageerror',lambda e:errs.append(str(e))); g.on('console',lambda m:errs.append(m.text) if m.type=='error' else None)
    W=lambda:g.wait_for_timeout(150)
    def shot(x,h=0):
        if h: g.set_viewport_size({'width':412,'height':h}); W()
        g.screenshot(path=f'/tmp/m_{x}.png')
        ok(g.evaluate("document.documentElement.scrollWidth<=innerWidth&&[...document.querySelectorAll('.scroll')].every(s=>s.scrollWidth<=s.clientWidth)"),x+': nothing wider than the screen')
        if h: g.set_viewport_size({'width':412,'height':760}); W()
    def A(a,v=None,n=0): g.locator(f'[data-act="{a}"]'+(f'[data-v="{v}"]' if v else '')).nth(n).tap(); W()
    def tap(t,sel='button',n=0): g.locator(sel,has_text=t).nth(n).tap(); W()
    txt=lambda s='#app':g.inner_text(s)
    typing=lambda:g.evaluate("/INPUT|TEXTAREA/.test(document.activeElement.tagName)")
    db=lambda:g.evaluate("import('./js/store.js').then(m=>m.snapshot())")
    def log(name,text,untick=False):
        g.fill('#q',name); W(); g.locator('.one,.hit').first.tap(); W()
        if untick: g.uncheck('[data-tick=addTo]')
        g.fill('#note',text)
    g.goto('http://localhost:8124/'); g.wait_for_selector('h1')
    # the class date
    A('log'); g.screenshot(path='/tmp/m_log.png'); y=(datetime.date.today()-datetime.timedelta(days=1)).isoformat()
    g.fill('[data-date]',y); W(); log('scissor','Rodilla a la altura de la cadera'); A('add')
    g.reload(); g.wait_for_selector('h1'); ok('Saved in this class' in txt(),'a class dated yesterday stays open after a restart')
    log('flower','ganchos'); A('add'); log('armbar from closed','pie en la cadera'); g.locator('[data-act=variation]').nth(1).tap(); W(); A('add')
    log('kimura from','x'); A('add'); log('triangle choke from closed','x',True); A('finish')
    d=db(); ok(d['classes'][0]['date']==y,'class saved with the chosen date'); shot('done',1300)
    tap('Scissor sweep'); ok(g.inner_text('h1')=='Scissor sweep' and 'Class saved' in txt('.top'),'finish screen opens a card'); A('return'); ok(g.inner_text('h1')=='Class saved','and back')
    A('home'); shot('paths',2700); ok(not typing(),'no keyboard on My map')
    box=lambda n:g.locator('.pbox',has=g.locator(f'.name:text-is("{n}")'))
    ok('4 ways out' in box('Closed guard').inner_text() and 'No paths yet' in box('Closed guard').inner_text(),'closed guard: 4 ways out, unconnected one not counted')
    ok('2 ways in' in box('Mount').inner_text(),'mount: 2 ways in'); ok('not in your map' in box('Triangle choke from closed guard').inner_text(),'missing end shown')
    # path view, side switch, history
    g.evaluate("document.querySelector('.scroll').scrollTop=300"); box('Mount').locator('.halves button').first.tap(); W()
    ok('2 ways in' in txt() and 'No ways out yet' in txt(),'mount path'); shot('path_mount')
    tap('Closed guard (bottom)','.leaf button'); ok('4 ways out' in txt() and 'Mount (top)' in txt('.top'),'follow the path; back names where you came from'); shot('path_cg',1100)
    A('see-side','1'); ok('No ways out yet' in txt(),'other side is empty'); shot('path_empty'); A('see-side','2')
    tap('Armbar','.leaf button'); ok('1 way in' in txt() and g.locator('h1').inner_text()=='Armbar','armbar path')
    g.go_back(); W(); ok('Closed guard' in g.inner_text('h1') and '4 ways out' in txt(),'phone back keeps the side'); A('return'); A('return')
    ok(g.inner_text('h1')=='My map' and g.evaluate("document.querySelector('.scroll').scrollTop")==300,'My map where you left it')
    # cards
    box('Scissor sweep').locator('.name').tap(); W(); shot('card_sc',2000); t=txt()
    ok(all(s in t for s in ['Before','After','Rodilla','Details','Steps','Also from closed guard (bottom)']) and t.index('Details')<t.index('Video')<t.index('Steps'),'card sections in order')
    ok(g.get_attribute('.video','rel')=='noopener noreferrer','video link'); A('see-side','2'); ok('Video' not in txt() and 'Steps' not in txt(),'empty sections hidden'); shot('card_def')
    g.locator('.strip button').first.tap(); W(); ok(g.inner_text('h1')=='Closed guard' and '4 ways' in txt('.strip'),'Before opens closed guard on the bottom'); A('see-list','out'); shot('card_cg',1200)
    tap('Armbar from closed','.ways button'); A('see-variation',None,1); v=txt(); A('see-variation',None,0); ok(v!=txt() and 'pie en la cadera' in v,'variations have their own lists'); shot('card_arm',2200)
    g.go_back(); W(); ok(g.locator('.ways').count()==1,'back: list still open'); A('path'); ok('4 ways out' in txt(),'open path view'); A('map-search'); ok(g.inner_text('h1')=='My map' and not typing(),'search the map')
    # missing end
    box('Triangle choke from closed guard').locator('.name').tap(); W(); shot('card_missing',1100); A('add-missing'); ok(g.locator('.strip button').count()==2,'missing end added and connected'); A('return')
    # techniques, search, filter
    A('map-view','list'); shot('list',1500); g.reload(); g.wait_for_selector('h1'); ok(g.locator('button.tech').count()==10,'the view is remembered'); A('map-view','paths')
    g.fill('[data-in=mapQ]','tijera'); W(); ok(g.locator('.pbox').count()==1,'search by another name'); g.fill('[data-in=mapQ]','<b>zz'); W(); ok('Nothing called “<b>zz”' in txt(),'no result, text escaped'); g.fill('[data-in=mapQ]',''); W()
    A('filter'); A('filter-type','Transition'); ok('Sweep (2)' in txt(),'kinds counted'); A('filter-kind','Sweep'); shot('filter'); ok('Show 2 techniques' in txt(),'result counted'); tap('Show 2'); ok(g.locator('.pbox').count()==2 and 'Showing: transitions, sweep' in txt(),'filter applied'); shot('filtered')
    A('filter-clear'); A('filter'); A('filter-sort','za'); g.go_back(); W(); n=g.locator('.pbox .name').all_inner_texts(); ok(n==sorted(n,key=str.lower,reverse=True) and len(n)==10,'Z to A')
    # small phone, long name
    g.evaluate("""import('./js/store.js').then(async m=>{const b=m.batch(),c=m.liveCards?0:[...m.mem.cards.values()].find(c=>c.name==='Mount');b.put('cards',{...c,name:'Montadaaltísimaconlasrodillasenlasaxilas técnica'});await b.commit()})"""); W()
    A('filter'); A('filter-clear'); g.go_back(); W(); g.set_viewport_size({'width':360,'height':700}); W()
    wide="[...document.querySelectorAll('.scroll')].every(s=>s.scrollWidth<=s.clientWidth)"
    ok(g.evaluate(wide),'long name, map'); tap('Scissor sweep','.name'); g.screenshot(path='/tmp/m_long.png'); ok(g.evaluate(wide),'long name, card'); g.locator('.strip button').last.tap(); W(); A('path'); g.screenshot(path='/tmp/m_long2.png'); ok(g.evaluate(wide),'long name, path')
    g.goto('http://localhost:8124/#/card/U-nothing'); W(); ok(g.inner_text('h1')=='My map','unknown card goes to My map')
    print('errors',[e for e in errs if 'waiting' not in e]) # this test runs without the offline copy; b.close()
finally: srv.kill()
