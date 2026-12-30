'use strict';
import * as THREE from 'three';
import { NPCS, RARITY } from './data.js';
import { shade, TAU } from './core.js';
import { createVerletCape, stepVerletCape } from './physics.js';

const skinMat = new THREE.MeshStandardMaterial({ color: 0xeab990, roughness: 0.65 });
const bootMat = new THREE.MeshStandardMaterial({ color: 0x261d18, roughness: 0.78 });
const eyeMat = new THREE.MeshBasicMaterial({ color: 0x161210 });
const stdMat = (color, opts = {}) => new THREE.MeshStandardMaterial({ color, roughness: opts.r ?? 0.58, metalness: opts.m ?? 0.12, emissive: opts.em ?? 0x000000, emissiveIntensity: opts.ei ?? 0 });

/* Helper tạo áo choàng vải lưới 4 đốt chuyển động Verlet thực */
function buildVerletCapeMesh(colorHex, width = 0.82, segLen = 0.34) {
  const geo = new THREE.PlaneGeometry(width, segLen * 3, 2, 3);
  const mat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.82, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.frustumCulled = false;
  return { mesh, sim: createVerletCape(4, segLen), width };
}
export function updateVerletCape(cape, dt, wx, wy, wz, yaw, t) {
  if (!cape) return;
  const fx = Math.sin(yaw), fz = Math.cos(yaw);
  stepVerletCape(cape.sim, dt, wx - fx * 0.28, wy, wz - fz * 0.28, fx, fz, t);
  const pos = cape.mesh.geometry.attributes.position;
  const rx = Math.cos(yaw) * (cape.width * 0.5), rz = -Math.sin(yaw) * (cape.width * 0.5);
  for (let row = 0; row < 4; row++) {
    const p = cape.sim.pts[row];
    const spread = 1 + row * 0.12;
    pos.setXYZ(row * 3 + 0, p.x - rx * spread, p.y, p.z - rz * spread);
    pos.setXYZ(row * 3 + 1, p.x, p.y, p.z);
    pos.setXYZ(row * 3 + 2, p.x + rx * spread, p.y, p.z + rz * spread);
  }
  pos.needsUpdate = true;
  cape.mesh.geometry.computeVertexNormals();
}

