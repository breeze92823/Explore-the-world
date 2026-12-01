import { Mesh, OctahedronGeometry, SphereGeometry } from 'three'
import { SHOPS, SHOP_FRONT_Z, T } from './layout.js'
import { bevelBox, bins, box, ball, col, cyl, dropGroups, mat, placeSign, textSign } from './kit.js'

// Landside shops under the upper floor: a storefront with sign, shelves of products, display
// tables, a counter with till, and staff. Each shop registers a shop interactable (prices in coins).
const ZB = T.zB + 0.4
const D = SHOP_FRONT_Z - ZB // depth (negative direction)

const CATALOG = {
  cafe: { sign: '#3b2a1c', fg: '#f3d59a', items: [
    ['latte', 'Latte', 35, 'Silky espresso with steamed milk'], ['choc', 'Hot chocolate', 40, 'With marshmallows'],
    ['croissant', 'Butter croissant', 30, 'Warm and flaky'], ['gingerbread', 'Gingerbread cookie', 25, 'Festive favourite'],
    ['sandwich', 'Turkey sandwich', 60, 'Cranberry and turkey'], ['juice', 'Orange juice', 30, 'Freshly squeezed'] ] },
  news: { sign: '#1c2d4a', fg: '#ffffff', items: [
    ['mag', 'Travel magazine', 25, 'Glossy and light'], ['novel', 'Paperback novel', 55, 'A page-turner for the flight'],
    ['guide', 'City guide', 70, 'Pocket-size guide'], ['puzzle', 'Crossword book', 30, 'Pen included'], ['news', 'Daily newspaper', 15, 'Fresh today'] ] },
  sweet: { sign: '#a0285d', fg: '#ffe9f2', items: [
    ['candy', 'Candy cane pack', 20, 'Peppermint classics'], ['choc', 'Chocolate box', 90, 'Assorted truffles'],
    ['gum', 'Gummy bears', 25, 'Chewy and fruity'], ['lolly', 'Giant lollipop', 35, 'Rainbow swirl'], ['fudge', 'Fudge tin', 75, 'Handmade fudge'] ] },
  gift: { sign: '#6e1018', fg: '#ffe0a8', items: [
    ['teddy', 'Plush polar bear', 90, 'Soft and snuggly'], ['globe', 'Snow globe', 110, 'Saltmere skyline'],
    ['mug', 'Souvenir mug', 45, 'Saltmere Airport'], ['magnet', 'Fridge magnet', 20, 'Tiny and cute'], ['scarf', 'Wool scarf', 120, 'Warm and festive'] ] },
  tech: { sign: '#10141c', fg: '#6cf0ff', items: [
    ['buds', 'Wireless earbuds', 220, 'Noise cancelling'], ['charger', 'Power bank', 130, '20,000 mAh'],
    ['cable', 'Charging cable', 40, 'Braided, 2 m'], ['adapter', 'Travel adapter', 65, 'Works worldwide'], ['pillow', 'Neck pillow', 70, 'Memory foam'] ] },
  pharm: { sign: '#117a62', fg: '#ffffff', items: [
    ['water', 'Water bottle', 20, 'Still, 500 ml'], ['mints', 'Travel mints', 15, 'Fresh breath'],
    ['plaster', 'First aid kit', 60, 'Compact kit'], ['sun', 'Lip balm', 25, 'Cold weather care'], ['wipes', 'Hand sanitiser', 20, 'Pocket size'] ] },
}
const PALETTES = {
  cafe: ['#c9a27a', '#8a5a3c', '#e8d5b5', '#a33a2a'],
  news: ['#d33', '#27a', '#2a7', '#e92', '#fff', '#a3c'],
  sweet: ['#ff5fa8', '#ffd13c', '#5fd3ff', '#8f5fff', '#ff8a3c', '#5fe08a'],
  gift: ['#d01f2e', '#0f5a2e', '#e8c15a', '#fff', '#6e4cc0'],
  tech: ['#222', '#444', '#999', '#33d4ff', '#fff'],
  pharm: ['#fff', '#8be', '#3a9', '#f66', '#eee'],
}

