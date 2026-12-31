import {food,clueParts,white,blue,gold,ink,red,b,s,c,group,machine,aqua,pair,cow,PEOPLE,face,carParts,booth} from './art.js'
import {HAND} from '../kit/hands.js'

export function scene(g) {
  function mesh(parts,...at) {
    const m=g.view.partsMesh(parts)
    g.view.scene.add(m)
    m.position.set(...at)
    return m
  }
  g.world.plane({size:[20,20],color:'#90bcd7',at:[0,0,0]})
  g.player.enabled=false
  g.input.lock=false
  g.hud.show('dot',false)
  g.hands.set('work',{size:.91})
  g.hands.add('idle',{...HAND.idle,ax:.79,ay:-1.19,z:-.46,r:[26,-8,14]})
  g.hands.add('hold',{...HAND.hold,ax:.535,ay:-.87,z:-.56})
  const crew={}
  g.view.hideTarget=true
  const street=[b('#45475a',0,.103,-4,18,.2,6)]
  for(let i=-6;i<=6;i++){
    const x=i*1.35
    street.push(b(['#925da8','#3d9d9a','#df6852'][Math.abs(i)%3],x,.948,-6,1.27,2.31+i%3*.37,1),
      b('#fdef94',x,1.48,-5.483,.94,.46,.03),c('#613133',x+.37,1.2,-4.7,.058,1.6),
      s('#68b547',x+.37,2.22,-4.7,.38,.623,.421))
  }
  mesh(street,0,0,0)
  mesh(booth(),0,0,0)
  const spots={}
  for (const [i,id] of ['burger','donut','kids','fries'].entries()) spots[id]=mesh(food[id],(i-1.5)*.236,1.042,-1.24)
  spots.bag=mesh(food.bag,0,.818,-.88)
  spots.cup=mesh(food.cup,-.295,.82,-.91)
  const pumps={}
  for(const [tag,x,col] of [['tap',-.113,blue],['blender',.287,'#f34d8f']]){
    pumps[tag]=g.props.add({id:tag,tag,parts:machine(col),fixed:true,use:{hold:true},at:[x,.817,-.97]})
    spots[tag]=g.view.meshOf(pumps[tag])
    spots[tag].scale.setScalar(.85)
  }
  spots.bag.position.x=.096
  spots.bag.scale.setScalar(.71)
  spots.cup.scale.setScalar(.84)
  const folded=mesh([b('#be7032',0,.035,0,.172,.07,.131),b('#ffc378',0,.084,0,.181,.032,.144),
   b('#e18b3b',0,.109,0,.175,.017,.14),b('#ffcf8b',0,.135,0,.176,.027,.143),
   group(cow,0,.02,.082,.55)],.096,.811,-.88)
  const glass=mesh(food.cup,0,0,0);glass.scale.setScalar(.62)
  const stream=mesh([c('#87311d',0,.09,0,.012,.13)],0,0,0)
  const level=mesh([c('#753821',0,.05,0,.044,.101)],0,0,0)
  let driver,clue,car,entry=0
  const spill=mesh([s('#6a3222',0,.005,0,.22,.009,.099)],0,.81,-.59)
  const lid=mesh([c(aqua,0,.132,0,.056,.012),c(red,.017,.167,0,.007,.063)],0,0,0)
  const foam=mesh([s(white,0,.139,0,.045,.039,.045),s(red,0,.178,0,.015)],0,0,0)
  const signs=['SODA','SHAKE'].map((text,i)=>g.world.label({text:g.lang==='ru'?['ГАЗ','ШЕЙК'][i]:text,at:[i?.287:-.113,1.051,-.876],size:[.128,.035],color:ink}))
  const light=mesh([b('#ff4051',0,.16,.04,.144,.037,.021)],.287,.82,-.97)
  function animate() {
    if(!driver)return
    const dt=g.now-entry
    const offset=-Math.pow(Math.max(0,1-dt/.54),3)*2.6
    car.position.x=offset
    driver.figure.outer.position.x+=offset
    if(clue){clue.position.x=offset;clue.position.y=1.236+.015*Math.sin(dt*5)}
  }
  function visit(id,detail) {
    driver?.show(false).teleport([6,0,-8])
    car?.removeFromParent()
    clue?.removeFromParent()
    if(!id){driver=null;clue=null;car=null;return}
    const [skin,hair,hairColor,top,voice,accessory]=PEOPLE[id]
    car=mesh(carParts(id,id==='cop'?'#215ab1':id==='tot'?'#f78316':top),0,0,-2.14)
    const at=[-.085,0,-1.9]
    driver=crew[id]??=g.npc.add({id,at,height:1.88,auto:false,yields:false,voice,look:{top,skin,hair,hairColor,wear:{face:accessory}}})
    const {visible,head,prop}=clueParts(id,detail)
    driver.teleport(at,0).show(visible).lookAt('player').mood('happy').wear('clue',head??null).wear('mess',null)
    const parts=face(id)
    if(parts.length)driver.wear('extra',parts)
    if(id==='rider'&&detail!=='bun')driver.wear('head','cowboy')
    else driver.wear('head',null)
    entry=g.now
    if(prop)clue=mesh(prop,0,1.23,-1.74)
  }
  g.view.fov=77
  // Keep the customer and food legible under the drive-through canopy.
  function lighting(day) {
    const night=day===5
    const {sun,hemi}=g.view.scene.userData
    g.view.dome.material.color.set(night?'#55368a':'#ffffff')
    hemi.color.set(night?'#bdbaff':'#ffffff')
    sun.color.set(night?'#ffd4af':'#fff1d6')
    sun.intensity=night?1.31:1.8
    signs[1].mesh.visible=day>=3
    for(const obj of [glass,stream,level,lid,foam,spill,folded,light])obj.visible=false
    spots.bag.visible=day===1
  }
  function update(v,nozzle) {
    animate()
    spill.visible=!!v.spills
    light.visible=!!v.jam
    const bag=v.bags.find(x=>!x.sent)
    folded.visible=!!bag && !bag.open
    spots.bag.visible=bag?.open && !v.hand?.bag && !v.flight
    spots.fries.visible=v.day>=2
    glass.visible=!!v.dock
    const x=pumps[nozzle].pos[0]
    glass.position.set(x,.859,-.89)
    stream.position.set(x,.858,-.92)
    level.position.set(x,.86,-.89)
    stream.visible=v.fill>0
    lid.position.copy(glass.position);foam.position.copy(glass.position)
    lid.visible=v.dock?.food==='soda';foam.visible=v.dock?.food==='shake'
    spots.blender.visible=v.day>=3
    signs[1].mesh.visible=v.day>=3
    level.visible=glass.visible
    level.scale.y=v.dock?.food?1:Math.min(1,v.fill)
  }
  return {visit,lighting,animate,spots,mesh,update,pumps,get driver(){return driver}}
}
