// Data for the engagement systems (src/progress.js): daily login streak, missions, frequent-flyer tiers,
// cosmetics, shop item effects, hidden snow globes and the destination of the week.
// Every price here is in coins: nothing is ever sold for Gems/Robux (root CLAUDE.md).

// Daily login: day 1..7 of the streak (then it starts the 7-day cycle again, the streak keeps counting).
export const DAILY_REWARDS = [50, 75, 100, 150, 200, 250, 400]
export const DAILY_XP = 15

// Frequent-flyer tiers (keep the thresholds in step with the backend's badges.ts).
// landing: % extra coins on arrival. Perks are read through progress.perk(name).
export const TIERS = [
  { id: 'bronze', name: 'Bronze', xp: 0, color: '#c98a52', landing: 0, perks: ['Earn flyer points on every trip'] },
  { id: 'silver', name: 'Silver', xp: 600, color: '#c9d3df', landing: 10, perks: ['+10% landing coins', 'Silver name tag'] },
  { id: 'gold', name: 'Gold', xp: 2000, color: '#ffcf4a', landing: 20, perks: ['+20% landing coins', 'Business class half price', 'Free First Class Lounge day pass', 'Gold name tag'] },
  { id: 'platinum', name: 'Platinum', xp: 5000, color: '#8fe8ff', landing: 30, perks: ['+30% landing coins', 'Free Premium upgrade on every flight', 'Business class half price', 'Free lounge passes and suites', 'Platinum name tag'] },
]
export const XP = { flight: 60, newStamp: 80, daily: 40, weekly: 150, globe: 10, postcard: 25, earlyBird: 10, tour: 20, buddy: 15 }

// Cabin classes picked at the kiosk. Premium: premium menu (tier 2) and +25 landing coins. Business: the
// business pods, the full menu, +50 landing coins.
export const CABINS = [
  { id: 'economy', name: 'Economy', price: 0, sub: 'Any economy seat, economy menu' },
  { id: 'premium', name: 'Premium Economy', price: 300, sub: 'Premium menu, +25 coins on landing', landing: 25 },
  { id: 'business', name: 'Business', price: 750, sub: 'Business pods, full menu, +50 coins on landing', landing: 50 },
]

// Missions. kind = the tracked event; n = target; uniq = count distinct values (data.key) only.
export const DAILY_MISSIONS = [
  { id: 'fly1', kind: 'flight', n: 1, text: 'Complete a flight', coins: 80 },
  { id: 'eat-air', kind: 'food', n: 1, text: 'Grab food or a drink at the airport', coins: 60 },
  { id: 'shop2', kind: 'purchase', n: 2, text: 'Buy 2 things in airport shops', coins: 70 },
  { id: 'belt2', kind: 'belt', n: 2, text: 'Buckle up in time twice', coins: 60 },
  { id: 'meal', kind: 'meal', n: 1, text: 'Finish a meal on board', coins: 60 },
  { id: 'arcade1', kind: 'arcade', n: 1, text: 'Reach the goal in a seat-screen game', coins: 70 },
  { id: 'photo1', kind: 'photo', n: 1, text: 'Take a photo in photo mode', coins: 50 },
  { id: 'globe3', kind: 'globe', n: 3, text: 'Find 3 hidden snow globes', coins: 90 },
  { id: 'early1', kind: 'early', n: 1, text: 'Board early (walk to the gate in the first 40 s)', coins: 80 },
  { id: 'relax', kind: 'massage', n: 1, text: 'Enjoy a massage before your flight', coins: 60 },
  { id: 'souvenir', kind: 'city-shop', n: 1, text: 'Buy a souvenir in a destination city', coins: 70 },
  { id: 'tour1', kind: 'tour', n: 1, text: 'Finish a city sprint tour', coins: 80 },
]
export const WEEKLY_MISSIONS = [
  { id: 'fly5', kind: 'flight', n: 5, text: 'Complete 5 flights', coins: 400 },
  { id: 'cities3', kind: 'flight', uniq: true, n: 3, text: 'Land in 3 different cities', coins: 450 },
  { id: 'globe10', kind: 'globe', n: 10, text: 'Find 10 hidden snow globes', coins: 500 },
  { id: 'shop8', kind: 'purchase', n: 8, text: 'Buy 8 things in shops', coins: 350 },
  { id: 'arcade3', kind: 'arcade', n: 3, text: 'Reach a seat-screen goal 3 times', coins: 400 },
  { id: 'buddy', kind: 'buddy', n: 1, text: 'Fly on the same plane as another player', coins: 400 },
  { id: 'dotw', kind: 'dotw', n: 2, text: 'Fly to the Destination of the Week twice', coins: 450 },
  { id: 'tour3', kind: 'tour', n: 3, text: 'Finish 3 city sprint tours', coins: 400 },
]
export const DAILY_COUNT = 3
export const WEEKLY_COUNT = 2

