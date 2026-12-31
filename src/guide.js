// Look only at the visible ticket and what has already reached the bag.
// The static slot remains a choice even when the reminder grows stronger.
export function guide(v,l,training,nozzle,aiming) {
 const h=v.hand, bag=v.bags.find(b=>!b.sent)
 const a=(id,en,ru)=>[id,l(en,ru)]
 if(aiming)return a('catch', 'Aim beside the face','Целься рядом с лицом')
 if(v.needsGary)return a('bell','Call Gary','Позвони Гэри')
 if(!bag.open)return a('bag','Tap to open a bag','Раскрой пакет')
 if(h?.bag)return v.driver?a('window','Hand it to the driver','Отдай водителю'):a('', 'Wait for the car','Подожди машину')
 if(h?.food)return a('bag','Put it in the bag','Положи в пакет')
 if(v.dock?.food)return a(nozzle,'Take the full cup','Забери стакан')
 if(v.dock)return v.fill>=1?a(nozzle,'Release now!','Отпускай!'):a(nozzle,'Hold until full','Держи до заполнения')
 const left=v.ticket.slice()
 for(const item of v.bags.flatMap(b=>b.items)){
   let i=left.indexOf(item)
   if(i<0)i=left.indexOf(null)
   if(i<0)i=0
   left.splice(i,1)
 }
 if(v.bags.length>1&&bag.items.length>=Math.ceil(v.ticket.length/2) && v.bags.every(b=>!b.sent))return a('bag','Take the first bag','Бери первый пакет')
 const next=left[0]
 if(!left.length)return a('bag','Pick up the bag','Возьми пакет')
 if(next===null && !h)return v.driver?a('','Spot the clue. Pick one!','Заметь улику. Выбери!'):a('','Watch the next car','Смотри на машину')
 if(next==='shake'&&v.jam)return a('blender','Hit pink ×'+v.jam,'Стукни розовый ×'+v.jam)
 if(h&&next===null)return a('','Blue soda or pink shake?','Синий или розовый?')
 if(h)return next==='shake'?a('blender','Cup under pink','Под розовый кран'):a('tap','Cup under blue','Под синий кран')
 if(next==='soda'||next==='shake')return a('cup','Take an empty cup','Возьми пустой стакан')
 if(training && next==='donut')return a(next,'Tap the donut','Нажми на пончик')
 if(training)return a(next,'Tap the burger','Нажми на бургер')
 return a('','','')
}
