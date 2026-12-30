'use strict';
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { TAU, clamp, lerp, lerpAngle, angDiff, rand, randi, pick, $, el, ico, SFX } from './core.js';
import { CLASSES, ENEMIES, RARITY, MATERIALS, RECIPES, ARMOR_NAMES, CHARM_NAMES, EPITHETS, QUESTS, NPCS, ZONES } from './data.js';
import { createTextures, createSkyDome, bakeSkyEnv } from './textures.js';
import { getTerrainNormal, applySlopePhysics, resolveActorCollisions, stepVerticalPhysics, stepBallisticProjectile, stepDebrisBody } from './physics.js';
import { buildWorld, getHeight, getZone, revealMap, rebuildMapFog, VILLAGE, CAMPFIRE, RUINS, GATE, ARENA, WATER_Y } from './world3d.js';
import { createHeroModel, updateHeroWeaponVisual, updateVerletCape, createNpcModel, createEnemyModel, animateHumanoid, animateEnemy } from './models3d.js';
import { createUI } from './ui.js';

const INV_MAX = 24, MAX_UPG = 5;
const G = {
  state: 'loading', t: 0, time: 45, p: null, enemies: [], projs: [], stuckArrows: [], tele: [], parts: [], debris: [], fx: [], pickups: [], texts: [],
  npcs: [], delayed: [], respawns: [], shake: 0, hitstop: 0, flags: {}, boss: null, bossActive: false, shop: [], shopLvl: 0,
  zoneId: 5, interact: null, touch: false, flash: 0, pinnedQuest: null,
  stats: { crits: 0, maxHit: 0, goldEarned: 0, chests: 0, upgrades: 0, crafted: 0, crates: 0, deaths: 0 },
  settings: { timeMode: 'dusk', quality: 'high', shake: true, fps: false },
};
let renderer, scene, camera, composer, bloomPass, sky, hemiLight, sunLight, heroLight, tex, world, envTex;
let reticle, compassMesh, lastEnvMode = '', envBakeTimer = 0;
let camYaw = 0.55, camPitch = 0.62, camDist = 19.5, camFocus = new THREE.Vector3(VILLAGE.x, 1.5, VILLAGE.z);
const later = (sec, fn) => G.delayed.push({ t: sec, fn });
const xpNeed = (L) => Math.floor(32 * Math.pow(L, 1.58));
const itemValue = (it) => Math.round((12 + it.ilvl * 7) * (1 + it.rar * 1.15) * (1 + (it.upg || 0) * 0.35));
const upgradeCost = (it) => Math.round((32 + it.ilvl * 12 + it.rar * 22) * Math.pow(1.65, it.upg || 0));
const price = (it) => Math.round(it.value * 1.25);
const sellP = (it) => Math.max(1, Math.round(it.value * 0.42));
const addShake = (n) => { if (G.settings.shake) G.shake = Math.max(G.shake, n); };
function startAudio() { SFX.init(); SFX.resume(); }

/* ----- Chất lượng đồ họa 3D (Siêu thực / Cao / Cân bằng / Nhẹ) ----- */
function applyQuality() {
  if (!renderer) return;
  const q = G.settings.quality || 'high';
  const dpr = q === 'ultra' ? Math.min(window.devicePixelRatio || 1, 2) : q === 'high' ? Math.min(window.devicePixelRatio || 1, 1.5) : q === 'med' ? 1.2 : 1;
  renderer.setPixelRatio(dpr);
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  composer.setSize(window.innerWidth, window.innerHeight);
  bloomPass.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = q !== 'low';
  bloomPass.enabled = (q === 'ultra' || q === 'high');
  bloomPass.strength = q === 'ultra' ? 0.38 : 0.3;
  bloomPass.threshold = q === 'ultra' ? 0.88 : 0.92;
  world.grassInst.visible = q !== 'low';
  UI.toast(`Chất lượng đồ họa: ${{ ultra: 'Siêu thực', high: 'Cao', med: 'Cân bằng', low: 'Nhẹ' }[q]}`, 'info');
}

/* ----- Kỹ năng & Cây Kỹ Năng (12 nhánh, nâng lên Cấp 5) ----- */
function skLv(k) { return (G.p && G.p.skLv && G.p.skLv[k]) || 1; }
function skillCooldown(k) {
  if (!G.p) return 8;
  const base = CLASSES[G.p.cls].skills[k].cd;
  const lv = skLv(k), pLv = G.p.cls === 'mage' ? skLv('passive') - 1 : 0;
  return Math.max(2.5, base * (1 - (lv - 1) * 0.08 - pLv * 0.05));
}
function skillDesc(cls, k, lv) {
  const m = lv - 1;
  if (cls === 'warrior') {
    if (k === 'passive') return `+${m * 12}% ST chém, +${m * 2}% bạo kích, hút máu ${m > 0 ? (m * 2 + '%') : '0%'}`;
    if (k === 'q') return `${(1.35 + m * 0.28).toFixed(2)}× ST, bán kính ${(6.2 + m * 0.55).toFixed(1)}m, CD ${(7 * (1 - m * 0.08)).toFixed(1)}s`;
    if (k === 'e') return `${(2.4 + m * 0.45).toFixed(2)}× ST, choáng ${(1.2 + m * 0.25).toFixed(1)}s, ${6 + m * 2} gai đá`;
    return `${(2.6 + m * 0.55).toFixed(2)}× ST, ${3 + Math.floor(m / 2)} sóng lửa, giảm ST ${35 + m * 4}%`;
  }
  if (cls === 'archer') {
    if (k === 'passive') return `+${m * 3}% bạo kích, +${m * 5}% tốc đánh, +${m * 2} tốc tên`;
    if (k === 'q') return `${7 + m * 2} mũi tên parabol, ${(0.9 + m * 0.16).toFixed(2)}× ST mỗi tên`;
    if (k === 'e') return `${(3.2 + m * 0.65).toFixed(2)}× ST xuyên thấu, CD ${(9 * (1 - m * 0.08)).toFixed(1)}s`;
    return `${12 + m * 2} tên tự dẫn, ${(1.2 + m * 0.22).toFixed(2)}× ST mỗi tên`;
  }
  if (k === 'passive') return `+${m * 12}% ST phép, +${(m * 1.5).toFixed(1)} hồi mana/s, -${m * 5}% CD`;
  if (k === 'q') return `${(1.6 + m * 0.35).toFixed(2)}× ST, ${8 + m * 2} cột băng, chậm ${(3.4 + m * 0.5).toFixed(1)}s`;
  if (k === 'e') return `${3 + m} tia sét, ${(2.35 + m * 0.42).toFixed(2)}× ST, choáng ${(0.8 + m * 0.18).toFixed(1)}s`;
  return `${(4.5 + m * 0.9).toFixed(2)}× ST thiên thạch, bán kính ${(7.8 + m * 0.7).toFixed(1)}m`;
}
function upgradeSkill(k) {
  const p = G.p; if (!p || !(p.sp > 0)) return;
  const max = CLASSES[p.cls].skills[k].max;
  if ((p.skLv[k] || 1) >= max) return;
  p.skLv[k] = (p.skLv[k] || 1) + 1; p.sp--;
  recalc(p); SFX.play('skillUp');
  UI.toast(`Nâng <b>${CLASSES[p.cls].skills[k].name}</b> lên Cấp ${p.skLv[k]}!`, 'level');
  burst3D(p.x, p.y + 1.5, p.z, 22, 0x86f59e, 7, -6, 0.7);
  saveGame();
}

/* ----- Vật phẩm, Nguyên liệu & Rèn vũ khí từ Drops ----- */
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
  const it = { id: Math.random().toString(36).slice(2), slot, rar, ilvl, upg: 0, atk: 0, def: 0, hp: 0, mp: 0, crit: 0, spd: 0, aspd: 0, burn: false };
  const mult = 1 + rar * 0.3, tier = Math.min(c.weapons.length - 1, Math.floor(ilvl / 3));
  if (slot === 'weapon') {
    it.name = c.weapons[tier]; it.icon = c.wicon;
    it.atk = Math.round((3 + ilvl * 2.25) * mult * rand(0.92, 1.08));
    if (rar >= 1) it.crit = +(rand(0.01, 0.022) * rar).toFixed(3);
    if (rar >= 3) it.aspd = +(0.05 * (rar - 2)).toFixed(2);
    if (rar >= 4) it.burn = true;
  } else if (slot === 'armor') {
    it.name = ARMOR_NAMES[Math.min(ARMOR_NAMES.length - 1, tier)]; it.icon = 'armor';
    it.def = Math.round((2 + ilvl * 1.4) * mult * rand(0.92, 1.08));
    if (rar >= 1) it.hp = Math.round(ilvl * 3.6 * rar);
    if (rar >= 3) it.spd = 0.32 * (rar - 2);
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
function canCraft(rec) {
  const p = G.p; if (!p || p.gold < rec.gold || p.inv.length >= INV_MAX) return false;
  return Object.entries(rec.mats).every(([mk, need]) => ((p.mats && p.mats[mk]) || 0) >= need);
}
function craftRecipe(rec) {
  if (!canCraft(rec)) { UI.toast('Chưa đủ nguyên liệu, vàng hoặc túi đồ đầy!', 'warn'); return false; }
  const p = G.p; p.gold -= rec.gold;
  Object.entries(rec.mats).forEach(([mk, need]) => { p.mats[mk] -= need; });
  const icon = rec.classIcon ? CLASSES[p.cls].wicon : rec.icon;
  const nm = rec.classIcon ? `${rec.name} (${CLASSES[p.cls].name})` : rec.name;
  const it = { id: Math.random().toString(36).slice(2), name: nm, slot: rec.slot, icon, rar: rec.rar, ilvl: rec.ilvl, upg: 0, atk: 0, def: 0, hp: 0, mp: 0, crit: 0, spd: 0, aspd: 0, burn: !!rec.fixed.burn, ...rec.fixed };
  it.value = itemValue(it); addItem(it);
  G.stats.crafted = (G.stats.crafted || 0) + 1;
  SFX.play('forge'); SFX.play('item');
  UI.toast(`Rèn thành công: <b style="color:${RARITY[it.rar].c}">${it.name}</b>`, 'level');
  burst3D(p.x, p.y + 1.4, p.z, 30, RARITY[it.rar].hex, 9, -10, 0.85);
  questEvent('craft', 'any', 1); saveGame(); return true;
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
  const pLv = ((p.skLv && p.skLv.passive) || 1) - 1;
  const s = {
    atk: c.atk + (L - 1) * 2.3 + a.str * 2.4,
    def: c.def + (L - 1) * 1.05 + a.vit * 0.8,
    maxhp: c.hp + (L - 1) * 15 + a.vit * 18,
    maxmp: c.mp + (L - 1) * 5 + a.int * 10,
    crit: 0.06 + a.agi * 0.009 + (p.cls === 'archer' ? pLv * 0.03 : p.cls === 'warrior' ? pLv * 0.02 : 0),
    spd: c.speed + a.agi * 0.18,
    aspd: a.agi * 0.013 + (p.cls === 'archer' ? pLv * 0.05 : 0),
    regen: c.mpRegen + a.int * 0.6 + (p.cls === 'mage' ? pLv * 1.5 : 0),
  };
  for (const k of ['weapon', 'armor', 'charm']) {
    const it = p.eq[k]; if (!it) continue; const st = itemStats(it);
    s.atk += st.atk; s.def += st.def; s.maxhp += st.hp; s.maxmp += st.mp; s.crit += st.crit; s.spd += st.spd; s.aspd += st.aspd;
  }
  s.atk = Math.round(s.atk); s.def = Math.round(s.def); s.maxhp = Math.round(s.maxhp); s.maxmp = Math.round(s.maxmp);
  s.crit = Math.min(0.8, s.crit);
  p.maxStam = 100 + a.vit * 6;
  p.s = s; p.hp = Math.min(p.hp, s.maxhp); p.mp = Math.min(p.mp, s.maxmp); p.stam = Math.min(p.stam ?? p.maxStam, p.maxStam);
}
function addItem(it) { if (G.p.inv.length >= INV_MAX) return false; G.p.inv.push(it); return true; }
function upgradeItem(it) {
  if (!it || (it.upg || 0) >= MAX_UPG) return false;
  const cost = upgradeCost(it); if (G.p.gold < cost) { UI.toast('Không đủ vàng để cường hóa!', 'warn'); return false; }
  G.p.gold -= cost; it.upg = (it.upg || 0) + 1; it.value = itemValue(it); G.stats.upgrades++;
  recalc(G.p); syncWeapon(); SFX.play('forge');
  UI.toast(`Cường hóa: <b style="color:${RARITY[it.rar].c}">${itemDisplayName(it)}</b>`, 'quest');
  burst3D(G.p.x, G.p.y + 1.4, G.p.z, 22, 0xffdd77, 7); saveGame(); return true;
}
function spendAttr(id) {
  const p = G.p; if (!p || p.attrPts <= 0) return;
  p.attr[id] = (p.attr[id] || 0) + 1; p.attrPts--;
  const ph = p.s.maxhp, pm = p.s.maxmp; recalc(p);
  p.hp += Math.max(0, p.s.maxhp - ph); p.mp += Math.max(0, p.s.maxmp - pm); SFX.play('ui');
}
function syncWeapon() { if (G.p && G.p.model) updateHeroWeaponVisual(G.p.model, G.p.eq.weapon); }
const weaponHex = (p) => (p.eq.weapon ? RARITY[p.eq.weapon.rar].hex : 0xdfe6f5);

/* ----- Hiệu ứng 3D Điện Ảnh & Mảnh Vỡ Vật Lý ----- */
const partGeo = new THREE.SphereGeometry(0.14, 6, 5);
function burst3D(x, y, z, n, colorHex, speed = 6, grav = -14, life = 0.55) {
  const matBase = new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 1 });
  for (let i = 0; i < n && G.parts.length < 300; i++) {
    const m = new THREE.Mesh(partGeo, i === 0 ? matBase : matBase.clone());
    m.position.set(x, y, z);
    const a = rand(0, TAU), sp = rand(0.35, 1) * speed;
    scene.add(m);
    G.parts.push({ mesh: m, vx: Math.cos(a) * sp, vy: rand(0.25, 1.05) * speed * 0.65, vz: Math.sin(a) * sp, life: rand(0.55, 1) * life, max: life, grav, scale: rand(0.6, 1.65) });
  }
}
function spawnDebris(x, y, z, n, colorHex, scale = 0.25, speed = 6) {
  const geo = new THREE.BoxGeometry(scale, scale * 0.7, scale * 1.4);
  for (let i = 0; i < n && G.debris.length < 90; i++) {
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.85 }));
    m.position.set(x, y, z); m.castShadow = true; scene.add(m);
    const a = rand(0, TAU), sp = rand(0.5, 1.1) * speed;
    G.debris.push({ mesh: m, x, y, z, vx: Math.cos(a) * sp, vy: rand(3.5, 7.5), vz: Math.sin(a) * sp, rx: rand(-8, 8), ry: rand(-8, 8), rz: rand(-8, 8), rad: scale * 0.5, life: rand(1.4, 2.4) });
  }
}
function addRingFx(x, z, maxR, dur, colorHex, yOff = 0.25) {
  const m = new THREE.Mesh(new THREE.RingGeometry(0.74, 1.0, 36), new THREE.MeshBasicMaterial({ color: colorHex, side: THREE.DoubleSide, transparent: true, opacity: 0.92, depthWrite: false, blending: THREE.AdditiveBlending }));
  m.rotation.x = -Math.PI / 2; m.position.set(x, getHeight(x, z) + yOff, z); scene.add(m);
  G.fx.push({ kind: 'ring', mesh: m, maxR, t: 0, dur });
}
function addPillarFx(x, z, radius, height, dur, colorHex) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.5, radius, height, 18, 1, true), new THREE.MeshBasicMaterial({ color: colorHex, side: THREE.DoubleSide, transparent: true, opacity: 0.82, depthWrite: false, blending: THREE.AdditiveBlending }));
  m.position.set(x, getHeight(x, z) + height / 2, z); scene.add(m);
  G.fx.push({ kind: 'pillar', mesh: m, t: 0, dur });
}
function addSpikeRing(x, z, r, count, colorHex, dur = 0.9) {
  const g = new THREE.Group(); const gy = getHeight(x, z);
  const mat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.45, metalness: 0.25, emissive: colorHex, emissiveIntensity: 0.22 });
  for (let i = 0; i < count; i++) {
    const a = (i / count) * TAU;
    const sp = new THREE.Mesh(new THREE.ConeGeometry(0.45, rand(1.8, 3.0), 5), mat);
    sp.position.set(x + Math.cos(a) * r, getHeight(x + Math.cos(a) * r, z + Math.sin(a) * r) + 0.6, z + Math.sin(a) * r);
    sp.rotation.set(Math.sin(a) * 0.22, a, -Math.cos(a) * 0.22); sp.castShadow = true; g.add(sp);
  }
  scene.add(g); G.fx.push({ kind: 'spikes', mesh: g, mat, baseY: gy, t: 0, dur });
}
function addSlashFx(x, y, z, yaw, radius, colorHex, big = false) {
  const m = new THREE.Mesh(new THREE.RingGeometry(radius * 0.44, radius, 26, 1, -1.1, 2.2), new THREE.MeshBasicMaterial({ color: colorHex, side: THREE.DoubleSide, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending }));
  m.rotation.x = -Math.PI / 2; m.rotation.z = yaw - Math.PI / 2; m.position.set(x, y, z);
  if (big) m.scale.setScalar(1.24); scene.add(m);
  G.fx.push({ kind: 'slash', mesh: m, t: 0, dur: 0.22, startZ: m.rotation.z });
}
function addBoltFx(x, z, colorHex = 0xaad8ff) {
  const gy = getHeight(x, z), pts = [];
  for (let i = 0; i <= 8; i++) { const f = i / 8; pts.push(new THREE.Vector3(x + (i === 0 || i === 8 ? 0 : rand(-1.3, 1.3)), gy + (1 - f) * 20, z + (i === 0 || i === 8 ? 0 : rand(-1.3, 1.3)))); }
  const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.22, 5, false), new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 1, blending: THREE.AdditiveBlending }));
  scene.add(m);
  const fl = new THREE.PointLight(colorHex, 34, 22); fl.position.set(x, gy + 2.5, z); scene.add(fl);
  G.fx.push({ kind: 'bolt', mesh: m, light: fl, t: 0, dur: 0.3 });
}
function addTele(x, z, r, dur, dmg, owner, opts = {}) {
  const gy = getHeight(x, z), color = opts.color ?? (owner === 'e' ? 0xff4230 : 0x6ec0ff);
  const outer = new THREE.Mesh(new THREE.RingGeometry(r * 0.9, r, 32), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.88, side: THREE.DoubleSide, depthWrite: false }));
  outer.rotation.x = -Math.PI / 2; outer.position.set(x, gy + 0.14, z); scene.add(outer);
  const inner = new THREE.Mesh(new THREE.CircleGeometry(r, 32), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false }));
  inner.rotation.x = -Math.PI / 2; inner.position.set(x, gy + 0.12, z); inner.scale.setScalar(0.01); scene.add(inner);
  let meteorMesh = null;
  if (opts.meteor) {
    meteorMesh = new THREE.Mesh(new THREE.DodecahedronGeometry(1.65, 1), new THREE.MeshStandardMaterial({ color: 0x3b1c12, emissive: 0xff6e20, emissiveIntensity: 2.5, roughness: 0.65 }));
    meteorMesh.position.set(x + 11, gy + 28, z - 8); scene.add(meteorMesh);
  }
  G.tele.push({ x, z, gy, r, t: 0, dur, dmg, owner, outer, inner, meteorMesh, ...opts });
}
function addText(x, y, z, text, color, crit = false) {
  const node = el('div', 'w-dmg' + (crit ? ' crit' : ''), text); if (!crit) node.style.color = color;
  $('#world-ui').appendChild(node);
  G.texts.push({ x, y, z, vy: crit ? 2.5 : 1.75, life: crit ? 1.05 : 0.82, max: crit ? 1.05 : 0.82, node, crit });
}

