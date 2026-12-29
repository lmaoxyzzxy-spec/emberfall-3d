'use strict';
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { TAU, clamp, lerp, lerpAngle, angDiff, rand, randi, pick, $, el, ico, SFX } from './core.js';
import { CLASSES, ENEMIES, RARITY, ARMOR_NAMES, CHARM_NAMES, EPITHETS, QUESTS, NPCS } from './data.js';
import { createTextures, createSkyDome } from './textures.js';
import { buildWorld, getHeight, getZone, revealMap, rebuildMapFog, VILLAGE, CAMPFIRE, GATE, ARENA, WATER_Y } from './world3d.js';
import { createHeroModel, updateHeroWeaponVisual, createNpcModel, createEnemyModel, animateHumanoid, animateEnemy } from './models3d.js';
import { createUI } from './ui.js';

const INV_MAX = 24, MAX_UPG = 5;
const G = {
  state: 'loading', t: 0, time: 45, p: null, enemies: [], projs: [], tele: [], parts: [], fx: [], pickups: [], texts: [],
  npcs: [], delayed: [], respawns: [], shake: 0, hitstop: 0, flags: {}, boss: null, bossActive: false, shop: [], shopLvl: 0,
  zoneId: 3, interact: null, touch: false, flash: 0,
  stats: { crits: 0, maxHit: 0, goldEarned: 0, chests: 0, upgrades: 0, deaths: 0 },
  settings: { timeMode: 'dusk', bloom: true, shake: true, fps: false },
};
let renderer, scene, camera, composer, bloomPass, sky, hemiLight, sunLight, heroLight, tex, world;
let reticle, compassMesh;
let camYaw = 0.55, camPitch = 0.68, camDist = 20.5, camFocus = new THREE.Vector3(VILLAGE.x, 1.5, VILLAGE.z);
const later = (sec, fn) => G.delayed.push({ t: sec, fn });
const xpNeed = (L) => Math.floor(30 * Math.pow(L, 1.58));
const itemValue = (it) => Math.round((10 + it.ilvl * 6) * (1 + it.rar * 1.1) * (1 + (it.upg || 0) * 0.35));
const upgradeCost = (it) => Math.round((30 + it.ilvl * 12 + it.rar * 22) * Math.pow(1.65, it.upg || 0));
const price = (it) => Math.round(it.value * 1.25);
const sellP = (it) => Math.max(1, Math.round(it.value * 0.42));
const addShake = (n) => { if (G.settings.shake) G.shake = Math.max(G.shake, n); };

/* ----- Vật phẩm & Chỉ số ----- */
function rollRarity(bias = 0) {
  const w = [58, 27, 10.5, 3.8, 0.7].map((v, i) => (i ? v * (1 + bias * 0.9) : Math.max(5, v - bias * 12)));
  let r = Math.random() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < 5; i++) { r -= w[i]; if (r <= 0) return i; }
  return 0;
}
function itemStats(it) {
  const m = 1 + (it.upg || 0) * 0.18;
  return {
    atk: Math.round((it.atk || 0) * m), def: Math.round((it.def || 0) * m),
    hp: Math.round((it.hp || 0) * m), mp: Math.round((it.mp || 0) * m),
    crit: (it.crit || 0) * (1 + (it.upg || 0) * 0.1),
    spd: +((it.spd || 0) * (1 + (it.upg || 0) * 0.1)).toFixed(2),
    aspd: (it.aspd || 0) * (1 + (it.upg || 0) * 0.1),
  };
}
function makeItem(slot, ilvl, rar, cls) {
  cls = cls || (G.p ? G.p.cls : 'warrior');
  const c = CLASSES[cls];
  if (rar === undefined || rar === null) rar = rollRarity(0);
  const it = { id: Math.random().toString(36).slice(2), slot, rar, ilvl, upg: 0, atk: 0, def: 0, hp: 0, mp: 0, crit: 0, spd: 0, aspd: 0 };
  const mult = 1 + rar * 0.3, tier = Math.min(4, Math.floor(ilvl / 3));
  if (slot === 'weapon') {
    it.name = c.weapons[tier]; it.icon = c.wicon;
    it.atk = Math.round((3 + ilvl * 2.2) * mult * rand(0.92, 1.08));
    if (rar >= 1) it.crit = +(rand(0.01, 0.022) * rar).toFixed(3);
    if (rar >= 3) it.aspd = +(0.05 * (rar - 2)).toFixed(2);
  } else if (slot === 'armor') {
    it.name = ARMOR_NAMES[tier]; it.icon = 'armor';
    it.def = Math.round((2 + ilvl * 1.35) * mult * rand(0.92, 1.08));
    if (rar >= 1) it.hp = Math.round(ilvl * 3.4 * rar);
    if (rar >= 3) it.spd = 0.3 * (rar - 2);
  } else {
    it.name = pick(CHARM_NAMES); it.icon = pick(['ring', 'amulet', 'charm']);
    ['hp', 'mp', 'crit', 'spd', 'atk', 'def'].sort(() => Math.random() - 0.5).slice(0, 1 + (rar >= 2 ? 1 : 0) + (rar >= 4 ? 1 : 0)).forEach((s) => {
      if (s === 'hp') it.hp = Math.round((ilvl * 4 + 10) * mult);
      if (s === 'mp') it.mp = Math.round((ilvl * 3 + 8) * mult);
      if (s === 'crit') it.crit = +(0.02 + 0.012 * (rar + 1)).toFixed(3);
      if (s === 'spd') it.spd = +(0.25 + rar * 0.14).toFixed(2);
      if (s === 'atk') it.atk = Math.round((ilvl * 0.9 + 2) * mult);
      if (s === 'def') it.def = Math.round((ilvl * 0.6 + 1) * mult);
    });
  }
  if (rar >= 2) it.name += ' ' + pick(EPITHETS);
  it.value = itemValue(it); return it;
}
const itemDisplayName = (it) => (it.upg ? `${it.name} +${it.upg}` : it.name);
function itemLines(it) {
  const s = itemStats(it), l = [];
  if (s.atk) l.push(`+${s.atk} Công`); if (s.def) l.push(`+${s.def} Thủ`);
  if (s.hp) l.push(`+${s.hp} Máu`); if (s.mp) l.push(`+${s.mp} Mana`);
  if (s.crit) l.push(`+${(s.crit * 100).toFixed(1)}% Bạo kích`);
  if (s.spd) l.push(`+${s.spd} Tốc chạy`); if (s.aspd) l.push(`+${Math.round(s.aspd * 100)}% Tốc đánh`);
  return l;
}
function recalc(p) {
  const c = CLASSES[p.cls], L = p.lvl, a = p.attr || (p.attr = { str: 0, agi: 0, int: 0, vit: 0 });
  const s = {
    atk: c.atk + (L - 1) * 2.2 + a.str * 2.2, def: c.def + (L - 1) + a.vit * 0.7,
    maxhp: c.hp + (L - 1) * 14 + a.vit * 16, maxmp: c.mp + (L - 1) * 4 + a.int * 8,
    crit: 0.06 + a.agi * 0.008, spd: c.speed + a.agi * 0.16, aspd: a.agi * 0.012, regen: c.mpRegen + a.int * 0.5,
  };
  for (const k of ['weapon', 'armor', 'charm']) {
    const it = p.eq[k]; if (!it) continue; const st = itemStats(it);
    s.atk += st.atk; s.def += st.def; s.maxhp += st.hp; s.maxmp += st.mp; s.crit += st.crit; s.spd += st.spd; s.aspd += st.aspd;
  }
  s.atk = Math.round(s.atk); s.def = Math.round(s.def); s.maxhp = Math.round(s.maxhp); s.maxmp = Math.round(s.maxmp);
  s.crit = Math.min(0.75, s.crit);
  p.s = s; p.hp = Math.min(p.hp, s.maxhp); p.mp = Math.min(p.mp, s.maxmp);
}
function addItem(it) { if (G.p.inv.length >= INV_MAX) return false; G.p.inv.push(it); return true; }
function upgradeItem(it) {
  if (!it || (it.upg || 0) >= MAX_UPG) return false;
  const cost = upgradeCost(it);
  if (G.p.gold < cost) { UI.toast('Không đủ vàng để cường hóa!', 'warn'); return false; }
  G.p.gold -= cost; it.upg = (it.upg || 0) + 1; it.value = itemValue(it); G.stats.upgrades++;
  recalc(G.p); syncWeapon(); SFX.play('forge');
  UI.toast(`Cường hóa thành công: <b style="color:${RARITY[it.rar].c}">${itemDisplayName(it)}</b>`, 'quest');
  burst3D(G.p.x, getHeight(G.p.x, G.p.z) + 1.4, G.p.z, 22, 0xffdd77, 7);
  saveGame(); return true;
}
function spendAttr(id) {
  const p = G.p; if (!p || p.attrPts <= 0) return;
  p.attr[id] = (p.attr[id] || 0) + 1; p.attrPts--;
  const ph = p.s.maxhp, pm = p.s.maxmp; recalc(p);
  p.hp += Math.max(0, p.s.maxhp - ph); p.mp += Math.max(0, p.s.maxmp - pm); SFX.play('ui');
}
function syncWeapon() { if (G.p && G.p.model) updateHeroWeaponVisual(G.p.model, G.p.eq.weapon); }
const weaponHex = (p) => (p.eq.weapon ? RARITY[p.eq.weapon.rar].hex : 0xdfe6f5);

/* ----- Hiệu ứng 3D (Particles, Slash, Ring, Lightning, Meteor) ----- */
const partGeo = new THREE.SphereGeometry(0.14, 6, 5);
function burst3D(x, y, z, n, colorHex, speed = 6, grav = -14, life = 0.55) {
  const mat = new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 1 });
  for (let i = 0; i < n && G.parts.length < 280; i++) {
    const m = new THREE.Mesh(partGeo, mat.clone());
    m.position.set(x, y, z);
    const a = rand(0, TAU), sp = rand(0.35, 1) * speed;
    const vx = Math.cos(a) * sp, vz = Math.sin(a) * sp, vy = rand(0.25, 1.05) * speed * 0.65;
    scene.add(m);
    G.parts.push({ mesh: m, vx, vy, vz, life: rand(0.55, 1) * life, max: life, grav, scale: rand(0.6, 1.6) });
  }
}
function addRingFx(x, z, maxR, dur, colorHex, yOff = 0.25) {
  const m = new THREE.Mesh(
    new THREE.RingGeometry(0.76, 1.0, 32),
    new THREE.MeshBasicMaterial({ color: colorHex, side: THREE.DoubleSide, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending })
  );
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, getHeight(x, z) + yOff, z);
  scene.add(m);
  G.fx.push({ kind: 'ring', mesh: m, maxR, t: 0, dur });
}
function addSlashFx(x, y, z, yaw, radius, colorHex, big = false) {
  const m = new THREE.Mesh(
    new THREE.RingGeometry(radius * 0.48, radius, 22, 1, -1.05, 2.1),
    new THREE.MeshBasicMaterial({ color: colorHex, side: THREE.DoubleSide, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending })
  );
  m.rotation.x = -Math.PI / 2;
  m.rotation.z = yaw - Math.PI / 2;
  m.position.set(x, y, z);
  if (big) m.scale.setScalar(1.22);
  scene.add(m);
  G.fx.push({ kind: 'slash', mesh: m, t: 0, dur: 0.22, startZ: m.rotation.z });
}
function addBoltFx(x, z, colorHex = 0xaad8ff) {
  const gy = getHeight(x, z);
  const pts = [];
  for (let i = 0; i <= 7; i++) {
    const f = i / 7;
    pts.push(new THREE.Vector3(x + (i === 0 || i === 7 ? 0 : rand(-1.1, 1.1)), gy + (1 - f) * 18, z + (i === 0 || i === 7 ? 0 : rand(-1.1, 1.1))));
  }
  const geo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 14, 0.22, 5, false);
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 1, blending: THREE.AdditiveBlending }));
  scene.add(m);
  const fl = new THREE.PointLight(colorHex, 30, 18); fl.position.set(x, gy + 2, z); scene.add(fl);
  G.fx.push({ kind: 'bolt', mesh: m, light: fl, t: 0, dur: 0.28 });
}
function addTele(x, z, r, dur, dmg, owner, opts = {}) {
  const gy = getHeight(x, z);
  const color = opts.color ?? (owner === 'e' ? 0xff4230 : 0x6ec0ff);
  const outer = new THREE.Mesh(new THREE.RingGeometry(r * 0.9, r, 32), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }));
  outer.rotation.x = -Math.PI / 2; outer.position.set(x, gy + 0.14, z); scene.add(outer);
  const inner = new THREE.Mesh(new THREE.CircleGeometry(r, 32), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.26, side: THREE.DoubleSide, depthWrite: false }));
  inner.rotation.x = -Math.PI / 2; inner.position.set(x, gy + 0.12, z); inner.scale.setScalar(0.01); scene.add(inner);
  let meteorMesh = null;
  if (opts.meteor) {
    meteorMesh = new THREE.Mesh(new THREE.DodecahedronGeometry(1.45, 0), new THREE.MeshStandardMaterial({ color: 0x3b1c12, emissive: 0xff6e20, emissiveIntensity: 2.2, roughness: 0.7 }));
    meteorMesh.position.set(x + 9, gy + 24, z - 6); scene.add(meteorMesh);
  }
  G.tele.push({ x, z, gy, r, t: 0, dur, dmg, owner, outer, inner, meteorMesh, ...opts });
}
function addText(x, y, z, text, color, crit = false) {
  const node = el('div', 'w-dmg' + (crit ? ' crit' : ''), text);
  if (!crit) node.style.color = color;
  $('#world-ui').appendChild(node);
  G.texts.push({ x, y, z, vy: crit ? 2.4 : 1.7, life: crit ? 1.0 : 0.8, max: crit ? 1.0 : 0.8, node, crit });
}