/* ----- Nhân vật dạng người tỷ lệ mượt + kim loại phản xạ PBR ----- */
function makeHumanoid(o) {
  const root = new THREE.Group(), bodyG = new THREE.Group(); root.add(bodyG);
  const parts = { root, body: bodyG, flashMats: [] };
  const legMat = stdMat(o.legs ?? 0x2c2b36, { r: 0.72, m: o.armor ? 0.3 : 0.08 });
  const torsoMat = stdMat(o.body, { r: o.armor ? 0.32 : 0.58, m: o.armor ? 0.72 : 0.12 });
  parts.flashMats.push(torsoMat);

  const legL = new THREE.Group(); legL.position.set(-0.21, 0.82, 0);
  const lM = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.42, 6, 10), legMat); lM.position.y = -0.35; lM.castShadow = true; legL.add(lM);
  const bL = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.19, 0.42), bootMat); bL.position.set(0, -0.71, 0.06); legL.add(bL);
  if (o.armor) { const kn = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 8), stdMat(0xd0d6e2, { m: 0.9, r: 0.22 })); kn.position.set(0, -0.35, 0.11); legL.add(kn); }
  bodyG.add(legL); parts.legL = legL;
  const legR = legL.clone(); legR.position.x = 0.21; bodyG.add(legR); parts.legR = legR;

  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.34, 0.88, 12), torsoMat);
  torso.position.y = 1.25; torso.castShadow = true; torso.receiveShadow = true; bodyG.add(torso);
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.37, 0.38, 0.14, 12), stdMat(0x3a2819, { r: 0.65 })); belt.position.y = 0.92; bodyG.add(belt);
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, 0.1), stdMat(0xf2c652, { m: 0.92, r: 0.2 })); buckle.position.set(0, 0.92, 0.37); bodyG.add(buckle);
  if (o.apron) { const ap = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.72, 0.09), stdMat(0x623f22, { r: 0.88 })); ap.position.set(0, 1.05, 0.33); bodyG.add(ap); }
  if (o.armor) {
    const steel = stdMat(0xd0d6e2, { m: 0.92, r: 0.22 });
    [-0.49, 0.49].forEach((px) => { const pd = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 10), steel); pd.position.set(px, 1.56, 0); pd.scale.set(1.15, 0.84, 1.05); pd.castShadow = true; bodyG.add(pd); });
    const breast = new THREE.Mesh(new THREE.SphereGeometry(0.41, 12, 10, 0, TAU, 0, Math.PI * 0.52), steel);
    breast.rotation.x = Math.PI / 2; breast.position.set(0, 1.38, 0.1); breast.scale.set(1, 0.75, 1.15); breast.castShadow = true; bodyG.add(breast);
  }

  // đầu có tỷ lệ mượt + mũ / tóc / râu
  const headG = new THREE.Group(); headG.position.set(0, 2.0, 0);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.34, 14, 12), skinMat); head.castShadow = true; headG.add(head);
  [-0.11, 0.11].forEach((ex) => { const eye = new THREE.Mesh(new THREE.SphereGeometry(0.042, 6, 6), eyeMat); eye.position.set(ex, 0.03, 0.31); headG.add(eye); });
  const hairMat = stdMat(o.hair ?? 0x422a18, { r: 0.88 });
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.36, 12, 10, 0, TAU, 0, Math.PI * 0.55), hairMat); hair.position.y = 0.02; headG.add(hair);
  if (o.beard) { const bd = new THREE.Mesh(new THREE.ConeGeometry(0.27, 0.5, 8), hairMat); bd.position.set(0, -0.26, 0.18); bd.rotation.x = Math.PI - 0.16; headG.add(bd); }
  if (o.hat === 'helm') {
    const hm = new THREE.Mesh(new THREE.SphereGeometry(0.39, 14, 10, 0, TAU, 0, Math.PI * 0.64), stdMat(0xd4dae6, { m: 0.94, r: 0.2 })); hm.castShadow = true; headG.add(hm);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.09, 0.2), stdMat(0x282c38, { m: 0.85, r: 0.3 })); visor.position.set(0, 0.04, 0.33); headG.add(visor);
    const plume = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.6, 7), stdMat(0xe84a42, { r: 0.72 })); plume.position.set(0, 0.46, -0.18); plume.rotation.x = -0.82; headG.add(plume);
  } else if (o.hat === 'hood') {
    const hd = new THREE.Mesh(new THREE.ConeGeometry(0.46, 0.58, 10), stdMat(o.accent ?? o.body, { r: 0.85 })); hd.position.set(0, 0.22, -0.06); hd.rotation.x = -0.22; hd.castShadow = true; headG.add(hd);
  } else if (o.hat === 'wizard') {
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.7, 0.08, 18), stdMat(o.accent ?? 0x243484, { r: 0.78 })); brim.position.y = 0.25; brim.castShadow = true; headG.add(brim);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.37, 1.05, 14), stdMat(o.accent ?? 0x243484, { r: 0.78 })); cone.position.set(0, 0.74, -0.06); cone.rotation.x = -0.18; cone.castShadow = true; headG.add(cone);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.39, 0.09, 14), stdMat(0xf5c852, { m: 0.92, r: 0.2 })); band.position.y = 0.33; headG.add(band);
  } else if (o.hat === 'cap') {
    const cp = new THREE.Mesh(new THREE.SphereGeometry(0.37, 12, 8, 0, TAU, 0, Math.PI * 0.52), stdMat(o.accent ?? 0x304570)); cp.position.y = 0.05; headG.add(cp);
  }
  bodyG.add(headG); parts.head = headG;

  // tay có khớp vai
  const armL = new THREE.Group(); armL.position.set(-0.52, 1.52, 0);
  const aML = new THREE.Mesh(new THREE.CapsuleGeometry(0.105, 0.42, 6, 8), torsoMat); aML.position.y = -0.28; aML.castShadow = true; armL.add(aML);
  const hL = new THREE.Mesh(new THREE.SphereGeometry(0.125, 10, 8), o.armor ? stdMat(0xcfd5e0, { m: 0.88, r: 0.24 }) : skinMat); hL.position.y = -0.62; armL.add(hL);
  bodyG.add(armL); parts.armL = armL;
  const armR = armL.clone(); armR.position.x = 0.52; bodyG.add(armR); parts.armR = armR;

  // vũ khí + phụ kiện NPC
  if (o.weapon === 'sword') {
    const bladeMat = stdMat(0xe2e8f2, { m: 0.96, r: 0.14 }); parts.weaponMat = bladeMat;
    const sw = new THREE.Group(); sw.position.set(0, -0.6, 0.15); sw.rotation.x = Math.PI * 0.38;
    sw.add(new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.055, 0.4, 8), stdMat(0x4f301a)));
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.09, 0.14), stdMat(0xf0c250, { m: 0.94, r: 0.2 })); guard.position.y = 0.2; sw.add(guard);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.58, 0.045), bladeMat); blade.position.y = 1.02; blade.castShadow = true; sw.add(blade);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.32, 4), bladeMat); tip.position.y = 1.92; tip.rotation.y = Math.PI / 4; sw.add(tip);
    armR.add(sw); parts.weapon = sw;
    const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.38, 0.09, 8), stdMat(0x8a2c2c, { m: 0.52, r: 0.36 }));
    sh.position.set(-0.15, -0.45, 0.2); sh.rotation.set(0, 0, Math.PI / 2); sh.castShadow = true;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.41, 0.05, 8, 12), stdMat(0xf0c250, { m: 0.94, r: 0.22 })); rim.rotation.y = Math.PI / 2; sh.add(rim);
    armL.add(sh);
  } else if (o.weapon === 'bow') {
    const bowMat = stdMat(0x9a6532, { m: 0.2, r: 0.45 }); parts.weaponMat = bowMat;
    const bow = new THREE.Group(); bow.position.set(0, -0.58, 0.25); bow.rotation.z = 0.15;
    const arc = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.055, 8, 18, Math.PI * 1.15), bowMat);
    arc.rotation.set(0, Math.PI / 2, -Math.PI * 0.575); arc.castShadow = true; bow.add(arc);
    const str = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 1.28, 4), new THREE.MeshBasicMaterial({ color: 0xfff5de })); str.position.set(0, 0, -0.15); bow.add(str);
    armL.add(bow); parts.weapon = bow;
    const qv = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.12, 0.76, 8), stdMat(0x52341c)); qv.position.set(0.24, 1.4, -0.32); qv.rotation.z = -0.32; bodyG.add(qv);
  } else if (o.weapon === 'staff') {
    const orbMat = new THREE.MeshBasicMaterial({ color: 0x72b8ff }); parts.weaponMat = orbMat;
    const st = new THREE.Group(); st.position.set(0, -0.55, 0.18); st.rotation.x = 0.26;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.068, 2.42, 8), stdMat(0x634224, { r: 0.75 })); pole.position.y = 0.68; pole.castShadow = true; st.add(pole);
    const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 1), orbMat); orb.position.y = 2.02; st.add(orb); parts.orb = orb;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.03, 8, 20), stdMat(0xf5c852, { m: 0.94, r: 0.18 })); ring.position.y = 2.02; st.add(ring); parts.orbRing = ring;
    armR.add(st); parts.weapon = st;
  } else if (o.tool === 'hammer') {
    const hm = new THREE.Group(); hm.position.set(0, -0.6, 0.12); hm.rotation.x = 0.5;
    hm.add(new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.9, 6), stdMat(0x5b3b1e)));
    const headM = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.26, 0.26), stdMat(0x454957, { m: 0.88, r: 0.28 })); headM.position.y = 0.42; hm.add(headM);
    armR.add(hm);
  } else if (o.tool === 'spear') {
    const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 2.6, 6), stdMat(0x5a3e24)); sp.position.set(0, 0.1, 0.15); armR.add(sp);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.38, 4), stdMat(0xcfd5e0, { m: 0.9, r: 0.22 })); tip.position.set(0, 1.45, 0.15); armR.add(tip);
  }

  // áo choàng vật lý Verlet (chỉ tạo cho Hero/Boss, NPC dùng áo đơn nhẹ)
  if (o.verletCape) parts.verletCape = buildVerletCapeMesh(o.verletCape, 0.84, 0.34);
  else if (o.cape) {
    const cp = new THREE.Group(); cp.position.set(0, 1.62, -0.25);
    const cm = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.28, 0.07), stdMat(o.cape, { r: 0.84 })); cm.position.y = -0.62; cm.castShadow = true; cp.add(cm); cp.rotation.x = 0.18; bodyG.add(cp); parts.cape = cp;
  }

  if (o.isHero) {
    const aura = new THREE.Mesh(new THREE.TorusGeometry(1.22, 0.09, 8, 36), new THREE.MeshBasicMaterial({ color: 0xff8c30, transparent: true, opacity: 0.88, blending: THREE.AdditiveBlending }));
    aura.rotation.x = Math.PI / 2; aura.position.y = 0.2; aura.visible = false; root.add(aura); parts.aura = aura;
  }
  return parts;
}