// Cosmetics (coins only). slot: bag (suitcase colour), trail (footstep particles, seen by others), tag (name
// tag style, seen by others). season: months (0-11) when a limited item is on sale; owned ones stay forever.
export const COSMETICS = [
  { id: 'bag-classic', slot: 'bag', name: 'Classic green case', price: 0, color: '#1f8a4c', desc: 'The one you started with' },
  { id: 'bag-navy', slot: 'bag', name: 'Navy hard case', price: 250, color: '#1d3566', desc: 'Smart and sturdy' },
  { id: 'bag-sunset', slot: 'bag', name: 'Sunset orange case', price: 300, color: '#f2762e', desc: 'Easy to spot on the belt' },
  { id: 'bag-pink', slot: 'bag', name: 'Bubblegum case', price: 300, color: '#ff6fb1', desc: 'Sweet and loud' },
  { id: 'bag-gold', slot: 'bag', name: 'Golden case', price: 1200, color: '#e8b931', desc: 'For high flyers' },
  { id: 'bag-candy', slot: 'bag', name: 'Candy cane case', price: 600, color: '#d6232e', desc: 'Festive limited edition', season: [11, 0] },
  { id: 'trail-none', slot: 'trail', name: 'No trail', price: 0, desc: 'Just footsteps' },
  { id: 'trail-sparkle', slot: 'trail', name: 'Sparkle trail', price: 450, color: '#ffe680', desc: 'Glittering steps' },
  { id: 'trail-hearts', slot: 'trail', name: 'Heart trail', price: 500, color: '#ff5f8f', desc: 'Spread the love' },
  { id: 'trail-jet', slot: 'trail', name: 'Jet stream', price: 900, color: '#9fe3ff', desc: 'Contrails behind you' },
  { id: 'trail-snow', slot: 'trail', name: 'Snowflake trail', price: 700, color: '#ffffff', desc: 'Festive limited edition', season: [11, 0, 1] },
  { id: 'tag-plain', slot: 'tag', name: 'Plain name tag', price: 0, desc: 'Shows your flyer tier colour' },
  { id: 'tag-star', slot: 'tag', name: 'Star name tag', price: 350, icon: '★', color: '#ffd23b', desc: 'A gold star by your name' },
  { id: 'tag-plane', slot: 'tag', name: 'Pilot name tag', price: 400, icon: '✈', color: '#7fd0ff', desc: 'Wings by your name' },
  { id: 'tag-globe', slot: 'tag', name: 'Explorer name tag', price: 800, icon: '◉', color: '#7ee08a', desc: 'For globe hunters' },
  { id: 'tag-holly', slot: 'tag', name: 'Holly name tag', price: 500, icon: '❄', color: '#ff7a7a', desc: 'Festive limited edition', season: [11, 0] },
]
export const DEFAULT_EQUIPPED = { bag: 'bag-classic', trail: 'trail-none', tag: 'tag-plain' }

// What shop items do. Consumables (food, drinks, sweets) are used straight away and give a short buff;
// gear (gadgets, books, souvenirs) stays in the hotbar and gives a lasting perk.
// buff: speed (walk + sprint), jump, turbo (sprint only, stronger). secs = duration.
export const BUFFS = {
  speed: { label: 'Sugar rush', icon: '🍬', mul: 1.2, secs: 90, desc: 'Walk and run 20% faster' },
  jump: { label: 'Bubbly', icon: '🫧', mul: 1.3, secs: 75, desc: 'Jump 30% higher' },
  turbo: { label: 'Caffeine', icon: '☕', mul: 1.35, secs: 60, desc: 'Sprint 35% faster' },
  fed: { label: 'Well fed', icon: '🍽️', mul: 1.12, secs: 150, desc: 'Walk 12% faster and jump 12% higher' },
  relaxed: { label: 'Relaxed', icon: '💆', mul: 1.15, secs: 180, desc: 'Walk 15% faster' },
}
// Matched in order against "<item id> <item name>" (lowercase); first hit wins.
export const CONSUMABLE_RULES = [
  [/latte|coffee|espresso|cappuccino/, 'turbo'],
  [/juice|soda|punch|mocktail|cola|sparkling|smoothie|water/, 'jump'],
  [/candy|choc|lolly|gum|fudge|cookie|gingerbread|croissant|cake|mints|popcorn|muffin|donut|sweet|gelato|shortbread/, 'speed'],
  [/tea|cocoa/, 'speed'],
  [/sandwich|pizza|burger|fries|sushi|ramen|noodle|buffet|snack|plate|salad|soup|pasta|curry|meal|bowl|wrap|bagel|hotdog|hot dog/, 'fed'],
]
// Shops whose items are all consumable (anything matching no rule there counts as a meal).
export const FOOD_SHOPS = ['shop-cafe', 'shop-sweet', 'cafe', 'sushi', 'bar', 'pizza', 'kitchen']
// Gear perks by item id (any shop). Each perk counts once however many you own.
export const GEAR_PERKS = {
  buds: { perk: 'screen2x', text: 'Seat-screen prizes x2' },
  headphones: { perk: 'screen2x', text: 'Seat-screen prizes x2' },
  guide: { perk: 'radar', text: 'Snow globe radar: shows the nearest globe' },
  tablets: { perk: 'steady', text: 'Turbulence never knocks you over' },
  plaster: { perk: 'steady', text: 'Turbulence never knocks you over' },
  pillow: { perk: 'rested', text: '+20 coins every landing' },
  charger: { perk: 'charged', text: '+5 coins every photo (once per flight)' },
  teddy: { perk: 'lucky', text: 'Lucky charm: +10% landing coins' },
  plush: { perk: 'lucky', text: 'Lucky charm: +10% landing coins' },
  plane: { perk: 'lucky', text: 'Lucky charm: +10% landing coins' },
  globe: { perk: 'lucky', text: 'Lucky charm: +10% landing coins' },
  scarf: { perk: 'warm', text: 'Warm: 15% faster in snowy cities' },
  hat: { perk: 'warm', text: 'Warm: 15% faster in snowy cities' },
  gloves: { perk: 'warm', text: 'Warm: 15% faster in snowy cities' },
  adapter: { perk: 'adapter', text: 'Souvenir shops in cities are 10% cheaper' },
}