/* ----- Di chuyển va chạm môi trường ----- */
function resolveEnv(ent, r) {
  ent.x = clamp(ent.x, -70, 70); ent.z = clamp(ent.z, -70, 70);
  for (let pass = 0; pass < 2; pass++) {
    for (const c of world.colliders) {
      const ox = ent.x - c.x, oz = ent.z - c.z, d = Math.hypot(ox, oz), minD = c.r + r;
      if (d < minD && d > 0.0001) { ent.x = c.x + (ox / d) * minD; ent.z = c.z + (oz / d) * minD; }
    }
  }
}

/* ----- Người chơi ----- */
function clearHeroMesh() {
  if (G.p && G.p.model) { scene.remove(G.p.model.root); if (G.p.model.verletCape) scene.remove(G.p.model.verletCape.mesh); }
}
function newPlayer(cls) {
  clearHeroMesh(); const c = CLASSES[cls];
  const model = createHeroModel(cls); scene.add(model.root);
  if (model.verletCape) scene.add(model.verletCape.mesh);
  const py = getHeight(VILLAGE.x, VILLAGE.z + 4.4);
  const p = {
    cls, x: VILLAGE.x, y: py, z: VILLAGE.z + 4.4, vx: 0, vy: 0, vz: 0, r: 0.62, mass: 75, yaw: Math.PI, aimYaw: 0,
    lvl: 1, xp: 0, hp: c.hp, mp: c.mp, stam: 100, maxStam: 100, gold: 40, herbs: 0, relics: 0,
    potions: { hp: 3, mp: 1 }, mats: {}, inv: [], eq: { weapon: null, armor: null, charm: null }, quests: {}, kills: 0,
    attr: { str: 0, agi: 0, int: 0, vit: 0 }, attrPts: 0, sp: 1, skLv: { passive: 1, q: 1, e: 1, r: 1 },
    cd: { atk: 0, q: 0, e: 0, r: 0, roll: 0, pot: 0 }, roll: 0, rollA: 0, invuln: 0, combo: 0, comboT: 0,
    flash: 0, alive: true, atkAnim: 0, spin: 0, leap: null, auraT: 0, nearFire: false, fireTick: 0, moving: false,
    grounded: true, wasGrounded: true, coyote: 0.14, inWater: false, wasInWater: false, stepTick: 0, model,
  };
  G.p = p; p.eq.weapon = makeItem('weapon', 1, 0, cls);
  recalc(p); syncWeapon(); p.hp = p.s.maxhp; p.mp = p.s.maxmp; p.stam = p.maxStam;
  return p;
}
function addXp(n) {
  const p = G.p; p.xp += n;
  while (p.xp >= xpNeed(p.lvl)) {
    p.xp -= xpNeed(p.lvl); p.lvl++; p.attrPts += 3; p.sp = (p.sp || 0) + 1;
    recalc(p); p.hp = p.s.maxhp; p.mp = p.s.maxmp; p.stam = p.maxStam;
    UI.toast(`Lên cấp ${p.lvl}! +3 Tiềm năng & +1 Điểm Kỹ Năng (K)`, 'level'); SFX.play('level');
    burst3D(p.x, p.y + 1.2, p.z, 34, 0xffe27a, 8, -6, 0.9); addRingFx(p.x, p.z, 6.4, 0.72, 0xffe27a); refreshShop(true);
  }
}
function hurtPlayer(dmg, sx, sz, kb = 8) {
  const p = G.p; if (!p.alive || p.invuln > 0 || p.roll > 0 || p.leap) return false;
  const auraMul = p.auraT > 0 ? Math.max(0.45, 0.65 - (skLv('r') - 1) * 0.04) : 1;
  const real = Math.max(1, Math.round(dmg * auraMul * 60 / (60 + p.s.def * 2.5)));
  p.hp -= real; p.invuln = 0.52; p.flash = 0.22; addShake(0.55); G.flash = 0.28;
  const a = Math.atan2(p.x - sx, p.z - sz); p.vx += Math.sin(a) * kb; p.vz += Math.cos(a) * kb;
  addText(p.x, p.y + 2.6, p.z, `-${real}`, '#ff6060'); burst3D(p.x, p.y + 1.2, p.z, 10, 0xd83030, 5.5); SFX.play('hurt');
  if (p.hp <= 0) {
    p.hp = 0; p.alive = false; G.state = 'dead'; G.stats.deaths++; G.bossActive = false; SFX.play('death');
    setTimeout(() => UI.showDeath(), 880);
  }
  return true;
}
function respawnPlayer() {
  const p = G.p; p.alive = true; p.hp = p.s.maxhp; p.mp = p.s.maxmp; p.stam = p.maxStam; p.gold = Math.floor(p.gold * 0.9);
  p.x = VILLAGE.x; p.z = VILLAGE.z + 4.4; p.y = getHeight(p.x, p.z); p.vx = p.vy = p.vz = 0;
  p.invuln = 2; p.leap = null; p.roll = 0; p.auraT = 0; G.state = 'play'; spawnAllEnemies(); G.bossActive = false;
  UI.hideDeath(); saveGame();
}

