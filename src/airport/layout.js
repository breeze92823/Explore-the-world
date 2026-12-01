// Every position in the airport lives here (metres: +X east, +Z south, +Y up). The terminal runs
// along X with its glass front at z = 0 (landside, road to the south) and its back wall at z = zB.
// Phase 2 (airside, after security) hooks onto SECURITY_EXIT and AIRSIDE_DOOR.

export const T = {
  x0: -48,
  x1: 48,
  zF: 0, // glass front
  zB: -66.5, // back wall
  H: 14, // roof height
  UP: 7.2, // upper (departures / security) floor height
  slab: 0.6, // thickness of the upper floor
  mezzZ: -38.5, // front edge of the upper floor; escalators land here
}

export const FORECOURT = { pavementZ: 9, roadZ0: 9, roadZ1: 29, parkZ: 29 }
export const SPAWN_POINT = { x: -34, y: 0.05, z: 19, facing: Math.PI }
export const DOORS = [-26, 0, 26] // x of the three entrances, each 6 m wide
export const DOOR_W = 6

// Escalator bank (tread 2.2 m so the 1.5 m wide player capsule rides it with room to spare).
export const ESC = {
  xs: [-3, 0, 3],
  dirs: ['up', 'down', 'up'],
  zBottom: -26,
  zTop: T.mezzZ,
  tread: 2.2,
  wall: 0.4,
  speed: 0.75, // m/s along the slope
}
export const STAIRS = { x: 9.2, w: 3.4, zBottom: -25, zTop: T.mezzZ }

// Check-in
export const KIOSK_Z = -14
export const KIOSK_XS = [-27, -23, -19, -15, -11, 11, 15, 19, 23, 27]
export const DESK_SIDES = [
  { x: -42, facing: 1 }, // west bank, desks face east
  { x: 42, facing: -1 },
]
export const DESK_ZS = [-8, -13.5, -19, -24.5, -30] // desk centres along each bank
export const INFO_DESK = { x: -14, z: -5 }

// Shops under the upper floor (ground level), storefronts face the concourse at z = SHOP_FRONT_Z
export const SHOP_FRONT_Z = -54
export const SHOPS = [
  { id: 'cafe', name: 'Brew & Bean', x: -39, w: 14 },
  { id: 'news', name: 'Page Turner', x: -24, w: 14 },
  { id: 'sweet', name: 'Sugar Plum', x: -9, w: 14 },
  { id: 'gift', name: 'Saltmere Gifts', x: 9, w: 14 },
  { id: 'tech', name: 'Gadget Hub', x: 24, w: 14 },
  { id: 'pharm', name: 'Travel Essentials', x: 39, w: 14 },
]

// Security (upper level)
export const LANE_W = 9
export const LANE_XS = [-22.5, -13.5, -4.5, 4.5, 13.5, 22.5]
export const OPEN_LANES = 3 // lanes 1-3 open, 4-6 "open soon"
export const SEC = {
  queueZ: -40,
  checkZ: -46, // boarding pass podiums
  trayZ: -48.8, // where the passenger stands to load the tray
  scannerZ0: -50,
  scannerZ1: -55,
  archZ: -52.5,
  collectZ: -57,
  exitZ: -60,
}
export const SECURITY_EXIT = { x: 0, y: T.UP, z: -63 } // phase 2 picks the player up here
export const AIRSIDE_DOOR = { x: 0, z: T.zB }

export const GAME = {
  startCoins: 500,
  boardingSeconds: 180,
  cruiseSeconds: 45, // s of cruise after take-off before the landing
  landingSeconds: 14, // s of descent + touchdown cinematic
  arrivalReward: 100, // coins for landing
  airportName: 'Saltmere Airport',
  country: 'Saltmere',
}
export const FLIGHTS = [
  { code: 'CC101', dest: 'North Pole', city: 'NPL', airline: 'Candy Cane Air', gate: '1', time: '09:15' },
  { code: 'PJ220', dest: 'Paris', city: 'CDG', airline: 'ParisJet', gate: '2', time: '09:40' },
  { code: 'RJ330', dest: 'Rome', city: 'FCO', airline: 'RomaJet', gate: '3', time: '10:05' },
  { code: 'TA440', dest: 'Edinburgh', city: 'EDI', airline: 'Tarton Air', gate: '4', time: '10:30' },
  { code: 'SF550', dest: 'Lapland', city: 'LAP', airline: 'Snowfall Air', gate: '5', time: '10:55' },
  { code: 'NA660', dest: 'Reykjavik', city: 'KEF', airline: 'Northern Air', gate: '6', time: '11:20' },
]
