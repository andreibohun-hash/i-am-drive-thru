import {SHOP,SHIFTS,CAST,TASKS} from './content.js'
import {purchase} from './core.js'
export function menus(g,{l,start,state,root}){
 const save=g.save, d=save.data, text=g.t
 const pop=document.createElement('div')
 pop.id='pages'
 pop.hidden=true
 pop.className='over'
 root.append(pop)
 const btn=(id,label,c='')=>`<button data-cmd="${id}" class="${c}">${label}</button>`
 const balance=()=>`$${d.cash} · ▶ ${d.views}`
 const lesson=()=>btn('tutor',l('Replay tutorial','Пройти обучение'))+btn('skiptutor',l('Skip tutorial','Пропустить'))
 const cheat=()=>btn('cheats',l('Cheats','Читы'),'striped')
 const mark=value=>value?'✓ ':''
 const shifts=all=>SHIFTS.map((s,i)=>{
   const open=all||d.level>=i+1||d.unlockAll
   const row=btn(open?'go='+(i+1):'locked',`${open?i+1:'🔒'} · ${text(s.name)}`,open?'mint':'')
   return row+(all?'<div class="stops">'+s.cars.map((car,j)=>btn('go='+(i+1)+'-'+(j+1),`${j+1}. ${text(CAST[car.driver].name)}<small>${text(TASKS[car.task].title)}</small>`)).join('')+'</div>':'')
 }).join('')
 function panel(title,body,back='game'){
   g.pause('pages')
   pop.hidden=false
   pop.innerHTML=`<section><header><span>${title}</span>${btn(back,'×')}</header><main>${body}</main></section>`
 }
 const cash=()=>btn('cash',l('Add $100','Дать $100'),'yellow')
 const screens={
   game:()=>{pop.hidden=true;pop.innerHTML='';g.pause('pages',false)},
   menu:()=>panel('Moo-Thru',btn('game',l('Resume','Продолжить'),'yellow')+cheat()+btn('shifts',l('Shifts','Смены'))+btn('shop',l('Gear','Магазин')+' · '+balance())+lesson()+btn('mute',g.audio.muted?l('Sound off','Звук выкл.'):l('Sound on','Звук вкл.'))+btn('reset',l('Reset progress','Сброс прогресса'))),
   shifts:()=>panel(l('Pick a shift','Выбери смену'),shifts(false),'menu'),
   cheats:()=>panel(l('Cheats','Читы')+' · '+balance(),btn('unlock',mark(d.unlockAll)+l('Unlock all','Открыть всё'),'mint')+cash()+btn('nofail',mark(d.nofail)+l('No penalties','Без наказаний'))+lesson()+btn('reset',l('Reset progress','Сброс прогресса'))+shifts(true),'menu'),
   shop:()=>panel(balance(),Object.entries(SHOP).map(([id,item])=>{
     const has=d.owned.includes(id)||d.unlockAll
     return btn('buy='+id,(has?'✓ ':'')+text(item.name)+(has?'':` · $${item.price} ▶${item.views}`),has?'mint':'')
   }).join('')+btn('shifts',l('Start with gear','Играть с покупками'),'yellow'),'menu'),
   results:()=>{
     const v=state()
     panel(text(SHIFTS[v.day-1].name),`<h2>${'★'.repeat(v.stars)+'☆'.repeat(5-v.stars)}</h2><p>+$${v.cash} · ▶ +${v.views}</p>`+
       (v.passed&&v.day<5?btn('go='+(v.day+1),l('Next shift','Дальше'),'yellow'):'')+
       btn('go='+v.day,l('Replay','Заново'))+btn('shop',l('Gear','Магазин'))+cheat(),'menu')
   }
 }
 for(const [name,fn] of Object.entries(screens))g.screen(name,fn)
 function launch(day,from=0,jump=false,tutor=false){
   g.goto('game')
   start(day,from,jump,tutor)
 }
 function cmd(key,link=false){
   if(Object.hasOwn(screens,key)){g.goto(key);return}
   const [action,id]=key.split('=')
   if(action==='go'){
     const [day,slot]=id.split('-').map(Number)
     if(SHIFTS[day-1]?.cars[(slot??1)-1]) launch(day,(slot??1)-1,!!slot)
     return
   }
   if(key==='locked')return
   if(key==='skiptutor'){save.patch({trained:true});launch(1,1,true);return}
   if(key==='tutor'){save.patch({trained:false});launch(1,0,false,true);return}
   if(key==='reset'){
     save.reset();history.replaceState(null,'',location.pathname+location.search);location.reload();return
   }
   if(key==='mute')g.audio.mute()
   if(key==='unlock')g.unlockAll(link||!d.unlockAll)
   if(key==='cash')save.patch({cash:d.cash+100})
   if(key==='nofail'){save.patch({nofail:link||!d.nofail});g.hook.protect(d.nofail)}
   if(action==='buy'&&!d.unlockAll){
     const result=purchase(d,id)
     if(result===d){g.audio.sfx('error');return}
     save.patch(result);g.audio.sfx('coin')
   }
   if(!link)g.goto(g.screenName)
 }
 pop.addEventListener('click',e=>{
   const b=e.target.closest('button')
   if(b){g.audio.unlock();cmd(b.dataset.cmd)}
 })
 function route(){
   const keys=location.hash.slice(1).split('&')
   for(const k of keys)if(['cash','reset','nofail','skiptutor','tutor'].includes(k))cmd(k,true)
   for(const k of keys)if(k.startsWith('go='))cmd(k,true)
   for(const k of keys)if(Object.hasOwn(screens,k))g.goto(k)
 }
 addEventListener('hashchange',()=>queueMicrotask(route))
 return route
}