// Hidden snow globes (48 total: keep the backend's "globe-master" badge in step). area: where they show.
// City spots are offsets from CITY_SITE, mirrored per city (see collectibles.js).
export const GLOBES = {
  land: [[-20, 0, 14], [23, 0, 14.5], [-30, 0, -36], [30, 0, -36], [0, 0, -47], [-40, 7.2, -45], [40, 7.2, -45], [-34, 0, 24]],
  air: [[0, 7.2, -80], [-14, 7.2, -96], [14, 7.2, -102], [0, 7.2, -116], [-18.5, 7.2, -148.5], [0, 7.2, -160], [20, 7.2, -186], [-19, 7.2, -196], [-28, 7.2, -232], [28, 7.2, -248], [-24, 7.2, -258], [0, 7.2, -240]],
  cabin: [[1000, 0, 13.5], [1000, 0, 5], [1000, 0, -5.5], [1000, 0, 30]],
  city: [[-14, -20], [-1.5, 35], [1.5, 95], [-1.5, 150]],
}
export const CITY_CODES = ['NPL', 'CDG', 'FCO', 'EDI', 'LAP', 'KEF']
export const SNOWY = ['NPL', 'LAP', 'KEF', 'EDI']

// City souvenirs (city stall). Prices in coins.
export const CITY_SOUVENIRS = {
  NPL: [['elf-hat', 'Elf hat', 60], ['reindeer', 'Reindeer plush', 90], ['cocoa', 'Mug of cocoa', 30]],
  CDG: [['beret', 'Beret', 70], ['mini-eiffel', 'Mini Eiffel Tower', 90], ['croissant', 'Croissant', 30]],
  FCO: [['gelato', 'Gelato', 30], ['mini-colosseum', 'Mini Colosseum', 90], ['espresso', 'Espresso', 25]],
  EDI: [['tartan', 'Tartan scarf', 80], ['shortbread', 'Shortbread tin', 45], ['bagpipe', 'Toy bagpipes', 90]],
  LAP: [['husky', 'Husky plush', 90], ['mittens', 'Reindeer mittens', 60], ['berry-juice', 'Hot berry juice', 30]],
  KEF: [['puffin', 'Puffin plush', 90], ['wool', 'Wool sweater', 110], ['hotdog', 'Icelandic hot dog', 30]],
}
// City sprint tour: rings up the street (offsets from CITY_SITE, y above the road), par times in seconds.
export const TOUR = { rings: [[0, 8], [-1.5, 38], [1.5, 68], [-1.5, 98], [1.5, 128], [0, 152]], gold: 17, limit: 30, coins: 40, goldCoins: 80 }

// Fly-with-others bonus: coins per other player on board (capped).
export const BUDDY = { coins: 20, max: 5 }
// Boarding: board within the first `earlySecs` of boarding (walking, not the teleport) for a bonus;
// miss the doors and rebook (coins) or fly standby (free, longer wait).
export const BOARDING = { earlySecs: 40, earlyCoins: 30, doorsSecs: 120, rebookCoins: 60, rebookWait: 30, standbyWait: 120 }
// Destination of the week: x2 landing coins.
export const DOTW_MULT = 2
// Coins for each snow globe found (postcards pay 40, see progress.collect).
export const COINS_GLOBE = 15