function shelves(x, z, len, yaw, shop, rows = 4) {
  // a unit running along z (yaw 0) or along x (yaw ≠ 0); products are small coloured boxes
  const pal = PALETTES[shop].map((c) => c)
  const along = yaw === 0 ? 'z' : 'x'
  const w = along === 'z' ? 0.5 : len
  const d = along === 'z' ? len : 0.5
  bevelBox(w, 3, d, 'charcoal', x, 1.5, z, { cast: true, col: true, r: 0.03 })
  for (let r = 0; r < rows; r++) {
    const y = 0.5 + r * 0.62
    box(w + 0.02, 0.05, d + 0.02, 'oak', x, y, z)
    const n = Math.floor(len / 0.42)
    for (let i = 0; i < n; i++) {
      const o = -len / 2 + 0.25 + i * 0.42
      const col2 = pal[(i * 3 + r * 5) % pal.length]
      const m = bins.flat
      const h = 0.22 + ((i * 7 + r) % 3) * 0.06
      const bx = along === 'z' ? x : x + o
      const bz = along === 'z' ? z + o : z
      const b = new Mesh(boxG(0.3, h, 0.3), colMat(col2))
      b.position.set(bx, y + 0.03 + h / 2, bz)
      m.add(b)
    }
  }
}
const _g = new Map()
import { BoxGeometry, MeshStandardMaterial } from 'three'
function boxG(w, h, d) {
  const k = `${w}|${h}|${d}`
  if (!_g.has(k)) _g.set(k, dropGroups(new BoxGeometry(w, h, d), [3])) // products stand on a shelf: no underside
  return _g.get(k)
}
const _m = new Map()
function colMat(c) {
  if (!_m.has(c)) _m.set(c, new MeshStandardMaterial({ color: c, roughness: 0.55 }))
  return _m.get(c)
}

function counter(x, z, w, shop) {
  bevelBox(w, 1.05, 1.0, 'oak', x, 0.525, z, { cast: true, col: true, r: 0.04 })
  bevelBox(w + 0.1, 0.06, 1.1, 'black', x, 1.08, z, { r: 0.02 })
  box(0.4, 0.3, 0.4, 'charcoal', x - w / 4, 1.26, z)
  box(0.3, 0.02, 0.2, 'green_led', x - w / 4, 1.42, z - 0.1)
  if (shop === 'cafe') {
    box(0.9, 0.55, 0.6, 'steelLight', x + w / 4, 1.38, z - 0.1, { cast: true })
    box(0.7, 0.04, 0.4, 'black', x + w / 4, 1.12, z + 0.2)
    for (let i = 0; i < 4; i++) cyl(0.07, 0.12, 'white', x - 1 + i * 0.3, 1.17, z + 0.25, { seg: 8 })
    box(1.6, 0.5, 0.5, 'white', x + 0.0, 1.35, z + 0.15)
    for (let i = 0; i < 5; i++) ball(0.12, ['xmasRed', 'oak', 'cream'][i % 3], x - 0.7 + i * 0.35, 1.52, z + 0.15, { sy: 0.6 })
  }
}