/* ----- Di chuyển & Va chạm 3D ----- */
function resolveMove(ent, dx, dz, r) {
  let nx = clamp(ent.x + dx, -56, 56), nz = clamp(ent.z + dz, -56, 56);
  let hit = Math.abs(ent.x + dx) > 56 || Math.abs(ent.z + dz) > 56;
  // tránh nước sâu hồ Lam (vẫn cho lội đầm lầy!)
  if (getHeight(nx, nz) < WATER_Y - 0.18 && getZone(nx, nz) !== 1) {
    if (getHeight(ent.x + dx, ent.z) >= WATER_Y - 0.18 || getZone(ent.x + dx, ent.z) === 1) nz = ent.z;
    else if (getHeight(ent.x, ent.z + dz) >= WATER_Y - 0.18 || getZone(ent.x, ent.z + dz) === 1) nx = ent.x;
    else { nx = ent.x; nz = ent.z; }
    hit = true;
  }
  for (let pass = 0; pass < 2; pass++) {
    for (const c of world.colliders) {
      const ox = nx - c.x, oz = nz - c.z, d = Math.hypot(ox, oz), minD = c.r + r;
      if (d < minD && d > 0.0001) { nx = c.x + (ox / d) * minD; nz = c.z + (oz / d) * minD; hit = true; }
    }
  }
  ent.x = nx; ent.z = nz;
  return hit;
}

/* ----- Người chơi ----- */
function clearHeroMesh() { if (G.p && G.p.model) scene.remove(G.p.model.root); }
function newPlayer(cls) {
  clearHeroMesh();
  const c = CLASSES[cls];
  const p = {
    cls, x: VILLAGE.x, z: VILLAGE.z + 4.4, kx: 0, kz: 0, r: 0.62, yaw: Math.PI, aimYaw: 0,
    lvl: 1, xp: 0, hp: c.hp, mp: c.mp, gold: 35, herbs: 0,
    potions: { hp: 3, mp: 1 }, inv: [], eq: { weapon: null, armor: null, charm: null }, quests: {}, kills: 0,
    attr: { str: 0, agi: 0, int: 0, vit: 0 }, attrPts: 0,
    cd: { atk: 0, q: 0, e: 0, r: 0, roll: 0, pot: 0 }, roll: 0, rollA: 0, invuln: 0, combo: 0, comboT: 0,
    flash: 0, alive: true, atkAnim: 0, spin: 0, leap: null, auraT: 0, nearFire: false, fireTick: 0, moving: false,
    model: createHeroModel(cls),
  };
  scene.add(p.model.root);
  G.p = p;
  p.eq.weapon = makeItem('weapon', 1, 0, cls);
  recalc(p); syncWeapon(); p.hp = p.s.maxhp; p.mp = p.s.maxmp;
  return p;
}
function addXp(n) {
  const p = G.p; p.xp += n;
  while (p.xp >= xpNeed(p.lvl)) {
    p.xp -= xpNeed(p.lvl); p.lvl++; p.attrPts += 3;
    recalc(p); p.hp = p.s.maxhp; p.mp = p.s.maxmp;
    UI.toast(`Lên cấp ${p.lvl}! +3 điểm tiềm năng`, 'level'); SFX.play('level');
    const py = getHeight(p.x, p.z);
    burst3D(p.x, py + 1.2, p.z, 34, 0xffe27a, 8, -6, 0.9);
    addRingFx(p.x, p.z, 6.2, 0.72, 0xffe27a);
    refreshShop(true);
  }
}
function hurtPlayer(dmg, sx, sz, kb = 8) {
  const p = G.p; if (!p.alive || p.invuln > 0 || p.roll > 0 || p.leap) return false;
  const real = Math.max(1, Math.round(dmg * (p.auraT > 0 ? 0.65 : 1) * 60 / (60 + p.s.def * 2.5)));
  p.hp -= real; p.invuln = 0.55; p.flash = 0.22; addShake(0.55); G.flash = 0.28;
  const a = Math.atan2(p.x - sx, p.z - sz); p.kx += Math.sin(a) * kb; p.kz += Math.cos(a) * kb;
  addText(p.x, getHeight(p.x, p.z) + 2.6, p.z, `-${real}`, '#ff6060');
  burst3D(p.x, getHeight(p.x, p.z) + 1.2, p.z, 10, 0xd83030, 5.5);
  SFX.play('hurt');
  if (p.hp <= 0) {
    p.hp = 0; p.alive = false; G.state = 'dead'; G.stats.deaths++; G.bossActive = false; SFX.play('death');
    setTimeout(() => UI.showDeath(), 880);
  }
  return true;
}
function respawnPlayer() {
  const p = G.p;
  p.alive = true; p.hp = p.s.maxhp; p.mp = p.s.maxmp; p.gold = Math.floor(p.gold * 0.9);
  p.x = VILLAGE.x; p.z = VILLAGE.z + 4.4; p.kx = p.kz = 0; p.invuln = 2; p.leap = null; p.roll = 0; p.auraT = 0;
  G.state = 'play'; spawnAllEnemies(); G.bossActive = false;
  UI.hideDeath(); saveGame();
}

/* ----- Kẻ địch & Boss 3D ----- */
function clearEnemies() {
  for (const e of G.enemies) { if (e.model) scene.remove(e.model.root); if (e.hpNode) e.hpNode.remove(); }
  G.enemies = [];
}
function spawnEnemy(type, x, z, lvl) {
  const d = ENEMIES[type]; lvl = lvl || randi(d.lvl[0], d.lvl[1]);
  const sc = 1 + 0.18 * (lvl - 1);
  const model = createEnemyModel(type);
  const y = getHeight(x, z); model.root.position.set(x, y, z); scene.add(model.root);
  let hpNode = null;
  if (type !== 'boss') {
    hpNode = el('div', 'w-hp' + (type === 'golem' ? ' golem' : ''), `<div class="wl">C${lvl}</div><div class="wb"><i></i></div>`);
    hpNode.style.display = 'none';
    $('#world-ui').appendChild(hpNode);
  }
  const e = {
    type, x, z, hx: x, hz: z, r: d.r, lvl, hp: d.hp * sc, maxhp: d.hp * sc, dmg: d.dmg * sc, speed: d.speed,
    state: 'idle', st: 0, t: rand(0, 10), seed: rand(0, 20), yaw: rand(0, TAU), kx: 0, kz: 0,
    flash: 0, stun: 0, slow: 0, burn: 0, burnTick: 0, dead: false, atkCd: rand(0.4, 1.5), hitCd: 0,
    wt: rand(1, 3), wa: rand(0, TAU), wm: false, sd: Math.random() < 0.5 ? 1 : -1, did: false, la: 0,
    showBar: 0, atkT: 2, phase: 1, lastPhase: 1, model, hpNode,
  };
  G.enemies.push(e); return e;
}
function spawnAllEnemies() {
  clearEnemies();
  for (const pr of G.projs) scene.remove(pr.mesh); G.projs = [];
  for (const t of G.tele) { scene.remove(t.outer); scene.remove(t.inner); if (t.meteorMesh) scene.remove(t.meteorMesh); } G.tele = [];
  G.respawns = []; G.boss = null;
  for (const s of world.spawns) {
    if (s.type === 'boss') { if (G.flags.bossDead) continue; G.boss = spawnEnemy('boss', s.x, s.z); continue; }
    spawnEnemy(s.type, s.x, s.z);
  }
}
function lootFor(e) {
  const d = ENEMIES[e.type];
  const g = randi(d.gold[0], d.gold[1]) + Math.floor(e.lvl * 0.8);
  addPickup('gold', e.x, e.z, g);
  const chance = { slime: 0.14, wolf: 0.18, bat: 0.16, skeleton: 0.22, golem: 0.55, boss: 1 }[e.type];
  const bias = { golem: 1.2, boss: 3, skeleton: 0.4 }[e.type] || 0;
  if (Math.random() < chance) addPickup('item', e.x, e.z, makeItem(pick(['weapon', 'armor', 'charm', 'weapon', 'armor']), Math.max(1, e.lvl - 1 + randi(0, 1)), rollRarity(bias)));
  if (e.type === 'boss') { addPickup('item', e.x + 1.2, e.z, makeItem('weapon', 13, 4)); addPickup('item', e.x - 1.2, e.z, makeItem('armor', 12, 3)); }
  if (Math.random() < 0.2) addPickup('hp', e.x, e.z, 1);
  if (Math.random() < 0.12) addPickup('mp', e.x, e.z, 1);
}
function addPickup(kind, x, z, val) {
  const g = new THREE.Group();
  const y = getHeight(x, z);
  let col = 0xffd23a;
  if (kind === 'gold') {
    const coin = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.08, 12), new THREE.MeshStandardMaterial({ color: 0xffd23a, metalness: 0.85, roughness: 0.2, emissive: 0x6b4a08 }));
    coin.rotation.x = Math.PI / 2; g.add(coin);
  } else if (kind === 'hp' || kind === 'mp') {
    col = kind === 'hp' ? 0xff4c60 : 0x4b94ff;
    const vial = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), new THREE.MeshBasicMaterial({ color: col }));
    g.add(vial);
  } else {
    col = RARITY[val.rar].hex;
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.38, 0), new THREE.MeshBasicMaterial({ color: col }));
    g.add(gem);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.26, 5.2, 8, 1, true), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.26, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
    beam.position.y = 2.6; g.add(beam);
  }
  const a = rand(0, TAU);
  g.position.set(x, y + 0.65, z); scene.add(g);
  G.pickups.push({ kind, val, x, y: y + 0.8, z, vx: Math.cos(a) * rand(1.2, 3.2), vy: rand(4.5, 6.5), vz: Math.sin(a) * rand(1.2, 3.2), t: 0, life: kind === 'item' ? 120 : 45, mesh: g });
}
function killEnemy(e) {
  if (e.dead) return; e.dead = true; G.p.kills++;
  const ey = getHeight(e.x, e.z);
  burst3D(e.x, ey + 1.1, e.z, e.type === 'boss' ? 50 : 18, e.type === 'slime' ? 0x6ce86a : e.type === 'skeleton' ? 0xe8e2cc : 0xff7040, e.type === 'boss' ? 12 : 7, -14, e.type === 'boss' ? 1.1 : 0.6);
  SFX.play('kill'); G.hitstop = Math.max(G.hitstop, e.type === 'boss' ? 0.34 : 0.04);
  if (e.model) scene.remove(e.model.root);
  if (e.hpNode) e.hpNode.remove();
  lootFor(e);
  addXp(Math.round((7 + 4.2 * e.lvl) * ENEMIES[e.type].xp));
  questKill(e.type);
  if (e.type !== 'boss') G.respawns.push({ type: e.type, x: e.hx, z: e.hz, lvl: e.lvl, t: 75 });
  else {
    G.flags.bossDead = true; G.bossActive = false; addShake(1.6);
    UI.banner('LÃNH CHÚA TRO ĐÃ BỊ HẠ GỤC', '#ffd27a');
    G.enemies.forEach((x) => { if (x !== e && !x.dead && x.summoned) killEnemy(x); });
    SFX.play('level'); saveGame();
    if (!G.p.quests.q_boss) setTimeout(() => UI.showEnding(), 1600);
  }
}
function damageEnemy(e, dmg, o = {}) {
  if (e.dead) return;
  const crit = o.crit !== undefined ? o.crit : Math.random() < G.p.s.crit;
  const v = Math.max(1, Math.round(dmg * rand(0.92, 1.08) * (crit ? 1.9 : 1)));
  e.hp -= v; e.flash = 0.14; e.showBar = 5;
  if (crit) G.stats.crits++; if (v > G.stats.maxHit) G.stats.maxHit = v;
  if (e.state === 'idle') e.state = 'chase';
  addText(e.x + rand(-0.4, 0.4), getHeight(e.x, e.z) + (e.type === 'boss' ? 4.8 : e.type === 'golem' ? 3.5 : 2.3), e.z, crit ? `${v}!` : `${v}`, o.color || '#fff', crit);
  burst3D(e.x, getHeight(e.x, e.z) + 1.1, e.z, crit ? 9 : 4, o.hex || 0xffffff, 6);
  if (!o.silent) { SFX.play(crit ? 'crit' : 'hit'); G.hitstop = Math.max(G.hitstop, crit ? 0.042 : 0.018); addShake(crit ? 0.35 : 0.14); }
  if (o.kb && e.type !== 'boss') {
    const a = Math.atan2(e.x - (o.sx ?? G.p.x), e.z - (o.sz ?? G.p.z));
    const k = e.type === 'golem' ? o.kb * 0.35 : o.kb;
    e.kx += Math.sin(a) * k; e.kz += Math.cos(a) * k;
  }
  if (o.stun && e.type !== 'boss') e.stun = Math.max(e.stun, o.stun);
  if (o.slow) e.slow = Math.max(e.slow, o.slow);
  if (o.burn) e.burn = Math.max(e.burn, o.burn);
  if (e.hp <= 0) killEnemy(e);
}
function aoeDamage(x, z, r, dmg, o = {}) {
  let n = 0;
  for (const e of G.enemies) if (!e.dead && Math.hypot(e.x - x, e.z - z) <= r + e.r) { damageEnemy(e, dmg, { ...o, sx: x, sz: z }); n++; }
  return n;
}
function spawnProj(owner, x, y, z, yaw, speed, dmg, colorHex, opts = {}) {
  const geo = opts.arrow ? new THREE.ConeGeometry(0.11, 1.35, 5) : new THREE.SphereGeometry(opts.r ?? 0.28, 10, 8);
  if (opts.arrow) geo.rotateX(Math.PI / 2);
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: colorHex }));
  m.position.set(x, y, z); m.rotation.y = yaw; scene.add(m);
  if (opts.big) m.scale.set(1.5, 1.5, 1.6);
  G.projs.push({ owner, mesh: m, x, y, z, yaw, vx: Math.sin(yaw) * speed, vz: Math.cos(yaw) * speed, dmg, life: opts.life ?? 1.4, r: opts.r ?? 0.45, colorHex, ...opts });
}

