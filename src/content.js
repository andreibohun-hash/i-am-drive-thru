// Seconds on the kit clock. All prices are whole dollars.
export const CFG = {
  cameo: 10,           // views for the first pie after a paid order
  open: 5,             // shutter lift before first call
  approach: 8,         // radio to sight of driver
  tutorialDrive: 15,   // first car gives time to learn the icons
  lesson: 6,           // Gary demonstrates the clue after the first payment
  coins: 5,            // Pops counts out his coins, one per second
  turnover: 6,         // reaction, payment, next car
  queueAt: 16,         // seconds after call until a second car pulls up
  queueCost: 3,        // impatience from car behind
  blackoutAt: 19,      // light flicker after night call
  dark: 2,             // emergency lighting duration
  repeatCost: 6,       // patience lost on first replay
  grumble: 3,          // angry reaction after a Repeat
  worry: .5,           // patience fraction, first frown
  anger: .2,           // patience fraction, horn warning
  mopAfter: 3,         // abandoned orders per mop break
  mop: 12,             // forced cleanup duration
  repairs: 3,          // strikes to restart the shake pump
  fill: 4,             // seconds to dispense a soda
  blend: 5,            // seconds to dispense a shake
  fast: .7,            // upgraded soda fill multiplier
  overflow: .9,        // grace after full before spilling
  capacity: 5,         // items in a bag
  price: 6,            // correct delivery before tip
  insight: 4,          // solve static first try
  trick: 2,            // premium when driver asks for air mail
  improv: 3,           // one substitute
  sympathy: 1,         // other wrong order
  clip: 15,            // views for a direct hit
  remix: 4,            // views for a substitute
  badge: 2,            // views for an optional challenge
  perfect: 5,          // rating points per precise order
  clarified: 4,        // rating after asking on a noisy call
  acceptable: 2,       // rating for one substitute
  pass: 2,             // stars for next shift
  manualBags: 2,       // first day with bag rack
  shakes: 3,           // first day with blender
  rush: 4,             // day with two cars
  night: 5,            // night shift
}

const L = (en, ru) => ({en, ru})
export const MENU = {
  burger: {shape:'round', detail:'bun', day:1, icon:'🍔', name:L('Burger','Бургер'), source:'slide'},
  soda:   {shape:'cup', detail:'ice', day:1, icon:'🥤', name:L('Soda','Газировка'), source:'tap'},
  kids:   {shape:'carton', detail:'toy', day:1, icon:'🎁', name:L('Calf box','Детский набор'), source:'slide'},
  donut:  {shape:'round', detail:'donut', day:1, icon:'🍩', name:L('Donut','Пончик'), source:'slide'},
  fries:  {shape:'carton', detail:'ketchup', day:2, icon:'🍟', name:L('Fries','Картошка'), source:'fryer'},
  shake:  {shape:'cup', detail:'cream', day:3, icon:'🍨', name:L('Shake','Коктейль'), source:'blender'},
}
// Two visible ingredients of a clue. No SKU or finished menu icon in the prop.
// The same shape can identify two foods. Look at what the driver is doing.
const clue=(shape,detail,en,ru)=>[shape,detail,L(en,ru)]
export const CLUES = {
  bunHat:clue('round','bun','Burger hat','Шляпа-бургер'),
  bunWheel:clue('round','bun','Burger crown','Корона-бургер'),
  straw:clue('cup','ice','Sweating under a giant ice pack','Весь в поту под пакетом льда'),
  cupRoof:clue('cup','ice','Ice pack and sweat','Лёд и капли пота'),
  toy:clue('carton','toy','Kids waving toy cows','Дети машут коровами'),
  ribbon:clue('carton','toy','Wind-up calf','Заводная корова'),
  ring:clue('round','donut','Donut antenna','Пончик на антенне'),
  sprinkles:clue('round','donut','Sprinkle antenna','Антенна с пончиком'),
  spikes:clue('carton','ketchup','Giant ketchup bottle','Бутылка кетчупа'),
  exhaust:clue('carton','ketchup','Ketchup on standby','Кетчуп наготове'),
  cherry:clue('cup','cream','Whipped cream mustache','Усы из сливок'),
  sundae:clue('cup','cream','Double cream mustache','Двойные сливочные усы'),
}
const guest = (name, car, face, voice, favorite, right, wrong, hit) =>
  ({name, car, face, voice, favorite, right, wrong, hit})