/* ----- Kẻ địch 13 loại & Boss 3 giai đoạn ----- */
function clearEnemies() {
  for (const e of G.enemies) {
    if (e.model) { scene.remove(e.model.root); if (e.model.verletCape) scene.remove(e.model.verletCape.mesh); }
    if (e.hpNode) e.hpNode.remove();
  }
  G.enemies = [];
}
function spawnEnemy(type, x, z, lvl) {
  const d = ENEMIES[type]; lvl = lvl || randi(d.lvl[0], d.lvl[1]);
  const model = createEnemyModel(type), y = getHeight(x, z);
  model.root.position.set(x, y, z); scene.add(model.root);
  if (model.verletCape) scene.add(model.verletCape.mesh);
  let hpNode = null;
  if (type !== 'boss') {
    hpNode = el('div', 'w-hp' + (d.tier === 'golem' ? ' golem' : d.tier === 'elite' ? ' elite' : ''), `<div class="wl">C${lvl} ${d.name}</div><div class="wb"><i></i></div>`);
    hpNode.style.display = 'none'; $('#world-ui').appendChild(hpNode);
  }
  const e = {
    type, tier: d.tier, mass: d.mass || 65, x, y, z, hx: x, hz: z, vx: 0, vy: 0, vz: 0, r: d.r, lvl,
    hp: d.hp, maxhp: d.hp, dmg: d.dmg, speed: d.speed, grounded: true, wasGrounded: true, coyote: 0,
    state: 'idle', st: 0, t: rand(0, 10), seed: rand(0, 20), yaw: rand(0, TAU),
    flash: 0, stun: 0, slow: 0, burn: 0, burnTick: 0, dead: false, atkCd: rand(0.4, 1.5), hitCd: 0,
    wt: rand(1, 3), wa: rand(0, TAU), wm: false, sd: Math.random() < 0.5 ? 1 : -1, did: false, la: 0,
    showBar: 0, atkT: 2, phase: 1, lastPhase: 1, model, hpNode,
  };
  G.enemies.push(e); return e;
}
function spawnAllEnemies() {
  clearEnemies();
  for (const pr of G.projs) scene.remove(pr.mesh); G.projs = [];
  for (const s of G.stuckArrows) scene.remove(s.mesh); G.stuckArrows = [];
  for (const t of G.tele) { scene.remove(t.outer); scene.remove(t.inner); if (t.meteorMesh) scene.remove(t.meteorMesh); } G.tele = [];
  G.respawns = []; G.boss = null;
  for (const s of world.spawns) {
    if (s.type === 'boss') { if (G.flags.bossDead) continue; G.boss = spawnEnemy('boss', s.x, s.z); continue; }
    spawnEnemy(s.type, s.x, s.z);
  }
}
function addPickup(kind, x, z, val) {
  const g = new THREE.Group(), y = getHeight(x, z);
  let col = 0xffd23a;
  if (kind === 'gold') {
    const coin = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.08, 12), new THREE.MeshStandardMaterial({ color: 0xffd23a, metalness: 0.9, roughness: 0.18, emissive: 0x6b4a08 }));
    coin.rotation.x = Math.PI / 2; g.add(coin);
  } else if (kind === 'hp' || kind === 'mp') {
    col = kind === 'hp' ? 0xff4c60 : 0x4b94ff;
    g.add(new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), new THREE.MeshBasicMaterial({ color: col })));
  } else if (kind === 'mat') {
    col = parseInt(MATERIALS[val.id].color.slice(1), 16);
    g.add(new THREE.Mesh(new THREE.DodecahedronGeometry(0.3, 0), new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.65, roughness: 0.3 })));
  } else {
    col = RARITY[val.rar].hex;
    g.add(new THREE.Mesh(new THREE.OctahedronGeometry(0.38, 0), new THREE.MeshBasicMaterial({ color: col })));
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.26, 5.5, 8, 1, true), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
    beam.position.y = 2.75; g.add(beam);
  }
  const a = rand(0, TAU); g.position.set(x, y + 0.7, z); scene.add(g);
  G.pickups.push({ kind, val, x, y: y + 0.9, z, vx: Math.cos(a) * rand(2.2, 4.6), vy: rand(5.2, 8.2), vz: Math.sin(a) * rand(2.2, 4.6), rad: 0.28, t: 0, life: kind === 'item' || kind === 'mat' ? 120 : 45, mesh: g });
}
function lootFor(e) {
  const d = ENEMIES[e.type];
  addPickup('gold', e.x, e.z, randi(d.gold[0], d.gold[1]) + Math.floor(e.lvl * 0.8));
  if (d.drops) d.drops.forEach(([matId, ch, qty]) => { if (Math.random() < ch) addPickup('mat', e.x + rand(-0.4, 0.4), e.z + rand(-0.4, 0.4), { id: matId, qty }); });
  const eqCh = { normal: 0.14, elite: 0.32, golem: 0.55, boss: 1.0 }[d.tier] || 0.15;
  const bias = { normal: 0.1, elite: 0.9, golem: 1.3, boss: 3.2 }[d.tier] || 0;
  if (Math.random() < eqCh) addPickup('item', e.x, e.z, makeItem(pick(['weapon', 'armor', 'charm', 'weapon', 'armor']), Math.max(1, e.lvl + randi(-1, 1)), rollRarity(bias)));
  if (e.type === 'boss') { addPickup('item', e.x + 1.4, e.z, makeItem('weapon', 16, 4)); addPickup('item', e.x - 1.4, e.z, makeItem('armor', 15, 3)); }
  if (Math.random() < 0.22) addPickup('hp', e.x, e.z, 1);
  if (Math.random() < 0.14) addPickup('mp', e.x, e.z, 1);
}
function killEnemy(e) {
  if (e.dead) return; e.dead = true; G.p.kills++;
  const ey = getHeight(e.x, e.z), big = e.type === 'boss' || e.tier === 'golem';
  burst3D(e.x, ey + 1.2, e.z, big ? 40 : 18, e.type.includes('slime') ? 0x6ce86a : e.type.includes('skeleton') ? 0xe8e2cc : 0xff7040, big ? 11 : 7);
  if (e.tier === 'golem' || e.type.includes('skeleton')) spawnDebris(e.x, ey + 1.2, e.z, e.tier === 'golem' ? 10 : 6, e.type.includes('skeleton') ? 0xe4dec8 : 0x5c6066, e.tier === 'golem' ? 0.36 : 0.22, 8);
  SFX.play('kill'); G.hitstop = Math.max(G.hitstop, e.type === 'boss' ? 0.34 : 0.04);
  if (e.model) { scene.remove(e.model.root); if (e.model.verletCape) scene.remove(e.model.verletCape.mesh); }
  if (e.hpNode) e.hpNode.remove();
  lootFor(e); addXp(Math.round((8 + 4.4 * e.lvl) * ENEMIES[e.type].xp));
  questEvent('killGroup', e.type, 1);
  if (e.type !== 'boss') G.respawns.push({ type: e.type, x: e.hx, z: e.hz, lvl: e.lvl, t: 75 });
  else {
    G.flags.bossDead = true; G.bossActive = false; addShake(1.7);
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
  e.hp -= v; e.flash = 0.14; e.showBar = 5.5;
  if (crit) G.stats.crits++; if (v > G.stats.maxHit) G.stats.maxHit = v;
  if (e.state === 'idle') e.state = 'chase';
  addText(e.x + rand(-0.4, 0.4), getHeight(e.x, e.z) + (e.type === 'boss' ? 5.2 : e.tier === 'golem' ? 3.8 : 2.5), e.z, crit ? `${v}!` : `${v}`, o.color || '#fff', crit);
  burst3D(e.x, e.y + 1.1, e.z, crit ? 9 : 4, o.hex || 0xffffff, 6);
  if (!o.silent) {
    SFX.play(crit ? 'crit' : 'hit'); G.hitstop = Math.max(G.hitstop, crit ? 0.04 : 0.016); addShake(crit ? 0.34 : 0.14);
    // Hút máu nội tại Kiếm Sĩ
    if (G.p.cls === 'warrior' && skLv('passive') > 1 && o.melee) {
      const heal = Math.max(1, Math.round(v * (skLv('passive') - 1) * 0.02));
      G.p.hp = Math.min(G.p.s.maxhp, G.p.hp + heal);
    }
  }
  // Xung lượng đẩy lùi tỉ lệ nghịch khối lượng vật lý!
  if (o.kb && e.type !== 'boss') {
    const a = Math.atan2(e.x - (o.sx ?? G.p.x), e.z - (o.sz ?? G.p.z));
    const impulse = (o.kb * 65) / (e.mass || 65);
    e.vx += Math.sin(a) * impulse; e.vz += Math.cos(a) * impulse;
    if (e.mass < 90 && impulse > 5) e.vy = Math.max(e.vy, Math.min(5.5, impulse * 0.4));
  }
  if (o.stun && e.type !== 'boss') e.stun = Math.max(e.stun, o.stun);
  if (o.slow) e.slow = Math.max(e.slow, o.slow);
  if (o.burn) e.burn = Math.max(e.burn, o.burn);
  if (e.hp <= 0) killEnemy(e);
}
function aoeDamage(x, z, r, dmg, o = {}) {
  let n = 0;
  for (const e of G.enemies) if (!e.dead && Math.hypot(e.x - x, e.z - z) <= r + e.r) { damageEnemy(e, dmg, { ...o, sx: x, sz: z }); n++; }
  checkCrateHit(x, z, r + 0.5);
  return n;
}
function checkCrateHit(x, z, r) {
  for (const c of world.crates) {
    if (c.broken || Math.hypot(c.x - x, c.z - z) > r + c.r) continue;
    c.broken = true; c.mesh.visible = false; G.stats.crates = (G.stats.crates || 0) + 1;
    SFX.play('crate');
    spawnDebris(c.x, getHeight(c.x, c.z) + 0.6, c.z, 8, 0x7c5028, 0.28, 7.5);
    addPickup('gold', c.x, c.z, randi(6, 16));
    if (Math.random() < 0.45) addPickup(Math.random() < 0.6 ? 'hp' : 'mp', c.x, c.z, 1);
    if (Math.random() < 0.55) addPickup('mat', c.x, c.z, { id: 'slime_gel', qty: 1 });
    questEvent('crate', 'any', 1);
  }
}
function spawnProj(owner, x, y, z, yaw, speed, dmg, colorHex, opts = {}) {
  const geo = opts.arrow ? new THREE.ConeGeometry(0.11, 1.35, 6) : new THREE.SphereGeometry(opts.r ?? 0.28, 10, 8);
  if (opts.arrow) geo.rotateX(Math.PI / 2);
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: colorHex }));
  m.position.set(x, y, z); m.rotation.y = yaw; scene.add(m);
  if (opts.big) m.scale.set(1.5, 1.5, 1.6);
  G.projs.push({ owner, mesh: m, x, y, z, yaw, vx: Math.sin(yaw) * speed, vy: opts.vy ?? (opts.arrow ? 1.8 : 0.4), vz: Math.cos(yaw) * speed, dmg, life: opts.life ?? 1.8, r: opts.r ?? 0.45, colorHex, ...opts });
}

function updateEnemy(e, dt) {
  const p = G.p, D = ENEMIES[e.type]; e.t += dt;
  if (e.flash > 0) e.flash -= dt; if (e.showBar > 0) e.showBar -= dt;
  if (e.hitCd > 0) e.hitCd -= dt; if (e.atkCd > 0) e.atkCd -= dt; if (e.slow > 0) e.slow -= dt;
  if (e.burn > 0) { e.burn -= dt; e.burnTick -= dt; if (e.burnTick <= 0 && !e.dead) { e.burnTick = 0.55; damageEnemy(e, Math.max(2, p.s.atk * 0.3), { crit: false, color: '#ff9a44', silent: true, hex: 0xff8a3a }); if (e.dead) return; } }
  // Vật lý trượt dốc, ma sát & trọng lực cho quái
  const fDrag = Math.exp(-(e.grounded ? 6.5 : 0.6) * dt);
  e.vx *= fDrag; e.vz *= fDrag; e.x += e.vx * dt; e.z += e.vz * dt;
  applySlopePhysics(e, getTerrainNormal(getHeight, e.x, e.z), dt);
  stepVerticalPhysics(e, dt, getHeight, WATER_Y);
  resolveEnv(e, e.r);
  if (e.stun > 0) { e.stun -= dt; e.model.root.position.set(e.x, e.y, e.z); animateEnemy(e, G.t); return; }

  const dx = p.x - e.x, dz = p.z - e.z, d = Math.hypot(dx, dz), yaw = Math.atan2(dx, dz);
  const sp = e.speed * (e.slow > 0 ? 0.48 : 1);
  const safe = getZone(p.x, p.z) === 5 || !p.alive;
  const mv = (a, s) => { e.x += Math.sin(a) * s * dt; e.z += Math.cos(a) * s * dt; resolveEnv(e, e.r); };

  if (e.type === 'boss') updateBoss(e, dt, d, yaw);
  else if (e.state === 'idle') {
    e.wt -= dt; if (e.wt <= 0) { e.wa = rand(0, TAU); e.wm = Math.random() < 0.5; e.wt = rand(1.2, 3.2); }
    if (Math.hypot(e.hx - e.x, e.hz - e.z) > 8.5) { e.wa = Math.atan2(e.hx - e.x, e.hz - e.z); e.wm = true; }
    if (e.wm) { mv(e.wa, sp * 0.35); e.yaw = lerpAngle(e.yaw, e.wa, dt * 6); }
    if (!safe && d < D.aggro) { e.state = 'chase'; SFX.play('alert'); }
  } else if (e.state === 'chase' && (safe || d > D.aggro * 2.2)) e.state = 'idle';
  else {
    e.yaw = lerpAngle(e.yaw, yaw, dt * 8);
    if (e.type.includes('slime') || e.type.includes('wolf')) {
      const w = e.type.includes('wolf');
      if (e.state === 'chase') { mv(w && d < 6.8 ? yaw + e.sd * 0.9 : yaw, sp); if (d < (w ? 7.2 : 3.4) && e.atkCd <= 0) { e.state = 'windup'; e.st = w ? 0.32 : 0.44; e.la = yaw; SFX.play('telegraph'); } }
      else if (e.state === 'windup') { e.st -= dt; e.la = yaw; if (e.st <= 0) { e.state = 'lunge'; e.st = 0.28; e.did = false; if (e.grounded) e.vy = w ? 5.2 : 4.2; } }
      else if (e.state === 'lunge') { e.st -= dt; mv(e.la, w ? 18 : 11.5); if (!e.did && d < e.r + p.r + 0.65) e.did = hurtPlayer(e.dmg, e.x, e.z, 9) || e.did; if (e.st <= 0) { e.state = 'chase'; e.atkCd = w ? 0.95 : 1.3; e.sd = -e.sd; } }
    } else if (e.type.includes('bat')) {
      mv(yaw + Math.sin(e.t * 5.5) * 0.5, sp);
      if (d < e.r + p.r + 0.6 && e.hitCd <= 0) { if (hurtPlayer(e.dmg, e.x, e.z, 7)) { e.hitCd = 0.95; if (e.type === 'blood_bat') e.hp = Math.min(e.maxhp, e.hp + e.dmg * 0.5); } }
    } else if (e.type === 'skeleton' || e.type === 'swamp_witch') {
      const witch = e.type === 'swamp_witch';
      if (d > 14) mv(yaw, sp); else if (d < 8) mv(yaw + Math.PI, sp * 0.85); else mv(yaw + e.sd * Math.PI / 2, sp * 0.55);
      if (e.atkCd <= 0 && d < 22) { e.state = 'windup'; e.st = 0.6; e.la = yaw; SFX.play('telegraph'); e.atkCd = rand(1.8, 2.5); }
      if (e.state === 'windup') { e.st -= dt; e.la = yaw; if (e.st <= 0) {
        if (witch) { for (let i = -1; i <= 1; i++) spawnProj('e', e.x, e.y + 1.4, e.z, e.la + i * 0.22, 13, e.dmg, 0x46ff96, { r: 0.42, life: 2.2, grav: 1.5 }); }
        else spawnProj('e', e.x, e.y + 1.35, e.z, e.la, 17, e.dmg, 0xffa65e, { r: 0.35, arrow: true, vy: 2.6, life: 2.2 });
        SFX.play(witch ? 'fire' : 'shoot'); e.state = 'chase';
      } }
    } else if (e.type === 'skeleton_knight' || e.type === 'ash_knight') {
      const ak = e.type === 'ash_knight';
      if (e.state === 'chase') { mv(yaw, sp); if (d < 3.6 && e.atkCd <= 0) { e.state = 'windup'; e.st = ak ? 0.5 : 0.45; e.la = yaw; SFX.play('telegraph'); } }
      else if (e.state === 'windup') { e.st -= dt; if (e.st <= 0) { addSlashFx(e.x + Math.sin(e.la) * 0.5, e.y + 1.2, e.z + Math.cos(e.la) * 0.5, e.la, ak ? 4.4 : 3.4, ak ? 0xff7028 : 0xd0d4dc, ak); if (d < (ak ? 4.4 : 3.4)) hurtPlayer(e.dmg, e.x, e.z, ak ? 12 : 8); e.state = 'chase'; e.atkCd = 1.4; } }
    } else if (e.tier === 'golem') {
      if (e.state === 'chase') { mv(yaw, sp); if (d < 5.4 && e.atkCd <= 0) { e.state = 'windup'; e.st = 0.95; addTele(e.x, e.z, 5.6, 0.95, e.dmg, 'e', { big: true }); SFX.play('telegraph'); } }
      else if (e.state === 'windup') { e.st -= dt; if (e.st <= 0) { e.state = 'chase'; e.atkCd = 1.95; } }
    }
  }
  e.model.root.position.set(e.x, e.y, e.z); e.model.root.rotation.y = e.yaw;
  if (e.model.verletCape) updateVerletCape(e.model.verletCape, dt, e.x, e.y + 2.85, e.z, e.yaw, G.t);
  animateEnemy(e, G.t);
}
function updateBoss(e, dt, d, yaw) {
  const p = G.p; e.phase = e.hp / e.maxhp > 0.66 ? 1 : e.hp / e.maxhp > 0.33 ? 2 : 3;
  if (e.phase > e.lastPhase && e.state !== 'idle') {
    e.lastPhase = e.phase; addShake(1.4); SFX.play('phase');
    addRingFx(e.x, e.z, 15, 0.9, e.phase === 3 ? 0xff3422 : 0xff9438);
    addPillarFx(e.x, e.z, 3.2, 16, 0.75, e.phase === 3 ? 0xff3822 : 0xff9a38);
    UI.banner(e.phase === 3 ? 'CUỒNG NỘ TRO TÀN!' : 'NGỌN LỬA THỨC TỈNH', e.phase === 3 ? '#ff4a3a' : '#ff9a44');
  }
  const mv = (a, s) => { e.x += Math.sin(a) * s * dt; e.z += Math.cos(a) * s * dt; resolveEnv(e, e.r); };
  if (e.state === 'idle') {
    if (p.alive && d < ENEMIES.boss.aggro && getZone(p.x, p.z) === 4) { e.state = 'roar'; e.st = 1.4; G.bossActive = true; SFX.play('roar'); addShake(1.2); UI.banner('LÃNH CHÚA TRO', '#ff8c52'); SFX.music('boss'); }
    return;
  }
  if (!p.alive) { e.state = 'idle'; G.bossActive = false; e.hp = e.maxhp; e.phase = e.lastPhase = 1; return; }
  e.yaw = lerpAngle(e.yaw, yaw, dt * 6);
  const spMul = e.phase === 3 ? 1.35 : e.phase === 2 ? 1.15 : 1;
  if (e.state === 'roar') { e.st -= dt; if (e.st <= 0) { e.state = 'fight'; e.atkT = 1.1; } return; }
  if (e.state === 'fight') {
    if (d > 10.5) mv(yaw, e.speed * spMul); else if (d < 5.5) mv(yaw + Math.PI, e.speed * 0.6); else mv(yaw + Math.PI / 2, e.speed * 0.45);
    e.atkT -= dt;
    if (e.atkT <= 0) {
      const opts = ['ring', 'volley', 'charge', 'slam']; if (e.phase >= 2) opts.push('summon', 'ring');
      let a = pick(opts); if (a === 'summon' && G.enemies.filter((x) => x.summoned && !x.dead).length >= 3) a = 'volley';
      e.atk = a; e.state = 'cast'; e.st = a === 'slam' ? 0.5 : 0.78; e.la = yaw;
      if (a === 'slam') { for (let i = 0; i < (e.phase === 3 ? 5 : 3); i++) { const ang = rand(0, TAU), rr = i === 0 ? 0 : rand(3.5, 9.5); addTele(p.x + Math.cos(ang) * rr, p.z + Math.sin(ang) * rr, 4.4, 0.95 + i * 0.16, e.dmg * 1.28, 'e', { meteor: i === 0 }); } }
      if (a === 'summon') addRingFx(e.x, e.z, 9.5, 0.85, 0xb870ff);
      SFX.play(a === 'charge' || a === 'summon' ? 'roar' : 'telegraph');
    }
  } else if (e.state === 'cast') {
    e.st -= dt; if (e.atk === 'charge') e.la = lerpAngle(e.la, yaw, dt * 3);
    if (e.st <= 0) {
      if (e.atk === 'ring') { const n = e.phase === 3 ? 18 : 12; for (let i = 0; i < n; i++) spawnProj('e', e.x, e.y + 1.5, e.z, (i / n) * TAU + e.t, 11.5, e.dmg * 0.82, 0xff7030, { r: 0.45, grav: 0, life: 3.0 }); SFX.play('boom'); addShake(0.65); e.state = 'fight'; e.atkT = 1.9 / spMul; }
      else if (e.atk === 'volley') { for (let j = 0; j < (e.phase === 3 ? 3 : 2); j++) later(j * 0.24, () => { if (e.dead || !G.p.alive) return; const a = Math.atan2(G.p.x - e.x, G.p.z - e.z); for (let i = -2; i <= 2; i++) spawnProj('e', e.x, e.y + 1.6, e.z, a + i * 0.18, 14.5, e.dmg * 0.72, 0xffb052, { r: 0.36, grav: 0.5, life: 2.2 }); SFX.play('fire'); }); e.state = 'fight'; e.atkT = 2.4 / spMul; }
      else if (e.atk === 'charge') { e.state = 'charge'; e.st = 0.62; e.did = false; SFX.play('boom'); }
      else if (e.atk === 'slam') { e.state = 'fight'; e.atkT = 1.9 / spMul; }
      else if (e.atk === 'summon') { for (let i = 0; i < 2; i++) { const a = rand(0, TAU), s = spawnEnemy('skeleton_knight', e.x + Math.cos(a) * 5, e.z + Math.sin(a) * 5, 13); s.summoned = true; s.state = 'chase'; burst3D(s.x, s.y + 1.2, s.z, 12, 0xb870ff, 6); } e.state = 'fight'; e.atkT = 2.6 / spMul; }
    }
  } else if (e.state === 'charge') {
    e.st -= dt; mv(e.la, 26); if (!e.did && d < e.r + p.r + 0.6) e.did = hurtPlayer(e.dmg * 1.55, e.x, e.z, 14);
    if (e.st <= 0) { e.state = 'fight'; e.atkT = 1.3 / spMul; }
  }
}