function updateEnemy(e, dt) {
  const p = G.p, D = ENEMIES[e.type]; e.t += dt;
  if (e.flash > 0) e.flash -= dt; if (e.showBar > 0) e.showBar -= dt;
  if (e.hitCd > 0) e.hitCd -= dt; if (e.atkCd > 0) e.atkCd -= dt; if (e.slow > 0) e.slow -= dt;
  if (e.burn > 0) {
    e.burn -= dt; e.burnTick -= dt;
    if (e.burnTick <= 0 && !e.dead) { e.burnTick = 0.55; damageEnemy(e, Math.max(2, p.s.atk * 0.28), { crit: false, color: '#ff9a44', silent: true, hex: 0xff8a3a }); if (e.dead) return; }
  }
  if (Math.abs(e.kx) + Math.abs(e.kz) > 0.1) { resolveMove(e, e.kx * dt, e.kz * dt, e.r); const f = Math.exp(-8 * dt); e.kx *= f; e.kz *= f; }
  if (e.stun > 0) { e.stun -= dt; animateEnemy(e, G.t); return; }

  const dx = p.x - e.x, dz = p.z - e.z, d = Math.hypot(dx, dz), yaw = Math.atan2(dx, dz);
  const sp = e.speed * (e.slow > 0 ? 0.5 : 1);
  const safe = getZone(p.x, p.z) === 3 || !p.alive;
  const mv = (a, s) => resolveMove(e, Math.sin(a) * s * dt, Math.cos(a) * s * dt, e.r);

  if (e.type === 'boss') updateBoss(e, dt, d, yaw);
  else if (e.state === 'idle') {
    e.wt -= dt; if (e.wt <= 0) { e.wa = rand(0, TAU); e.wm = Math.random() < 0.5; e.wt = rand(1.2, 3.2); }
    if (Math.hypot(e.hx - e.x, e.hz - e.z) > 7.5) { e.wa = Math.atan2(e.hx - e.x, e.hz - e.z); e.wm = true; }
    if (e.wm) { mv(e.wa, sp * 0.35); e.yaw = lerpAngle(e.yaw, e.wa, dt * 6); }
    if (!safe && d < D.aggro) { e.state = 'chase'; SFX.play('alert'); }
  } else if (e.state === 'chase' && (safe || d > D.aggro * 2.1)) e.state = 'idle';
  else {
    e.yaw = lerpAngle(e.yaw, yaw, dt * 8);
    if (e.type === 'slime' || e.type === 'wolf') {
      const w = e.type === 'wolf';
      if (e.state === 'chase') {
        mv(w && d < 6.5 ? yaw + e.sd * 0.9 : yaw, sp);
        if (d < (w ? 6.5 : 3.2) && e.atkCd <= 0) { e.state = 'windup'; e.st = w ? 0.34 : 0.45; e.la = yaw; SFX.play('telegraph'); }
      } else if (e.state === 'windup') { e.st -= dt; e.la = yaw; if (e.st <= 0) { e.state = 'lunge'; e.st = 0.28; e.did = false; } }
      else if (e.state === 'lunge') {
        e.st -= dt; mv(e.la, w ? 18.5 : 11.5);
        if (!e.did && d < e.r + p.r + 0.65) e.did = hurtPlayer(e.dmg, e.x, e.z, 9) || e.did;
        if (e.st <= 0) { e.state = 'chase'; e.atkCd = w ? 0.95 : 1.3; e.sd = -e.sd; }
      }
    } else if (e.type === 'bat') {
      mv(yaw + Math.sin(e.t * 5.5) * 0.5, sp);
      if (d < e.r + p.r + 0.55 && e.hitCd <= 0) { if (hurtPlayer(e.dmg, e.x, e.z, 7)) e.hitCd = 0.95; }
    } else if (e.type === 'skeleton') {
      if (d > 14) mv(yaw, sp); else if (d < 8) mv(yaw + Math.PI, sp * 0.85); else mv(yaw + e.sd * Math.PI / 2, sp * 0.55);
      if (e.atkCd <= 0 && d < 20) { e.state = 'windup'; e.st = 0.6; e.la = yaw; SFX.play('telegraph'); e.atkCd = rand(1.8, 2.5); }
      if (e.state === 'windup') {
        e.st -= dt; e.la = yaw;
        if (e.st <= 0) { spawnProj('e', e.x, getHeight(e.x, e.z) + 1.35, e.z, e.la, 14.5, e.dmg, 0xffa65e, { r: 0.35, arrow: true, life: 2.0 }); SFX.play('shoot'); e.state = 'chase'; }
      }
    } else if (e.type === 'golem') {
      if (e.state === 'chase') {
        mv(yaw, sp);
        if (d < 5.0 && e.atkCd <= 0) { e.state = 'windup'; e.st = 0.95; addTele(e.x, e.z, 5.2, 0.95, e.dmg, 'e', { big: true }); SFX.play('telegraph'); }
      } else if (e.state === 'windup') { e.st -= dt; if (e.st <= 0) { e.state = 'chase'; e.atkCd = 1.9; } }
    }
  }
  e.model.root.position.set(e.x, getHeight(e.x, e.z), e.z);
  e.model.root.rotation.y = e.yaw;
  animateEnemy(e, G.t);
}
function updateBoss(e, dt, d, yaw) {
  const p = G.p; e.phase = e.hp / e.maxhp > 0.66 ? 1 : e.hp / e.maxhp > 0.33 ? 2 : 3;
  if (e.phase > e.lastPhase && e.state !== 'idle') {
    e.lastPhase = e.phase; addShake(1.2); SFX.play('phase');
    addRingFx(e.x, e.z, 13, 0.85, e.phase === 3 ? 0xff3422 : 0xff9438);
    burst3D(e.x, getHeight(e.x, e.z) + 2, e.z, 36, e.phase === 3 ? 0xff3c28 : 0xff9a38, 12);
    UI.banner(e.phase === 3 ? 'CUỒNG NỘ TRO TÀN!' : 'NGỌN LỬA THỨC TỈNH', e.phase === 3 ? '#ff4a3a' : '#ff9a44');
  }
  const mv = (a, s) => resolveMove(e, Math.sin(a) * s * dt, Math.cos(a) * s * dt, e.r);
  if (e.state === 'idle') {
    if (p.alive && d < ENEMIES.boss.aggro && getZone(p.x, p.z) === 2) {
      e.state = 'roar'; e.st = 1.4; G.bossActive = true; SFX.play('roar'); addShake(1.1);
      UI.banner('LÃNH CHÚA TRO', '#ff8c52'); SFX.music('boss');
    }
    return;
  }
  if (!p.alive) { e.state = 'idle'; G.bossActive = false; e.hp = e.maxhp; e.phase = e.lastPhase = 1; return; }
  e.yaw = lerpAngle(e.yaw, yaw, dt * 6);
  const spMul = e.phase === 3 ? 1.35 : e.phase === 2 ? 1.15 : 1;
  if (e.state === 'roar') { e.st -= dt; if (e.st <= 0) { e.state = 'fight'; e.atkT = 1.1; } return; }
  if (e.state === 'fight') {
    if (d > 10) mv(yaw, e.speed * spMul); else if (d < 5.5) mv(yaw + Math.PI, e.speed * 0.6); else mv(yaw + Math.PI / 2, e.speed * 0.45);
    e.atkT -= dt;
    if (e.atkT <= 0) {
      const opts = ['ring', 'volley', 'charge', 'slam'];
      if (e.phase >= 2) opts.push('summon', 'ring');
      let a = pick(opts);
      if (a === 'summon' && G.enemies.filter((x) => x.summoned && !x.dead).length >= 3) a = 'volley';
      e.atk = a; e.state = 'cast'; e.st = a === 'slam' ? 0.5 : 0.78; e.la = yaw;
      if (a === 'slam') {
        const n = e.phase === 3 ? 5 : 3;
        for (let i = 0; i < n; i++) {
          const ang = rand(0, TAU), rr = i === 0 ? 0 : rand(3, 8.5);
          addTele(p.x + Math.cos(ang) * rr, p.z + Math.sin(ang) * rr, 4.2, 0.95 + i * 0.16, e.dmg * 1.25, 'e', { meteor: i === 0 });
        }
      }
      if (a === 'summon') addRingFx(e.x, e.z, 8.5, 0.85, 0xb870ff);
      SFX.play(a === 'charge' || a === 'summon' ? 'roar' : 'telegraph');
    }
  } else if (e.state === 'cast') {
    e.st -= dt; if (e.atk === 'charge') e.la = lerpAngle(e.la, yaw, dt * 3);
    if (e.st <= 0) {
      if (e.atk === 'ring') {
        const n = e.phase === 3 ? 18 : 12;
        for (let i = 0; i < n; i++) spawnProj('e', e.x, getHeight(e.x, e.z) + 1.4, e.z, (i / n) * TAU + e.t, 10.5, e.dmg * 0.8, 0xff7030, { r: 0.42, life: 3.0 });
        SFX.play('boom'); addShake(0.6); e.state = 'fight'; e.atkT = 1.9 / spMul;
      } else if (e.atk === 'volley') {
        for (let j = 0; j < (e.phase === 3 ? 3 : 2); j++) later(j * 0.24, () => {
          if (e.dead || !G.p.alive) return;
          const a = Math.atan2(G.p.x - e.x, G.p.z - e.z);
          for (let i = -2; i <= 2; i++) spawnProj('e', e.x, getHeight(e.x, e.z) + 1.5, e.z, a + i * 0.18, 13.5, e.dmg * 0.72, 0xffb052, { r: 0.36, life: 2.2 });
          SFX.play('fire');
        });
        e.state = 'fight'; e.atkT = 2.4 / spMul;
      } else if (e.atk === 'charge') { e.state = 'charge'; e.st = 0.62; e.did = false; SFX.play('boom'); }
      else if (e.atk === 'slam') { e.state = 'fight'; e.atkT = 1.9 / spMul; }
      else if (e.atk === 'summon') {
        for (let i = 0; i < 2; i++) {
          const a = rand(0, TAU), s = spawnEnemy('skeleton', e.x + Math.cos(a) * 4.5, e.z + Math.sin(a) * 4.5, 8);
          s.summoned = true; s.state = 'chase';
          burst3D(s.x, getHeight(s.x, s.z) + 1.2, s.z, 12, 0xb870ff, 6);
        }
        e.state = 'fight'; e.atkT = 2.6 / spMul;
      }
    }
  } else if (e.state === 'charge') {
    e.st -= dt;
    const hit = mv(e.la, 26);
    if (!e.did && d < e.r + p.r + 0.6) e.did = hurtPlayer(e.dmg * 1.55, e.x, e.z, 14);
    if (e.st <= 0 || hit) { e.state = 'fight'; e.atkT = 1.3 / spMul; if (hit) { addShake(0.8); SFX.play('boom'); e.stun = 0.8; } }
  }
}

