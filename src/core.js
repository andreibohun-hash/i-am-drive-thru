// The world owns poses and collisions. Only this module owns orders and receipts.
import {createBus, mulberry32} from '../kit/pure.js'
import {CFG as C, SHIFTS, SPECIALS, MENU, SHOP, CAST, CLUES} from './content.js'

export function purchase(wallet, item) {
  const offer = SHOP[item]
  if (!Object.hasOwn(SHOP,item) || wallet.owned.includes(item) ||
      wallet.cash < offer.price || wallet.views < offer.views) return wallet
  return {...wallet, cash:wallet.cash-offer.price, owned:[...wallet.owned,item]}
}

export function roster(day, week=1) {
  const rand = mulberry32(week * SHIFTS.length + day)
  return SHIFTS[day-1].cars.map(car => {
    const swap = SPECIALS[car.driver]
    if (week === 1 || !swap || rand() < .5) return car
    const items = car.items.slice()
    items[car.slot] = swap[0]
    return {...car, items, prop:swap[1]}
  })
}

function difference(wanted, actual) {
  const extra = actual.slice()
  for (const food of wanted) {
    const i = extra.indexOf(food)
    if (i !== -1) extra.splice(i,1)
  }
  return extra
}

// dispatch(worldEvent) and tick(absoluteSeconds) both settle deadlines first.
// Listen on bus '*' for outcomes. state() is the player's view, including the
// physical silhouette, never the missing SKU or a preview of the answer.
export function createShift(day, {week=1, start=0, owned=[], bus=createBus(), from=0, practice=false, tutorial=false, jump=false}={}) {
  const cars = roster(day,week)
  const menu = Object.keys(MENU).filter(k=>MENU[k].day<=day)
  const has = key=>owned.includes(key)
  const rows = []
  const remixes = new Set() // one secret-menu credit per substitute per shift
  const spent = new Set() // unique spawn ids, including discarded cups
  let clock=start, t=start, phase='opening', next=t+C.open, order, pump, hand, dock, flight
  const dropped = new Map()
  let bags, closed=false, walkouts=0, jam=0, index=from-1, pie=false
  if (jump) next=start
  const safe=()=>practice || (tutorial && day===1 && index<=1)
  const send = (kind,data={})=>bus.emit(kind,{t, index, ...data})
  const active = ()=>phase==='service'
  const car = ()=>cars[index]
  const arrived = ()=>active() && t>=order.arrival
  const target = ()=>car().add && arrived() ? [...car().items,car().add] : car().items
  const bagCount = ()=>car().driver==='truck' ? 2 : 1
  const heard = (ticket, items=ticket.items, clear=false)=>
    items.map((id,i)=>i===ticket.slot && !clear ? null : id)
  const patience = ()=>safe()?1:Math.max(0,(order.until-t)/car().seconds)
  const face = ()=>t<order.angryUntil || patience()<=C.anger?'angry':patience()<=C.worry?'worried':'calm'
  const money = key=>rows.reduce((n,r)=>n+r[key],0)
  function state() {
    const points=money('points')
    const stars=points===C.perfect*cars.length ? C.perfect :
      Math.min(C.perfect-1,Math.round(points/cars.length))
    const result = {day,t,phase,next:active()?order.until:next,index,pie:phase==='exit' && !pie && rows.at(-1)?.outcome==='right',menu:[...menu],
      rows:rows.map(r=>({...r,actual:[...r.actual],wanted:[...r.wanted]})),cash:money('cash'),views:money('views'),stars,
      passed:phase==='done' && stars>=C.pass,walkouts}
    if (!active()) return result
    const driver = arrived()?car().driver:null
    const prop = driver?car().prop:null
    return {...result,driver,prop, shape:prop?CLUES[prop][0]:null, detail:prop?CLUES[prop][1]:null,
      protected:safe(),task:car().task, arrival:order.arrival, until:order.until, patience:patience(), mood:face(),
      ticket:heard(car(),target(),order.asked), asked:order.asked, jam, closed,
      queue:order.queued?heard(cars[index+1]):null, dark:order.dark, needsGary:order.returned && !order.gary,
      spills:order.spills, bags:bags.map(b=>({...b,items:[...b.items]})), hand:hand && {...hand},
      flight:flight && {...flight}, dock:dock && {...dock},
      fill:pump?(t-pump.start)/pump.duration:0}
  }
  function tidy() {
    pump=hand=dock=flight=null
    dropped.clear()
    bags=Array.from({length:bagCount()},(_,i)=>({
      id:'bag-'+index+'-'+i, open:day<C.manualBags, items:[], sent:false,
    }))
  }
  function call() {
    index++
    phase='service'
    const first=day===1 && index===0
    const arrival=t+((jump && index===from || tutorial && first)?0:first?C.tutorialDrive:C.approach)
    const queue=day===C.rush && index+1<cars.length
    order={start:t,arrival,until:t+car().seconds,asked:false,returned:false,gary:false,
      angryUntil:t,queued:false,dark:false,spills:0,thrown:false,repairs:0,changes:[]}
    order.changes.push([arrival,'arrive'])
    if (queue) order.changes.push([t+C.queueAt,'queue'])
    if (day===C.night) order.changes.push([t+C.blackoutAt,'flicker'],[t+C.blackoutAt+C.dark,'light'])
    if (car().jam) jam=C.repairs
    closed=false
    tidy()
    send('call',{ticket:heard(car()),task:car().task})
    if (day===C.shakes) send('line',{line:'shake'})
  }
  function change(kind) {
    if (kind==='arrive') {
      send('arrive',{driver:car().driver,prop:car().prop})
      if (car().add) send('amend',{food:car().add,line:'change'})
      if (car().driver==='prank') send('line',{line:'peek'})
      if (car().driver==='visitor') send('line',{line:'contact'})
    }
    if (kind==='queue') {
      order.queued=true
      if (!safe()) order.until-=C.queueCost
      send('queue',{ticket:heard(cars[index+1]),line:'queue'})
    }
    if (kind==='flicker' || kind==='light') {
      order.dark=kind==='flicker'
      send(kind)
    }
  }
  function finish(reason) {
    const wanted=target(), actual=bags.flatMap(b=>b.items)
    const extra=difference(wanted,actual)
    const miss=extra.length+Math.max(0,wanted.length-actual.length)
    const exact=reason==='serve' && miss===0
    const swap=reason==='serve' && miss===1 && actual.length===wanted.length
    const remix=swap && !remixes.has(extra[0])
    if (remix) remixes.add(extra[0])
    const read=exact && car().slot!==null && !order.asked
    const goal=car().task
    const badge=exact && ({
      learn:!order.thrown, read, double:bags.every(b=>b.sent),
      clean:!order.spills, manager:order.gary, repair:order.repairs>=C.repairs && actual.includes('shake'),
      fly:order.thrown,
    })[goal]
    const points=exact ? order.asked?C.clarified:C.perfect : remix?C.acceptable:0
    const cash=exact ? C.price+(read?C.insight:0)+(badge && goal==='fly'?C.trick:0)
      : remix?C.improv:reason==='serve'?C.sympathy:0
    const views=(reason==='hit'?C.clip:remix?C.remix:0)+(badge?C.badge:0)
    const outcome=exact?'right':remix?'remix':reason==='serve'?'wrong':reason
    const row={index,driver:car().driver,start:order.start,end:t,spare:order.until-t,
      budget:car().seconds,asked:order.asked,read,thrown:order.thrown,spills:order.spills,
      outcome,actual,wanted:[...wanted],points,cash,views,badge:badge?goal:null}
    rows.push(row)
    if (reason==='timeout') walkouts++
    phase=reason==='timeout' && walkouts%C.mopAfter===0?'mop':'exit'
    next=t+(phase==='mop'?C.mop:C.turnover)
    if (day===1 && index===0) {
      next+=C.lesson
      send('lesson',{line:'read'})
    }
    if (cash && car().driver==='pops') next+=C.coins
    if (read) send('aha',{line:'wow',prop:car().prop})
    if (badge) send('task.done',{id:goal,reward:C.badge})
    if (cash && ['pops','robber'].includes(car().driver))
      send('payment',{line:car().driver==='pops'?'coins':'loot',cash})
    send('receipt',{...row,line:reason==='timeout'?'timeout':remix?'remix':swap?'encore':null,
      reaction:CAST[car().driver][exact?'right':reason==='hit'?'hit':'wrong']})
    if (phase==='mop') send('mop',{until:next})
  }
  function stopPour() {
    const full=t>=pump.full
    if (full) dock.food=pump.food
    const spill=t>=pump.spill
    if (spill) order.spills++
    pump=null
    send(spill?'spill':full?'filled':'short',{id:dock.id})
  }
  function tick(now) {
    if (!Number.isFinite(now) || now<clock) throw new RangeError('Expected monotonic game seconds')
    clock=now
    while (phase!=='done') {
      if (!active()) {
        if (next>now) break
        t=next
        if (phase==='mop') { phase='exit'; next=t+C.turnover; send('clean') }
        else if (index+1===cars.length) { phase='done'; send('shift.end',{stars:state().stars}) }
        else call()
        continue
      }
      if (safe()) order.until=now+car().seconds
      const [at,kind]=order.changes[0]??[Infinity]
      const due=Math.min(at,order.until,pump?.spill??Infinity)
      if (due>now) break
      t=due
      if (due===order.until) finish('timeout')
      else if (due===at) {order.changes.shift(); change(kind)}
      else stopPour()
    }
    if (phase!=='done') t=now
  }
  function grab({id,tag}) {
    if (hand || !id) return
    const bag=bags.find(b=>b.id===id)
    if (bag) {
      if (bag.open && !bag.sent && bag.items.length && !flight) hand={id,bag:true}
      return
    }
    if (dock?.id===id) {
      if (pump) stopPour()
      hand=dock
      dock=null
      return
    }
    if (spent.has(id)) return
    if (tag==='cup' || (tag==='scoop' && menu.includes('fries'))) hand={id,tag}
    else if (menu.includes(tag) && MENU[tag].source==='slide') hand={id,tag,food:tag}
    else return
    spent.add(id)
  }
  function serve(held,thrown) {
    const bag=bags.find(b=>b.id===held.id)
    if (!bag || !arrived() || bag.sent) return
    if (car().driver==='karen' && !order.gary) {
      order.returned=true
      send('return',{line:'return'})
      return
    }
    bag.sent=true
    order.thrown ||= thrown
    if (bags.every(b=>b.sent)) finish('serve')
    else send('partial',{id:bag.id})
  }
  function place(item,zone) {
    if (zone==='nozzle' && item.tag==='cup' && !item.food && !dock) {
      dock=item
    } else {
      const bag=bags.find(b=>b.id===zone)
      if (bag?.open && !bag.sent && item.food && bag.items.length<C.capacity) {
        bag.items.push(item.food)
        send('packed',{food:item.food,id:bag.id})
      } else if (zone!=='bin') return false
    }
    return true
  }
  function use({tag,on}) {
    if (tag==='radio' && !order.asked && car().slot!==null) {
      order.asked=true
      order.angryUntil=t+C.grumble
      if (!safe()) order.until=Math.max(t,order.until-C.repeatCost)
      send('repeat',{ticket:target().slice(),line:'repeat'})
      tick(t)
    } else if (tag==='rack') {
      const bag=bags.find(b=>!b.open)
      if (bag) bag.open=true
      if (has('tray')) for (const other of bags) other.open=true
    } else if (tag==='fryer' && hand?.tag==='scoop') hand.food='fries'
    else if (tag==='bell' && order.returned && !order.gary) {order.gary=true; send('gary',{line:'bell'})}
    else if (tag==='water' && has('water') && arrived()) finish('hit')
    else if (hand?.bag && arrived() && (tag==='window' || (tag==='launcher' && has('launcher')))) {
      const held=hand
      hand=null
      serve(held,tag==='launcher')
    } else if (['tap','blender'].includes(tag) && dock && !dock.food) {
      if (on===false && pump?.tag===tag) stopPour()
      if (on!==true || pump || (tag==='blender' && (jam || day<C.shakes))) return
      const duration=tag==='blender'?C.blend:C.fill*(has('fastTap')?C.fast:1)
      pump={tag,start:t,duration,food:tag==='blender'?'shake':'soda',full:t+duration,spill:t+duration+C.overflow}
      send('pour',{tag})
    }
  }
  function dispatch(e) {
    tick(e.t)
    if (phase==='exit' && !pie && rows.at(-1)?.outcome==='right' &&
        e.by==='player' && e.kind==='use' && e.tag==='pie') {
      pie=true
      rows.at(-1).views+=C.cameo
      send('pie',{views:C.cameo})
    }
    if (!active()) return
    if (e.kind==='use' && e.tag==='shutter' && e.by==='player') {
      if (e.on===false) {closed=true;tidy()}
      else if (closed && e.on===true) {closed=false;send('reset')}
      return
    }
    if (closed) return
    if (flight && e.kind==='npc.hit' && e.npc===car().driver && e.with===flight.id) {
      flight=null
      finish('hit')
    } else if (flight && e.kind==='enter' && e.who===flight.id && e.zone==='catch') {
      const held=flight
      flight=null
      serve(held,true)
    } else if (flight && e.kind==='land' && e.id===flight.id) {
      flight=null
      send('miss',{line:'miss'})
    } else if (e.kind==='place' && dropped.has(e.id)) {
      if (place(dropped.get(e.id),e.zone)) dropped.delete(e.id)
    } else if (e.by==='player') {
      if (e.kind==='drop' && hand && e.id===hand.id) {
        if (!hand.bag) dropped.set(e.id,hand)
        hand=null
      }
      if (e.kind==='grab') {
        if (!hand && dropped.has(e.id)) {hand=dropped.get(e.id); dropped.delete(e.id)}
        else grab(e)
      }
      if (e.kind==='use') use(e)
      if (e.kind==='hit' && e.targetTag==='blender' && jam) {
        jam--
        order.repairs++
        send('knock',{left:jam})
      }
      if (e.kind==='throw' && hand && e.id===hand.id) {
        if (hand.bag && arrived()) flight=hand
        hand=null
      }
    }
  }
  return {state,dispatch,tick,bus, protect(on){practice=on}}
}