/* ----- Kỹ năng & Tấn công (tỉ lệ theo Cây Kỹ Năng Lv1..5 + VFX Điện ảnh) ----- */
function nearestEnemy(x, z, maxd) { let best = null, bd = maxd; for (const e of G.enemies) { if (e.dead) continue; const d = Math.hypot(e.x - x, e.z - z); if (d < bd) { bd = d; best = e; } } return best; }
function playerAttack() {
  const p = G.p, s = p.s, a = p.aimYaw, c = p.cls, wcol = weaponHex(p);
  const aspd = 1 + s.aspd, pLv = skLv('passive') - 1;
  p.yaw = a;
  const wpnBurn = p.eq.weapon && p.eq.weapon.burn ? 3.2 : 0;
  if (c === 'warrior') {
    p.combo = p.comboT > 0 ? (p.combo + 1) % 3 : 0;
    const k = p.combo, mult = [1, 1.1, 1.7][k] * (1 + pLv * 0.12), range = [4.6, 4.6, 5.8][k];
    p.cd.atk = (k === 2 ? 0.46 : 0.32) / aspd; p.comboT = 0.9; p.atkAnim = 0.24;
    addSlashFx(p.x + Math.sin(a) * 0.5, p.y + 1.25, p.z + Math.cos(a) * 0.5, a, range, p.auraT > 0 ? 0xff9436 : wcol, k === 2);
    SFX.play('swing');
    let hit = 0;
    for (const e of G.enemies) {
      if (e.dead) continue; const dx = e.x - p.x, dz = e.z - p.z, d = Math.hypot(dx, dz);
      if (d - e.r > range || Math.abs(angDiff(Math.atan2(dx, dz), a)) > (k === 2 ? 1.4 : 1.08)) continue;
      damageEnemy(e, s.atk * mult * (p.auraT > 0 ? 1.28 : 1), { kb: k === 2 ? 12 : 7, sx: p.x, sz: p.z, hex: wcol, burn: p.auraT > 0 ? 2.5 : wpnBurn, melee: true }); hit++;
    }
    checkCrateHit(p.x + Math.sin(a) * 2.2, p.z + Math.cos(a) * 2.2, 2.5);
    if (hit) addShake(k === 2 ? 0.34 : 0.16);
  } else if (c === 'archer') {
    p.cd.atk = 0.29 / aspd; p.atkAnim = 0.16;
    spawnProj('p', p.x + Math.sin(a) * 0.9, p.y + 1.38, p.z + Math.cos(a) * 0.9, a, 30 + pLv * 2, s.atk, wcol === 0xc9ccd3 ? 0xd8ffb0 : wcol, { arrow: true, kb: 4.5, vy: 1.6, grav: 5.5, life: 1.4, burn: wpnBurn });
    SFX.play('shoot');
  } else {
    p.cd.atk = 0.44 / aspd; p.atkAnim = 0.2;
    spawnProj('p', p.x + Math.sin(a) * 1.0, p.y + 1.45, p.z + Math.cos(a) * 1.0, a, 21, s.atk * (1.15 + pLv * 0.12), 0xff9636, { r: 0.44, explode: 3.5, grav: 2.2, burn: 2 + wpnBurn, life: 1.5 });
    SFX.play('fire');
  }
}
function useSkill(k) {
  const p = G.p; if (!p || !p.alive || G.state !== 'play') return;
  const sk = CLASSES[p.cls].skills[k], s = p.s, a = p.aimYaw, lv = skLv(k), m = lv - 1;
  if (!sk || p.cd[k] > 0 || p.mp < sk.mp || p.leap) return;
  const pScale = p.cls === 'mage' ? 1 + (skLv('passive') - 1) * 0.12 + p.attr.int * 0.018 : 1 + p.attr.str * 0.02;
  p.mp -= sk.mp; p.cd[k] = skillCooldown(k); p.atkAnim = 0.28; p.yaw = a;
  SFX.play(k === 'r' ? 'ult' : 'skill');
  const c = p.cls;
  if (c === 'warrior' && k === 'q') {
    p.spin = 0.56 + m * 0.08; const rad = 6.2 + m * 0.55;
    addRingFx(p.x, p.z, rad, 0.55, weaponHex(p), 1.15);
    [0, 0.24].forEach((d) => later(d, () => { if (p.alive) { aoeDamage(p.x, p.z, rad, s.atk * (1.35 + m * 0.28) * pScale, { kb: 10.5, hex: 0xffd070, melee: true }); addShake(0.35); SFX.play('hit'); } }));
  } else if (c === 'warrior' && k === 'e') {
    const dist = Math.min(12, Math.hypot(aimPt.x - p.x, aimPt.z - p.z));
    p.leap = { sx: p.x, sz: p.z, tx: clamp(p.x + Math.sin(a) * dist, -66, 66), tz: clamp(p.z + Math.cos(a) * dist, -66, 66), t: 0, dur: 0.38, lv };
  } else if (c === 'warrior' && k === 'r') {
    p.auraT = 6.5 + m * 0.8;
    addPillarFx(p.x, p.z, 3.0, 14, 0.65, 0xff8228); addRingFx(p.x, p.z, 11.2, 0.72, 0xff8a2a);
    aoeDamage(p.x, p.z, 11.2, s.atk * (2.6 + m * 0.55) * pScale, { kb: 13, burn: 4.5, hex: 0xff9a36, melee: true });
    const waves = 3 + Math.floor(m / 2), half = (waves - 1) / 2;
    for (let i = 0; i < waves; i++) spawnProj('p', p.x, p.y + 1.15, p.z, a + (i - half) * 0.25, 24, s.atk * (2.2 + m * 0.4) * pScale, 0xff7824, { r: 0.75, pierce: true, burn: 3.5, grav: 0, life: 0.85 });
    burst3D(p.x, p.y + 1.4, p.z, 36, 0xffa83c, 11, -6, 0.85); addShake(0.95); SFX.play('boom');
    UI.toast(`Thiên Hỏa Trảm C${lv}!`, 'quest');
  } else if (c === 'archer' && k === 'q') {
    const cnt = 7 + m * 2, half = (cnt - 1) / 2;
    for (let i = 0; i < cnt; i++) spawnProj('p', p.x, p.y + 1.5, p.z, a + (i - half) * 0.09, 27, s.atk * (0.9 + m * 0.16) * pScale, 0xc8ffaa, { arrow: true, vy: 5.5 + rand(0, 1.5), grav: 11, life: 1.4, kb: 4 });
    SFX.play('shoot');
  } else if (c === 'archer' && k === 'e') {
    spawnProj('p', p.x, p.y + 1.35, p.z, a, 44, s.atk * (3.2 + m * 0.65) * pScale, 0x6cffcc, { arrow: true, big: true, pierce: true, grav: 0.8, life: 0.9, kb: 10 });
    addRingFx(p.x + Math.sin(a) * 1.4, p.z + Math.cos(a) * 1.4, 2.2, 0.3, 0x6cffcc, 1.3); addShake(0.3);
  } else if (c === 'archer' && k === 'r') {
    const cnt = 12 + m * 2;
    for (let i = 0; i < cnt; i++) later(i * 0.07, () => { if (!p.alive) return; spawnProj('p', p.x, p.y + 1.55, p.z, p.aimYaw + rand(-0.65, 0.65), 25, s.atk * (1.2 + m * 0.22) * pScale, 0xc082ff, { arrow: true, homing: true, grav: 0, life: 1.7, kb: 4 }); SFX.play('shoot'); });
    addRingFx(p.x, p.z, 5.5, 0.5, 0xb874ff); UI.toast(`Bão Tên Bóng Đêm C${lv}!`, 'quest');
  } else if (c === 'mage' && k === 'q') {
    const rad = 9.2 + m * 0.6;
    addRingFx(p.x, p.z, rad, 0.55, 0x8ad4ff); addSpikeRing(p.x, p.z, rad * 0.58, 8 + m * 2, 0x72d0ff, 0.9);
    aoeDamage(p.x, p.z, rad, s.atk * (1.6 + m * 0.35) * pScale, { kb: 9.5, slow: 3.4 + m * 0.5, hex: 0x9ce2ff });
    burst3D(p.x, p.y + 1.0, p.z, 28, 0xb8eeff, 9, -5, 0.65); SFX.play('ice'); addShake(0.35);
  } else if (c === 'mage' && k === 'e') {
    const bolts = 3 + m;
    for (let i = 0; i < bolts; i++) { const ang = (i / bolts) * TAU + rand(0, 1), rr = i === 0 ? 0 : rand(2.5, 4.5); addTele(aimPt.x + Math.cos(ang) * rr, aimPt.z + Math.sin(ang) * rr, 3.4, 0.52 + i * 0.14, s.atk * (2.35 + m * 0.42) * pScale, 'p', { color: 0x80c8ff, stun: 0.8 + m * 0.18 }); }
    SFX.play('telegraph');
  } else if (c === 'mage' && k === 'r') {
    addTele(aimPt.x, aimPt.z, 7.8 + m * 0.7, 0.95, s.atk * (4.5 + m * 0.9) * pScale, 'p', { color: 0xff7028, meteor: true });
    SFX.play('roar'); UI.toast(`Thiên Thạch Tro Tàn C${lv}!`, 'quest');
  }
}
function usePotion(kind) {
  const p = G.p; if (!p || p.cd.pot > 0 || p.potions[kind] <= 0 || !p.alive) return;
  if (kind === 'hp' && p.hp >= p.s.maxhp) return UI.toast('Máu đã đầy', 'info');
  if (kind === 'mp' && p.mp >= p.s.maxmp) return UI.toast('Mana đã đầy', 'info');
  p.potions[kind]--; p.cd.pot = 1.1;
  if (kind === 'hp') { const v = Math.round(p.s.maxhp * 0.45); p.hp = Math.min(p.s.maxhp, p.hp + v); addText(p.x, p.y + 2.5, p.z, `+${v}`, '#6fe87e'); burst3D(p.x, p.y + 1.2, p.z, 14, 0xff5a72, 4, 2, 0.7); }
  else { const v = Math.round(p.s.maxmp * 0.5); p.mp = Math.min(p.s.maxmp, p.mp + v); addText(p.x, p.y + 2.5, p.z, `+${v}`, '#6aa8ff'); burst3D(p.x, p.y + 1.2, p.z, 14, 0x5aa8ff, 4, 2, 0.7); }
  SFX.play('potion');
}
function tryRoll() {
  const p = G.p; if (!p || p.cd.roll > 0 || p.roll > 0 || p.leap || !p.alive || p.stam < 22) return;
  p.stam -= 22;
  const mv = getMoveVec(); p.rollA = mv.len > 0.1 ? Math.atan2(mv.x, mv.z) : p.aimYaw;
  p.yaw = p.rollA; p.roll = 0.3; p.cd.roll = 0.8; p.invuln = Math.max(p.invuln, 0.32);
  SFX.play('roll'); burst3D(p.x, p.y + 0.3, p.z, 9, 0xd8c49a, 4.2, -8, 0.4);
}
function tryJump() {
  const p = G.p; if (!p || !p.alive || p.leap) return;
  if (p.grounded || p.coyote > 0) {
    p.vy = 10.6; p.grounded = false; p.coyote = 0; SFX.play('jump');
    burst3D(p.x, p.y + 0.15, p.z, 6, 0xcab892, 3, -6, 0.35);
  }
}