/* ----- Kỹ năng & Tấn công người chơi ----- */
function nearestEnemy(x, z, maxd) {
  let best = null, bd = maxd;
  for (const e of G.enemies) { if (e.dead) continue; const d = Math.hypot(e.x - x, e.z - z); if (d < bd) { bd = d; best = e; } }
  return best;
}
function playerAttack() {
  const p = G.p, s = p.s, a = p.aimYaw, c = p.cls, wcol = weaponHex(p);
  const aspd = 1 + s.aspd, py = getHeight(p.x, p.z);
  p.yaw = a;
  if (c === 'warrior') {
    p.combo = p.comboT > 0 ? (p.combo + 1) % 3 : 0;
    const k = p.combo, mult = [1, 1.1, 1.65][k], range = [4.4, 4.4, 5.6][k];
    p.cd.atk = (k === 2 ? 0.46 : 0.32) / aspd; p.comboT = 0.9; p.atkAnim = 0.24;
    addSlashFx(p.x + Math.sin(a) * 0.5, py + 1.25, p.z + Math.cos(a) * 0.5, a, range, p.auraT > 0 ? 0xff9436 : wcol, k === 2);
    SFX.play('swing');
    let hit = 0;
    for (const e of G.enemies) {
      if (e.dead) continue;
      const dx = e.x - p.x, dz = e.z - p.z, d = Math.hypot(dx, dz);
      if (d - e.r > range) continue;
      if (Math.abs(angDiff(Math.atan2(dx, dz), a)) > (k === 2 ? 1.38 : 1.05)) continue;
      damageEnemy(e, s.atk * mult * (p.auraT > 0 ? 1.25 : 1), { kb: k === 2 ? 11 : 6.5, sx: p.x, sz: p.z, hex: wcol, burn: p.auraT > 0 ? 2.5 : 0 });
      hit++;
    }
    if (hit) addShake(k === 2 ? 0.32 : 0.16);
  } else if (c === 'archer') {
    p.cd.atk = 0.3 / aspd; p.atkAnim = 0.16;
    spawnProj('p', p.x + Math.sin(a) * 0.9, py + 1.35, p.z + Math.cos(a) * 0.9, a, 28, s.atk, wcol === 0xc9ccd3 ? 0xd8ffb0 : wcol, { arrow: true, kb: 4, life: 1.1 });
    SFX.play('shoot');
  } else {
    p.cd.atk = 0.45 / aspd; p.atkAnim = 0.2;
    spawnProj('p', p.x + Math.sin(a) * 1.0, py + 1.45, p.z + Math.cos(a) * 1.0, a, 20, s.atk * 1.15, 0xff9636, { r: 0.42, explode: 3.3, burn: 1.8, life: 1.2 });
    SFX.play('fire');
  }
}
function useSkill(k) {
  const p = G.p; if (!p || !p.alive || G.state !== 'play') return;
  const sk = CLASSES[p.cls].skills[k], s = p.s, a = p.aimYaw;
  if (!sk || p.cd[k] > 0 || p.mp < sk.mp || p.leap) return;
  p.mp -= sk.mp; p.cd[k] = sk.cd; p.atkAnim = 0.28; p.yaw = a;
  SFX.play(k === 'r' ? 'ult' : 'skill');
  const c = p.cls, py = getHeight(p.x, p.z);
  if (c === 'warrior' && k === 'q') {
    p.spin = 0.55;
    addRingFx(p.x, p.z, 6.2, 0.5, weaponHex(p), 1.1);
    [0, 0.24].forEach((d) => later(d, () => { if (p.alive) { aoeDamage(p.x, p.z, 6.2, s.atk * 1.35, { kb: 10, hex: 0xffd070 }); addShake(0.32); SFX.play('hit'); } }));
  } else if (c === 'warrior' && k === 'e') {
    const dist = Math.min(11.5, Math.hypot(aimPt.x - p.x, aimPt.z - p.z));
    p.leap = { sx: p.x, sz: p.z, tx: clamp(p.x + Math.sin(a) * dist, -54, 54), tz: clamp(p.z + Math.cos(a) * dist, -54, 54), t: 0, dur: 0.38 };
  } else if (c === 'warrior' && k === 'r') {
    p.auraT = 6;
    addRingFx(p.x, p.z, 10.5, 0.65, 0xff8a2a);
    aoeDamage(p.x, p.z, 10.5, s.atk * 2.55, { kb: 12, burn: 4, hex: 0xff9a36 });
    for (let i = -1; i <= 1; i++) spawnProj('p', p.x, py + 1.1, p.z, a + i * 0.28, 22, s.atk * 2.2, 0xff7824, { r: 0.72, pierce: true, burn: 3.5, life: 0.75 });
    burst3D(p.x, py + 1.4, p.z, 32, 0xffa83c, 10, -6, 0.8); addShake(0.85); SFX.play('boom');
    UI.toast('Thiên Hỏa Trảm! Giảm 35% sát thương nhận (6s)', 'quest');
  } else if (c === 'archer' && k === 'q') {
    for (let i = -3; i <= 3; i++) spawnProj('p', p.x, py + 1.35, p.z, a + i * 0.14, 27, s.atk * 0.9, 0xc8ffaa, { arrow: true, life: 1.0, kb: 4 });
    SFX.play('shoot');
  } else if (c === 'archer' && k === 'e') {
    spawnProj('p', p.x, py + 1.35, p.z, a, 42, s.atk * 3.3, 0x6cffcc, { arrow: true, big: true, pierce: true, life: 0.8, kb: 9 });
    addShake(0.28);
  } else if (c === 'archer' && k === 'r') {
    for (let i = 0; i < 12; i++) later(i * 0.075, () => {
      if (!p.alive) return;
      spawnProj('p', p.x, getHeight(p.x, p.z) + 1.5, p.z, p.aimYaw + rand(-0.6, 0.6), 24, s.atk * 1.2, 0xc082ff, { arrow: true, homing: true, life: 1.6, kb: 4 });
      SFX.play('shoot');
    });
    addRingFx(p.x, p.z, 5.2, 0.45, 0xb874ff);
    UI.toast('Bão Tên Bóng Đêm!', 'quest');
  } else if (c === 'mage' && k === 'q') {
    addRingFx(p.x, p.z, 9.2, 0.55, 0x8ad4ff);
    aoeDamage(p.x, p.z, 9.2, s.atk * 1.6, { kb: 9, slow: 3.6, hex: 0x9ce2ff });
    burst3D(p.x, py + 1.0, p.z, 26, 0xb8eeff, 9, -5, 0.65); SFX.play('ice'); addShake(0.32);
  } else if (c === 'mage' && k === 'e') {
    for (let i = 0; i < 3; i++) {
      const ang = (i / 3) * TAU + rand(0, 1), rr = i === 0 ? 0 : 3.6;
      addTele(aimPt.x + Math.cos(ang) * rr, aimPt.z + Math.sin(ang) * rr, 3.2, 0.55 + i * 0.18, s.atk * 2.4, 'p', { color: 0x80c8ff, stun: 0.85 });
    }
    SFX.play('telegraph');
  } else if (c === 'mage' && k === 'r') {
    addTele(aimPt.x, aimPt.z, 7.8, 0.95, s.atk * 4.5, 'p', { color: 0xff7028, meteor: true });
    SFX.play('roar'); UI.toast('Thiên Thạch Tro Tàn đang giáng xuống!', 'quest');
  }
}
function usePotion(kind) {
  const p = G.p; if (!p || p.cd.pot > 0 || p.potions[kind] <= 0 || !p.alive) return;
  if (kind === 'hp' && p.hp >= p.s.maxhp) return UI.toast('Máu đã đầy', 'info');
  if (kind === 'mp' && p.mp >= p.s.maxmp) return UI.toast('Mana đã đầy', 'info');
  p.potions[kind]--; p.cd.pot = 1.2;
  const py = getHeight(p.x, p.z);
  if (kind === 'hp') {
    const v = Math.round(p.s.maxhp * 0.45); p.hp = Math.min(p.s.maxhp, p.hp + v);
    addText(p.x, py + 2.5, p.z, `+${v}`, '#6fe87e'); burst3D(p.x, py + 1.2, p.z, 14, 0xff5a72, 4, 2, 0.7);
  } else {
    const v = Math.round(p.s.maxmp * 0.5); p.mp = Math.min(p.s.maxmp, p.mp + v);
    addText(p.x, py + 2.5, p.z, `+${v}`, '#6aa8ff'); burst3D(p.x, py + 1.2, p.z, 14, 0x5aa8ff, 4, 2, 0.7);
  }
  SFX.play('potion');
}
function tryRoll() {
  const p = G.p; if (!p || p.cd.roll > 0 || p.roll > 0 || p.leap || !p.alive) return;
  const mv = getMoveVec();
  p.rollA = mv.len > 0.1 ? Math.atan2(mv.x, mv.z) : p.aimYaw;
  p.yaw = p.rollA; p.roll = 0.3; p.cd.roll = 0.85; p.invuln = Math.max(p.invuln, 0.3);
  SFX.play('roll'); burst3D(p.x, getHeight(p.x, p.z) + 0.3, p.z, 8, 0xd8c49a, 4, -8, 0.4);
}

/* ----- Nhiệm vụ & La bàn 3D ----- */
function questAvailable(id) { const q = QUESTS[id]; return !G.p.quests[id] && q.requires.every((r) => G.p.quests[r] && G.p.quests[r].state === 'done'); }
function questProg(id) {
  const q = QUESTS[id], st = G.p.quests[id];
  return q.obj.map((o, i) => (o.type === 'collect' ? Math.min(o.n, G.p.herbs) : o.type === 'boss' && G.flags.bossDead ? o.n : (st ? Math.min(o.n, st.prog[i] || 0) : 0)));
}
function questCheck(id) {
  const q = QUESTS[id], st = G.p.quests[id]; if (!st || st.state !== 'active') return;
  if (q.obj.every((o, i) => questProg(id)[i] >= o.n)) { st.state = 'ready'; UI.toast(`Hoàn thành: ${q.name} — về gặp ${NPCS[q.giver].name}`, 'quest'); SFX.play('quest'); }
}
function questCheckAll() { for (const id in G.p.quests) questCheck(id); }
function questKill(type) {
  for (const id in G.p.quests) {
    const st = G.p.quests[id]; if (st.state !== 'active') continue;
    QUESTS[id].obj.forEach((o, i) => { if ((o.type === 'kill' && o.target === type) || (o.type === 'boss' && type === 'boss')) st.prog[i] = (st.prog[i] || 0) + 1; });
    questCheck(id);
  }
  UI.refreshQuest();
}
function acceptQuest(id) { G.p.quests[id] = { state: 'active', prog: QUESTS[id].obj.map(() => 0) }; UI.toast(`Nhiệm vụ mới: ${QUESTS[id].name}`, 'quest'); SFX.play('quest'); questCheck(id); UI.refreshQuest(); saveGame(); }
function completeQuest(id) {
  const q = QUESTS[id], p = G.p, r = q.reward; p.quests[id].state = 'done';
  q.obj.forEach((o) => { if (o.type === 'collect') p.herbs = Math.max(0, p.herbs - o.n); });
  p.gold += r.gold; G.stats.goldEarned += r.gold; addXp(r.xp); if (r.mp) p.potions.mp += r.mp;
  if (r.item) { const it = makeItem(r.item.slot, r.item.ilvl, r.item.rar); if (!addItem(it)) addPickup('item', p.x, p.z, it); UI.toast(`Nhận: <b style="color:${RARITY[it.rar].c}">${it.name}</b>`, 'info'); }
  UI.toast(`Thưởng: +${r.xp} KN, +${r.gold} vàng`, 'quest'); SFX.play('item');
  UI.refreshQuest(); UI.refreshInv(); saveGame();
  if (id === 'q_boss') setTimeout(() => UI.showEnding(), 550);
}
function getQuestTarget() {
  const p = G.p; if (!p) return null;
  for (const qid in p.quests) if (p.quests[qid].state === 'ready') { const n = world.npcPos[QUESTS[qid].giver]; return { x: n.x, z: n.z, color: '#ffd23a', hex: 0xffd23a }; }
  for (const qid in p.quests) {
    if (p.quests[qid].state !== 'active') continue;
    const o = QUESTS[qid].obj[0];
    if (o.type === 'kill') {
      let best = null, bd = 1e9;
      for (const e of G.enemies) if (!e.dead && e.type === o.target) { const d = Math.hypot(e.x - p.x, e.z - p.z); if (d < bd) { bd = d; best = e; } }
      if (best) return { x: best.x, z: best.z, color: '#ff8a5a', hex: 0xff8a5a };
    } else if (o.type === 'collect') {
      let best = null, bd = 1e9;
      for (const h of world.herbs) if (!h.taken) { const d = Math.hypot(h.x - p.x, h.z - p.z); if (d < bd) { bd = d; best = h; } }
      if (best) return { x: best.x, z: best.z, color: '#ff5278', hex: 0xff5278 };
    } else if (o.type === 'boss' && G.boss && !G.boss.dead) {
      return getZone(p.x, p.z) === 2 ? { x: G.boss.x, z: G.boss.z, color: '#ff4232', hex: 0xff4232 } : { x: GATE.x, z: GATE.z, color: '#ff823a', hex: 0xff823a };
    }
  }
  const av = Object.keys(QUESTS).find((q) => questAvailable(q));
  if (av) { const n = world.npcPos[QUESTS[av].giver]; return { x: n.x, z: n.z, color: '#ffe38e', hex: 0xffe38e }; }
  return null;
}
function npcMarker(id) {
  const p = G.p;
  for (const qid in QUESTS) if (QUESTS[qid].giver === id && p.quests[qid]?.state === 'ready') return '?';
  for (const qid in QUESTS) if (QUESTS[qid].giver === id && questAvailable(qid)) return '!';
  for (const qid in QUESTS) if (QUESTS[qid].giver === id && p.quests[qid]?.state === 'active') return '…';
  return '';
}
function talkTo(id) {
  const n = NPCS[id], p = G.p;
  for (const qid in QUESTS) if (QUESTS[qid].giver === id && p.quests[qid]?.state === 'ready') return UI.dialog(id, n.name, QUESTS[qid].done, [{ label: 'Nhận phần thưởng', icon: 'gift', fn: () => completeQuest(qid) }]);
  for (const qid in QUESTS) if (QUESTS[qid].giver === id && questAvailable(qid)) return UI.dialog(id, n.name, QUESTS[qid].offer, [{ label: 'Nhận nhiệm vụ', icon: 'scroll', fn: () => acceptQuest(qid) }, { label: 'Để sau' }]);
  const lines = [pick(n.lines)];
  const ch = [];
  if (n.role === 'shop') ch.push({ label: 'Mua bán & Cường hóa', icon: 'anvil', fn: () => UI.openShop() });
  if (id === 'mira') ch.push({ label: 'Chữa lành (miễn phí)', icon: 'heart', fn: () => { p.hp = p.s.maxhp; p.mp = p.s.maxmp; SFX.play('heal'); burst3D(p.x, getHeight(p.x, p.z) + 1.2, p.z, 22, 0x6cffb0, 5, 2, 0.9); UI.toast('Bạn đã được chữa lành hoàn toàn', 'info'); } });
  ch.push({ label: 'Tạm biệt' });
  UI.dialog(id, n.name, lines, ch);
}
function nearestInteractable() {
  const p = G.p; if (!p) return null; let best = null, bd = 4.0;
  for (const n of G.npcs) { const d = Math.hypot(n.x - p.x, n.z - p.z); if (d < bd) { bd = d; best = { kind: 'npc', obj: n, label: `Nói chuyện với ${NPCS[n.id].name}` }; } }
  for (const c of world.chests) if (!c.open) { const d = Math.hypot(c.x - p.x, c.z - p.z); if (d < bd) { bd = d; best = { kind: 'chest', obj: c, label: 'Mở rương kho báu' }; } }
  return best;
}
function interact() {
  const t = G.interact; if (!t) return;
  if (t.kind === 'npc') talkTo(t.obj.id);
  else {
    const c = t.obj; c.open = true; c.openAnim = 0.01; G.stats.chests++; SFX.play('open');
    if (c.beacon) c.beacon.visible = false;
    const n = randi(1, 2) + (c.bias >= 2 ? 1 : 0);
    for (let i = 0; i < n; i++) addPickup('item', c.x, c.z, makeItem(pick(['weapon', 'armor', 'charm']), Math.max(1, G.p.lvl + randi(-1, 1) + c.bias), rollRarity(1 + c.bias)));
    addPickup('gold', c.x, c.z, randi(18, 36) * (1 + c.bias));
    addPickup(Math.random() < 0.6 ? 'hp' : 'mp', c.x, c.z, 1);
    burst3D(c.x, getHeight(c.x, c.z) + 1.0, c.z, 20, 0xffd23a, 7, -10, 0.7);
    saveGame();
  }
}