// Voice is a pitch multiplier. The favorite is flavor text, never an answer key.
export const CAST = {
  mom: guest(L('Mom','Мама'),L('Van, three kids','Минивэн, трое детей'),'freckles',1.1,'kids',
    L('Three cheers!','Трижды ура!'),L('Who ordered that?','Кто это заказал?'),L('Kids, eyes shut!','Дети, закрыли глаза!')),
  truck: guest(L('Big Lou','Лу'),L('Semi','Фура'),'walrus',.72,'burger',
    L('One per state!','По пакету на штат!'),L('Missing a shipment.','Недостача.'),L('Air mail!','Авиапочта!')),
  karen: guest(L('Karen','Карен'),L('Pearl SUV','Белый джип'),'archedBrows',1.24,'soda',
    L('Fine. Five stars.','Ладно. Пять звёзд.'),L('Corporate will hear.','Я напишу в офис.'),L('GARY!','ГЭРИ!')),
  prank: guest(L('Cam','Кэм'),L('Empty convertible','Пустой кабриолет'),'phoneOnStick',1.35,'fries',
    L('Chat, we got it!','Чат, получилось!'),L('Cut!','Снято!'),L('My phone!','Телефон!')),
  cop: guest(L('Officer Dee','Офицер Ди'),L('Cruiser','Патрульная машина'),'shades',.92,'donut',
    L('Case closed.','Дело закрыто.'),L('Suspicious.','Подозрительно.'),L('Speeding!','Превышение!')),
  pops: guest(L('Pops','Дед'),L('Wood wagon','Универсал под дерево'),'roundSpecs',.81,'soda',
    L('Keep the penny.','Сдачи не надо.'),L('Back in my day…','А вот раньше…'),L('Caught it in my teeth!','Поймал зубами!')),
  dog: guest(L('Beans','Боб'),L('K9 buggy','Багги с косточкой'),'floppyEars',1.55,'burger',
    L('WOOF!','ГАВ!'),L('Whine…','Скулит…'),L('Fetch!','Апорт!')),
  clown: guest(L('Bo','Бо'),L('Tiny clown car','Крошечное авто'),'bulbNose',1.44,'fries',
    L('Honk honk!','Бип-бип!'),L('Tough crowd.','Тяжёлый зал.'),L('My act!','Это мой номер!')),
  critic: guest(L('June','Джун'),L('Black limo','Чёрный лимузин'),'monocle',.97,'shake',
    L('A revelation.','Откровение.'),L('An experiment.','Эксперимент.'),L('Bold texture.','Смелая текстура.')),
  duo: guest(L('Front & Back','Нос и Хвост'),L('Horse suit for two','Костюм лошади на двоих'),'zipper',.68,'fries',
    L('We both approve!','Оба за!'),L('Neigh.','И-го-нет.'),L('Switch ends!','Меняемся!')),
  tot: guest(L('Pip','Пип'),L('Pedal car','Педальная машинка'),'pacifier',1.66,'kids',
    L('Mine!','Моё!'),L('Nope!','Не-а!'),L('Again!','Ещё!')),
  rider: guest(L('Dusty','Дасти'),L('Saddled pony','Пони под седлом'),'stubble',.76,'donut',
    L('Happy trails!','В добрый путь!'),L('Wrong ranch.','Не то ранчо.'),L('Whoa!','Тр-р!')),
  robber: guest(L('Nick','Ник'),L('Getaway van','Фургон с мешком монет'),'mask',.87,'burger',
    L('All yours!','Всё твоё!'),L('It’s a setup!','Подстава!'),L('I surrender!','Сдаюсь!')),
  visitor: guest(L('Zee','Зи'),L('Hover pod','Капсула над землёй'),'thirdEye',.58,'shake',
    L('Earth may stay.','Землю оставим.'),L('Take me to Gary.','Веди меня к Гэри.'),L('First contact!','Первый контакт!')),
}
export const STAFF = {
  gary:L('Gary, manager','Гэри, менеджер'), mop:L('Employee of the month','Работник месяца'),
}
export const PLACES = {
  slide:L('Hot slide','Горка'), window:L('Pickup','Выдача'), radio:L('Repeat','Повтор'),
  rack:L('Open a bag','Раскрыть пакет'), counter:L('Packing','Сборка'), tap:L('Soda tap','Кран'),
  fryer:L('Fry bin','Картошка'), blender:L('Shake machine','Аппарат коктейлей'),
  shutter:L('Reset booth','Починить будку'), bell:L('Call Gary','Вызвать Гэри'),
  lane:L('Drive-thru','Полоса'), bin:L('Trash','Мусор'), till:L('Till','Касса'),
}
export const PROPS = {
  cup:L('Cup','Стакан'), scoop:L('Scoop','Совок'), bag:L('Bag','Пакет'),
  coins:L('Coin sack','Мешок монет'), mop:L('Mop','Швабра'), puddle:L('Spill','Лужа'),
}
export const SHOP = {
  fastTap: {price:35, views:0, name:L('Turbo tap','Турбокран')},
  tray: {price:50, views:0, name:L('Wide tray','Широкий поднос')},
  uniform: {price:20, views:10, name:L('Cow suit','Костюм коровы')},
  water: {price:25, views:15, name:L('Squirt gun','Водяной пистолет')},
  launcher: {price:40, views:30, name:L('Bag cannon','Пакетомёт')},
}
export const LINES = {
  read:L('Match the prop to the menu','Сравни деталь машины с меню'),
  wow:L('How did you know?!','Как ты догадался?!'),
  remix:L('A secret menu?','Тайное меню?'), encore:L('That trick again?','Опять этот фокус?'),
  repeat:L('I SAID…','Я ГОВОРЮ…'), timeout:L('Gary says the mop is hiring.','Гэри ищет помощника швабры.'),
  bell:L('Gary on the line!','Гэри на связи!'), miss:L('Try the window!','Целься в окно!'),
  change:L('One more burger!','Ещё бургер!'), return:L('I need a manager!','Позовите менеджера!'),
  shake:L('Is the shake machine working?','Аппарат для коктейлей работает?'),
  repair:L('Hit it three times','Стукни три раза'), queue:L('Beep BEEP!','Бип-БИП!'),
  coins:L('One… two… wait, one…','Один… два… нет, один…'),
  loot:L('Do you take loose change?','Мелочь возьмёте?'), peek:L('Look under the wheel!','Глянь под руль!'),
  dark:L('Who pulled the plug?','Кто выдернул вилку?'), contact:L('High three!','Дай три!'),
}
const task = (title, desc) => ({title, desc})
export const TASKS = {
  learn: task(L('First moo','Первое му'),L('Hand Mom the burger and soda','Отдай маме бургер и газировку')),
  read: task(L('Mind reader','Телепат'),L('Solve the static without Repeat','Разгадай заказ без повтора')),
  double: task(L('Wide load','Тяжеловес'),L('Deliver two correct bags','Отдай два пакета без ошибок')),
  clean: task(L('Dry shift','Насухо'),L('Fill the order without a spill','Выполни заказ без луж')),
  manager: task(L('Gary duty','Где Гэри?'),L('Ring for Gary and redeliver','Позвони Гэри и отдай заказ снова')),
  repair: task(L('Percussion','Ударник'),L('Fix the blender and serve a shake','Почини аппарат и подай коктейль')),
  fly: task(L('Air mail','Авиапочта'),L('Throw the right order through the window','Забрось заказ в окно')),
}
// Ticket grammar: B burger, C soda, K kids, D donut, F fries, S shake.
// Index is zero-based. Last number is patience in seconds including approach.
export const FOOD = {B:'burger', C:'soda', K:'kids', D:'donut', F:'fries', S:'shake'}
function ticket(driver, code, slot, prop, seconds, task='read', extra={}) {
  return {driver, items:[...code].map(c=>FOOD[c]), slot, prop, seconds, task, ...extra}
}
const day = (en, ru, cars) => ({name:L(en,ru), cars})
export const SHIFTS = [
  day('Monday','Понедельник',[
    ticket('mom','BC',null,null,53,'learn'),
    ticket('cop','BDC',1,'ring',43),
    ticket('tot','BKC',1,'ribbon',43),
    ticket('pops','BCC',2,'straw',56,'clean'),
    ticket('truck','BCBC',2,'bunWheel',63,'double'),
    ticket('mom','KCC',0,'toy',57,'read',{add:'burger'}),
  ]),
  day('Tuesday','Вторник',[
    ticket('clown','BFC',1,'spikes',49),
    ticket('karen','FCC',1,'cupRoof',65,'manager'),
    ticket('prank','BFC',1,'exhaust',49,'fly'),
    ticket('truck','BFBC',2,'bunHat',58,'double'),
    ticket('cop','DFC',0,'sprinkles',49),
    ticket('duo','FCFC',2,'spikes',67,'clean'),
  ]),
  day('Wednesday','Среда',[
    ticket('critic','BSC',1,'cherry',64,'repair',{jam:true}),
    ticket('dog','BFS',0,'bunWheel',50),
    ticket('pops','DSC',1,'sundae',58,'clean'),
    ticket('clown','BFS',1,'exhaust',50,'fly'),
    ticket('karen','FSS',2,'cherry',67,'manager'),
    ticket('prank','DSF',0,'ring',50),
  ]),
  day('Rush Hour','Час пик',[
    ticket('truck','BFBS',2,'bunHat',59,'double'),
    ticket('robber','BCF',0,'bunWheel',51,'read'),
    ticket('cop','DCF',0,'ring',51,'fly'),
    ticket('mom','KCS',0,'toy',62,'read',{add:'burger'}),
    ticket('critic','FSC',1,'sundae',66,'repair',{jam:true}),
    ticket('duo','FSF',0,'exhaust',56,'clean'),
  ]),
  day('Night Shift','Ночная смена',[
    ticket('rider','DSC',0,'sprinkles',59),
    ticket('tot','KFC',0,'ribbon',49,'fly'),
    ticket('dog','BSC',0,'bunHat',59,'clean'),
    ticket('duo','FSF',2,'spikes',55),
    ticket('prank','FCS',1,'straw',66,'repair',{jam:true}),
    ticket('visitor','BSS',2,'cherry',60),
  ]),
]

// On later weeks some regulars change their order, with a matching prop.
// Equivalent prep times. Keep the teaching pair, Mom and the officer fixed.
export const SPECIALS = {
  truck:['donut','ring'], dog:['kids','ribbon'], robber:['donut','sprinkles'],
  visitor:['soda','cupRoof'], rider:['burger','bunHat'],
}