/* ----- Hệ thống 10 nhiệm vụ & La bàn 3D ----- */
function questAvailable(id) { const q = QUESTS[id]; return !G.p.quests[id] && q.requires.every((r) => G.p.quests[r] && G.p.quests[r].state === 'done'); }
function questProg(id) {
  const q = QUESTS[id], st = G.p.quests[id];
  return q.obj.map((o, i) => {
    if (o.type === 'collect') return o.target === 'herb' ? Math.min(o.n, G.p.herbs) : Math.min(o.n, G.p.relics || 0);
    if (o.type === 'mat') return Math.min(o.n, (G.p.mats && G.p.mats[o.target]) || 0);
    if (o.type === 'killGroup' && o.targets.includes('boss') && G.flags.bossDead) return o.n;
    return st ? Math.min(o.n, st.prog[i] || 0) : 0;
  });
}
function questCheck(id) {
  const q = QUESTS[id], st = G.p.quests[id]; if (!st || st.state !== 'active') return;
  if (q.obj.every((o, i) => questProg(id)[i] >= o.n)) { st.state = 'ready'; UI.toast(`Hoàn thành: <b>${q.name}</b> — về gặp ${NPCS[q.giver].name}`, 'quest'); SFX.play('quest'); }
}
function questCheckAll() { for (const id in G.p.quests) questCheck(id); }
function questEvent(type, target, amt = 1) {
  for (const id in G.p.quests) {
    const st = G.p.quests[id]; if (st.state !== 'active') continue;
    QUESTS[id].obj.forEach((o, i) => {
      if (o.type === type && (o.target === 'any' || o.target === target || (o.targets && o.targets.includes(target)))) st.prog[i] = (st.prog[i] || 0) + amt;
    });
    questCheck(id);
  }
  UI.refreshQuest();
}
function acceptQuest(id) { G.p.quests[id] = { state: 'active', prog: QUESTS[id].obj.map(() => 0) }; G.pinnedQuest = id; UI.toast(`Nhận nhiệm vụ: ${QUESTS[id].name}`, 'quest'); SFX.play('quest'); questCheck(id); UI.refreshQuest(); saveGame(); }
function completeQuest(id) {
  const q = QUESTS[id], p = G.p, r = q.reward;
  if (q.repeatable) delete p.quests[id]; else p.quests[id].state = 'done';
  q.obj.forEach((o) => {
    if (o.type === 'collect' && o.target === 'herb') p.herbs = Math.max(0, p.herbs - o.n);
    if (o.type === 'collect' && o.target === 'relic') p.relics = Math.max(0, (p.relics || 0) - o.n);
    if (o.type === 'mat') p.mats[o.target] = Math.max(0, (p.mats[o.target] || 0) - o.n);
  });
  p.gold += r.gold; G.stats.goldEarned += r.gold; addXp(r.xp);
  if (r.sp) p.sp = (p.sp || 0) + r.sp;
  if (r.hp) p.potions.hp += r.hp; if (r.mp) p.potions.mp += r.mp;
  if (r.mats) Object.entries(r.mats).forEach(([mk, n]) => { p.mats[mk] = (p.mats[mk] || 0) + n; });
  if (r.item) { const it = makeItem(r.item.slot, r.item.ilvl, r.item.rar); if (!addItem(it)) addPickup('item', p.x, p.z, it); UI.toast(`Nhận: <b style="color:${RARITY[it.rar].c}">${it.name}</b>`, 'info'); }
  UI.toast(`Thưởng: +${r.xp} KN, +${r.gold} vàng${r.sp ? `, +${r.sp} Điểm Kỹ Năng` : ''}`, 'quest'); SFX.play('item');
  if (G.pinnedQuest === id) G.pinnedQuest = null;
  UI.refreshQuest(); UI.refreshInv(); saveGame();
  if (id === 'q_boss') setTimeout(() => UI.showEnding(), 550);
}
function getQuestTarget() {
  const p = G.p; if (!p) return null;
  const order = [];
  if (G.pinnedQuest && p.quests[G.pinnedQuest] && p.quests[G.pinnedQuest].state !== 'done') order.push(G.pinnedQuest);
  Object.keys(p.quests).forEach((q) => { if (!order.includes(q)) order.push(q); });
  for (const qid of order) if (p.quests[qid].state === 'ready') { const n = world.npcPos[QUESTS[qid].giver]; return { x: n.x, z: n.z, color: '#ffd23a', hex: 0xffd23a }; }
  for (const qid of order) {
    if (p.quests[qid].state !== 'active') continue;
    const o = QUESTS[qid].obj[0];
    if (o.type === 'killGroup') {
      if (o.targets.includes('boss') && G.boss && !G.boss.dead) return getZone(p.x, p.z) >= 3 ? { x: G.boss.x, z: G.boss.z, color: '#ff4232', hex: 0xff4232 } : { x: GATE.x, z: GATE.z, color: '#ff823a', hex: 0xff823a };
      let best = null, bd = 1e9;
      for (const e of G.enemies) if (!e.dead && o.targets.includes(e.type)) { const d = Math.hypot(e.x - p.x, e.z - p.z); if (d < bd) { bd = d; best = e; } }
      if (best) return { x: best.x, z: best.z, color: '#ff8a5a', hex: 0xff8a5a };
    } else if (o.type === 'collect') {
      const arr = o.target === 'herb' ? world.herbs : world.relics;
      let best = null, bd = 1e9; for (const it of arr) if (!it.taken) { const d = Math.hypot(it.x - p.x, it.z - p.z); if (d < bd) { bd = d; best = it; } }
      if (best) return { x: best.x, z: best.z, color: o.target === 'herb' ? '#ff5278' : '#52c8ff', hex: o.target === 'herb' ? 0xff5278 : 0x52c8ff };
    } else if (o.type === 'crate') {
      let best = null, bd = 1e9; for (const c of world.crates) if (!c.broken) { const d = Math.hypot(c.x - p.x, c.z - p.z); if (d < bd) { bd = d; best = c; } }
      if (best) return { x: best.x, z: best.z, color: '#f2c65a', hex: 0xf2c65a };
    } else if (o.type === 'craft') { const n = world.npcPos.borin; return { x: n.x, z: n.z, color: '#ff9d35', hex: 0xff9d35 }; }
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
  for (const qid in QUESTS) if (QUESTS[qid].giver === id && questAvailable(qid)) return UI.dialog(id, n.name, QUESTS[qid].offer, [{ label: `Nhận: ${QUESTS[qid].name}`, icon: 'scroll', fn: () => acceptQuest(qid) }, { label: 'Để sau' }]);
  const ch = [];
  if (n.role === 'shop') ch.push({ label: 'Chế tạo / Cường hóa / Mua bán', icon: 'anvil', fn: () => UI.openShop() });
  if (id === 'mira') ch.push({ label: 'Chữa lành (miễn phí)', icon: 'heart', fn: () => { p.hp = p.s.maxhp; p.mp = p.s.maxmp; p.stam = p.maxStam; SFX.play('heal'); burst3D(p.x, p.y + 1.2, p.z, 22, 0x6cffb0, 5, 2, 0.9); UI.toast('Bạn đã được chữa lành hoàn toàn', 'info'); } });
  ch.push({ label: 'Tạm biệt' });
  UI.dialog(id, n.name, [pick(n.lines)], ch);
}
function nearestInteractable() {
  const p = G.p; if (!p) return null; let best = null, bd = 4.2;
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
    for (let i = 0; i < randi(1, 2) + (c.bias >= 2 ? 1 : 0); i++) addPickup('item', c.x, c.z, makeItem(pick(['weapon', 'armor', 'charm']), Math.max(1, G.p.lvl + randi(-1, 1) + c.bias), rollRarity(1 + c.bias)));
    addPickup('gold', c.x, c.z, randi(22, 42) * (1 + c.bias));
    addPickup('mat', c.x, c.z, { id: pick(['slime_gel', 'wolf_fang', 'shadow_pelt', 'bat_wing', 'bone_shard', 'stone_core']), qty: 1 + (c.bias >= 2 ? 1 : 0) });
    addPickup(Math.random() < 0.6 ? 'hp' : 'mp', c.x, c.z, 1);
    burst3D(c.x, getHeight(c.x, c.z) + 1.0, c.z, 22, 0xffd23a, 7, -10, 0.7); saveGame();
  }
}

/* ----- Cửa hàng & Save/Load (tương thích ngược v1) ----- */
function refreshShop(force) {
  if (!G.p || (!force && G.shopLvl === G.p.lvl && G.shop.length)) return;
  G.shopLvl = G.p.lvl; G.shop = [];
  ['weapon', 'weapon', 'armor', 'armor', 'charm', 'charm'].forEach((s) => G.shop.push(makeItem(s, G.p.lvl + randi(0, 2), Math.min(3, rollRarity(0.55)))));
}
function saveGame() {
  const p = G.p; if (!p) return;
  try {
    localStorage.setItem('emberfall3d_save_v2', JSON.stringify({
      v: 2, cls: p.cls, lvl: p.lvl, xp: p.xp, hp: p.hp, mp: p.mp, gold: p.gold, herbs: p.herbs, relics: p.relics || 0,
      potions: p.potions, mats: p.mats || {}, inv: p.inv, eq: p.eq, quests: p.quests, kills: p.kills,
      attr: p.attr, attrPts: p.attrPts, sp: p.sp || 0, skLv: p.skLv, x: p.x, z: p.z,
      flags: G.flags, time: G.time, stats: G.stats, settings: G.settings, pinnedQuest: G.pinnedQuest,
      chests: world.chests.map((c) => (c.open ? 1 : 0)),
      relicTaken: world.relics.map((r) => (r.taken ? 1 : 0)),
      exp: Array.from(world.explored).join(''),
    }));
  } catch { /* bỏ qua */ }
}
const hasSave = () => { try { return !!(localStorage.getItem('emberfall3d_save_v2') || localStorage.getItem('emberfall3d_save')); } catch { return false; } };
function loadGame() {
  try {
    const raw = localStorage.getItem('emberfall3d_save_v2') || localStorage.getItem('emberfall3d_save');
    const d = JSON.parse(raw); if (!d) return false;
    const p = newPlayer(d.cls);
    Object.assign(p, {
      lvl: d.lvl, xp: d.xp, gold: d.gold, herbs: d.herbs || 0, relics: d.relics || 0, potions: d.potions || { hp: 3, mp: 1 },
      mats: d.mats || {}, inv: d.inv || [], eq: d.eq || p.eq, quests: d.quests || {}, kills: d.kills || 0,
      x: clamp(d.x || VILLAGE.x, -60, 60), z: clamp(d.z || VILLAGE.z + 4, -60, 60),
      attr: d.attr || { str: 0, agi: 0, int: 0, vit: 0 }, attrPts: d.attrPts || 0, sp: d.sp ?? 1, skLv: d.skLv || { passive: 1, q: 1, e: 1, r: 1 },
    });
    p.y = getHeight(p.x, p.z); recalc(p); syncWeapon();
    p.hp = Math.min(d.hp || p.s.maxhp, p.s.maxhp); p.mp = Math.min(d.mp || p.s.maxmp, p.s.maxmp);
    G.flags = d.flags || {}; G.time = d.time || 45; G.pinnedQuest = d.pinnedQuest || null;
    G.stats = Object.assign({ crits: 0, maxHit: 0, goldEarned: 0, chests: 0, upgrades: 0, crafted: 0, crates: 0, deaths: 0 }, d.stats || {});
    G.settings = Object.assign({ timeMode: 'dusk', quality: 'high', shake: true, fps: false }, d.settings || {});
    if (d.chests?.length === world.chests.length) world.chests.forEach((c, i) => { c.open = !!d.chests[i]; c.openAnim = c.open ? 1 : 0; c.lidPivot.rotation.x = c.open ? -1.45 : 0; if (c.beacon) c.beacon.visible = !c.open; });
    if (d.relicTaken?.length === world.relics.length) world.relics.forEach((r, i) => { r.taken = !!d.relicTaken[i]; r.mesh.visible = !r.taken; });
    if (d.exp?.length === world.mapRes * world.mapRes) { for (let i = 0; i < d.exp.length; i++) world.explored[i] = d.exp.charCodeAt(i) - 48; rebuildMapFog(world); }
    return true;
  } catch { return false; }
}

/* ----- Đầu vào (ev.code an toàn bộ gõ Telex/VNI) ----- */
const keys = {}, joy = { x: 0, y: 0 }, btn = { atk: false };
const mouse = { x: 0, y: 0, ndcX: 0, ndcY: 0, down: false, orbit: false, orbitMoved: 0, lastX: 0, lastY: 0 };
const raycaster = new THREE.Raycaster(), groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), aimPt = new THREE.Vector3(VILLAGE.x, 0, VILLAGE.z);
function keyFromEvent(ev) {
  const c = ev.code;
  if (c === 'Space') return ' '; if (c === 'ShiftLeft' || c === 'ShiftRight') return 'shift';
  if (c === 'Escape') return 'escape'; if (c === 'Enter') return 'enter';
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(c)) return c.toLowerCase();
  if (c?.startsWith('Key')) return c.slice(3).toLowerCase();
  if (c?.startsWith('Digit')) return c.slice(5);
  return ev.key.toLowerCase();
}
function getMoveVec() {
  const fwd = (keys.w || keys.arrowup ? 1 : 0) - (keys.s || keys.arrowdown ? 1 : 0) - joy.y;
  const rgt = (keys.d || keys.arrowright ? 1 : 0) - (keys.a || keys.arrowleft ? 1 : 0) + joy.x;
  const fx = -Math.sin(camYaw), fz = -Math.cos(camYaw), rx = Math.cos(camYaw), rz = -Math.sin(camYaw);
  let vx = fx * fwd + rx * rgt, vz = fz * fwd + rz * rgt;
  const len = Math.hypot(vx, vz); if (len > 1) { vx /= len; vz /= len; }
  return { x: vx, z: vz, len: Math.min(1, len) };
}

/* ----- Giao diện ----- */
const UI = createUI({
  G, getWorld: () => world, getQuestTarget, xpNeed, itemStats, itemDisplayName, itemLines, upgradeCost, upgradeItem,
  craftRecipe, canCraft, price, sellP, addItem, recalc, spendAttr, upgradeSkill, skillDesc, skillCooldown,
  questAvailable, questProg, refreshShop, saveGame, toTitle, startAudio, applyQuality, syncWeapon, MAX_UPG, INV_MAX,
  triggerSlot: (id) => {
    if (id === 'atk') playerAttack(); else if (id === 'q' || id === 'e' || id === 'r') useSkill(id);
    else if (id === 'roll') tryRoll(); else if (id === 'jump') tryJump(); else if (id === 'hp' || id === 'mp') usePotion(id);
  },
});

function toTitle() {
  G.state = 'title'; clearHeroMesh(); G.p = null; clearEnemies(); G.bossActive = false;
  compassMesh.visible = false; reticle.visible = false; UI.showHud(false); $('#loading').classList.add('hidden');
  $('#title').classList.remove('hidden'); $('#select').classList.add('hidden'); $('#death').classList.add('hidden');
  $('#ending').classList.add('hidden'); $('#dialog').classList.add('hidden'); $('#panel').classList.add('hidden');
  $('#btn-continue').style.display = hasSave() ? '' : 'none'; SFX.music('title');
}
function enterGame() {
  $('#title').classList.add('hidden'); $('#select').classList.add('hidden');
  UI.showHud(true); UI.buildSkills(); UI.refreshQuest(); UI.updateTimeIcon(); applyQuality();
  $('#fps').classList.toggle('hidden', !G.settings.fps);
  G.zoneId = -1; camFocus.set(G.p.x, G.p.y + 1.2, G.p.z); reticle.visible = !G.touch;
}
function startNew(cls) {
  world.explored.fill(0); world.miniFog.getContext('2d').clearRect(0, 0, world.mapRes, world.mapRes);
  world.chests.forEach((c) => { c.open = false; c.openAnim = 0; c.lidPivot.rotation.x = 0; if (c.beacon) c.beacon.visible = true; });
  world.relics.forEach((r) => { r.taken = false; r.mesh.visible = true; });
  world.crates.forEach((c) => { c.broken = false; c.mesh.visible = true; });
  G.flags = {}; G.time = 45; G.pinnedQuest = null;
  G.stats = { crits: 0, maxHit: 0, goldEarned: 0, chests: 0, upgrades: 0, crafted: 0, crates: 0, deaths: 0 };
  newPlayer(cls); spawnAllEnemies(); refreshShop(true); G.state = 'play';
  UI.toast('Gặp Trưởng Làng Aldric (Tây Bắc) để bắt đầu hành trình!', 'quest'); saveGame();
}
function startContinue() { if (!loadGame()) return false; spawnAllEnemies(); refreshShop(true); G.state = 'play'; return true; }

