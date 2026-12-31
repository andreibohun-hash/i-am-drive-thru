import {menus} from './menu.js'
import {guide} from './guide.js'
import {createGame} from '../kit/index.js'
import {scene} from './scene.js'
import {food,costumes} from './art.js'
import {createShift} from './core.js'
import {CFG,CAST,MENU,SHIFTS,TASKS,LINES,SHOP} from './content.js'

let shift, serial=0, nozzle='tap', aiming=false, tutor=false, ready=false
const g=await createGame({id:'i-am-drive-thru',hook:'I_AM_DRIVE_THRU',buttons:[],
  player:{eye:1.62,at:[0,0,0],pitch:-18,arms:'work'}, settle:.05,
  save:{cash:0,views:0,owned:[],level:1,trained:false,nofail:false},
  state:()=>({order:shift?.state(),ready})})
const room=scene(g)
const root=document.querySelector('#iam'), data=g.save.data
const lang=g.lang==='ru'?'ru':'en'
const l=(en,ru)=>lang==='ru'?ru:en
const $=id=>document.getElementById(id)
root.insertAdjacentHTML('beforeend',`<div id="play">
<div id="header"><div id="brand">MOO<span>THRU</span></div><div id="score"></div><button id="options" aria-label="Menu">☰</button></div>
<div id="job"></div><div id="patience"><i></i></div><div id="toast"></div><div id="queue"></div>
<div id="ticket"></div><div id="hint"></div><div id="meter"><div></div></div>
<div id="pointer">☟</div><div id="targets"></div><div id="packed"></div><div id="bar"></div></div>`)
const ui=$('play')
const ids=['burger','donut','kids','fries','cup','tap','bag','blender','window']
function button(id,title,parent='bar'){
 const el=document.createElement('button')
 el.id=id;el.textContent=title
 $(parent).append(el)
 return el
}
for(const id of ids){
 const el=button(id,'','targets')
 el.ariaLabel=MENU[id]?.name[lang]??id
}
button('catch','◎','targets')
button('face','🎯','targets')
for (const [k,v] of Object.entries({
 radio:l('↻ Repeat','↻ Повтори'),bin:l('Reset','Сброс'),lob:l('Throw','Бросок'),
 pie:l('🥧 Pie them! +10 ▶','🥧 Тортом! +10 ▶'),bell:l('🔔 Gary','🔔 Гэри'),water:'💦',launcher:'🚀'
})) button(k,v)
let message='',until=0,tip='',tipAt=0,activeGear=[],lastMood='',flow
function say(text,seconds=2){
 message=text;until=g.now+seconds
}
function gear(){
 activeGear.splice(0,activeGear.length,...(data.unlockAll?Object.keys(SHOP):data.owned))
}
g.on('unlock',gear)
g.hook.protect=on=>shift?.protect(on)
const icon=id=>MENU[id]?.icon??'▧'
const send=(kind,info)=>shift.dispatch({kind,by:'player',t:g.now,...info})
const use=tag=>send('use',{tag})
const state=()=>shift.state()
function discard(){
 const p=g.player.held
 if(p)g.props.remove(p)
}
function start(day,from=0,jump=false,training=false){
 g.W.useEnd();discard()
 aiming=false;tutor=training;message='';until=0;tip='';lastMood=''
 gear()
 const uniform=activeGear.includes('uniform')
 if(g.hands.look.skin!==(uniform?'#fff0cd':'#f7a928')){
   g.hands.set('work',{size:.91,...(uniform?{skin:'#fff0cd',tip:'#432533',cuff:'#fa3855'}:{})})
 }
 shift=createShift(day,{from,start:g.now,practice:data.nofail,jump,tutorial:tutor,owned:activeGear})
 room.visit(null)
 room.lighting(day)
 flow?.stop()
 if(tutor)room.visit('mom')
 shift.bus.on('*',e=>{
   g.log('event',e.kind,JSON.stringify(e))
   if(e.kind==='arrive'){
     if(room.driver?.id!==e.driver)room.visit(e.driver,state().detail)
     g.audio.sfx('honk')
     g.audio.voice(room.driver.body.spec.voice,'happy',{sec:.62})
     lastMood=''
   }
   if(e.kind==='call'){discard();aiming=false;if(!tutor||e.index>0)room.visit(null);g.audio.sfx(e.ticket.includes(null)?'static':'bell')}
   if(e.kind==='receipt'){
     discard();aiming=false;g.W.useEnd();room.lighting(day)
     const right=e.outcome==='right'
     room.driver?.mood(right?'happy':'angry').play(right?'cheer':'facepalm')
     g.audio.sfx(e.cash?'coin':'bonk')
     g.audio.voice(room.driver?.body.spec.voice??'man',right?'happy':'angry')
     if(right)g.fx.burst([0,1.52,-1.55],e.read?'hearts':'stars')
     if(e.read)g.fx.confetti(null,18)
     say((e.read?g.t(LINES.wow):g.t(e.reaction))+'  +$'+e.cash,4)
     g.save.patch({cash:data.cash+e.cash,views:data.views+e.views})
     if(tutor&&e.index===1){tutor=false;g.save.patch({trained:true})}
   }
   if(e.kind==='shift.end'){
     if(state().passed)g.save.patch({level:Math.max(data.level,Math.min(5,day+1))})
     g.goto('results')
   }
   if(e.kind==='pie'){
     g.save.patch({views:data.views+e.views})
     room.driver?.wear('mess',costumes.pie).mood('panic').play('shake')
     g.hands.gesture('blast');g.audio.sfx('splash')
     g.fx.burst([0,1.59,-1.61],'splash',{color:'#ffffff'})
     say(l('Viral! +10 views','Хит! +10 просмотров'))
   }
   if(e.line && ['line','amend','return','queue','repeat','gary'].includes(e.kind))say(g.t(LINES[e.line]),2.3)
   if(e.kind==='packed'){g.audio.sfx('pop');g.fx.burst([.09,1,-.85],'stars',{n:3})}
   if(e.kind==='pour')flow=g.audio.loop('splash',{every:.39,vol:.15})
   if(['short','filled','spill','receipt','reset'].includes(e.kind))flow?.stop()
   if(e.kind==='short')say(l('Keep holding the tap','Удерживай кран'))
   if(e.kind==='filled')g.audio.sfx('ding')
   if(e.kind==='spill'){g.audio.sfx('splash');g.fx.shake(.21);say(l('Oops! Still drinkable','Упс! Ещё можно пить'))}
   if(e.kind==='partial')say(l('One more bag!','Ещё пакет!'))
 })
 shift.tick(g.now)
}
function lift(k,tag=k,id=tag+'-'+(++serial),model=k){
 const p=g.props.add({id,tag,parts:food[model],at:room.spots[k].position.toArray(),mat:'food',hold:{scale:.57}})
 g.view.meshOf(p).position.set(...p.pos)
 g.props.give(p)
}
function place(zone){
 const id=g.player.held?.id
 if(!id)return
 const p=g.player.held
 g.W.drop()
 g.props.remove(p)
 send('place',{id,zone})
}
g.on('*',e=>{
 if(shift && ['grab','drop','throw','use'].includes(e.kind) && e.by==='player')shift.dispatch(e)
})
function act(k){
 if(!shift||g.paused)return
 if(k==='options'){g.goto('menu');return}
 g.log('input',k)
 const v=state(), h=v.hand, bag=v.bags?.find(x=>!x.sent)
 if(k==='pie' && v.pie){use(k);return}
 if(v.phase!=='service'||v.flight)return
 const training=tutor && v.index===0
 if(training){
   const [target]=guide(v,l,true,nozzle,aiming)
   if(target!==k){tipAt=-10;return}
 }
 if(k==='water'||k==='launcher'){use(k);if(k==='launcher')discard();return}
 if(k==='radio'||k==='bell'){use(k);return}
 if(k==='bin'){
   g.audio.sfx('shutter');g.fx.flash('#fff3bc',.21)
   aiming=false
   if(h)place('bin')
   else {send('use',{tag:'shutter',on:false});send('use',{tag:'shutter',on:true})}
   return
 }
 if(k==='lob' && !v.driver){say(l('Wait for the car','Подожди машину'));return}
 if(k==='lob' && h?.bag){aiming=!aiming;return}
 if((k==='window'||k==='catch'||k==='face') && h?.bag && v.driver){
   if(aiming){
     const id=h.id, session=shift, p=g.player.held
     g.W.throwHeld({vel:k==='face'?[-.3,2.52,-5]:[1.47,1.65,-5],from:[0,1.32,-.6]})
     g.after(.25,()=>{
       if(g.props.get(id)===p)g.props.remove(p)
       if(session===shift && state().flight?.id===id){
         if(k==='face')send('npc.hit',{npc:v.driver,with:id})
         else send('enter',{zone:'catch',who:id})
       }
     })
   }else{g.hands.gesture('take');use('window');discard()}
   aiming=false
   return
 }
 if(k==='bag'){
   if(!bag.open){use('rack');g.audio.sfx('page');return}
   if(h?.food)place(bag.id)
   else if(!h && bag.items.length) lift(k,k,bag.id)
   return
 }
 if(k==='blender' && v.day<3)return
 if(k==='tap'||k==='blender'){
   if(k==='blender' && v.jam){
     send('hit',{targetTag:k});g.hands.on.swing();g.audio.sfx('clack');g.fx.shake(.3);return
   }
   if(h?.tag==='cup'&&!h.food&&!v.dock){nozzle=k;place('nozzle');return}
   if(v.dock && !h){
     if(v.dock.food)lift(nozzle,'cup',v.dock.id,v.dock.food)
     else{nozzle=k;g.props.use(k,true)}
   }
   return
 }
 if(k==='cup' && v.dock)return
 if(h || !v.menu.includes(k)&&k!=='cup')return
 if(k==='fries'){lift(k,'scoop');use('fryer')}
 else if(room.spots[k])lift(k)
}
let finger=null
ui.addEventListener('pointerdown',e=>{
 if(!e.target.matches('button')||finger!==null)return
 e.preventDefault()
 g.audio.unlock()
 try{ui.setPointerCapture(e.pointerId)}catch{}
 finger=e.pointerId
 act(e.target.id)
})
function release(e){
 if(finger!==e.pointerId)return
 finger=null
 g.W.useEnd()
}
for(const k of ['pointerup','pointercancel','lostpointercapture'])ui.addEventListener(k,release)
addEventListener('blur',()=>release({pointerId:finger}))
document.addEventListener('visibilitychange',()=>{if(document.hidden)release({pointerId:finger})})
function layout(){
 const [w,h]=g.view.size, wide=w>h
 g.view.fov=wide?63:Math.max(77,2*Math.atan(.34*h/w)*180/Math.PI)
 for(const id of ids){
   const el=$(id)
   if(id==='window')continue
   const p=room.spots[id].position.toArray()
   p[1]+=ids.indexOf(id)<4?.093:.112
   const {x,y}=g.view.toScreen(p)
   const size=Math.min(.245*w,h*(wide?.154:.112))
   Object.assign(el.style,{left:x+'px',top:y+'px',width:size+'px',height:(id==='tap'||id==='blender'?1.25:1)*size+'px'})
 }
}
function put(id,value){
 const el=$(id)
 if(el.textContent!==value)el.textContent=value
}
function draw(){
 const v=state()
 layout()
 const active=v.phase==='service'
 const ticket=active?v.ticket:v.rows.at(-1)?.wanted??[]
 const first=tutor&&v.index===0
 put('score','$'+data.cash+'  ▶ '+data.views)
 put('ticket',ticket.map(icon).join(' '))
 $('ticket').hidden=!ticket.length
 $('targets').hidden=!active
 $('pie').hidden=!v.pie
 $('radio').hidden=!ticket.includes(null)
 $('lob').hidden=!v.hand?.bag||first
 $('bell').hidden=!v.needsGary
 $('bin').hidden=!active||first
 put('bin',v.hand?l('Put back','Вернуть'):l('↺ Reset','↺ Сброс'))
 put('lob',aiming?l('Cancel','Отмена'):l('Throw','Бросок'))
 $('water').hidden=!v.driver||!activeGear.includes('water')||first
 $('launcher').hidden=!v.hand?.bag||!activeGear.includes('launcher')||first
 $('meter').hidden=!v.dock||!!v.dock.food
 $('meter').firstChild.style.width=Math.min(100,v.fill*100)+'%'
 $('patience').hidden=!active||v.protected
 $('patience').firstChild.style.width=(v.patience??1)*100+'%'
 $('patience').firstChild.style.background=v.patience<.25?'#ff5257':'#04c990'
 $('face').hidden=$('catch').hidden=!aiming
 $('fries').hidden=v.day<2
 room.spots.fries.visible=v.day>=2
 $('blender').hidden=v.day<3
 $('toast').hidden=g.now>=until
 put('toast',message)
 put('queue',v.queue?'🚗 '+v.queue.map(icon).join(''):'')
 ui.classList.toggle('dark',!!v.dark)
 let target='',hint='',title=''
 if(active){
   room.update(v,nozzle)
   const bag=v.bags.find(x=>!x.sent)
   put('packed',bag.items.map(icon).join(''))
   const task=TASKS[v.task]
   title=(v.index+1)+'/6 · '+g.t(task.title)
   const training=tutor && v.index<=1
   ;[target,hint]=guide(v,l,training,nozzle,aiming)
   if(!training && !hint)hint=g.t(task.desc)
   if(!training && v.task==='fly' && v.driver && v.hand?.bag && !aiming){
     target='lob';hint=g.t(task.desc)
   }
   if(v.driver&&v.mood!==lastMood){
     lastMood=v.mood
     room.driver.mood(lastMood==='calm'?'happy':lastMood==='worried'?'suspicious':'angry')
   }
   if(v.jam && !training && !target){target='blender';hint=l('Hit pink ×','Стукни розовый ×')+v.jam}
 }else{
   room.animate()
   room.spots.blender.visible=v.day>=3
   put('packed','')
   const row=v.rows.at(-1)
   title=g.t(SHIFTS[v.day-1].name)
   if(!row)hint=l('Window opening…','Окно открывается…')
   else if(v.phase==='mop')hint=l('🧹 Employee of the month','🧹 Работник месяца')
   else if(row.outcome==='timeout')hint=g.t(LINES.timeout)
   else if(row.outcome==='right')hint=v.pie?l('Free prank · keep your tip!','Розыгрыш без потери чаевых!'):l('Next car…','Следующая машина…')
   else hint=g.t(CAST[row.driver][row.outcome==='hit'?'hit':'wrong'])
 }
 put('job',title)
 put('hint',hint)
 ui.classList.toggle('training',first)
 ui.dataset.phase=v.phase
 ui.dataset.guest=v.driver??''
 if(tip!==hint+target){tip=hint+target;tipAt=g.now}
 const strong=g.now-tipAt>=6
 ui.classList.toggle('strong',strong)
 const el=$(target)
 const arrow=$('pointer')
 arrow.hidden=!el || el.hidden
 if(!arrow.hidden){
   arrow.style.left=el.offsetLeft+'px'
   arrow.style.top=(el.offsetTop-(target==='window'?0:el.offsetHeight*.26))+'px'
   if(el.parentElement.id==='bar'){
     arrow.style.left=($('bar').offsetLeft-$('bar').offsetWidth/2+el.offsetLeft+el.offsetWidth/2)+'px'
     arrow.style.top=$('bar').offsetTop+'px'
   }
 }
 for(const id of ids)$(id).classList.toggle('focus',id===target)
}
g.onStep(()=>shift?.tick(g.now))
g.onFrame(()=>{if(shift)draw()})
const controls={Digit1:'burger',Digit2:'donut',Digit3:'kids',Digit4:'fries',KeyC:'cup',KeyR:'tap',KeyS:'blender',KeyE:'bag',KeyF:'lob',Enter:'window',KeyQ:'bell',KeyP:'pie',KeyB:'radio',KeyX:'bin'}
addEventListener('keydown',e=>{if(!e.repeat&&controls[e.code])act(controls[e.code])})
addEventListener('keyup',e=>{if(['tap','blender'].includes(controls[e.code]))g.W.useEnd()})
const route=menus(g,{l,start,state,root})
start(1,0,false,!data.trained)
await g.start()
route()
ready=true