export function createHeroModel(cls) {
  if (cls === 'warrior') return makeHumanoid({ isHero: true, body: 0x9b2d2d, legs: 0x262836, verletCape: 0x76181e, hat: 'helm', armor: true, weapon: 'sword' });
  if (cls === 'archer') return makeHumanoid({ isHero: true, body: 0x2b6e42, legs: 0x453521, verletCape: 0x1d4f2e, hat: 'hood', accent: 0x1f5230, weapon: 'bow' });
  return makeHumanoid({ isHero: true, body: 0x364db8, legs: 0x252447, verletCape: 0x233080, hat: 'wizard', accent: 0x233384, weapon: 'staff' });
}

export function updateHeroWeaponVisual(parts, item) {
  if (!parts || !parts.weaponMat) return;
  const rar = item ? item.rar : 0, upg = item ? (item.upg || 0) : 0, hex = RARITY[rar].hex;
  if (parts.weaponMat.isMeshBasicMaterial) parts.weaponMat.color.setHex(rar === 0 && upg === 0 ? 0x72b8ff : hex);
  else {
    parts.weaponMat.color.setHex(rar === 0 ? 0xe2e8f2 : hex);
    parts.weaponMat.emissive.setHex(rar >= 1 || upg >= 1 ? hex : 0x000000);
    parts.weaponMat.emissiveIntensity = rar >= 1 || upg >= 1 ? 0.28 + rar * 0.28 + upg * 0.14 : 0;
  }
}