/* ----- Bầu trời, PMREM IBL & Shader nước ----- */
const tmpC1 = new THREE.Color(), tmpC2 = new THREE.Color();
function updateAtmosphere(dt) {
  const m = G.settings.timeMode;
  const night = m === 'day' ? 0 : m === 'dusk' ? 0.48 : m === 'night' ? 0.92 : clamp((-Math.sin(TAU * (G.time / 340 + 0.1)) + 0.2) * 0.95, 0, 0.92);
  const z = G.p && G.state !== 'title' ? getZone(G.p.x, G.p.z) : 5;
  const su = sky.material.uniforms, wu = world.water.material.uniforms;
  su.uTime.value = G.t; wu.uTime.value = G.t;

  if (z === 4) {
    su.uTop.value.lerp(tmpC1.setHex(0x0b0712), dt * 2); su.uMid.value.lerp(tmpC1.setHex(0x21101d), dt * 2); su.uHorizon.value.lerp(tmpC1.setHex(0x4f1e1a), dt * 2);
    su.uStars.value = lerp(su.uStars.value, 0.12, dt * 2); scene.fog.color.lerp(tmpC1.setHex(0x1f1218), dt * 2); scene.fog.density = lerp(scene.fog.density, 0.0155, dt * 2);
    sunLight.intensity = lerp(sunLight.intensity, 0.58, dt * 2); hemiLight.intensity = lerp(hemiLight.intensity, 0.48, dt * 2);
  } else if (z === 2) {
    su.uTop.value.lerp(tmpC1.setHex(0x16292d), dt * 2); su.uMid.value.lerp(tmpC1.setHex(0x264440), dt * 2); su.uHorizon.value.lerp(tmpC1.setHex(0x3f6856), dt * 2);
    su.uStars.value = lerp(su.uStars.value, night * 0.65, dt * 2); scene.fog.color.lerp(tmpC1.setHex(0x2a453c), dt * 2); scene.fog.density = lerp(scene.fog.density, 0.0185, dt * 2);
    sunLight.intensity = lerp(sunLight.intensity, 1.0 - night * 0.4, dt * 2); hemiLight.intensity = lerp(hemiLight.intensity, 0.7, dt * 2);
  } else {
    su.uTop.value.lerp(tmpC1.setHex(0x1f5296).lerp(tmpC2.setHex(0x080f26), night), dt * 2);
    su.uMid.value.lerp(tmpC1.setHex(0x6498cd).lerp(tmpC2.setHex(0x322548), clamp(night * 1.4, 0, 1)).lerp(tmpC2.setHex(0x101933), clamp((night - 0.5) * 2, 0, 1)), dt * 2);
    const hor = tmpC1.setHex(0xf6d3a0).lerp(tmpC2.setHex(0xe87b42), clamp(night * 1.8, 0, 1)).lerp(tmpC2.setHex(0x1f2642), clamp((night - 0.5) * 2, 0, 1));
    su.uHorizon.value.lerp(hor, dt * 2); su.uStars.value = lerp(su.uStars.value, clamp((night - 0.35) * 1.8, 0, 1), dt * 2);
    scene.fog.color.lerp(hor, dt * 1.8); scene.fog.density = lerp(scene.fog.density, ZONES[z].fog + night * 0.0035, dt * 2);
    sunLight.intensity = lerp(sunLight.intensity, lerp(2.1, 0.44, night), dt * 2);
    sunLight.color.lerp(tmpC1.setHex(0xfff1d6).lerp(tmpC2.setHex(0xff9c5c), clamp(night * 1.6, 0, 1)).lerp(tmpC2.setHex(0x8aaaf2), clamp((night - 0.55) * 2, 0, 1)), dt * 2);
    hemiLight.intensity = lerp(hemiLight.intensity, lerp(0.95, 0.44, night), dt * 2);
  }
  wu.uSkyCol.value.copy(su.uMid.value); wu.uSunCol.value.copy(sunLight.color); wu.uFogCol.value.copy(scene.fog.color); wu.uFogDensity.value = scene.fog.density;
  // cập nhật reflections IBL sau khi bầu trời lerp gần xong
  const envKey = `${m}_${z === 4 ? 4 : z === 2 ? 2 : 0}`;
  if (envKey !== lastEnvMode) {
    lastEnvMode = envKey;
    envBakeTimer = 0.75;
  } else if (envBakeTimer > 0) {
    envBakeTimer -= dt;
    if (envBakeTimer <= 0) {
      if (envTex) envTex.dispose();
      envTex = bakeSkyEnv(renderer, sky); scene.environment = envTex;
    }
  }
  for (const r of world.godRays) {
    const op = z === 4 ? 0.04 : clamp((1 - night) * 0.11, 0.0, 0.11);
    if (r.material.uniforms?.uOpacity) r.material.uniforms.uOpacity.value = op;
    else r.material.opacity = op;
  }
  const lf = 0.38 + night * 0.92;
  for (const l of world.nightLights) l.light.intensity = l.base * lf * (1 + Math.sin(G.t * 7 + l.light.id) * 0.08 * l.fl);
  for (const l of world.dungeonLights) l.light.intensity = l.base * (1 + Math.sin(G.t * 8 + l.light.id) * 0.12 * l.fl);
  for (const fl of world.flames) { const s = fl.base * (0.9 + Math.sin(G.t * 11 + fl.phase) * 0.14); fl.obj.scale.set(s, s * (0.95 + Math.cos(G.t * 14 + fl.phase) * 0.16), s); }
  for (const b of world.banners) b.mesh.rotation.x = Math.sin(G.t * 2.4 + b.phase) * 0.1;
  for (const ln of world.lanterns) ln.obj.rotation.z = Math.sin(G.t * 1.9 + ln.phase) * 0.14;
  world.runeCircle.rotation.z = G.t * 0.18;
  for (const tr of world.treeMeshes) tr.obj.rotation.z = Math.sin(G.t * 1.15 + tr.phase) * 0.02;
  for (const rl of world.relics) if (!rl.taken) { rl.crystal.rotation.y += dt * 1.8; rl.crystal.position.y = 1.45 + Math.sin(G.t * 3 + rl.x) * 0.14; }
  const ap = world.ambPoints.geometry.attributes.position, ac = world.ambPoints.geometry.attributes.color;
  const cx = G.p ? G.p.x : VILLAGE.x, cz = G.p ? G.p.z : VILLAGE.z;
  for (let i = 0; i < ap.count; i++) {
    let x = ap.getX(i) + Math.sin(G.t * 0.7 + i) * dt * 0.75, y = ap.getY(i) + (z === 4 ? dt * 1.2 : Math.cos(G.t * 0.9 + i * 1.3) * dt * 0.35), zz = ap.getZ(i) + Math.cos(G.t * 0.6 + i) * dt * 0.75;
    if (Math.abs(x - cx) > 48 || Math.abs(zz - cz) > 48 || y > 9) { x = cx + rand(-42, 42); zz = cz + rand(-42, 42); y = rand(0.6, 5.8); }
    ap.setXYZ(i, x, y, zz);
    if (z === 4) ac.setXYZ(i, 1, 0.45, 0.15); else if (z === 2) ac.setXYZ(i, 0.42, 1, 0.72); else ac.setXYZ(i, 1, 0.92, 0.56);
  }
  ap.needsUpdate = true; ac.needsUpdate = true;
}

