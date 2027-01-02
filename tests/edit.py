'''Checks the card editor at phone size: fields, lines, moving, variations, duplicate, delete, new card.
Run: python3 tests/edit.py   Pictures of each screen go to /tmp/e_*.png'''
import subprocess,time,pathlib
ROOT=str(pathlib.Path(__file__).resolve().parent.parent)
from playwright.sync_api import sync_playwright
srv=subprocess.Popen(['python3','-m','http.server','8125','-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
time.sleep(1)
def ok(c,m): print(('PASS ' if c else 'FAIL ')+m)
try:
  with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    cx=b.new_context(viewport={'width':412,'height':760},has_touch=True,is_mobile=True,device_scale_factor=1.5,service_workers='block'); g=cx.new_page(); errs=[]
    g.set_default_timeout(6000)
    g.on('pageerror',lambda e:errs.append(str(e))); g.on('console',lambda m:errs.append(m.text) if m.type=='error' else None)
    W=lambda t=150:g.wait_for_timeout(t)
    def shot(x,h=0):
        if h: g.set_viewport_size({'width':412,'height':h}); W()
        g.screenshot(path=f'/tmp/e_{x}.png'); ok(g.evaluate("[...document.querySelectorAll('.scroll')].every(s=>s.scrollWidth<=s.clientWidth)"),x+': nothing wider than the screen')
        if h: g.set_viewport_size({'width':412,'height':760}); W()
    def A(a,v=None,n=0): g.locator(f'[data-act="{a}"]'+(f'[data-v="{v}"]' if v else '')).nth(n).tap(); W()
    txt=lambda s='#app':g.inner_text(s); h1=lambda:g.inner_text('h1')
    typing=lambda:g.evaluate("/INPUT|TEXTAREA/.test(document.activeElement.tagName)")
    db=lambda:g.evaluate("import('./js/store.js').then(m=>m.snapshot())")
    def log(name,text,act='add'): g.fill('#q',name); W(); g.locator('.one,.hit').first.tap(); W(); g.fill('#note',text); A(act)
    def name(n): g.locator(f'.pbox .name:text-is("{n}")').tap(); W()
    def item(t): g.locator('.edit li button.grow',has_text=t).tap(); W()
    lines=lambda l='details':[x.strip() for x in g.locator(f'[data-list={l}] li .grow').all_inner_texts()]
    shown=lambda:[x.split('\n')[-1] for x in g.locator('.card .item').all_inner_texts()]
    card=lambda d,n:[c for c in d['cards'] if c['name']==n and not c.get('deleted')][0]
    live=lambda d,s,c,**k:[x for x in d[s] if x['cardId']==c['id'] and not x.get('deleted') and all(x.get(a)==v for a,v in k.items())]
    g.goto('http://localhost:8125/'); g.wait_for_selector('h1')
    A('log'); log('scissor','rodilla'); log('flower','ganchos'); log('armbar from closed','pie','finish'); A('home')
    # lines: add, reword, delete, star
    name('Scissor sweep'); A('add-detail'); ok(not typing() and g.locator('#at-line').is_visible(),'add a detail: line ready, no keyboard'); shot('line')
    g.fill('#at-line textarea','Escrito <b>en casa</b>'); A('ed-done'); ok(lines()[0]=='Escrito <b>en casa</b>','new detail on top')
    shot('editor',2700); item('Keep your bottom leg flat'); g.fill('#at-line textarea','Pierna de abajo plana'); A('ed-done')
    item('Shrimp out to the side'); A('ed-delete'); ok(g.locator('[data-act=ed-undelete]').count()==1,'delete can be undone')
    g.locator('li',has_text='Grip the collar').locator('[data-act=ed-star]').tap(); W(); ok(g.locator('[data-act=ed-star][aria-pressed=true]').count()==1,'one star')
    g.reload(); g.wait_for_selector('.edit'); ok(lines()[0]=='Escrito <b>en casa</b>' and g.locator('[data-act=ed-undelete]').count()==1,'unsaved edits survive a restart')
    g.go_back(); W(); ok('not saved yet' in txt() and g.locator('[data-act=ed-resume]').bounding_box()['y']<300,'phone back keeps them and says so'); shot('pending'); A('ed-resume'); A('ed-save'); ok(h1()=='Scissor sweep','save returns to the card')
    d=db(); c=card(d,'Scissor sweep'); s1=live(d,'details',c,side=1); ok([x['text'] for x in s1 if x['key']]==['Grip the collar and one sleeve or elbow.'],'new key point, old one back in the list')
    ok(shown()[:3]==['Pierna de abajo plana','rodilla','Escrito <b>en casa</b>'] or set(shown()[:3])=={'Pierna de abajo plana','rodilla','Escrito <b>en casa</b>'},'yours first: '+str(shown()[:3]))
    ok('You\nEscrito' in txt() and 'Shrimp out to the side' not in txt(),'written at home: You, without a date'); shot('card',1900)
    # moving: by touch, then a class note goes on top
    A('edit'); ok(g.locator('.ed b').inner_text()=='Edit card','editor'); before=lines()
    cdp=cx.new_cdp_session(g)
    def drag(t,to,l='details'):
        q=g.locator(f'[data-list={l}] li',has_text=t).locator('[data-drag]'); q.scroll_into_view_if_needed(); W(); r=q.bounding_box(); x,y=r['x']+20,r['y']+22
        T=lambda k,yy:(cdp.send('Input.dispatchTouchEvent',{'type':k,'touchPoints':[] if k=='touchEnd' else [{'x':x,'y':yy}]}),W(40))
        T('touchStart',y)
        for i in range(1,11): T('touchMove',y+(to*i/10))
        g.screenshot(path='/tmp/e_drag.png'); T('touchEnd',0); W()
    drag(before[-1],-150); after=lines(); ok(after!=before and sorted(after)==sorted(before) and after.index(before[-1])<len(before)-1,'move a detail with the finger')
    drag('Open your guard',75,'steps'); ok(lines('steps')[2].startswith('Open your guard'),'move a step'); nums=g.locator('[data-list=steps] .num').all_inner_texts(); ok(nums==['1','2','3','4','5'],'steps numbered again')
    A('ed-save'); key='Grip the collar and one sleeve or elbow.'; want=[x for x in after if x!=key]; ok(shown()==want,'card keeps your order')
    A('return'); A('log'); log('scissor','nota nueva','finish'); A('home'); name('Scissor sweep'); ok(shown()==['nota nueva']+want,'a new class note goes on top of your order')
    # fields
    A('edit'); g.fill('[data-ed=name]','  '); A('ed-save'); ok('Give the card a name' in txt('#toast'),'name needed'); g.fill('[data-ed=name]','Tijera'); A('ed-tag','Both'); A('ed-open','kind'); shot('kind'); g.fill('[data-ed=kind]','barrida')
    A('ed-open','sides'); g.fill('[data-ed=side2]','Escape'); g.fill('[data-ed=link]','javascript:alert(1)'); A('ed-save'); ok('not a web address' in txt('#toast'),'bad link refused'); g.fill('[data-ed=link]','youtu.be/abc'); g.fill('[data-ed=creator]','My coach'); g.fill('[data-ed=notes]','Mi nota\ncon dos líneas'); A('ed-save')
    t=txt(); ok(all(x in t for x in ['Tijera','Barrida, gi and no-gi','Escape','By My coach. Opens YouTube','Mi nota\ncon dos líneas']) and g.get_attribute('.video','href')=='https://youtu.be/abc','every field saved')
    A('see-side','2'); g.locator('.strip button').first.tap(); W(); ok('3 ways out' in txt(),'connections survive the rename'); A('return')
    # cancel
    A('edit'); g.fill('[data-ed=name]','No'); A('ed-cancel'); shot('leave'); A('ed-stay'); A('ed-cancel'); A('ed-discard'); ok(h1()=='Tijera' and 'not saved' not in txt(),'cancel drops the changes'); A('edit'); A('ed-cancel'); ok(h1()=='Tijera','cancel without changes asks nothing')
    # before and after: save and go on
    A('edit'); g.fill('[data-ed=name]','Tijera 2'); g.locator('.strip button').last.tap(); W(); ok(g.input_value('[data-ed=name]')=='Mount' and 'Tijera 2 saved' in txt('#toast'),'After: saved, next card open'); ok(g.evaluate("document.querySelector('.scroll').scrollTop")==0,'from the top'); shot('mount')
    A('see-list'); ok(g.locator('.ways [data-act=ed-go]').count()==2,'on a position, Before lists its moves'); g.locator('.ways button').first.tap(); W(); ok(g.input_value('[data-ed=name]')=='Flower sweep','and one tap edits it'); A('ed-save'); ok(h1()=='Flower sweep','save shows the last card')
    g.go_back(); W(); ok(h1()=='Tijera 2','back to the first card'); A('return'); ok(h1()=='My map','and to the map')
    # variations
    name('Flower sweep'); A('add-variation'); W(200); ok('Variation B starts as a copy of Variation A' in txt('#toast'),'copy explained'); W(); b1=lines(); shot('vars',3000); g.fill('[data-ed=varName]','Con gancho'); A('ed-add','details'); g.fill('#at-line textarea','solo en B'); A('ed-done'); A('ed-save')
    ok(g.locator('.chips [aria-pressed=true]').inner_text()=='Con gancho' and 'solo en B' in txt(),'back on the new variation'); A('see-variation',None,0); ok('solo en B' not in txt() and 'ganchos' in txt() and g.locator('.video').count()==1,'A is not touched, its video stays')
    A('edit'); A('ed-variation',None,1); ok(g.locator('[data-ed=link]').count()==1 and 'youtube' in g.input_value('[data-ed=link]'),'one video box; B starts with the same video'); va=g.input_value('[data-ed=link]'); g.fill('[data-ed=link]','https://youtube.com/onlyb'); A('ed-save'); ok('onlyb' in g.get_attribute('.video','href'),'B has its own video'); A('see-variation',None,0); ok(g.get_attribute('.video','href')==va,'A keeps its own')
    d=db(); c=card(d,'Flower sweep'); ids=[x['id'] for s in ('details','steps') for x in d[s] if x['cardId']==c['id']]; ok(len(ids)==len(set(ids)) and all(x['variation'] for x in live(d,'details',c)+live(d,'steps',c)),'variation lines have their own IDs')
    k={};[k.update({(x['side'],x['variation']):k.get((x['side'],x['variation']),0)+1}) for x in live(d,'details',c) if x['key']]; ok(max(k.values())==1,'one key point per variation')
    A('edit'); A('ed-del-variation'); ok(g.locator('[data-act=ed-variation]').count()==0,'one left: no chips'); A('ed-undo'); ok(g.locator('[data-act=ed-variation]').count()==2,'undo'); A('ed-variation',None,0); A('ed-del-variation'); A('ed-save')
    d=db(); ok('solo en B' in txt() and g.locator('.chips').count()==0 and all(x['variation'] is None for x in live(d,'details',c)+live(d,'steps',c)) and len(live(d,'steps',c))==5,'the remaining way belongs to the card'); ok('onlyb' in g.get_attribute('.video','href') and [x['variation'] for x in live(d,'videos',c,side=1)]==[None],'with its video')
    A('return'); A('log'); log('flower','otra vez'); g.locator('[data-act=reopen]').first.tap(); W(); ok('otra vez' in txt(),'logging still works after deleting a variation'); g.fill('#note','más'); A('add'); ok(len([x for x in db()['entries'] if x['cardId']==c['id']])==2,'same entry'); A('finish-open'); A('home')
    # a card that had variations in the catalog
    name('Armbar from closed guard'); A('edit'); ok(g.locator('[data-ed=link]').count()==1 and 'D424G' in g.input_value('[data-ed=link]'),'catalog variation: the card video becomes its own'); g.fill('[data-ed=link]',''); A('ed-save'); ok(g.locator('.video').count()==0,'a variation can have no video'); A('see-variation',None,1); ok('D424G' in g.get_attribute('.video','href'),'the other keeps it')
    # duplicate
    A('edit'); A('ed-duplicate'); ok(g.input_value('[data-ed=name]')=='Armbar from closed guard COPY' and 'variation inside the original fits better' in txt(),'duplicate opens with the hint'); shot('copy'); n0=len(db()['cards']); A('ed-save'); d=db(); c2=card(d,'Armbar from closed guard COPY'); c1=card(d,'Armbar from closed guard')
    F=lambda c:sorted((x['side'],x['text'],x['key'],x['order']) for x in live(d,'details',c)); G=lambda c:sorted((x['side'],x['text']) for x in live(d,'steps',c))
    ok(len(d['cards'])==n0+1 and [f[:3] for f in F(c1)]==[f[:3] for f in F(c2)] and G(c1)==G(c2) and c2['from']==c1['from'] and c2['copyOf']==c1['id'] and c2['catalogId'] is None,'exact copy, own ID'); a1=shown(); g.evaluate("location.hash='#/'"); W(); ok(h1()=='My map','map after a copy')
    # delete a position, undo, delete, bring back
    name('Closed guard'); A('edit'); A('ed-sure'); ok('4 moves use this card' in txt('#at-sure'),'warns about its moves'); shot('sure'); A('ed-delete-card'); ok(h1()=='My map' and g.locator('.pbox .name:text-is("Closed guard")').count()==0,'deleted'); A('undelete-card'); ok(g.locator('.pbox .name:text-is("Closed guard")').count()==1,'undo')
    name('Closed guard'); A('add-note'); g.fill('[data-ed=notes]','mi guardia'); A('ed-save'); A('edit'); A('ed-sure'); A('ed-delete-card'); name('Tijera 2'); ok('Closed guard is not in your map' in txt(),'move waits, not connected'); shot('waiting'); A('add-missing'); ok(g.locator('.strip button').count()==2,'connected again'); g.locator('.strip button').first.tap(); W(); ok('mi guardia' not in txt() and '4 ways out' in txt(),'a clean copy with all its moves'); A('add-note'); g.fill('[data-ed=notes]','mi guardia'); A('ed-save')
    A('edit'); A('ed-sure'); A('ed-delete-card'); A('log'); g.fill('#q','closed guard'); g.locator('.hit,.one').first.tap(); W(); g.fill('#note','z'); A('finish'); A('home'); name('Closed guard'); ok('mi guardia' not in txt() and '4 ways out' in txt(),'logging it from the catalog: clean too'); A('return')
    # new card, with a new end and a catalog end
    g.fill('[data-in=mapQ]','hip bump'); W(); A('new-card'); ok(g.input_value('[data-ed=name]')=='Hip bump','create from the search'); shot('new0'); A('ed-type','Transition'); A('ed-save'); ok('Choose where it starts' in txt('#toast'),'needs its ends'); A('ed-end','from'); g.fill('[data-in=endQ]','side con'); W(); g.locator('.end [data-side="1"]').first.tap(); W(); ok('added when you save' in txt(),'catalog end is announced')
    A('ed-end','to'); g.fill('[data-in=endQ]','S mount'); W(); g.locator('[data-new=Submission][data-side="1"]').tap(); W(); ok('Entry' in txt(),'a move into a submission is an entry'); shot('new',1900); n=len(db()['cards']); A('ed-add','steps'); g.fill('#at-line textarea','Paso'); A('ed-save'); d=db(); ok(h1()=='Hip bump' and len(d['cards'])==n+3 and g.locator('.strip button').count()==2 and '1\n' in txt() or 'Paso' in txt(),'saved and connected'); ok(any(s['id']==card(d,'Hip bump')['id'] for s in d['schedule']),'scheduled for review')
    A('return'); ok(h1()=='My map','back to the map')
    A('new-card'); g.fill('[data-ed=name]','Otra'); A('ed-type','Transition'); A('ed-open','kind'); ok(g.locator('[data-act=ed-value][data-v=Barrida]').count()==1,'your own type is offered'); g.go_back(); W(); name('Mount'); A('edit'); ok('Save or cancel your changes to Otra first' in txt('#toast') or W(300) or 'Otra first' in txt('#toast'),'one unsaved card at a time'); A('ed-cancel'); A('ed-discard'); ok(h1()=='Mount','and back')
    g.evaluate("location.hash='#/'"); W(); name('S mount'); A('add-note'); g.fill('[data-ed=notes]','mi nota S'); A('ed-save'); A('edit'); A('ed-sure'); ok('catalog' not in txt('#at-sure'),'own card: no catalog warning'); A('ed-delete-card'); A('undelete-card'); name('S mount'); ok('mi nota S' in txt(),'undo keeps the notes'); A('edit'); A('ed-sure'); A('ed-delete-card'); name('Hip bump'); A('add-missing'); g.locator('.strip button').last.tap(); W(); ok(h1()=='S mount' and 'mi nota S' in txt(),'a card you created comes back as it was')
    g.evaluate("location.hash='#/'"); W(); name('Mount')
    # a class adds a detail while the editor is open
    A('edit'); g.fill('[data-ed=notes]','n'); g.evaluate("location.hash='#/'"); W(); A('log'); log('mount','desde clase','finish'); A('home'); A('ed-resume'); A('ed-save'); ok('desde clase' in txt(),'nothing from the class is lost')
    # backup round trip
    s=lambda x:{k:sorted(v,key=lambda r:r['id']) for k,v in x.items()}; d=db(); g.evaluate("Promise.all([import('./js/model.js')]).then(async([m])=>{const t=m.backupText();await m.restore({});await m.restore(m.readBackup(t).data)})"); W(300); ok(s(db())==s(d),'backup with edited cards restores the same')
    ids=[x['id'] for k in ('cards','details','steps','videos','variations') for x in d[k]]; ok(len(ids)==len(set(ids)),'no repeated IDs')
    print('errors',[e for e in errs if 'waiting' not in e]); b.close()
finally: srv.kill()