export function createNpcModel(id) {
  const d = NPCS[id], color = parseInt(d.body.slice(1), 16), hair = parseInt(d.hair.slice(1), 16);
  return makeHumanoid({
    body: color, hair, hat: d.hat, beard: d.beard, apron: d.apron,
    cape: d.cloak ? parseInt(d.cloak.slice(1), 16) : null, accent: color, legs: 0x322b26,
    tool: id === 'borin' ? 'hammer' : id === 'rowan' ? 'spear' : null,
  });
}

/* ----- 13 Loại quái phân bậc theo vùng + Boss Lãnh Chúa Tro ----- */
export function createEnemyModel(type) {
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const parts = { root, body, flashMats: [] };

  if (type === 'slime_green' || type === 'slime_ash' || type === 'poison_slime') {
    const col = type === 'slime_green' ? 0x56d85a : type === 'slime_ash' ? 0x6a6f7a : 0x30e088;
    const coreC = type === 'slime_green' ? 0xaaff9a : type === 'slime_ash' ? 0xff8c38 : 0xb2ff62;
    const sc = type === 'slime_green' ? 1 : type === 'slime_ash' ? 1.1 : 1.18;
    const outer = new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.12, clearcoat: 1.0, clearcoatRoughness: 0.08, transparent: true, opacity: 0.82, emissive: coreC, emissiveIntensity: type === 'poison_slime' ? 0.34 : 0.16 });
    parts.flashMats.push(outer);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.72 * sc, 20, 14, 0, TAU, 0, Math.PI * 0.7), outer); dome.position.y = 0.24 * sc; dome.scale.y = 0.92; dome.castShadow = true; body.add(dome);
    const inner = new THREE.Mesh(new THREE.SphereGeometry(0.28 * sc, 10, 8), new THREE.MeshBasicMaterial({ color: coreC })); inner.position.y = 0.45 * sc; body.add(inner);
    [-0.22, 0.22].forEach((ex) => { const e = new THREE.Mesh(new THREE.SphereGeometry(0.085 * sc, 8, 8), eyeMat); e.position.set(ex * sc, 0.56 * sc, 0.56 * sc); body.add(e); });
  } else if (type === 'wolf' || type === 'shadow_wolf') {
    const shadow = type === 'shadow_wolf', sc = shadow ? 1.24 : 1.0;
    const fur = stdMat(shadow ? 0x262433 : 0x7a808d, { r: 0.88, em: shadow ? 0x1a0e32 : 0x000000, ei: shadow ? 0.3 : 0 });
    const dark = stdMat(shadow ? 0x12111a : 0x454954, { r: 0.9 });
    const eyeM = new THREE.MeshBasicMaterial({ color: shadow ? 0xd446ff : 0xffd060 });
    parts.flashMats.push(fur, dark); parts.eyeMat = eyeM; body.scale.setScalar(sc);
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.86, 6, 10), fur); torso.rotation.x = Math.PI / 2; torso.position.y = 0.72; torso.castShadow = true; body.add(torso);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.46, 0.54), fur); head.position.set(0, 1.02, 0.78); head.castShadow = true; body.add(head);
    const snout = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.22, 0.44), dark); snout.position.set(0, 0.93, 1.18); body.add(snout);
    [-0.18, 0.18].forEach((ex) => {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.28, 4), dark); ear.position.set(ex, 1.36, 0.68); body.add(ear);
      const ey = new THREE.Mesh(new THREE.SphereGeometry(0.055, 6, 6), eyeM); ey.position.set(ex * 0.85, 1.08, 1.05); body.add(ey);
    });
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.76, 6), fur); tail.position.set(0, 0.86, -0.92); tail.rotation.x = -0.95; body.add(tail); parts.tail = tail;
    parts.legs = [[-0.24, 0.48], [0.24, 0.48], [-0.24, -0.46], [0.24, -0.46]].map(([lx, lz]) => { const lg = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.42, 4, 6), dark); lg.position.set(lx, 0.3, lz); lg.castShadow = true; body.add(lg); return lg; });
  } else if (type === 'bat' || type === 'blood_bat') {
    const blood = type === 'blood_bat', sc = blood ? 1.24 : 1.0;
    const bm = stdMat(blood ? 0x5c1428 : 0x4b2a5e, { r: 0.72 }); parts.flashMats.push(bm); body.scale.setScalar(sc);
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 10), bm); core.position.y = 1.65; core.castShadow = true; body.add(core);
    const wm = stdMat(blood ? 0x7c1c30 : 0x361e45, { r: 0.8, side: THREE.DoubleSide });
    const wL = new THREE.Group(); wL.position.set(-0.22, 1.7, 0);
    const wmL = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.05, 0.56), wm); wmL.position.x = -0.5; wL.add(wmL); body.add(wL); parts.wingL = wL;
    const wR = new THREE.Group(); wR.position.set(0.22, 1.7, 0);
    const wmR = wmL.clone(); wmR.position.x = 0.5; wR.add(wmR); body.add(wR); parts.wingR = wR;
    [-0.12, 0.12].forEach((ex) => { const e = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 6), new THREE.MeshBasicMaterial({ color: blood ? 0xff2644 : 0xff483a })); e.position.set(ex, 1.7, 0.28); body.add(e); });
  } else if (type === 'swamp_witch') {
    const robe = stdMat(0x284e3c, { r: 0.75 }); parts.flashMats.push(robe);
    const gown = new THREE.Mesh(new THREE.ConeGeometry(0.68, 1.75, 10), robe); gown.position.y = 0.88; gown.castShadow = true; body.add(gown);
    const hd = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 8), stdMat(0x88a894, { r: 0.75 })); hd.position.y = 1.9; body.add(hd);
    const hat = new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.95, 10), stdMat(0x1e2c26)); hat.position.y = 2.45; hat.rotation.x = -0.15; body.add(hat);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 0.07, 12), stdMat(0x1e2c26)); brim.position.y = 2.08; body.add(brim);
    const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 1), new THREE.MeshBasicMaterial({ color: 0x52ff98 })); orb.position.set(0.62, 1.65, 0.45); body.add(orb); parts.orb = orb;
  } else if (type === 'skeleton' || type === 'skeleton_knight') {
    const kn = type === 'skeleton_knight';
    const bone = stdMat(0xe8e2cc, { r: 0.55 }); parts.flashMats.push(bone);
    parts.legs = [-0.18, 0.18].map((lx) => { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.8, 6), bone); l.position.set(lx, 0.4, 0); l.castShadow = true; body.add(l); return l; });
    const spine = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.86, 6), bone);
    spine.position.set(0, 1.2, 0); body.add(spine);
    for (let i = 0; i < 3; i++) { const rib = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.036, 5, 10, Math.PI * 1.4), bone); rib.position.y = 1.05 + i * 0.2; rib.rotation.set(Math.PI / 2, 0, Math.PI * 0.8); body.add(rib); }
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 10), bone); skull.position.y = 1.92; skull.castShadow = true; body.add(skull);
    [-0.1, 0.1].forEach((ex) => { const e = new THREE.Mesh(new THREE.SphereGeometry(0.065, 6, 6), new THREE.MeshBasicMaterial({ color: 0xff5a28 })); e.position.set(ex, 1.92, 0.26); body.add(e); });
    if (kn) {
      const hm = new THREE.Mesh(new THREE.SphereGeometry(0.33, 10, 8, 0, TAU, 0, Math.PI * 0.58), stdMat(0x525460, { m: 0.88, r: 0.35 })); hm.position.y = 1.96; body.add(hm);
      const sw = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.45, 0.04), stdMat(0xaeb4c0, { m: 0.9, r: 0.3 })); sw.position.set(0.45, 1.25, 0.4); sw.rotation.x = 0.85; body.add(sw);
      const sh = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.72, 0.08), stdMat(0x454752, { m: 0.8, r: 0.4 })); sh.position.set(-0.46, 1.25, 0.28); body.add(sh);
    } else {
      const bow = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.045, 5, 12, Math.PI * 1.1), stdMat(0x705030)); bow.position.set(0.32, 1.35, 0.45); bow.rotation.set(0, Math.PI / 2, -Math.PI * 0.55); body.add(bow);
    }
  } else if (type === 'moss_golem' || type === 'ash_golem') {
    const moss = type === 'moss_golem';
    const stone = stdMat(moss ? 0x566452 : 0x45414b, { r: 0.9, m: 0.14 });
    const coreM = new THREE.MeshBasicMaterial({ color: moss ? 0x54f59a : 0xff6e24 });
    parts.flashMats.push(stone);
    [-0.5, 0.5].forEach((lx) => { const l = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.95, 0.6), stone); l.position.set(lx, 0.48, 0); l.castShadow = true; body.add(l); });
    const torso = new THREE.Mesh(new THREE.DodecahedronGeometry(1.08, 1), stone); torso.position.y = 1.68; torso.scale.set(1.05, 0.95, 0.78); torso.castShadow = true; body.add(torso);
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.34, 0), coreM); core.position.set(0, 1.68, 0.65); body.add(core);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.72, 0.78), stone); head.position.y = 2.75; head.castShadow = true; body.add(head);
    [-0.2, 0.2].forEach((ex) => { const e = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 0.06), coreM); e.position.set(ex, 2.78, 0.4); body.add(e); });
    const armL = new THREE.Group(); armL.position.set(-1.24, 2.25, 0);
    const aL = new THREE.Mesh(new THREE.BoxGeometry(0.64, 1.6, 0.64), stone); aL.position.y = -0.68; aL.castShadow = true; armL.add(aL); body.add(armL); parts.armL = armL;
    const armR = armL.clone(); armR.position.x = 1.24; body.add(armR); parts.armR = armR;
  } else if (type === 'ash_knight') {
    const dark = stdMat(0x282732, { m: 0.85, r: 0.28 }); parts.flashMats.push(dark);
    const glow = new THREE.MeshBasicMaterial({ color: 0xff7028 });
    [-0.26, 0.26].forEach((lx) => { const l = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.92, 0.32), dark); l.position.set(lx, 0.46, 0); l.castShadow = true; body.add(l); });
    const chest = new THREE.Mesh(new THREE.BoxGeometry(0.96, 1.05, 0.56), dark); chest.position.y = 1.42; chest.castShadow = true; body.add(chest);
    const hm = new THREE.Mesh(new THREE.SphereGeometry(0.38, 12, 10), dark); hm.position.y = 2.25; body.add(hm);
    [-0.22, 0.22].forEach((hx) => { const hr = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.48, 5), dark); hr.position.set(hx * 1.4, 2.6, 0); hr.rotation.z = hx > 0 ? -0.45 : 0.45; body.add(hr); });
    [-0.12, 0.12].forEach((ex) => { const ey = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.06, 0.06), glow); ey.position.set(ex, 2.25, 0.34); body.add(ey); });
    const armR = new THREE.Group(); armR.position.set(0.68, 1.75, 0);
    const sw = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.2, 0.05), glow); sw.position.set(0, 0.2, 0.45); sw.rotation.x = 0.7; armR.add(sw);
    body.add(armR); parts.armR = armR;
  } else if (type === 'boss') {
    const dark = stdMat(0x282732, { m: 0.88, r: 0.26 });
    const trim = stdMat(0x888098, { m: 0.94, r: 0.2 });
    const glow = new THREE.MeshBasicMaterial({ color: 0xff8c30 });
    parts.flashMats.push(dark, trim); parts.glowMat = glow;
    [-0.5, 0.5].forEach((lx) => { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.62, 1.4, 0.65), dark); leg.position.set(lx, 0.7, 0); leg.castShadow = true; body.add(leg); });
    const chest = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.95, 1.18), dark); chest.position.y = 2.3; chest.castShadow = true; body.add(chest);
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), glow); core.position.set(0, 2.4, 0.62); body.add(core);
    [-1.22, 1.22].forEach((px) => { const pd = new THREE.Mesh(new THREE.DodecahedronGeometry(0.7, 1), trim); pd.position.set(px, 3.05, 0); pd.castShadow = true; body.add(pd); });
    parts.verletCape = buildVerletCapeMesh(0x520d1c, 1.95, 0.65);
    const helm = new THREE.Mesh(new THREE.SphereGeometry(0.64, 16, 12), dark); helm.position.y = 3.7; helm.castShadow = true; body.add(helm);
    [-0.48, 0.48].forEach((hx) => { const horn = new THREE.Mesh(new THREE.ConeGeometry(0.18, 1.22, 7), trim); horn.position.set(hx * 1.12, 4.35, -0.05); horn.rotation.z = hx > 0 ? -0.45 : 0.45; horn.castShadow = true; body.add(horn); });
    [-0.22, 0.22].forEach((ex) => { const eye = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 0.08), glow); eye.position.set(ex, 3.72, 0.56); body.add(eye); });
    const crown = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.1, 8, 18), glow); crown.position.y = 4.35; crown.rotation.x = Math.PI / 2; body.add(crown); parts.crown = crown;
    const armR = new THREE.Group(); armR.position.set(1.4, 2.8, 0);
    const aR = new THREE.Mesh(new THREE.BoxGeometry(0.52, 1.5, 0.52), dark); aR.position.y = -0.68; aR.castShadow = true; armR.add(aR);
    const sw = new THREE.Group(); sw.position.set(0, -1.4, 0.3); sw.rotation.x = Math.PI * 0.4;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.32, 4.1, 0.09), stdMat(0x585468, { m: 0.92, r: 0.22 })); blade.position.y = 2.05; blade.castShadow = true; sw.add(blade);
    const edge = new THREE.Mesh(new THREE.BoxGeometry(0.36, 3.7, 0.045), glow); edge.position.y = 1.95; sw.add(edge);
    armR.add(sw); body.add(armR); parts.armR = armR;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(2.35, 0.1, 8, 36), new THREE.MeshBasicMaterial({ color: 0xff7a2a, transparent: true, opacity: 0.78, blending: THREE.AdditiveBlending }));
    ring.rotation.x = Math.PI / 2; ring.position.y = 0.14; root.add(ring); parts.aura = ring;
  }
  return parts;
}