function shop(scene, ctx, def, i) {
  const cat = CATALOG[def.id]
  const cx = def.x
  const w = def.w
  const x0 = cx - w / 2
  const x1 = cx + w / 2
  const zf = SHOP_FRONT_Z
  const zb = ZB
  const zm = (zf + zb) / 2
  const depth = zf - zb // positive
  // side partition (left wall of every shop, right wall of the last)
  box(0.3, T.UP - T.slab, depth, 'wall', x0, (T.UP - T.slab) / 2, zm, { cast: true, col: true })
  if (i === SHOPS.length - 1) box(0.3, T.UP - T.slab, depth, 'wall', x1, (T.UP - T.slab) / 2, zm, { cast: true, col: true })
  // storefront: two solid-ish wings with glass, 5 m open entrance
  for (const sd of [-1, 1]) {
    const fx = cx + sd * (2.5 + (w / 2 - 2.5) / 2)
    const fw = w / 2 - 2.5
    box(fw, 1.0, 0.25, 'woodDark', fx, 0.5, zf, { cast: true, col: true })
    box(fw, 2.34, 0.06, 'glass', fx, 2.15, zf) // 2 cm into the wood sill and the steel header (was flush with both)
    box(fw, 0.1, 0.28, 'steelLight', fx, 3.35, zf)
    box(0.12, 3.4, 0.2, 'steelLight', cx + sd * 2.5, 1.7, zf)
    colBox2(fx - fw / 2, 0, zf - 0.15, fx + fw / 2, 3.4, zf + 0.15)
  }
  box(w, 1.6, 0.3, 'charcoal', cx, T.UP - T.slab - 1.5 + 0.2 - 0.3, zf, { cast: true })
  // sign
  const s = textSign(def.name, Math.min(7.5, w - 1.5), 0.95, { bg: cat.sign, fg: cat.fg, size: 0.55, border: cat.fg })
  placeSign(s, cx, 4.45, zf + 0.2, 0, scene)
  // warm light fins in the ceiling
  for (const lz of [zf - 2, zf - 6, zf - 10]) box(w - 1, 0.06, 0.4, 'light', cx, T.UP - T.slab - 0.06, lz)
  // floor panel colour change
  box(w - 0.4, 0.02, depth, def.id === 'cafe' ? 'woodDark' : 'carpetBlue', cx, 0.06, zm)
  // shelves on the side walls and back wall
  shelves(x0 + 0.5, zm - 1.5, depth - 5, 0, def.id, 4)
  shelves(x1 - 0.5, zm - 1.5, depth - 5, 0, def.id, 4)
  shelves(cx, zb + 0.5, w - 6, 1, def.id, 4)
  // counter + staff
  counter(cx - 3, zb + 2.6, 4.2, def.id)
  // island display tables
  for (const dx of [-2.2, 2.2]) {
    bevelBox(2.4, 0.9, 1.4, 'oak', cx + dx, 0.45, zm + 1.2, { cast: true, col: true, r: 0.04 })
    for (let k = 0; k < 6; k++) {
      const h = 0.2 + (k % 3) * 0.06
      const p = new Mesh(boxG(0.34, h, 0.3), colMat(PALETTES[def.id][k % PALETTES[def.id].length]))
      p.position.set(cx + dx - 0.85 + k * 0.34, 0.9 + h / 2, zm + 1.2 + ((k % 2) - 0.5) * 0.4)
      bins.flat.add(p)
    }
  }
  if (def.id === 'cafe') {
    for (const [tx, tz] of [[cx + 4.5, zm + 2], [cx + 4.5, zm - 1.5], [cx - 4.8, zm + 3.5]]) {
      cyl(0.5, 0.05, 'white', tx, 0.76, tz, { seg: 14 })
      cyl(0.05, 0.74, 'black', tx, 0.38, tz, { seg: 8 })
      col(0.5, 0.4, 0.5, tx, 0.4, tz)
      for (const a of [0, 2, 4]) box(0.38, 0.05, 0.38, 'xmasRed', tx + Math.cos(a) * 0.85, 0.46, tz + Math.sin(a) * 0.85)
    }
  }
  ctx.npcs.push({ type: 'staff', x: cx - 3, z: zb + 1.7, yaw: 0, uniform: ['green', 'red', 'blue', 'brown', 'navy', 'white'][i % 6], hat: true, line: `Welcome to ${def.name}! Take a look around.`, role: 'shop' })
  ctx.shops.push({ id: `shop-${def.id}`, name: def.name, kind: 'shop', x: cx - 3, y: 1.3, z: zb + 3.7, items: cat.items.map(([id, name, price, desc]) => ({ id, name, price, desc })) })
  ctx.interactables.push({ id: `shopi-${def.id}`, kind: 'shop', shopId: `shop-${def.id}`, x: cx - 3, y: 1.3, z: zb + 3.9, radius: 2.6, verb: def.id === 'cafe' ? 'Order' : 'Browse', object: def.name })
}
import { colBox as colBox2 } from './kit.js'

export function buildShops(scene, ctx) {
  SHOPS.forEach((def, i) => shop(scene, ctx, def, i))
  // wayfinding sign above the concourse
  const s = textSign('Shops and Cafe', 6, 0.8, { size: 0.55, arrow: null })
  placeSign(s, 0, 5.6, -44, 0, scene)
  // benches in the concourse
  for (const x of [-30, -16, 0, 16, 30]) {
    bevelBox(2.2, 0.1, 0.6, 'wood', x, 0.5, -49, { col: true, r: 0.02 })
    bevelBox(2.2, 0.5, 0.08, 'wood', x, 0.8, -49.3, { r: 0.02 })
    box(0.1, 0.48, 0.5, 'steel', x - 1, 0.24, -49)
    box(0.1, 0.48, 0.5, 'steel', x + 1, 0.24, -49)
  }
}