/* ----- Cửa hàng & Lưu / Tải ----- */
function refreshShop(force) {
  if (!G.p || (!force && G.shopLvl === G.p.lvl && G.shop.length)) return;
  G.shopLvl = G.p.lvl; G.shop = [];
  ['weapon', 'weapon', 'armor', 'armor', 'charm', 'charm'].forEach((s) => G.shop.push(makeItem(s, G.p.lvl + randi(0, 2), Math.min(3, rollRarity(0.55)))));
}
function saveGame() {
  const p = G.p; if (!p) return;
  try {
    localStorage.setItem('emberfall3d_save', JSON.stringify({
      v: 1, cls: p.cls, lvl: p.lvl, xp: p.xp, hp: p.hp, mp: p.mp, gold: p.gold, herbs: p.herbs, potions: p.potions,
      inv: p.inv, eq: p.eq, quests: p.quests, kills: p.kills, attr: p.attr, attrPts: p.attrPts, x: p.x, z: p.z,
      flags: G.flags, time: G.time, stats: G.stats, settings: G.settings,
      chests: world.chests.map((c) => (c.open ? 1 : 0)), exp: Array.from(world.explored).join(''),
    }));
  } catch (e) { /* bỏ qua */ }
}
const hasSave = () => { try { return !!localStorage.getItem('emberfall3d_save'); } catch { return false; } };
function loadGame() {
  try {
    const d = JSON.parse(localStorage.getItem('emberfall3d_save')); if (!d) return false;
    const p = newPlayer(d.cls);
    Object.assign(p, { lvl: d.lvl, xp: d.xp, gold: d.gold, herbs: d.herbs || 0, potions: d.potions, inv: d.inv || [], eq: d.eq, quests: d.quests || {}, kills: d.kills || 0, x: d.x, z: d.z, attr: d.attr || { str: 0, agi: 0, int: 0, vit: 0 }, attrPts: d.attrPts || 0 });
    recalc(p); syncWeapon(); p.hp = Math.min(d.hp, p.s.maxhp) || p.s.maxhp; p.mp = Math.min(d.mp, p.s.maxmp);
    G.flags = d.flags || {}; G.time = d.time || 45;
    G.stats = Object.assign({ crits: 0, maxHit: 0, goldEarned: 0, chests: 0, upgrades: 0, deaths: 0 }, d.stats || {});
    G.settings = Object.assign({ timeMode: 'dusk', bloom: true, shake: true, fps: false }, d.settings || {});
    if (d.chests && d.chests.length === world.chests.length) world.chests.forEach((c, i) => {
      c.open = !!d.chests[i]; c.openAnim = c.open ? 1 : 0; c.lidPivot.rotation.x = c.open ? -1.45 : 0; if (c.beacon) c.beacon.visible = !c.open;
    });
    if (d.exp && d.exp.length === world.mapRes * world.mapRes) { for (let i = 0; i < d.exp.length; i++) world.explored[i] = d.exp.charCodeAt(i) - 48; rebuildMapFog(world); }
    return true;
  } catch { return false; }
}

/* ----- Đầu vào (ev.code an toàn bộ gõ Tiếng Việt + Kéo chuột phải xoay camera) ----- */
const keys = {}, joy = { x: 0, y: 0 }, btn = { atk: false };
const mouse = { x: 0, y: 0, ndcX: 0, ndcY: 0, down: false, orbit: false, orbitMoved: 0, lastX: 0, lastY: 0 };
const raycaster = new THREE.Raycaster(), groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), aimPt = new THREE.Vector3(VILLAGE.x, 0, VILLAGE.z);

function keyFromEvent(ev) {
  const c = ev.code;
  if (c === 'Space') return ' '; if (c === 'Escape') return 'escape'; if (c === 'Enter') return 'enter';
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(c)) return c.toLowerCase();
  if (c?.startsWith('Key')) return c.slice(3).toLowerCase();
  if (c?.startsWith('Digit')) return c.slice(5);
  return ev.key.toLowerCase();
}
function getMoveVec() {
  const fwd = (keys.w || keys.arrowup ? 1 : 0) - (keys.s || keys.arrowdown ? 1 : 0) - joy.y;
  const rgt = (keys.d || keys.arrowright ? 1 : 0) - (keys.a || keys.arrowleft ? 1 : 0) + joy.x;
  const fx = -Math.sin(camYaw), fz = -Math.cos(camYaw);
  const rx = Math.cos(camYaw), rz = -Math.sin(camYaw);
  let vx = fx * fwd + rx * rgt, vz = fz * fwd + rz * rgt;
  const len = Math.hypot(vx, vz);
  if (len > 1) { vx /= len; vz /= len; }
  return { x: vx, z: vz, len: Math.min(1, len) };
}

/* ----- Giao diện UI ----- */
function startAudio() { SFX.init(); SFX.resume(); }
const UI = createUI({
  G, getWorld: () => world, getQuestTarget, xpNeed, itemStats, itemDisplayName, itemLines, upgradeCost, upgradeItem, price, sellP,
  addItem, recalc, spendAttr, questAvailable, questProg, refreshShop, saveGame, toTitle, startAudio, syncWeapon, MAX_UPG, INV_MAX,
  triggerSlot: (id) => {
    if (id === 'atk') playerAttack(); else if (id === 'q' || id === 'e' || id === 'r') useSkill(id);
    else if (id === 'roll') tryRoll(); else if (id === 'hp' || id === 'mp') usePotion(id);
  },
});

function toTitle() {
  G.state = 'title'; clearHeroMesh(); G.p = null; clearEnemies(); G.bossActive = false;
  compassMesh.visible = false; reticle.visible = false;
  UI.showHud(false); $('#loading').classList.add('hidden');
  $('#title').classList.remove('hidden'); $('#select').classList.add('hidden');
  $('#death').classList.add('hidden'); $('#ending').classList.add('hidden');
  $('#dialog').classList.add('hidden'); $('#panel').classList.add('hidden');
  $('#btn-continue').style.display = hasSave() ? '' : 'none';
  SFX.music('title');
}
function enterGame() {
  $('#title').classList.add('hidden'); $('#select').classList.add('hidden');
  UI.showHud(true); UI.buildSkills(); UI.refreshQuest(); UI.updateTimeIcon();
  $('#fps').classList.toggle('hidden', !G.settings.fps);
  G.zoneId = -1; camFocus.set(G.p.x, getHeight(G.p.x, G.p.z) + 1.2, G.p.z);
  reticle.visible = !G.touch;
}
function startNew(cls) {
  world.explored.fill(0); world.miniFog.getContext('2d').clearRect(0, 0, world.mapRes, world.mapRes);
  world.chests.forEach((c) => { c.open = false; c.openAnim = 0; c.lidPivot.rotation.x = 0; if (c.beacon) c.beacon.visible = true; });
  G.flags = {}; G.time = 45; G.stats = { crits: 0, maxHit: 0, goldEarned: 0, chests: 0, upgrades: 0, deaths: 0 };
  newPlayer(cls); spawnAllEnemies(); refreshShop(true); G.state = 'play';
  UI.toast('Gặp Trưởng Làng Aldric ở phía Tây Bắc!', 'quest'); saveGame();
}
function startContinue() {
  if (!loadGame()) return false;
  spawnAllEnemies(); refreshShop(true); G.state = 'play'; return true;
}