export function animateHumanoid(parts, t, moving, atkAnim, spin, rollFrac) {
  if (!parts) return;
  const sw = moving ? Math.sin(t * 11) * 0.58 : 0;
  parts.legL.rotation.x = sw; parts.legR.rotation.x = -sw;
  parts.body.position.y = moving ? Math.abs(Math.sin(t * 11)) * 0.1 : Math.sin(t * 2.8) * 0.035;
  if (parts.cape) parts.cape.rotation.x = 0.18 + (moving ? 0.35 : 0.06) + Math.sin(t * 5.2) * 0.08;
  if (parts.orb) { parts.orb.rotation.y = t * 2.5; if (parts.orbRing) { parts.orbRing.rotation.x = Math.sin(t * 2) * 0.8; parts.orbRing.rotation.y = t * 3; } }
  if (spin > 0) { parts.body.rotation.y = t * 22; parts.armR.rotation.x = -Math.PI * 0.48; }
  else if (rollFrac > 0) { parts.body.rotation.x = rollFrac * TAU; parts.body.rotation.y = 0; }
  else {
    parts.body.rotation.y = 0; parts.body.rotation.x = 0;
    if (atkAnim > 0) { const u = 1 - atkAnim / 0.24; parts.armR.rotation.x = -1.65 + u * 2.3; parts.armR.rotation.z = -0.3 + u * 0.75; }
    else { parts.armR.rotation.x = -sw * 0.6; parts.armR.rotation.z = 0; }
  }
  parts.armL.rotation.x = sw * 0.5;
}

