'''Walks through the app at phone size, like a user. Needs: pip install playwright, and Google Chrome.
Run: python3 tests/flow.py   Pictures of each screen go to /tmp/s_*.png'''
import subprocess,time,pathlib
ROOT=str(pathlib.Path(__file__).resolve().parent.parent)
from playwright.sync_api import sync_playwright
srv=subprocess.Popen(['python3','-m','http.server','8123','-d',ROOT],stderr=subprocess.DEVNULL)
time.sleep(1)
U='http://localhost:8123/'
def ok(c,m): print(('PASS ' if c else 'FAIL ')+m)
try:
  with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    cx=b.new_context(viewport={'width':412,'height':560},has_touch=True,is_mobile=True,device_scale_factor=1.5,service_workers='allow',accept_downloads=True)
    g=cx.new_page(); errs=[]
    g.on('pageerror',lambda e:errs.append(str(e))); g.on('console',lambda m:errs.append(m.text) if m.type=='error' else None)
    def shot(x,h=560):
        g.set_viewport_size({'width':412,'height':h}); g.wait_for_timeout(150); g.screenshot(path=f'/tmp/s_{x}.png'); g.set_viewport_size({'width':412,'height':560})
    T=lambda s:(g.tap(s),g.wait_for_timeout(120)); A=lambda a,v=None:(g.tap(f'[data-act="{a}"]'+(f'[data-v="{v}"]' if v else '')),g.wait_for_timeout(120))
    typing=lambda: g.evaluate("/INPUT|TEXTAREA/.test(document.activeElement.tagName)")
    g.goto(U); g.wait_for_selector('h1'); shot('home0',860)
    A('log'); ok(not typing(),'log opens without keyboard'); g.fill('#q','tijera'); ok(g.locator('.one').count()==1 and 'Scissor' in g.inner_text('.one'),'tijera finds scissor'); shot('find')
    T('.one'); ok(not typing(),'detail opens without keyboard'); ok(g.locator('[data-tick]').count()==2,'two missing ends'); shot('detail')
    A('finish'); ok(g.is_visible('#miss'),'empty note refused')
    g.fill('#note','rodilla a la altura de la cadera'); A('star'); ok(not typing(),'star does not open keyboard'); shot('detail2')
    A('another'); g.fill('#note','<b>agarre</b> & "manga"'); A('all'); shot('all',860); A('add'); shot('else')
    ok('Scissor sweep saved' in g.inner_text('#app'),'saved msg')
    g.fill('#q','armbar'); print([x for x in g.locator('.hit b').all_inner_texts()]); shot('armbar')
    g.locator('.hit').nth(1).tap(); g.wait_for_timeout(150); ok(g.locator('[data-tick]').all_inner_texts()is not None and g.locator('.ticks label').all_inner_texts()==['Armbar'],'only armbar missing')
    ok(g.locator('[data-act=variation]').count()==2,'variation chips'); shot('var')
    g.reload(); g.wait_for_selector('h1'); ok(g.locator('.ticks').count()==1,'draft survives reload')
    g.locator('[data-act=variation]').nth(1).tap(); g.fill('#note','pie en la cadera'); A('finish'); g.wait_for_selector('text=Class saved'); shot('done',860); print(g.inner_text('#app'))
    db=lambda: g.evaluate("import('./js/store.js').then(m=>m.snapshot())")
    d=db(); keys={}
    for x in d['details']:
        if x['key']: k=(x['cardId'],x['side'],x['variation']); keys[k]=keys.get(k,0)+1
    ok(max(keys.values())==1,'one key point per side'); ok(len(d['cards'])==5,'5 cards')
    ids={c['id']:c for c in d['cards']}; ok(all(c['from'] in ids and c['to'] in ids for c in d['cards'] if c['type']=='Transition'),'transitions connected')
    ok(len(set(x['id'] for x in d['details']))==len(d['details']),'unique ids'); ok(len(d['schedule'])==5,'schedule'); 
    e=[x for x in d['entries'] if x['variation']][0]; ok(e['variation'].endswith('V2') and any(x['entryId']==e['id'] and x['variation']==e['variation'] for x in d['details'] if x.get('entryId')),'note in variation B')
    A('home'); shot('map',1100)
    # class 2: no-gi, untick, create
    A('log'); A('tag','No-gi'); g.fill('#q','triangle choke from armbar'); T('.one'); shot('both')
    A('both','yes'); g.uncheck('[data-tick=addTo]'); g.fill('#note','x'); A('add'); shot('else')
    d=db(); t=[c for c in d['cards'] if c['catalogId']=='C013'][0]; ok(t['tag']=='Both' and t['to']=='C004','unticked end waits; tag both'); 
    g.fill('#q','hip bump'); A('create'); shot('create'); A('new-type','Transition'); A('end','from'); g.fill('[data-in=endQ]','closed'); shot('end'); g.locator('.end [data-side="2"]').first.tap()
    g.wait_for_selector('text=New card'); A('end','to'); g.fill('[data-in=endQ]','s mount'); g.locator('[data-new=Position][data-side="1"]').tap(); g.wait_for_selector('text=New card'); shot('create2'); A('new-next'); g.fill('#note','mano al suelo'); A('add'); shot('else')
    d=db(); hb=[c for c in d['cards'] if c['name']=='Hip bump']; ok(len(hb)==1 and any(c['name']=='S mount' and c['id']==hb[0]['to'] for c in d['cards']),'created transition and end')
    g.fill('#q','triangle choke'); g.locator('.hit,.one').first.tap(); g.fill('#note','y'); A('finish'); g.wait_for_selector('text=Class saved')
    d=db(); t=[c for c in d['cards'] if c['catalogId']=='C013'][0]; tc=[c for c in d['cards'] if c['catalogId']=='C004'][0]; ok(t['to']==tc['id'],'waiting end rewired'); shot('done2',1000)
    ok(d['classes'][1]['tag']=='No-gi' and d['classes'][1]['seconds'] is not None,'class 2 data')
    # back button
    A('home'); A('log'); g.fill('#q','flower'); T('.one'); g.go_back(); g.wait_for_timeout(150); ok(g.locator('#q').count()==1,'phone back works'); A('home'); shot('open',860)
    # backup
    A('backup'); shot('backup',900)
    with g.expect_download() as dl: A('download')
    dl.value.save_as('/tmp/b.txt'); before=db(); 
    A('erase'); A('erase-yes'); g.wait_for_timeout(300); ok(len(db()['cards'])==0,'erase'); 
    g.set_input_files('#file',ROOT+'/README.md'); g.wait_for_timeout(200); ok(len(db()['cards'])==0,'bad file refused'); 
    g.set_input_files('#file','/tmp/b.txt'); g.wait_for_selector('text=Replace with'); shot('restore',900); A('restore-yes'); g.wait_for_timeout(400)
    s=lambda x: {k:sorted(v,key=lambda r:r['id']) for k,v in x.items()}
    ok(s(db())==s(before),'restore identical'); A('undo'); g.wait_for_timeout(300); ok(len(db()['cards'])==0,'undo restore')
    # version 0.2.1: the page itself can't move, and search sits above Finish class
    g.set_input_files('#file','/tmp/b.txt'); g.wait_for_selector('text=Replace with'); A('restore-yes'); A('home'); g.evaluate("document.querySelector('.scroll').scrollTop=99999; window.scrollTo(0,500); document.documentElement.scrollTop=500; document.body.scrollTop=500")
    ok(g.evaluate("(()=>{const r=document.querySelector('nav').getBoundingClientRect();return Math.round(r.bottom)===innerHeight&&document.querySelector('.scroll').scrollTop>0})()"),'bottom bar stays while the list scrolls')
    A('log'); g.fill('#q','tijera'); T('.one'); g.fill('#note','z'); A('add'); Y=lambda s:g.locator(s).bounding_box()['y']
    H=lambda h:(g.set_viewport_size({'width':412,'height':h}),g.wait_for_timeout(200))
    H(860); g.reload(); g.wait_for_selector('#finish'); ok(Y('.hits h2')<Y('.search')<Y('#finish'),'question, search, Finish class'); shot('swap',860)
    H(860); g.locator('#q').tap(); H(560); ok(not g.is_visible('#finish'),'Finish hides with the keyboard open'); H(860); ok(g.is_visible('#finish'),'and returns when it closes, even with the cursor in the box')
    g.fill('#q','arm'); ok(not g.is_visible('#finish'),'and hides while there are results'); g.fill('#q','')
    A('finish-open'); g.wait_for_selector('text=Class saved'); A('home'); A('backup'); H(560)
    # version 0.2: change details that already exist, and reopen a saved technique
    A('erase'); A('erase-yes'); A('home'); A('log'); g.fill('#q','flower'); T('.one'); 
    A('side','2'); ok(not typing(),'side'); A('side','1'); A('all'); ok(not typing(),'all details'); shot('list',900)
    L=lambda t:(g.locator('button.line',has_text=t).tap(),g.wait_for_timeout(120))
    L('Clear your bottom leg'); ok(not typing(),'line opens without keyboard'); shot('line',900)
    g.fill('textarea.small','Libera la pierna de abajo'); A('line-star'); A('line-done'); L('Grip the sleeve'); A('line-delete'); ok(g.locator('[data-act=undelete]').count()==1,'delete can be undone'); shot('edited',900)
    g.reload(); g.wait_for_selector('h1'); ok('Libera' in g.inner_text('#app'),'pending edits survive reload')
    A('drop'); ok(g.locator('[data-act=leave]').count()==1,'asks before losing edits'); A('stay')
    A('add'); d=db(); fs=[c for c in d['cards'] if c['catalogId']=='C007'][0]
    F=lambda d,s=1:[x for x in d['details'] if x['cardId']==fs['id'] and x['side']==s and not x.get('deleted')]
    ok(sorted(x['text'] for x in F(d) if x['key'])==['Libera la pierna de abajo'] and len(F(d))==2,'reworded, starred, deleted'); ok([x for x in F(d) if x['key']][0]['entryId']==d['entries'][0]['id'],'reworded detail is yours')
    shot('reopen',860); A('reopen'); shot('reopened',900); g.fill('#note','otra cosa'); A('add'); d=db(); ok(len(d['entries'])==1 and len(F(d))==3,'reopened: same entry, one more detail')
    g.fill('#q','flower'); T('.one'); ok(g.locator('text=Save changes').count()==1,'picking it again reopens it'); A('side','2'); g.fill('#note','base ancha'); A('add'); d=db(); ok(len(d['entries'])==2 and len(F(d,2))==2,'other side is its own entry')
    g.fill('#q','kimura'); g.locator('.hit').first.tap(); g.wait_for_timeout(120); g.fill('#note','nota suelta'); A('drop'); H(860); g.fill('#q',''); ok('Your note is kept' in g.inner_text('#app'),'kept note visible'); A('finish-open'); g.wait_for_timeout(250); ok(g.is_visible('#toast'),'warns about note'); A('forget'); A('finish-open'); g.wait_for_selector('text=Class saved'); ok(True,'finish after edits'); A('home'); A('backup')
    ok(g.get_attribute('#file','accept')=='text/plain','file picker asks for text')
    # offline
    g.wait_for_timeout(500); g.reload(); g.wait_for_timeout(800); ok(g.evaluate("!!navigator.serviceWorker.controller"),'sw controls')
    srv.kill(); srv.wait(); cx.set_offline(True); g.goto(U); g.wait_for_selector('h1',timeout=5000); g.evaluate("document.fonts.load('17px \"Atkinson Hyperlegible Next\"')"); ok(True,'opens offline'); A('log'); g.fill('#q','flower'); ok(g.locator('.one').count()==1,'search offline')
    print('errors',errs)
    b.close()
finally: srv.kill()