/* ----- Cập nhật bầu trời & ánh sáng theo thời gian / khu vực ----- */
const tmpCol = new THREE.Color(), tmpCol2 = new THREE.Color();
function updateAtmosphere(dt) {
  const m = G.settings.timeMode;
  let night = m === 'day' ? 0 : m === 'dusk' ? 0.48 : m === 'night' ? 0.92 : clamp((-Math.sin(TAU * (G.time / 340 + 0.1)) + 0.2) * 0.95, 0, 0.92);
  const z = G.p && G.state !== 'title' ? getZone(G.p.x, G.p.z) : 3;
  const su = sky.material.uniforms;
  su.uTime.value = G.t;
  if (z === 2) { // Hầm Ngục Tro Tàn
    su.uTop.value.lerp(tmpCol.setHex(0x0c0814), dt * 2);
    su.uMid.value.lerp(tmpCol.setHex(0x1f121e), dt * 2);
    su.uHorizon.value.lerp(tmpCol.setHex(0x471d1a), dt * 2);
    su.uStars.value = lerp(su.uStars.value, 0.15, dt * 2);
    scene.fog.color.lerp(tmpCol.setHex(0x1e1318), dt * 2); scene.fog.density = lerp(scene.fog.density, 0.017, dt * 2);
    sunLight.intensity = lerp(sunLight.intensity, 0.55, dt * 2); hemiLight.intensity = lerp(hemiLight.intensity, 0.45, dt * 2);
  } else if (z === 1) { // Đầm Lầy Sương Độc
    su.uTop.value.lerp(tmpCol.setHex(0x182b2e), dt * 2);
    su.uMid.value.lerp(tmpCol.setHex(0x284540), dt * 2);
    su.uHorizon.value.lerp(tmpCol.setHex(0x3f6454), dt * 2);
    su.uStars.value = lerp(su.uStars.value, night * 0.6, dt * 2);
    scene.fog.color.lerp(tmpCol.setHex(0x284239), dt * 2); scene.fog.density = lerp(scene.fog.density, 0.02, dt * 2);
    sunLight.intensity = lerp(sunLight.intensity, 0.95 - night * 0.4, dt * 2); hemiLight.intensity = lerp(hemiLight.intensity, 0.68, dt * 2);
  } else { // Làng & Rừng
    const top = tmpCol.setHex(0x285696).lerp(tmpCol2.setHex(0x090f26), night);
    su.uTop.value.lerp(top, dt * 2);
    const mid = tmpCol.setHex(0x6c9ecc).lerp(tmpCol2.setHex(0x2d2444), clamp(night * 1.4, 0, 1)).lerp(tmpCol2.setHex(0x111a34), clamp((night - 0.5) * 2, 0, 1));
    su.uMid.value.lerp(mid, dt * 2);
    const hor = tmpCol.setHex(0xf4d2a2).lerp(tmpCol2.setHex(0xe57a42), clamp(night * 1.8, 0, 1)).lerp(tmpCol2.setHex(0x1e2540), clamp((night - 0.5) * 2, 0, 1));
    su.uHorizon.value.lerp(hor, dt * 2);
    su.uStars.value = lerp(su.uStars.value, clamp((night - 0.35) * 1.8, 0, 1), dt * 2);
    scene.fog.color.lerp(hor, dt * 1.8); scene.fog.density = lerp(scene.fog.density, 0.0085 + night * 0.004, dt * 2);
    sunLight.intensity = lerp(sunLight.intensity, lerp(1.9, 0.42, night), dt * 2);
    sunLight.color.lerp(tmpCol.setHex(0xfff1d6).lerp(tmpCol2.setHex(0xff9c5c), clamp(night * 1.6, 0, 1)).lerp(tmpCol2.setHex(0x88a8f0), clamp((night - 0.55) * 2, 0, 1)), dt * 2);
    hemiLight.intensity = lerp(hemiLight.intensity, lerp(0.92, 0.42, night), dt * 2);
  }
  const lf = 0.35 + night * 0.85;
  for (const l of world.nightLights) l.light.intensity = l.base * lf * (1 + Math.sin(G.t * 7 + l.light.id) * 0.08 * l.fl);
  for (const l of world.dungeonLights) l.light.intensity = l.base * (1 + Math.sin(G.t * 8 + l.light.id) * 0.12 * l.fl);
  for (const fl of world.flames) {
    const s = fl.base * (0.9 + Math.sin(G.t * 11 + fl.phase) * 0.14);
    fl.obj.scale.set(s, s * (0.95 + Math.cos(G.t * 14 + fl.phase) * 0.16), s);
  }
  for (const b of world.banners) b.mesh.rotation.x = Math.sin(G.t * 2.2 + b.phase) * 0.08;
  world.runeCircle.rotation.z = G.t * 0.16;
  world.water.position.y = WATER_Y + Math.sin(G.t * 1.5) * 0.04;
  // cây lay gió nhẹ
  for (const tr of world.treeMeshes) tr.obj.rotation.z = Math.sin(G.t * 1.1 + tr.phase) * 0.018;
  // hạt môi trường bay quanh hero/làng
  const ap = world.ambPoints.geometry.attributes.position, ac = world.ambPoints.geometry.attributes.color;
  const cx = G.p ? G.p.x : VILLAGE.x, cz = G.p ? G.p.z : VILLAGE.z;
  for (let i = 0; i < ap.count; i++) {
    let x = ap.getX(i) + Math.sin(G.t * 0.7 + i) * dt * 0.7;
    let y = ap.getY(i) + (z === 2 ? dt * 1.1 : Math.cos(G.t * 0.9 + i * 1.3) * dt * 0.35);
    let zz = ap.getZ(i) + Math.cos(G.t * 0.6 + i) * dt * 0.7;
    if (Math.abs(x - cx) > 45 || Math.abs(zz - cz) > 45 || y > 9) { x = cx + rand(-40, 40); zz = cz + rand(-40, 40); y = rand(0.6, 5.8); }
    ap.setXYZ(i, x, y, zz);
    if (z === 2) ac.setXYZ(i, 1, 0.45, 0.15);
    else if (z === 1) ac.setXYZ(i, 0.45, 1, 0.72);
    else ac.setXYZ(i, 1, 0.92, 0.55);
  }
  ap.needsUpdate = true; ac.needsUpdate = true;
}

/* ----- Cập nhật game chính ----- */
function updateWorld(dt) {
  G.time += dt;
  const p = G.p;
  for (const k in p.cd) if (p.cd[k] > 0) p.cd[k] -= dt;
  if (p.comboT > 0) p.comboT -= dt; if (p.invuln > 0) p.invuln -= dt;
  if (p.flash > 0) p.flash -= dt; if (p.atkAnim > 0) p.atkAnim -= dt;
  if (p.spin > 0) p.spin -= dt; if (p.auraT > 0) p.auraT -= dt;
  if (p.model.aura) p.model.aura.visible = p.auraT > 0;
  p.mp = Math.min(p.s.maxmp, p.mp + p.s.regen * dt);

  // hồi máu & mana cạnh lửa trại
  const df = Math.hypot(p.x - CAMPFIRE.x, p.z - CAMPFIRE.z);
  p.nearFire = df < 6.5 && (p.hp < p.s.maxhp || p.mp < p.s.maxmp);
  if (df < 6.5) {
    p.fireTick += dt;
    if (p.fireTick > 0.65) {
      p.fireTick = 0;
      if (p.hp < p.s.maxhp || p.mp < p.s.maxmp) {
        const dh = Math.min(p.s.maxhp - p.hp, Math.ceil(p.s.maxhp * 0.05));
        p.hp += dh; p.mp = Math.min(p.s.maxmp, p.mp + Math.ceil(p.s.maxmp * 0.08));
        if (dh > 0) addText(p.x, getHeight(p.x, p.z) + 2.5, p.z, `+${dh}`, '#7ee787');
      }
    }
  }

  // raycast mặt đất từ chuột
  raycaster.setFromCamera({ x: mouse.ndcX, y: mouse.ndcY }, camera);
  groundPlane.constant = -(getHeight(p.x, p.z));
  raycaster.ray.intersectPlane(groundPlane, aimPt);
  if (G.touch) {
    const ne = nearestEnemy(p.x, p.z, 18);
    if (ne) { aimPt.set(ne.x, getHeight(ne.x, ne.z), ne.z); p.aimYaw = Math.atan2(ne.x - p.x, ne.z - p.z); }
  } else {
    p.aimYaw = Math.atan2(aimPt.x - p.x, aimPt.z - p.z);
    reticle.position.set(aimPt.x, getHeight(aimPt.x, aimPt.z) + 0.14, aimPt.z);
  }

  if (p.alive) {
    if (p.leap) {
      p.leap.t += dt; const u = Math.min(1, p.leap.t / p.leap.dur);
      p.x = lerp(p.leap.sx, p.leap.tx, u); p.z = lerp(p.leap.sz, p.leap.tz, u);
      p.model.root.position.set(p.x, getHeight(p.x, p.z) + Math.sin(u * Math.PI) * 3.8, p.z);
      if (u >= 1) {
        p.leap = null; aoeDamage(p.x, p.z, 6.2, p.s.atk * 2.45, { kb: 12, stun: 1.35, hex: 0xffc870 });
        addRingFx(p.x, p.z, 6.4, 0.48, 0xffc870); burst3D(p.x, getHeight(p.x, p.z) + 0.5, p.z, 24, 0xd8c290, 9);
        addShake(0.8); SFX.play('boom');
      }
    } else if (p.roll > 0) {
      p.roll -= dt; resolveMove(p, Math.sin(p.rollA) * 20 * dt, Math.cos(p.rollA) * 20 * dt, p.r);
      p.moving = true;
    } else {
      const mv = getMoveVec();
      const sp = p.s.spd * (getZone(p.x, p.z) === 1 ? 0.84 : 1) * (p.spin > 0 ? 0.58 : 1);
      resolveMove(p, mv.x * sp * dt, mv.z * sp * dt, p.r);
      p.moving = mv.len > 0.1;
      if (p.moving && p.atkAnim <= 0 && !mouse.down) p.yaw = lerpAngle(p.yaw, Math.atan2(mv.x, mv.z), dt * 11);
      else if (mouse.down || btn.atk || keys.j) p.yaw = lerpAngle(p.yaw, p.aimYaw, dt * 16);
    }
    if (Math.abs(p.kx) + Math.abs(p.kz) > 0.1) { resolveMove(p, p.kx * dt, p.kz * dt, p.r); const f = Math.exp(-9 * dt); p.kx *= f; p.kz *= f; }
    if ((mouse.down || btn.atk || keys.j) && p.cd.atk <= 0 && p.roll <= 0 && !p.leap && G.state === 'play') playerAttack();
    if (!p.leap) p.model.root.position.set(p.x, getHeight(p.x, p.z), p.z);
    p.model.root.rotation.y = p.yaw;
    animateHumanoid(p.model, G.t, p.moving, p.atkAnim, p.spin, p.roll > 0 ? (1 - p.roll / 0.3) : 0);
    heroLight.position.set(p.x, getHeight(p.x, p.z) + 2.8, p.z);
  }

  // la bàn 3D chỉ hướng nhiệm vụ
  const tgt = getQuestTarget();
  if (tgt && p.alive && G.state === 'play' && Math.hypot(tgt.x - p.x, tgt.z - p.z) > 6.5) {
    const a = Math.atan2(tgt.x - p.x, tgt.z - p.z);
    compassMesh.visible = true;
    compassMesh.position.set(p.x + Math.sin(a) * 2.0, getHeight(p.x, p.z) + 0.65 + Math.sin(G.t * 5) * 0.14, p.z + Math.cos(a) * 2.0);
    compassMesh.rotation.y = a;
    compassMesh.material.color.setHex(tgt.hex);
  } else compassMesh.visible = false;

  // kẻ địch
  for (const e of G.enemies) {
    if (e.dead) continue;
    if (Math.hypot(e.x - p.x, e.z - p.z) > 58 && !(e.type === 'boss' && e.state !== 'idle')) continue;
    updateEnemy(e, dt);
  }
  G.enemies = G.enemies.filter((e) => !e.dead);
  for (const r of G.respawns) if (Math.hypot(r.x - p.x, r.z - p.z) > 32) r.t -= dt;
  const rs = G.respawns.filter((r) => r.t <= 0); G.respawns = G.respawns.filter((r) => r.t > 0);
  rs.forEach((r) => spawnEnemy(r.type, r.x, r.z, r.lvl));

  // đạn 3D
  for (const pr of G.projs) {
    pr.life -= dt;
    if (pr.homing && pr.owner === 'p') {
      const t = nearestEnemy(pr.x, pr.z, 22);
      if (t) {
        const sp = Math.hypot(pr.vx, pr.vz), na = lerpAngle(Math.atan2(pr.vx, pr.vz), Math.atan2(t.x - pr.x, t.z - pr.z), dt * 8);
        pr.vx = Math.sin(na) * sp; pr.vz = Math.cos(na) * sp; pr.yaw = na; pr.mesh.rotation.y = na;
      }
    }
    pr.x += pr.vx * dt; pr.z += pr.vz * dt; pr.mesh.position.set(pr.x, getHeight(pr.x, pr.z) + 1.25, pr.z);
    if (pr.life <= 0) { pr.dead = true; continue; }
    if (pr.owner === 'e') {
      if (p.alive && Math.hypot(p.x - pr.x, p.z - pr.z) < pr.r + p.r) { if (hurtPlayer(pr.dmg, pr.x, pr.z, 7)) pr.dead = true; }
    } else {
      for (const e of G.enemies) {
        if (e.dead || pr.hitList?.includes(e)) continue;
        if (Math.hypot(e.x - pr.x, e.z - pr.z) < e.r + pr.r) {
          if (pr.explode) {
            pr.dead = true; addRingFx(pr.x, pr.z, pr.explode, 0.32, 0xff9a3a);
            burst3D(pr.x, getHeight(pr.x, pr.z) + 0.9, pr.z, 14, 0xff9a3a, 7);
            aoeDamage(pr.x, pr.z, pr.explode, pr.dmg, { kb: 7, burn: pr.burn, hex: 0xff9a3a }); SFX.play('boom'); break;
          }
          damageEnemy(e, pr.dmg, { kb: pr.kb || 4, sx: pr.x, sz: pr.z, burn: pr.burn, hex: pr.colorHex });
          if (pr.pierce) (pr.hitList = pr.hitList || []).push(e); else { pr.dead = true; break; }
        }
      }
    }
  }
  G.projs.filter((x) => x.dead).forEach((x) => scene.remove(x.mesh));
  G.projs = G.projs.filter((x) => !x.dead);

  // telegraphs
  for (const t of G.tele) {
    t.t += dt; const u = clamp(t.t / t.dur, 0, 1); t.inner.scale.setScalar(Math.max(0.01, u));
    if (t.meteorMesh) { t.meteorMesh.position.set(lerp(t.x + 9, t.x, u * u), lerp(t.gy + 24, t.gy + 1.0, u * u), lerp(t.z - 6, t.z, u * u)); t.meteorMesh.rotation.x += dt * 4; t.meteorMesh.rotation.y += dt * 3; }
    if (t.t < t.dur) continue; t.done = true;
    scene.remove(t.outer); scene.remove(t.inner); if (t.meteorMesh) scene.remove(t.meteorMesh);
    if (t.owner === 'e') {
      if (p.alive && Math.hypot(p.x - t.x, p.z - t.z) <= t.r + 0.4) hurtPlayer(t.dmg, t.x, t.z, 12);
      addRingFx(t.x, t.z, t.r, 0.38, 0xff5a32); burst3D(t.x, t.gy + 0.8, t.z, 14, 0xff9a3a, 8);
      addShake(t.big ? 0.72 : 0.45); SFX.play('boom');
    } else if (t.meteor) {
      aoeDamage(t.x, t.z, t.r, t.dmg, { kb: 13, stun: 1.1, burn: 4.5, hex: 0xff8a32 });
      addRingFx(t.x, t.z, t.r + 1.5, 0.65, 0xff822e); burst3D(t.x, t.gy + 1.2, t.z, 36, 0xffa838, 12, -12, 0.85);
      addShake(1.25); SFX.play('boom'); SFX.play('thunder');
    } else {
      aoeDamage(t.x, t.z, t.r, t.dmg, { kb: 8, stun: t.stun, hex: 0x9ad8ff });
      addBoltFx(t.x, t.z, 0x9ad8ff); addShake(0.42); SFX.play('thunder');
    }
  }
  G.tele = G.tele.filter((t) => !t.done);

  // pickups & herbs & chests
  for (const k of G.pickups) {
    k.t += dt; k.life -= dt;
    const gy = getHeight(k.x, k.z);
    if (k.t < 0.7) { k.x += k.vx * dt; k.z += k.vz * dt; k.y += k.vy * dt; k.vy -= 18 * dt; if (k.y < gy + 0.55) { k.y = gy + 0.55; k.vy = 0; k.vx *= 0.6; k.vz *= 0.6; } }
    else k.y = gy + 0.65 + Math.sin(G.t * 4 + k.x) * 0.14;
    k.mesh.position.set(k.x, k.y, k.z); k.mesh.rotation.y += dt * 2.4;
    const d = Math.hypot(p.x - k.x, p.z - k.z);
    if (p.alive && k.t > 0.35 && d < 6.0 && k.kind !== 'item') { k.x += ((p.x - k.x) / Math.max(d, 0.1)) * 14 * dt; k.z += ((p.z - k.z) / Math.max(d, 0.1)) * 14 * dt; }
    if (p.alive && k.t > 0.3 && d < 1.8) {
      if (k.kind === 'gold') { p.gold += k.val; G.stats.goldEarned += k.val; addText(p.x, getHeight(p.x, p.z) + 2.5, p.z, `+${k.val}g`, '#ffd23a'); SFX.play('coin'); k.life = -1; }
      else if (k.kind === 'hp') { p.potions.hp++; UI.toast('Nhặt được Bình Máu', 'info'); SFX.play('pickup'); k.life = -1; }
      else if (k.kind === 'mp') { p.potions.mp++; UI.toast('Nhặt được Bình Mana', 'info'); SFX.play('pickup'); k.life = -1; }
      else if (addItem(k.val)) { UI.toast(`Nhặt: <b style="color:${RARITY[k.val.rar].c}">${itemDisplayName(k.val)}</b>`, 'info'); SFX.play('item'); k.life = -1; UI.refreshInv(); }
    }
  }
  G.pickups.filter((k) => k.life <= 0).forEach((k) => scene.remove(k.mesh));
  G.pickups = G.pickups.filter((k) => k.life > 0);
  for (const h of world.herbs) {
    if (h.taken) { h.respawn -= dt; if (h.respawn <= 0) { h.taken = false; h.mesh.visible = true; } continue; }
    h.mesh.rotation.y += dt * 1.4;
    if (p.alive && Math.hypot(p.x - h.x, p.z - h.z) < 2.2) {
      h.taken = true; h.respawn = 120; h.mesh.visible = false; p.herbs++; SFX.play('pickup');
      addText(p.x, getHeight(p.x, p.z) + 2.6, p.z, '+1 Cỏ Huyết', '#ff6a7a');
      burst3D(h.x, getHeight(h.x, h.z) + 0.8, h.z, 10, 0xff5a7a, 4); questCheckAll(); UI.refreshQuest();
    }
  }
  for (const c of world.chests) {
    if (c.open && c.openAnim < 1) { c.openAnim = Math.min(1, c.openAnim + dt * 3); c.lidPivot.rotation.x = -1.45 * c.openAnim; }
    if (c.beacon && !c.open) c.beacon.rotation.y += dt * 1.2;
  }

  // NPC nhìn về người chơi khi đứng gần
  for (const n of G.npcs) {
    if (Math.hypot(n.x - p.x, n.z - p.z) < 8) n.yaw = lerpAngle(n.yaw, Math.atan2(p.x - n.x, p.z - n.z), dt * 5);
    n.model.root.rotation.y = n.yaw;
    animateHumanoid(n.model, G.t + n.seed, false, 0, 0, 0);
  }

  // delayed & particles & fx
  for (const d of G.delayed) { d.t -= dt; if (d.t <= 0) { d.done = true; try { d.fn(); } catch (e) { /* bỏ qua */ } } }
  G.delayed = G.delayed.filter((d) => !d.done);

  for (const q of G.parts) {
    q.life -= dt; q.vy += q.grav * dt;
    q.mesh.position.x += q.vx * dt; q.mesh.position.y += q.vy * dt; q.mesh.position.z += q.vz * dt;
    const f = clamp(q.life / q.max, 0, 1); q.mesh.material.opacity = f; q.mesh.scale.setScalar(q.scale * f);
  }
  G.parts.filter((q) => q.life <= 0).forEach((q) => { scene.remove(q.mesh); q.mesh.material.dispose(); });
  G.parts = G.parts.filter((q) => q.life > 0);

  for (const f of G.fx) {
    f.t += dt; const u = clamp(f.t / f.dur, 0, 1);
    if (f.kind === 'ring') { const r = Math.max(0.2, f.maxR * (1 - Math.pow(1 - u, 3))); f.mesh.scale.setScalar(r); f.mesh.material.opacity = (1 - u) * 0.9; }
    else if (f.kind === 'slash') { f.mesh.rotation.z = f.startZ + u * 1.1; f.mesh.material.opacity = 1 - u; }
    else if (f.kind === 'bolt') { f.mesh.material.opacity = 1 - u; f.light.intensity = 30 * (1 - u); }
  }
  G.fx.filter((f) => f.t >= f.dur).forEach((f) => { scene.remove(f.mesh); f.mesh.geometry.dispose(); f.mesh.material.dispose(); if (f.light) scene.remove(f.light); });
  G.fx = G.fx.filter((f) => f.t < f.dur);

  // khu vực, nhạc, map, tương tác
  const z = getZone(p.x, p.z);
  if (z !== G.zoneId) { G.zoneId = z; UI.zone(z); }
  if (G.state === 'play') SFX.music(G.bossActive ? 'boss' : z === 3 ? 'village' : z === 2 ? 'dungeon' : z === 1 ? 'swamp' : 'field');
  G.interact = nearestInteractable();
  revealMap(world, p.x, p.z);
  if (G.time - (G.lastSave || 0) > 45) { G.lastSave = G.time; saveGame(); }
}