export function animateEnemy(e, t) {
  const p = e.model; if (!p) return;
  if (e.type === 'slime_green' || e.type === 'slime_ash' || e.type === 'poison_slime') {
    const hop = e.state === 'windup' ? -0.3 : Math.abs(Math.sin(t * 4.6 + e.seed));
    p.body.scale.set(1 + (e.state === 'windup' ? 0.35 : -hop * 0.12), e.state === 'windup' ? 0.52 : 0.9 + hop * 0.28, 1 + (e.state === 'windup' ? 0.35 : -hop * 0.12));
    p.body.position.y = e.state === 'windup' ? 0 : hop * 0.35;
  } else if (e.type === 'wolf' || e.type === 'shadow_wolf') {
    const run = (e.state === 'chase' || e.state === 'lunge') ? Math.sin(t * 16) * 0.6 : 0;
    if (p.legs) p.legs.forEach((lg, i) => (lg.rotation.x = i % 2 ? -run : run));
    if (p.tail) p.tail.rotation.y = Math.sin(t * 8) * 0.32;
    if (p.eyeMat) p.eyeMat.color.setHex(e.state === 'idle' ? (e.type === 'shadow_wolf' ? 0xd446ff : 0xffd060) : 0xff2828);
  } else if (e.type === 'bat' || e.type === 'blood_bat') {
    const fl = Math.sin(t * 19 + e.seed) * 0.68;
    p.wingL.rotation.z = fl; p.wingR.rotation.z = -fl; p.body.position.y = Math.sin(t * 4 + e.seed) * 0.32;
  } else if (e.type === 'swamp_witch') {
    if (p.orb) { p.orb.position.y = 1.65 + Math.sin(t * 4) * 0.16; p.orb.rotation.y = t * 3; }
  } else if (e.type === 'skeleton' || e.type === 'skeleton_knight') {
    const mv = e.state === 'chase' ? Math.sin(t * 9) * 0.46 : 0;
    if (p.legs) { p.legs[0].rotation.x = mv; p.legs[1].rotation.x = -mv; }
  } else if (e.type === 'moss_golem' || e.type === 'ash_golem') {
    const up = e.state === 'windup' ? Math.min(1, 1 - e.st / 0.95) : 0;
    p.armL.rotation.x = -up * 2.1; p.armR.rotation.x = -up * 2.1; p.body.position.y = e.state === 'chase' ? Math.abs(Math.sin(t * 4)) * 0.12 : 0;
  } else if (e.type === 'ash_knight') {
    if (p.armR) p.armR.rotation.x = e.state === 'windup' ? -1.4 : Math.sin(t * 3) * 0.2;
  } else if (e.type === 'boss') {
    const gcol = e.phase === 3 ? 0xff2e22 : e.phase === 2 ? 0xff6e24 : 0xffa642;
    if (p.glowMat) p.glowMat.color.setHex(gcol);
    if (p.aura) { p.aura.material.color.setHex(gcol); p.aura.rotation.z = t * 1.4; }
    if (p.crown) p.crown.rotation.z = t * 2;
    if (p.armR) p.armR.rotation.x = e.state === 'cast' ? -1.85 : (e.state === 'charge' ? -0.9 : Math.sin(t * 3) * 0.15 - 0.35);
  }
  const fl = e.flash > 0;
  for (const m of p.flashMats) {
    if (m.emissive) {
      m.emissive.setHex(fl ? 0xffffff : (e.type === 'poison_slime' ? 0x186a42 : 0x000000));
      m.emissiveIntensity = fl ? 0.9 : (e.type === 'poison_slime' ? 0.3 : 0);
    }
  }
}