/* ----- Cập nhật thế giới & Vật lý thực ----- */
function updateWorld(dt) {
  G.time += dt; const p = G.p;
  for (const k in p.cd) if (p.cd[k] > 0) p.cd[k] -= dt;
  if (p.comboT > 0) p.comboT -= dt; if (p.invuln > 0) p.invuln -= dt;
  if (p.flash > 0) p.flash -= dt; if (p.atkAnim > 0) p.atkAnim -= dt;
  if (p.spin > 0) p.spin -= dt; if (p.auraT > 0) p.auraT -= dt;
  if (p.model.aura) p.model.aura.visible = p.auraT > 0;
  p.mp = Math.min(p.s.maxmp, p.mp + p.s.regen * dt);

  const df = Math.hypot(p.x - CAMPFIRE.x, p.z - CAMPFIRE.z);
  p.stam = Math.min(p.maxStam, p.stam + (df < 6.8 ? 50 : 32) * dt);
  p.nearFire = df < 6.8 && (p.hp < p.s.maxhp || p.mp < p.s.maxmp);
  if (df < 6.8) { p.fireTick += dt; if (p.fireTick > 0.65) { p.fireTick = 0; if (p.hp < p.s.maxhp || p.mp < p.s.maxmp) { const dh = Math.min(p.s.maxhp - p.hp, Math.ceil(p.s.maxhp * 0.05)); p.hp += dh; p.mp = Math.min(p.s.maxmp, p.mp + Math.ceil(p.s.maxmp * 0.08)); if (dh > 0) addText(p.x, p.y + 2.5, p.z, `+${dh}`, '#7ee787'); } } }

  raycaster.setFromCamera({ x: mouse.ndcX, y: mouse.ndcY }, camera);
  groundPlane.constant = -p.y; raycaster.ray.intersectPlane(groundPlane, aimPt);
  if (G.touch) { const ne = nearestEnemy(p.x, p.z, 20); if (ne) { aimPt.set(ne.x, ne.y, ne.z); p.aimYaw = Math.atan2(ne.x - p.x, ne.z - p.z); } }
  else { p.aimYaw = Math.atan2(aimPt.x - p.x, aimPt.z - p.z); reticle.position.set(aimPt.x, getHeight(aimPt.x, aimPt.z) + 0.14, aimPt.z); }

  if (p.alive) {
    if (p.leap) {
      p.leap.t += dt; const u = Math.min(1, p.leap.t / p.leap.dur);
      p.x = lerp(p.leap.sx, p.leap.tx, u); p.z = lerp(p.leap.sz, p.leap.tz, u);
      p.y = getHeight(p.x, p.z) + Math.sin(u * Math.PI) * 4.5;
      if (u >= 1) {
        const m = (p.leap.lv || 1) - 1; p.leap = null;
        aoeDamage(p.x, p.z, 6.4 + m * 0.5, p.s.atk * (2.4 + m * 0.45) * (1 + p.attr.str * 0.02), { kb: 13, stun: 1.2 + m * 0.25, hex: 0xffc870, melee: true });
        addRingFx(p.x, p.z, 6.8 + m * 0.5, 0.52, 0xffc870); addSpikeRing(p.x, p.z, 3.8, 6 + m * 2, 0x8a7d6d, 0.9);
        spawnDebris(p.x, p.y + 0.6, p.z, 7, 0x6f6860, 0.3, 8); addShake(0.9); SFX.play('boom');
      }
    } else {
      const mv = getMoveVec();
      const drag = p.inWater ? 0.68 : (getZone(p.x, p.z) === 2 ? 0.85 : 1);
      const sp = p.s.spd * drag * (p.spin > 0 ? 0.58 : 1);
      if (p.roll > 0) { p.roll -= dt; p.vx = Math.sin(p.rollA) * 20; p.vz = Math.cos(p.rollA) * 20; p.moving = true; }
      else {
        const tract = p.grounded ? 10 : 2.8;
        p.vx = lerp(p.vx, mv.x * sp, clamp(tract * dt, 0, 1));
        p.vz = lerp(p.vz, mv.z * sp, clamp(tract * dt, 0, 1));
        p.moving = mv.len > 0.1;
        if (p.moving && p.atkAnim <= 0 && !mouse.down) p.yaw = lerpAngle(p.yaw, Math.atan2(mv.x, mv.z), dt * 11);
        else if (mouse.down || btn.atk || keys.j) p.yaw = lerpAngle(p.yaw, p.aimYaw, dt * 16);
      }
      applySlopePhysics(p, getTerrainNormal(getHeight, p.x, p.z), dt);
      p.x += p.vx * dt; p.z += p.vz * dt;
      stepVerticalPhysics(p, dt, getHeight, WATER_Y,
        (impact) => { SFX.play('land'); burst3D(p.x, p.y + 0.15, p.z, 6, 0xcab892, 3.5, -8, 0.38); if (impact > 19) hurtPlayer(Math.round((impact - 17) * 2.5), p.x, p.z, 0); },
        (sx, sy, sz) => { SFX.play('splash'); addRingFx(sx, sz, 2.2, 0.45, 0x9ce2ff, WATER_Y - getHeight(sx, sz) + 0.08); burst3D(sx, sy + 0.2, sz, 8, 0xb8eeff, 4.5, -12, 0.4); }
      );
      resolveEnv(p, p.r);
      if (p.moving && p.grounded && !p.inWater) { p.stepTick += dt; if (p.stepTick > 0.34) { p.stepTick = 0; SFX.play(getZone(p.x, p.z) >= 4 ? 'stepStone' : 'stepGrass'); } }
      else if (p.moving && p.inWater) { p.stepTick += dt; if (p.stepTick > 0.42) { p.stepTick = 0; addRingFx(p.x, p.z, 1.5, 0.4, 0x8cd6ff, WATER_Y - getHeight(p.x, p.z) + 0.06); } }
    }
    if ((mouse.down || btn.atk || keys.j) && p.cd.atk <= 0 && p.roll <= 0 && !p.leap && G.state === 'play') playerAttack();
    p.model.root.position.set(p.x, p.y, p.z); p.model.root.rotation.y = p.yaw;
    if (p.model.verletCape) updateVerletCape(p.model.verletCape, dt, p.x, p.y + 1.62, p.z, p.yaw, G.t);
    animateHumanoid(p.model, G.t, p.moving, p.atkAnim, p.spin, p.roll > 0 ? (1 - p.roll / 0.3) : 0);
    heroLight.position.set(p.x, p.y + 2.8, p.z);
  }

  // va chạm đàn hồi theo khối lượng giữa hero và toàn bộ quái!
  resolveActorCollisions([p, ...G.enemies.filter((e) => !e.dead && Math.hypot(e.x - p.x, e.z - p.z) < 28)]);

  const tgt = getQuestTarget();
  if (tgt && p.alive && G.state === 'play' && Math.hypot(tgt.x - p.x, tgt.z - p.z) > 6.5) {
    const a = Math.atan2(tgt.x - p.x, tgt.z - p.z);
    compassMesh.visible = true; compassMesh.position.set(p.x + Math.sin(a) * 2.05, p.y + 0.68 + Math.sin(G.t * 5) * 0.14, p.z + Math.cos(a) * 2.05);
    compassMesh.rotation.y = a; compassMesh.material.color.setHex(tgt.hex);
  } else compassMesh.visible = false;

  for (const e of G.enemies) { if (e.dead) continue; if (Math.hypot(e.x - p.x, e.z - p.z) > 68 && !(e.type === 'boss' && e.state !== 'idle')) continue; updateEnemy(e, dt); }
  G.enemies = G.enemies.filter((e) => !e.dead);
  for (const r of G.respawns) if (Math.hypot(r.x - p.x, r.z - p.z) > 36) r.t -= dt;
  const rs = G.respawns.filter((r) => r.t <= 0); G.respawns = G.respawns.filter((r) => r.t > 0); rs.forEach((r) => spawnEnemy(r.type, r.x, r.z, r.lvl));

  // đạn đạo vật lý Parabol + cắm mũi tên xuống đất!
  for (const pr of G.projs) {
    pr.life -= dt;
    if (pr.homing && pr.owner === 'p') {
      const t = nearestEnemy(pr.x, pr.z, 26);
      if (t) { const sp = Math.hypot(pr.vx, pr.vz), na = lerpAngle(Math.atan2(pr.vx, pr.vz), Math.atan2(t.x - pr.x, t.z - pr.z), dt * 9); pr.vx = Math.sin(na) * sp; pr.vz = Math.cos(na) * sp; }
    }
    const hitGround = stepBallisticProjectile(pr, dt, G.t, getHeight, () => {
      if (pr.explode) { addRingFx(pr.x, pr.z, pr.explode, 0.34, 0xff9a3a); burst3D(pr.x, pr.y + 0.3, pr.z, 14, 0xff9a3a, 7); aoeDamage(pr.x, pr.z, pr.explode, pr.dmg, { kb: 7, burn: pr.burn, hex: 0xff9a3a }); SFX.play('boom'); pr.dead = true; }
      else if (pr.arrow) { pr.dead = true; pr.stuck = true; }
      else pr.dead = true;
    });
    if (!hitGround) {
      pr.mesh.position.set(pr.x, pr.y, pr.z);
      pr.mesh.lookAt(pr.x + pr.vx, pr.y + pr.vy, pr.z + pr.vz);
      if (pr.owner === 'p') checkCrateHit(pr.x, pr.z, pr.r + 0.35);
      if (pr.owner === 'e') { if (p.alive && Math.hypot(p.x - pr.x, p.z - pr.z) < pr.r + p.r && Math.abs(pr.y - (p.y + 1.1)) < 1.8) { if (hurtPlayer(pr.dmg, pr.x, pr.z, 7)) pr.dead = true; } }
      else {
        for (const e of G.enemies) {
          if (e.dead || pr.hitList?.includes(e)) continue;
          if (Math.hypot(e.x - pr.x, e.z - pr.z) < e.r + pr.r && Math.abs(pr.y - (e.y + 1.2)) < 2.2) {
            if (pr.explode) { pr.dead = true; addRingFx(pr.x, pr.z, pr.explode, 0.32, 0xff9a3a); burst3D(pr.x, pr.y, pr.z, 14, 0xff9a3a, 7); aoeDamage(pr.x, pr.z, pr.explode, pr.dmg, { kb: 7, burn: pr.burn, hex: 0xff9a3a }); SFX.play('boom'); break; }
            damageEnemy(e, pr.dmg, { kb: pr.kb || 4, sx: pr.x, sz: pr.z, burn: pr.burn, hex: pr.colorHex });
            if (pr.pierce) (pr.hitList = pr.hitList || []).push(e); else { pr.dead = true; break; }
          }
        }
      }
    }
    if (pr.life <= 0) pr.dead = true;
    if (pr.dead && pr.stuck && G.stuckArrows.length < 36) { G.stuckArrows.push({ mesh: pr.mesh, life: 4.5 }); }
    else if (pr.dead) scene.remove(pr.mesh);
  }
  G.projs = G.projs.filter((x) => !x.dead);
  for (const sa of G.stuckArrows) sa.life -= dt;
  G.stuckArrows.filter((sa) => sa.life <= 0).forEach((sa) => scene.remove(sa.mesh));
  G.stuckArrows = G.stuckArrows.filter((sa) => sa.life > 0);

  // telegraphs
  for (const t of G.tele) {
    t.t += dt; const u = clamp(t.t / t.dur, 0, 1); t.inner.scale.setScalar(Math.max(0.01, u));
    if (t.meteorMesh) { t.meteorMesh.position.set(lerp(t.x + 11, t.x, u * u), lerp(t.gy + 28, t.gy + 1.0, u * u), lerp(t.z - 8, t.z, u * u)); t.meteorMesh.rotation.x += dt * 4.5; t.meteorMesh.rotation.y += dt * 3; }
    if (t.t < t.dur) continue; t.done = true; scene.remove(t.outer); scene.remove(t.inner); if (t.meteorMesh) scene.remove(t.meteorMesh);
    if (t.owner === 'e') { if (p.alive && Math.hypot(p.x - t.x, p.z - t.z) <= t.r + 0.4) hurtPlayer(t.dmg, t.x, t.z, 12); addRingFx(t.x, t.z, t.r, 0.38, 0xff5a32); burst3D(t.x, t.gy + 0.8, t.z, 14, 0xff9a3a, 8); addShake(t.big ? 0.72 : 0.45); SFX.play('boom'); }
    else if (t.meteor) { aoeDamage(t.x, t.z, t.r, t.dmg, { kb: 14, stun: 1.15, burn: 5, hex: 0xff8a32 }); addPillarFx(t.x, t.z, 2.8, 16, 0.55, 0xff7020); addRingFx(t.x, t.z, t.r + 1.5, 0.7, 0xff822e); spawnDebris(t.x, t.gy + 1.0, t.z, 10, 0x3b261d, 0.4, 11); burst3D(t.x, t.gy + 1.2, t.z, 40, 0xffa838, 13, -12, 0.85); addShake(1.4); SFX.play('boom'); SFX.play('thunder'); }
    else { aoeDamage(t.x, t.z, t.r, t.dmg, { kb: 8.5, stun: t.stun, hex: 0x9ad8ff }); addBoltFx(t.x, t.z, 0x9ad8ff); addShake(0.45); SFX.play('thunder'); }
  }
  G.tele = G.tele.filter((t) => !t.done);

  // Pickups nảy đàn hồi theo pháp tuyến địa hình!
  for (const k of G.pickups) {
    k.t += dt; k.life -= dt;
    if (k.t < 1.1) stepDebrisBody(k, dt, getHeight, 0.48, 3.0);
    else { k.mesh.position.y = getHeight(k.x, k.z) + 0.65 + Math.sin(G.t * 4 + k.x) * 0.14; }
    k.mesh.rotation.y += dt * 2.4;
    const d = Math.hypot(p.x - k.x, p.z - k.z);
    if (p.alive && k.t > 0.35 && d < 6.4 && k.kind !== 'item') { k.x += ((p.x - k.x) / Math.max(d, 0.1)) * 15 * dt; k.z += ((p.z - k.z) / Math.max(d, 0.1)) * 15 * dt; k.mesh.position.x = k.x; k.mesh.position.z = k.z; }
    if (p.alive && k.t > 0.3 && d < 1.9) {
      if (k.kind === 'gold') { p.gold += k.val; G.stats.goldEarned += k.val; addText(p.x, p.y + 2.5, p.z, `+${k.val}g`, '#ffd23a'); SFX.play('coin'); k.life = -1; }
      else if (k.kind === 'hp') { p.potions.hp++; UI.toast('Nhặt Bình Máu', 'info'); SFX.play('pickup'); k.life = -1; }
      else if (k.kind === 'mp') { p.potions.mp++; UI.toast('Nhặt Bình Mana', 'info'); SFX.play('pickup'); k.life = -1; }
      else if (k.kind === 'mat') { p.mats[k.val.id] = (p.mats[k.val.id] || 0) + k.val.qty; UI.toast(`Nhặt <b style="color:${MATERIALS[k.val.id].color}">+${k.val.qty} ${MATERIALS[k.val.id].name}</b>`, 'drop'); SFX.play('pickup'); k.life = -1; questCheckAll(); UI.refreshInv(); UI.refreshQuest(); }
      else if (addItem(k.val)) { UI.toast(`Nhặt: <b style="color:${RARITY[k.val.rar].c}">${itemDisplayName(k.val)}</b>`, 'info'); SFX.play('item'); k.life = -1; UI.refreshInv(); }
    }
  }
  G.pickups.filter((k) => k.life <= 0).forEach((k) => scene.remove(k.mesh));
  G.pickups = G.pickups.filter((k) => k.life > 0);

  // Thảo dược & Cổ vật
  for (const h of world.herbs) {
    if (h.taken) { h.respawn -= dt; if (h.respawn <= 0) { h.taken = false; h.mesh.visible = true; } continue; }
    h.mesh.rotation.y += dt * 1.4;
    if (p.alive && Math.hypot(p.x - h.x, p.z - h.z) < 2.2) { h.taken = true; h.respawn = 120; h.mesh.visible = false; p.herbs++; SFX.play('pickup'); addText(p.x, p.y + 2.6, p.z, '+1 Cỏ Huyết', '#ff6a7a'); questCheckAll(); UI.refreshQuest(); }
  }
  for (const rl of world.relics) {
    if (rl.taken) continue;
    if (p.alive && Math.hypot(p.x - rl.x, p.z - rl.z) < 2.5) { rl.taken = true; rl.mesh.visible = false; p.relics = (p.relics || 0) + 1; SFX.play('item'); addText(p.x, p.y + 2.8, p.z, '+1 Cổ Vật Đá', '#52c8ff'); burst3D(rl.x, getHeight(rl.x, rl.z) + 1.4, rl.z, 22, 0x52c8ff, 7); questCheckAll(); UI.refreshQuest(); saveGame(); }
  }
  for (const c of world.chests) { if (c.open && c.openAnim < 1) { c.openAnim = Math.min(1, c.openAnim + dt * 3); c.lidPivot.rotation.x = -1.45 * c.openAnim; } if (c.beacon && !c.open) c.beacon.rotation.y += dt * 1.2; }
  for (const n of G.npcs) { if (Math.hypot(n.x - p.x, n.z - p.z) < 8) n.yaw = lerpAngle(n.yaw, Math.atan2(p.x - n.x, p.z - n.z), dt * 5); n.model.root.rotation.y = n.yaw; animateHumanoid(n.model, G.t + n.seed, false, 0, 0, 0); }

  // Mảnh vỡ vật lý (tumble + bounce)
  for (const db of G.debris) { db.life -= dt; stepDebrisBody(db, dt, getHeight, 0.45, 4.5); if (db.life < 0.4) db.mesh.scale.setScalar(Math.max(0.01, db.life / 0.4)); }
  G.debris.filter((db) => db.life <= 0).forEach((db) => { scene.remove(db.mesh); db.mesh.material.dispose(); });
  G.debris = G.debris.filter((db) => db.life > 0);

  for (const d of G.delayed) { d.t -= dt; if (d.t <= 0) { d.done = true; try { d.fn(); } catch {} } } G.delayed = G.delayed.filter((d) => !d.done);
  for (const q of G.parts) { q.life -= dt; q.vy += q.grav * dt; q.mesh.position.x += q.vx * dt; q.mesh.position.y += q.vy * dt; q.mesh.position.z += q.vz * dt; const f = clamp(q.life / q.max, 0, 1); q.mesh.material.opacity = f; q.mesh.scale.setScalar(q.scale * f); }
  G.parts.filter((q) => q.life <= 0).forEach((q) => { scene.remove(q.mesh); q.mesh.material.dispose(); }); G.parts = G.parts.filter((q) => q.life > 0);

  for (const f of G.fx) {
    f.t += dt; const u = clamp(f.t / f.dur, 0, 1);
    if (f.kind === 'ring') { f.mesh.scale.setScalar(Math.max(0.2, f.maxR * (1 - Math.pow(1 - u, 3)))); f.mesh.material.opacity = (1 - u) * 0.9; }
    else if (f.kind === 'slash') { f.mesh.rotation.z = f.startZ + u * 1.1; f.mesh.material.opacity = 1 - u; }
    else if (f.kind === 'pillar') { f.mesh.material.opacity = (1 - u) * 0.85; f.mesh.scale.set(1 + u * 0.6, 1, 1 + u * 0.6); }
    else if (f.kind === 'spikes') { f.mesh.position.y = u < 0.2 ? lerp(-1.8, 0, u / 0.2) : u > 0.72 ? lerp(0, -1.8, (u - 0.72) / 0.28) : 0; }
    else if (f.kind === 'bolt') { f.mesh.material.opacity = 1 - u; f.light.intensity = 34 * (1 - u); }
  }
  G.fx.filter((f) => f.t >= f.dur).forEach((f) => {
    scene.remove(f.mesh); if (f.light) scene.remove(f.light);
    if (f.kind === 'spikes') { f.mesh.children.forEach((ch) => ch.geometry?.dispose()); f.mat?.dispose(); }
  });
  G.fx = G.fx.filter((f) => f.t < f.dur);

  const z = getZone(p.x, p.z); if (z !== G.zoneId) { G.zoneId = z; UI.zone(z); }
  if (G.state === 'play') SFX.music(G.bossActive ? 'boss' : ZONES[z].music);
  G.interact = nearestInteractable(); revealMap(world, p.x, p.z);
  if (G.time - (G.lastSave || 0) > 45) { G.lastSave = G.time; saveGame(); }
}

/* ----- Projected 3D->2D World UI ----- */
const projV = new THREE.Vector3();
function projectToScreen(x, y, z) {
  projV.set(x, y, z).project(camera); if (projV.z > 1 || projV.z < -1) return null;
  return { x: (projV.x * 0.5 + 0.5) * window.innerWidth, y: (-projV.y * 0.5 + 0.5) * window.innerHeight };
}
function updateWorldUI(dt) {
  for (const t of G.texts) { t.life -= dt; t.y += t.vy * dt; const s = projectToScreen(t.x, t.y, t.z); if (!s || t.life <= 0) { t.node.style.display = 'none'; continue; } t.node.style.display = ''; t.node.style.left = `${s.x}px`; t.node.style.top = `${s.y}px`; t.node.style.opacity = clamp((t.life / t.max) * 2, 0, 1); }
  G.texts.filter((t) => t.life <= 0).forEach((t) => t.node.remove()); G.texts = G.texts.filter((t) => t.life > 0);
  const pLvl = G.p ? G.p.lvl : 1;
  for (const e of G.enemies) {
    if (!e.hpNode) continue;
    const show = !e.dead && G.state === 'play' && (e.showBar > 0 || (e.hp < e.maxhp * 0.999 && e.state !== 'idle'));
    if (!show) { e.hpNode.style.display = 'none'; continue; }
    const s = projectToScreen(e.x, e.y + (e.tier === 'golem' ? 3.8 : 2.65), e.z); if (!s) { e.hpNode.style.display = 'none'; continue; }
    const diff = e.lvl - pLvl;
    e.hpNode.className = 'w-hp ' + (e.tier === 'golem' ? 'golem ' : e.tier === 'elite' ? 'elite ' : '') + (diff >= 3 ? 'high' : diff <= -2 ? 'low' : 'even');
    e.hpNode.style.display = ''; e.hpNode.style.left = `${s.x}px`; e.hpNode.style.top = `${s.y}px`;
    e.hpNode.querySelector('i').style.width = `${clamp(e.hp / e.maxhp, 0, 1) * 100}%`;
  }
  for (const n of G.npcs) {
    if (!n.markNode) continue; const mk = G.p && G.state === 'play' ? npcMarker(n.id) : '';
    if (!mk) { n.markNode.style.display = 'none'; continue; }
    const s = projectToScreen(n.x, getHeight(n.x, n.z) + 3.15, n.z); if (!s) { n.markNode.style.display = 'none'; continue; }
    n.markNode.style.display = ''; n.markNode.textContent = mk; n.markNode.style.color = mk === '?' ? '#ffd23a' : mk === '!' ? '#ffe684' : '#b2b6cc';
    n.markNode.style.left = `${s.x}px`; n.markNode.style.top = `${s.y}px`;
  }
}