/* ----- Chiếu nhãn 3D -> 2D (số sát thương, máu quái, dấu ! / ? trên NPC) ----- */
const projV = new THREE.Vector3();
function projectToScreen(x, y, z) {
  projV.set(x, y, z).project(camera);
  if (projV.z > 1 || projV.z < -1) return null;
  return { x: (projV.x * 0.5 + 0.5) * window.innerWidth, y: (-projV.y * 0.5 + 0.5) * window.innerHeight };
}
function updateWorldUI(dt) {
  for (const t of G.texts) {
    t.life -= dt; t.y += t.vy * dt;
    const s = projectToScreen(t.x, t.y, t.z);
    if (!s || t.life <= 0) { t.node.style.display = 'none'; continue; }
    t.node.style.display = ''; t.node.style.left = `${s.x}px`; t.node.style.top = `${s.y}px`;
    t.node.style.opacity = clamp((t.life / t.max) * 2, 0, 1);
  }
  G.texts.filter((t) => t.life <= 0).forEach((t) => t.node.remove());
  G.texts = G.texts.filter((t) => t.life > 0);
  for (const e of G.enemies) {
    if (!e.hpNode) continue;
    const show = !e.dead && G.state === 'play' && (e.showBar > 0 || (e.hp < e.maxhp * 0.999 && e.state !== 'idle'));
    if (!show) { e.hpNode.style.display = 'none'; continue; }
    const s = projectToScreen(e.x, getHeight(e.x, e.z) + (e.type === 'golem' ? 3.8 : 2.55), e.z);
    if (!s) { e.hpNode.style.display = 'none'; continue; }
    e.hpNode.style.display = ''; e.hpNode.style.left = `${s.x}px`; e.hpNode.style.top = `${s.y}px`;
    e.hpNode.querySelector('i').style.width = `${clamp(e.hp / e.maxhp, 0, 1) * 100}%`;
  }
  for (const n of G.npcs) {
    if (!n.markNode) continue;
    const mk = G.p && G.state === 'play' ? npcMarker(n.id) : '';
    if (!mk) { n.markNode.style.display = 'none'; continue; }
    const s = projectToScreen(n.x, getHeight(n.x, n.z) + 3.1, n.z);
    if (!s) { n.markNode.style.display = 'none'; continue; }
    n.markNode.style.display = ''; n.markNode.textContent = mk;
    n.markNode.style.color = mk === '?' ? '#ffd23a' : mk === '!' ? '#ffe684' : '#b2b6cc';
    n.markNode.style.left = `${s.x}px`; n.markNode.style.top = `${s.y}px`;
  }
}

/* ----- Camera mượt & Khởi tạo cảnh 3D ----- */
function updateCamera(dt) {
  let sx = 0, sy = 0;
  if (G.shake > 0.02) { sx = rand(-1, 1) * G.shake; sy = rand(-1, 1) * G.shake; G.shake *= Math.exp(-dt * 9); } else G.shake = 0;
  if (G.p && G.state !== 'title') {
    let tx = G.p.x, tz = G.p.z;
    if (G.bossActive && G.boss && !G.boss.dead) { tx = lerp(tx, G.boss.x, 0.25); tz = lerp(tz, G.boss.z, 0.25); }
    const ty = getHeight(tx, tz) + 1.2;
    const k = 1 - Math.exp(-dt * 7.5);
    camFocus.x += (tx - camFocus.x) * k; camFocus.y += (ty - camFocus.y) * k; camFocus.z += (tz - camFocus.z) * k;
    const h = Math.cos(camPitch) * camDist, v = Math.sin(camPitch) * camDist;
    camera.position.set(camFocus.x + Math.sin(camYaw) * h + sx, camFocus.y + v + sy, camFocus.z + Math.cos(camYaw) * h);
    camera.lookAt(camFocus.x, camFocus.y + 0.5, camFocus.z);
    // giữ vùng bóng đổ sắc nét xung quanh người chơi
    sunLight.position.set(camFocus.x + 28, 38, camFocus.z + 22);
    sunLight.target.position.set(camFocus.x, 0, camFocus.z);
    sunLight.target.updateMatrixWorld();
  } else {
    const a = G.t * 0.095;
    camera.position.set(VILLAGE.x + Math.cos(a) * 24, 11.5 + Math.sin(a * 0.8) * 1.5, VILLAGE.z + Math.sin(a) * 24);
    camera.lookAt(VILLAGE.x, 1.5, VILLAGE.z);
  }
}