export function drawNpcPortrait(canvas, id) {
  if (!canvas) return;
  const g = canvas.getContext('2d'), d = NPCS[id]; if (!d) return;
  const w = canvas.width, h = canvas.height; g.clearRect(0, 0, w, h);
  const bg = g.createRadialGradient(w * 0.5, h * 0.36, 6, w * 0.5, h * 0.5, w * 0.72);
  bg.addColorStop(0, shade(d.body, 22)); bg.addColorStop(1, '#10121e'); g.fillStyle = bg; g.fillRect(0, 0, w, h);
  g.save(); g.translate(w / 2, h + 12); g.scale(2.25, 2.25);
  g.fillStyle = d.body; g.beginPath(); g.roundRect(-8, -22, 16, 16, 4); g.fill();
  g.fillStyle = '#e8be96'; g.beginPath(); g.arc(0, -28, 7, 0, TAU); g.fill();
  if (d.beard) { g.fillStyle = d.hair; g.beginPath(); g.arc(0, -25, 6.6, 0, Math.PI); g.fill(); }
  g.fillStyle = d.hair; g.beginPath(); g.arc(0, -29.5, 7.3, Math.PI, 0); g.fill();
  if (d.hat === 'hood') { g.fillStyle = shade(d.body, -24); g.beginPath(); g.arc(0, -29, 8.6, Math.PI * 0.92, Math.PI * 2.08); g.fill(); }
  if (d.hat === 'cap') { g.fillStyle = shade(d.body, -26); g.beginPath(); g.arc(0, -30, 7.6, Math.PI, 0); g.fill(); }
  g.fillStyle = '#181410'; g.fillRect(-3.4, -29, 2, 2.4); g.fillRect(1.6, -29, 2, 2.4);
  g.restore();
}