/* ----- Camera mượt & Khởi tạo Three.js PBR ----- */
function updateCamera(dt) {
  let sx = 0, sy = 0; if (G.shake > 0.02) { sx = rand(-1, 1) * G.shake; sy = rand(-1, 1) * G.shake; G.shake *= Math.exp(-dt * 9); } else G.shake = 0;
  if (G.p && G.state !== 'title') {
    let tx = G.p.x, tz = G.p.z; if (G.bossActive && G.boss && !G.boss.dead) { tx = lerp(tx, G.boss.x, 0.25); tz = lerp(tz, G.boss.z, 0.25); }
    const ty = G.p.y + 1.25, k = 1 - Math.exp(-dt * 7.5);
    camFocus.x += (tx - camFocus.x) * k; camFocus.y += (ty - camFocus.y) * k; camFocus.z += (tz - camFocus.z) * k;
    const h = Math.cos(camPitch) * camDist, v = Math.sin(camPitch) * camDist;
    const cx = camFocus.x + Math.sin(camYaw) * h + sx, cz = camFocus.z + Math.cos(camYaw) * h;
    const minY = getHeight(cx, cz) + 1.6;
    camera.position.set(cx, Math.max(minY, camFocus.y + v + sy), cz);
    camera.lookAt(camFocus.x, camFocus.y + 0.4, camFocus.z);
    sunLight.position.set(camFocus.x + 30, 42, camFocus.z + 24);
    sunLight.target.position.set(camFocus.x, 0, camFocus.z); sunLight.target.updateMatrixWorld();
  } else {
    const a = G.t * 0.088;
    camera.position.set(VILLAGE.x + Math.cos(a) * 26, 12.2 + Math.sin(a * 0.75) * 1.6, VILLAGE.z + Math.sin(a) * 26);
    camera.lookAt(VILLAGE.x, 1.8, VILLAGE.z);
  }
}

function initThree() {
  const cv = $('#gl');
  renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.14;

  scene = new THREE.Scene(); scene.fog = new THREE.FogExp2(0x3a2e44, 0.0088);
  camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.5, 360);
  sky = createSkyDome(); scene.add(sky);
  envTex = bakeSkyEnv(renderer, sky); scene.environment = envTex;

  hemiLight = new THREE.HemisphereLight(0xb8d0ff, 0x3b3526, 0.78); scene.add(hemiLight);
  sunLight = new THREE.DirectionalLight(0xffcb8c, 1.65); sunLight.position.set(30, 42, 24); sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  const sc = sunLight.shadow.camera; sc.left = -40; sc.right = 40; sc.top = 40; sc.bottom = -40; sc.near = 2; sc.far = 120;
  sunLight.shadow.bias = -0.0005; scene.add(sunLight); scene.add(sunLight.target);
  heroLight = new THREE.PointLight(0xffd28e, 7.5, 15, 1.7); scene.add(heroLight);

  $('#load-step').textContent = 'ĐANG SINH TEXTURE PBR & NORMAL MAP…';
  tex = createTextures(renderer.capabilities.getMaxAnisotropy());
  $('#load-fill').style.width = '58%';
  $('#load-step').textContent = 'ĐANG DỰNG ĐỊA HÌNH, NƯỚC FRESNEL & CÂY LÁ ALPHA…';
  world = buildWorld(scene, tex);
  $('#load-fill').style.width = '88%';

  Object.keys(NPCS).forEach((id) => {
    const pos = world.npcPos[id], model = createNpcModel(id);
    model.root.position.set(pos.x, getHeight(pos.x, pos.z), pos.z);
    const yaw = Math.atan2(VILLAGE.x - pos.x, VILLAGE.z - pos.z); model.root.rotation.y = yaw; scene.add(model.root);
    const markNode = el('div', 'w-mark', ''); markNode.style.display = 'none'; $('#world-ui').appendChild(markNode);
    G.npcs.push({ id, x: pos.x, z: pos.z, yaw, model, markNode, seed: rand(0, 10) });
  });

  reticle = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.62, 24), new THREE.MeshBasicMaterial({ color: 0xffe296, transparent: true, opacity: 0.78, side: THREE.DoubleSide, depthWrite: false }));
  reticle.rotation.x = -Math.PI / 2; reticle.visible = false; scene.add(reticle);
  const cg = new THREE.ConeGeometry(0.36, 1.05, 4); cg.rotateX(Math.PI / 2);
  compassMesh = new THREE.Mesh(cg, new THREE.MeshBasicMaterial({ color: 0xffd23a, transparent: true, opacity: 0.96 }));
  compassMesh.add(new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.2, 4).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x10121a, side: THREE.BackSide })));
  compassMesh.visible = false; scene.add(compassMesh);

  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.32, 0.48, 0.92);
  composer.addPass(bloomPass); composer.addPass(new OutputPass());

  window.addEventListener('resize', () => {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    composer.setSize(w, h); bloomPass.setSize(w, h);
  });
}

function buildSelect() {
  const box = $('#select .cards'); box.innerHTML = '';
  Object.entries(CLASSES).forEach(([id, c]) => {
    const card = el('div', 'card', `<div class="cic">${ico(c.icon)}</div><h3>${c.name}</h3><p>${c.desc}</p>
      <div class="st"><div><span>Sinh lực</span><b>${c.hp}</b></div><div><span>Mana</span><b>${c.mp}</b></div><div><span>Công</span><b>${c.atk}</b></div><div><span>Thủ</span><b>${c.def}</b></div><div><span>Kiểu đánh</span><b>${c.range}</b></div></div>
      <div class="sk-prev"><b>Nội tại:</b> ${c.skills.passive.name}<br><b>Q:</b> ${c.skills.q.name}<br><b>E:</b> ${c.skills.e.name}<br><b>R:</b> ${c.skills.r.name}</div>`);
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
    if (G.state === 'dialog') { if (k === 'f' || k === 'enter' || k === ' ') UI.dialogAdvance(); if (/^[1-9]$/.test(k)) UI.dialogKey(+k - 1); if (k === 'escape') UI.closeDialog(); return; }
    if (G.state === 'panel') { if (k === 'escape') UI.closePanel(); if (k === 'i' || k === 'c') UI.togglePanel('inv'); if (k === 'k') UI.togglePanel('skills'); if (k === 'l') UI.togglePanel('quest'); if (k === 'm') UI.togglePanel('map'); return; }
    if (G.state === 'title') { if (k === 'escape') UI.closePanel(); return; }
    if (G.state !== 'play') return;
    if (k === ' ') tryJump(); else if (k === 'shift') tryRoll();
    else if (k === 'q') useSkill('q'); else if (k === 'e') useSkill('e'); else if (k === 'r') useSkill('r');
    else if (k === 'f' || k === 'enter') interact(); else if (k === '1') usePotion('hp'); else if (k === '2') usePotion('mp');
    else if (k === 'i' || k === 'c') UI.openPanel('inv'); else if (k === 'k') UI.togglePanel('skills');
    else if (k === 'l') UI.openPanel('quest'); else if (k === 'm') UI.openPanel('map'); else if (k === 'escape' || k === 'p') UI.openPanel('pause');
  });
  window.addEventListener('keyup', (ev) => { keys[keyFromEvent(ev)] = false; });
  window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; mouse.down = false; mouse.orbit = false; btn.atk = false; });
  cv.addEventListener('mousemove', (ev) => {
    mouse.x = ev.clientX; mouse.y = ev.clientY;
    mouse.ndcX = (ev.clientX / window.innerWidth) * 2 - 1; mouse.ndcY = -(ev.clientY / window.innerHeight) * 2 + 1;
    if (mouse.orbit) { const dx = ev.clientX - mouse.lastX, dy = ev.clientY - mouse.lastY; mouse.orbitMoved += Math.hypot(dx, dy); camYaw -= dx * 0.007; camPitch = clamp(camPitch + dy * 0.005, 0.28, 1.18); mouse.lastX = ev.clientX; mouse.lastY = ev.clientY; }
  });
  cv.addEventListener('mousedown', (ev) => { startAudio(); if (G.state === 'dialog') return UI.dialogAdvance(); if (G.state !== 'play') return; if (ev.button === 0) mouse.down = true; if (ev.button === 2 || ev.button === 1) { mouse.orbit = true; mouse.orbitMoved = 0; mouse.lastX = ev.clientX; mouse.lastY = ev.clientY; } });
  window.addEventListener('mouseup', (ev) => { if (ev.button === 0) mouse.down = false; if (ev.button === 2 || ev.button === 1) { if (mouse.orbit && mouse.orbitMoved < 6 && ev.button === 2 && G.state === 'play') useSkill('q'); mouse.orbit = false; } });
  cv.addEventListener('wheel', (ev) => { camDist = clamp(camDist + ev.deltaY * 0.015, 10, 36); }, { passive: true });
  cv.addEventListener('contextmenu', (ev) => ev.preventDefault());
  $('#dialog').addEventListener('click', (ev) => { if (!ev.target.closest('button')) UI.dialogAdvance(); });
  document.querySelectorAll('#quickbtns button').forEach((b) => (b.onclick = () => { startAudio(); UI.togglePanel(b.dataset.p); }));
  $('#mini-wrap').onclick = () => { startAudio(); UI.togglePanel('map'); };
  $('#btn-time').onclick = () => { startAudio(); const o = ['auto', 'day', 'dusk', 'night']; G.settings.timeMode = o[(o.indexOf(G.settings.timeMode) + 1) % o.length]; UI.updateTimeIcon(); UI.toast(`Ánh sáng: ${{ auto: 'Tự động', day: 'Ban ngày', dusk: 'Hoàng hôn', night: 'Ban đêm' }[G.settings.timeMode]}`, 'info'); saveGame(); };
  $('#btn-fx').onclick = () => { startAudio(); const o = ['ultra', 'high', 'med', 'low']; G.settings.quality = o[(o.indexOf(G.settings.quality) + 1) % o.length]; applyQuality(); saveGame(); };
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

  const joyEl = $('#joy'), stick = $('#stick'); let jid = null;
  const jm = (t) => { const r = joyEl.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2; let dx = t.clientX - cx, dy = t.clientY - cy; const d = Math.hypot(dx, dy), m = r.width / 2; if (d > m) { dx = (dx / d) * m; dy = (dy / d) * m; } joy.x = dx / m; joy.y = dy / m; stick.style.transform = `translate(${dx}px,${dy}px)`; if (Math.hypot(joy.x, joy.y) < 0.15) joy.x = joy.y = 0; };
  joyEl.addEventListener('touchstart', (e) => { e.preventDefault(); jid = e.changedTouches[0].identifier; jm(e.changedTouches[0]); }, { passive: false });
  joyEl.addEventListener('touchmove', (e) => { e.preventDefault(); for (const t of e.changedTouches) if (t.identifier === jid) jm(t); }, { passive: false });
  const jend = (e) => { for (const t of e.changedTouches) if (t.identifier === jid) { jid = null; joy.x = joy.y = 0; stick.style.transform = ''; } };
  joyEl.addEventListener('touchend', jend); joyEl.addEventListener('touchcancel', jend);
  const bind = (id, down, up) => { const b = $(id); if (!b) return; b.addEventListener('touchstart', (e) => { e.preventDefault(); startAudio(); if (G.state === 'dialog') return UI.dialogAdvance(); if (G.state === 'play') down(); }, { passive: false }); if (up) { b.addEventListener('touchend', (e) => { e.preventDefault(); up(); }); b.addEventListener('touchcancel', up); } };
  bind('#tb-atk', () => (btn.atk = true), () => (btn.atk = false)); bind('#tb-q', () => useSkill('q')); bind('#tb-e', () => useSkill('e')); bind('#tb-r', () => useSkill('r'));
  bind('#tb-roll', tryRoll); bind('#tb-jump', tryJump); bind('#tb-f', interact); bind('#tb-hp', () => usePotion('hp')); bind('#tb-mp', () => usePotion('mp'));
  window.addEventListener('touchstart', function once() { G.touch = true; $('#touch').classList.remove('hidden'); reticle.visible = false; window.removeEventListener('touchstart', once); }, { passive: true });
}

/* ----- Vòng lặp chính ----- */
let last = performance.now(), fpsAcc = 0, fpsCnt = 0, fpsT = 0;
function frame(now) {
  const rawDt = (now - last) / 1000;
  let dt = Math.min(0.05, Math.max(0.001, rawDt)); last = now;
  G.t += dt; fpsAcc += rawDt; fpsCnt++; fpsT += rawDt;
  if (fpsT >= 0.45 && G.settings.fps) { $('#fps').textContent = `${Math.round(fpsCnt / fpsAcc)} FPS`; fpsAcc = fpsCnt = fpsT = 0; }
  try {
    if (G.state === 'play') { if (G.hitstop > 0) { G.hitstop -= dt; dt = 0; } if (dt > 0) updateWorld(dt); }
    else if (G.state === 'dead') updateWorld(dt * 0.45);
    else if (G.state === 'title' || G.state === 'select') { G.time += dt * 1.4; for (const n of G.npcs) animateHumanoid(n.model, G.t + n.seed, false, 0, 0, 0); }
    if (world && world.chimneys.length && Math.random() < dt * 2.8 && G.parts.length < 240) { const ch = pick(world.chimneys); burst3D(ch.x, ch.y, ch.z, 1, 0xd8d2c6, 0.85, 1.5, 1.5); }
    updateAtmosphere(Math.max(0.016, dt));
    updateCamera(Math.max(0.016, dt));
    if (bloomPass.enabled) composer.render(); else renderer.render(scene, camera);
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
  $('#loading').innerHTML = `<div class="title-box"><div class="logo red" style="font-size:40px">KHÔNG THỂ KHỞI TẠO 3D</div><p class="story">Trình duyệt chưa hỗ trợ WebGL2 hoặc gặp lỗi tải Three.js:<br><code>${String(err.message || err)}</code></p><button class="big primary" onclick="location.reload()">Thử lại</button></div>`;
}