function initThree() {
  const cv = $('#gl');
  renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;

  scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x3a2e44, 0.0095);
  camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.5, 320);

  sky = createSkyDome(); scene.add(sky);
  hemiLight = new THREE.HemisphereLight(0xb8d0ff, 0x3b3526, 0.72); scene.add(hemiLight);
  sunLight = new THREE.DirectionalLight(0xffcb8c, 1.45);
  sunLight.position.set(28, 38, 22); sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  const sc = sunLight.shadow.camera; sc.left = -36; sc.right = 36; sc.top = 36; sc.bottom = -36; sc.near = 2; sc.far = 110;
  sunLight.shadow.bias = -0.0005;
  scene.add(sunLight); scene.add(sunLight.target);
  heroLight = new THREE.PointLight(0xffd28e, 7, 14, 1.7); scene.add(heroLight);

  tex = createTextures();
  $('#load-fill').style.width = '55%';
  world = buildWorld(scene, tex);
  $('#load-fill').style.width = '88%';

  // 4 NPC 3D
  Object.keys(NPCS).forEach((id) => {
    const pos = world.npcPos[id], model = createNpcModel(id);
    model.root.position.set(pos.x, getHeight(pos.x, pos.z), pos.z);
    const yaw = Math.atan2(VILLAGE.x - pos.x, VILLAGE.z - pos.z);
    model.root.rotation.y = yaw; scene.add(model.root);
    const markNode = el('div', 'w-mark', ''); markNode.style.display = 'none'; $('#world-ui').appendChild(markNode);
    G.npcs.push({ id, x: pos.x, z: pos.z, yaw, model, markNode, seed: rand(0, 10) });
  });

  // tâm ngắm mặt đất & la bàn nhiệm vụ 3D
  reticle = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.6, 24), new THREE.MeshBasicMaterial({ color: 0xffe296, transparent: true, opacity: 0.72, side: THREE.DoubleSide, depthWrite: false }));
  reticle.rotation.x = -Math.PI / 2; reticle.visible = false; scene.add(reticle);

  const cg = new THREE.ConeGeometry(0.36, 1.05, 4); cg.rotateX(Math.PI / 2);
  compassMesh = new THREE.Mesh(cg, new THREE.MeshBasicMaterial({ color: 0xffd23a, transparent: true, opacity: 0.96 }));
  const cOutline = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.2, 4).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x10121a, side: THREE.BackSide }));
  compassMesh.add(cOutline);
  compassMesh.visible = false; scene.add(compassMesh);

  // Post-processing Bloom (tạo ánh sáng ma pháp/lửa/vũ khí tuyệt đẹp!)
  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.38, 0.45, 0.86);
  composer.addPass(bloomPass);
  composer.addPass(new OutputPass());

  window.addEventListener('resize', () => {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    composer.setSize(w, h); bloomPass.setSize(w, h);
  });
}

function buildSelect() {
  const box = $('#select .cards'); box.innerHTML = '';
  Object.entries(CLASSES).forEach(([id, c]) => {
    const card = el('div', 'card', `
      <div class="cic">${ico(c.icon)}</div><h3>${c.name}</h3><p>${c.desc}</p>
      <div class="st">
        <div><span>Sinh lực</span><b>${c.hp}</b></div><div><span>Mana</span><b>${c.mp}</b></div>
        <div><span>Công</span><b>${c.atk}</b></div><div><span>Thủ</span><b>${c.def}</b></div>
        <div><span>Kiểu đánh</span><b>${c.range}</b></div>
      </div>
      <div class="sk-prev"><b>Q:</b> ${c.skills.q.name}<br><b>E:</b> ${c.skills.e.name}<br><b>R:</b> ${c.skills.r.name}</div>`);
    card.style.setProperty('--c', c.color);
    card.onclick = () => { startAudio(); SFX.play('ui'); startNew(id); enterGame(); };
    box.appendChild(card);
  });
}

function bindEvents() {
  const cv = $('#gl');
  window.addEventListener('keydown', (ev) => {
    const k = keyFromEvent(ev);
    if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'tab'].includes(k)) ev.preventDefault();
    if (ev.repeat) { keys[k] = true; return; }
    keys[k] = true; startAudio();
    if (G.state === 'dialog') {
      if (k === 'f' || k === 'enter' || k === ' ') UI.dialogAdvance();
      if (/^[1-9]$/.test(k)) UI.dialogKey(+k - 1);
      if (k === 'escape') UI.closeDialog(); return;
    }
    if (G.state === 'panel') {
      if (k === 'escape') UI.closePanel();
      if (k === 'i' || k === 'c') UI.togglePanel('inv');
      if (k === 'l') UI.togglePanel('quest');
      if (k === 'm') UI.togglePanel('map'); return;
    }
    if (G.state === 'title') { if (k === 'escape') UI.closePanel(); return; }
    if (G.state !== 'play') return;
    if (k === ' ') tryRoll(); else if (k === 'q') useSkill('q'); else if (k === 'e') useSkill('e'); else if (k === 'r') useSkill('r');
    else if (k === 'f' || k === 'enter') interact(); else if (k === '1') usePotion('hp'); else if (k === '2') usePotion('mp');
    else if (k === 'i' || k === 'c') UI.openPanel('inv'); else if (k === 'l') UI.openPanel('quest'); else if (k === 'm') UI.openPanel('map');
    else if (k === 'escape' || k === 'p') UI.openPanel('pause');
  });
  window.addEventListener('keyup', (ev) => { keys[keyFromEvent(ev)] = false; });
  window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; mouse.down = false; mouse.orbit = false; btn.atk = false; });
  cv.addEventListener('mousemove', (ev) => {
    mouse.x = ev.clientX; mouse.y = ev.clientY;
    mouse.ndcX = (ev.clientX / window.innerWidth) * 2 - 1;
    mouse.ndcY = -(ev.clientY / window.innerHeight) * 2 + 1;
    if (mouse.orbit) {
      const dx = ev.clientX - mouse.lastX, dy = ev.clientY - mouse.lastY;
      mouse.orbitMoved += Math.hypot(dx, dy);
      camYaw -= dx * 0.007; camPitch = clamp(camPitch + dy * 0.005, 0.34, 1.18);
      mouse.lastX = ev.clientX; mouse.lastY = ev.clientY;
    }
  });
  cv.addEventListener('mousedown', (ev) => {
    startAudio();
    if (G.state === 'dialog') return UI.dialogAdvance();
    if (G.state !== 'play') return;
    if (ev.button === 0) mouse.down = true;
    if (ev.button === 2 || ev.button === 1) { mouse.orbit = true; mouse.orbitMoved = 0; mouse.lastX = ev.clientX; mouse.lastY = ev.clientY; }
  });
  window.addEventListener('mouseup', (ev) => {
    if (ev.button === 0) mouse.down = false;
    if (ev.button === 2 || ev.button === 1) {
      if (mouse.orbit && mouse.orbitMoved < 6 && ev.button === 2 && G.state === 'play') useSkill('q');
      mouse.orbit = false;
    }
  });
  cv.addEventListener('wheel', (ev) => { camDist = clamp(camDist + ev.deltaY * 0.015, 11, 32); }, { passive: true });
  cv.addEventListener('contextmenu', (ev) => ev.preventDefault());
  $('#dialog').addEventListener('click', (ev) => { if (!ev.target.closest('button')) UI.dialogAdvance(); });
  document.querySelectorAll('#quickbtns button').forEach((b) => (b.onclick = () => { startAudio(); UI.togglePanel(b.dataset.p); }));
  $('#mini-wrap').onclick = () => { startAudio(); UI.togglePanel('map'); };
  $('#btn-time').onclick = () => {
    startAudio(); const o = ['auto', 'day', 'dusk', 'night'];
    G.settings.timeMode = o[(o.indexOf(G.settings.timeMode) + 1) % o.length];
    UI.updateTimeIcon(); UI.toast(`Ánh sáng: ${{ auto: 'Tự động', day: 'Ban ngày', dusk: 'Hoàng hôn', night: 'Ban đêm' }[G.settings.timeMode]}`, 'info'); saveGame();
  };
  $('#btn-fx').onclick = () => {
    startAudio(); G.settings.bloom = !G.settings.bloom;
    UI.toast(`Bloom / Phát sáng: ${G.settings.bloom ? 'Bật (Đẹp)' : 'Tắt (Nhẹ)'}`, 'info'); saveGame();
  };
  $('#btn-mute').onclick = () => { startAudio(); $('#btn-mute').innerHTML = ico(SFX.toggleMute() ? 'mute' : 'sound', 'sm'); };
  $('#btn-full').onclick = () => { if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {}); else document.exitFullscreen?.().catch(() => {}); };
  $('#btn-new').onclick = () => { startAudio(); SFX.play('ui'); $('#title').classList.add('hidden'); $('#select').classList.remove('hidden'); };
  $('#btn-back').onclick = () => { SFX.play('ui'); $('#select').classList.add('hidden'); $('#title').classList.remove('hidden'); };
  $('#btn-continue').onclick = () => { startAudio(); SFX.play('ui'); if (startContinue()) enterGame(); };
  $('#btn-help').onclick = () => { startAudio(); SFX.play('ui'); UI.openPanel('help'); };
  $('#btn-respawn').onclick = () => { SFX.play('ui'); respawnPlayer(); };
  $('#btn-endcont').onclick = () => { $('#ending').classList.add('hidden'); G.state = 'play'; };
  $('#btn-endtitle').onclick = () => { saveGame(); $('#ending').classList.add('hidden'); toTitle(); };
  $('#vol-mus').oninput = (e) => { startAudio(); SFX.setVol('mus', +e.target.value); };
  $('#vol-sfx').oninput = (e) => { startAudio(); SFX.setVol('sfx', +e.target.value); };

  // Cảm ứng
  const joyEl = $('#joy'), stick = $('#stick'); let jid = null;
  const jm = (t) => {
    const r = joyEl.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    let dx = t.clientX - cx, dy = t.clientY - cy; const d = Math.hypot(dx, dy), m = r.width / 2;
    if (d > m) { dx = (dx / d) * m; dy = (dy / d) * m; }
    joy.x = dx / m; joy.y = dy / m; stick.style.transform = `translate(${dx}px,${dy}px)`;
    if (Math.hypot(joy.x, joy.y) < 0.15) joy.x = joy.y = 0;
  };
  joyEl.addEventListener('touchstart', (e) => { e.preventDefault(); jid = e.changedTouches[0].identifier; jm(e.changedTouches[0]); }, { passive: false });
  joyEl.addEventListener('touchmove', (e) => { e.preventDefault(); for (const t of e.changedTouches) if (t.identifier === jid) jm(t); }, { passive: false });
  const jend = (e) => { for (const t of e.changedTouches) if (t.identifier === jid) { jid = null; joy.x = joy.y = 0; stick.style.transform = ''; } };
  joyEl.addEventListener('touchend', jend); joyEl.addEventListener('touchcancel', jend);
  const bind = (id, down, up) => {
    const b = $(id); if (!b) return;
    b.addEventListener('touchstart', (e) => { e.preventDefault(); startAudio(); if (G.state === 'dialog') return UI.dialogAdvance(); if (G.state === 'play') down(); }, { passive: false });
    if (up) { b.addEventListener('touchend', (e) => { e.preventDefault(); up(); }); b.addEventListener('touchcancel', up); }
  };
  bind('#tb-atk', () => (btn.atk = true), () => (btn.atk = false));
  bind('#tb-q', () => useSkill('q')); bind('#tb-e', () => useSkill('e')); bind('#tb-r', () => useSkill('r'));
  bind('#tb-roll', tryRoll); bind('#tb-f', interact); bind('#tb-hp', () => usePotion('hp')); bind('#tb-mp', () => usePotion('mp'));
  window.addEventListener('touchstart', function once() { G.touch = true; $('#touch').classList.remove('hidden'); reticle.visible = false; window.removeEventListener('touchstart', once); }, { passive: true });
}

/* ----- Vòng lặp ----- */
let last = performance.now(), fpsAcc = 0, fpsCnt = 0, fpsT = 0;
function frame(now) {
  const rawDt = (now - last) / 1000;
  let dt = Math.min(0.05, Math.max(0.001, rawDt)); last = now;
  G.t += dt; fpsAcc += rawDt; fpsCnt++; fpsT += rawDt;
  if (fpsT >= 0.45 && G.settings.fps) { $('#fps').textContent = `${Math.round(fpsCnt / fpsAcc)} FPS`; fpsAcc = fpsCnt = fpsT = 0; }
  try {
    if (G.state === 'play') {
      if (G.hitstop > 0) { G.hitstop -= dt; dt = 0; }
      if (dt > 0) updateWorld(dt);
    } else if (G.state === 'dead') updateWorld(dt * 0.45);
    else if (G.state === 'title' || G.state === 'select') {
      G.time += dt * 1.5;
      for (const n of G.npcs) animateHumanoid(n.model, G.t + n.seed, false, 0, 0, 0);
    }
    // khói ống khói nhẹ
    if (Math.random() < dt * 2.5 && G.parts.length < 240) {
      const ch = pick(world.chimneys);
      burst3D(ch.x, ch.y, ch.z, 1, 0xd8d2c6, 0.8, 1.4, 1.4);
    }
    updateAtmosphere(Math.max(0.016, dt));
    updateCamera(Math.max(0.016, dt));
    if (G.settings.bloom) composer.render();
    else renderer.render(scene, camera);
    updateWorldUI(Math.max(0.016, dt));
    UI.update();
  } catch (err) {
    console.error(err); window.__err = (window.__err || 0) + 1; if (window.__err === 1) window.__firstErr = String(err?.stack || err);
  }
  requestAnimationFrame(frame);
}

try {
  initThree(); buildSelect(); bindEvents();
  $('#load-fill').style.width = '100%';
  setTimeout(() => { toTitle(); requestAnimationFrame(frame); }, 180);
} catch (err) {
  console.error(err);
  $('#loading').innerHTML = `<div class="title-box"><div class="logo red" style="font-size:44px">KHÔNG THỂ KHỞI TẠO 3D</div><p class="story">Trình duyệt chưa hỗ trợ WebGL hoặc gặp lỗi tải Three.js:<br><code>${String(err.message || err)}</code></p></div>`;
}
