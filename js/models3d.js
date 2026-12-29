'use strict';
import * as THREE from 'three';
import { NPCS, RARITY } from './data.js';
import { shade, TAU } from './core.js';

const skinMat = new THREE.MeshStandardMaterial({ color: 0xebb990, roughness: 0.72 });
const bootMat = new THREE.MeshStandardMaterial({ color: 0x261d18, roughness: 0.88 });
const eyeMat = new THREE.MeshBasicMaterial({ color: 0x161210 });

function stdMat(color, opts = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: opts.r ?? 0.68, metalness: opts.m ?? 0.1, emissive: opts.em ?? 0x000000, emissiveIntensity: opts.ei ?? 0 });
}

/* ----- Nhân vật dạng người có khớp (Hero & NPC) ----- */
function makeHumanoid(o) {
  const root = new THREE.Group();
  const bodyG = new THREE.Group(); root.add(bodyG);
  const parts = { root, body: bodyG, flashMats: [] };

  const legMat = stdMat(o.legs ?? 0x2c2b36, { r: 0.8 });
  const torsoMat = stdMat(o.body, { r: 0.55, m: o.armor ? 0.35 : 0.08 });
  parts.flashMats.push(torsoMat);

  // 2 chân có khớp hông
  const legL = new THREE.Group(); legL.position.set(-0.22, 0.78, 0);
  const lMesh = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.72, 0.3), legMat);
  lMesh.position.y = -0.36; lMesh.castShadow = true; legL.add(lMesh);
  const bL = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.18, 0.42), bootMat);
  bL.position.set(0, -0.7, 0.06); legL.add(bL);
  bodyG.add(legL); parts.legL = legL;

  const legR = legL.clone(); legR.position.x = 0.22;
  bodyG.add(legR); parts.legR = legR;

  // thân + đai lưng
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.86, 0.46), torsoMat);
  torso.position.y = 1.22; torso.castShadow = true; bodyG.add(torso);
  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.14, 0.5), stdMat(0x3b2a1c, { r: 0.7 }));
  belt.position.y = 0.88; bodyG.add(belt);
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, 0.52), stdMat(0xe8bd52, { m: 0.85, r: 0.25 }));
  buckle.position.y = 0.88; bodyG.add(buckle);
  if (o.apron) {
    const ap = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.72, 0.08), stdMat(0x623f22, { r: 0.88 }));
    ap.position.set(0, 1.05, 0.25); bodyG.add(ap);
  }
  if (o.armor) {
    const steel = stdMat(0xc5ccd8, { m: 0.78, r: 0.3 });
    [-0.48, 0.48].forEach((px) => {
      const pd = new THREE.Mesh(new THREE.SphereGeometry(0.26, 10, 8), steel);
      pd.position.set(px, 1.54, 0); pd.scale.set(1.1, 0.85, 1.05); pd.castShadow = true; bodyG.add(pd);
    });
    const chest = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.48, 0.14), steel);
    chest.position.set(0, 1.38, 0.22); bodyG.add(chest);
  }

  // áo choàng có khớp vai
  if (o.cape) {
    const cp = new THREE.Group(); cp.position.set(0, 1.62, -0.25);
    const capeM = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.28, 0.07), stdMat(o.cape, { r: 0.85 }));
    capeM.position.y = -0.62; capeM.castShadow = true; cp.add(capeM);
    cp.rotation.x = 0.18; bodyG.add(cp); parts.cape = cp;
  }

  // đầu + mắt + tóc/mũ
  const headG = new THREE.Group(); headG.position.set(0, 1.98, 0);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.35, 12, 10), skinMat);
  head.castShadow = true; headG.add(head);
  [-0.12, 0.12].forEach((ex) => {
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.09, 0.05), eyeMat);
    eye.position.set(ex, 0.02, 0.32); headG.add(eye);
  });
  const hairMat = stdMat(o.hair ?? 0x422a18, { r: 0.9 });
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.37, 10, 8, 0, TAU, 0, Math.PI * 0.56), hairMat);
  hair.position.y = 0.02; headG.add(hair);
  if (o.beard) {
    const bd = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.48, 7), hairMat);
    bd.position.set(0, -0.26, 0.18); bd.rotation.x = Math.PI - 0.15; headG.add(bd);
  }
  if (o.hat === 'helm') {
    const hm = new THREE.Mesh(new THREE.SphereGeometry(0.39, 12, 8, 0, TAU, 0, Math.PI * 0.62), stdMat(0xc8ced8, { m: 0.82, r: 0.28 }));
    hm.castShadow = true; headG.add(hm);
    const plume = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.55, 6), stdMat(0xe84a42, { r: 0.8 }));
    plume.position.set(0, 0.46, -0.16); plume.rotation.x = -0.8; headG.add(plume);
  } else if (o.hat === 'hood') {
    const hd = new THREE.Mesh(new THREE.ConeGeometry(0.46, 0.56, 8), stdMat(o.accent ?? o.body, { r: 0.88 }));
    hd.position.set(0, 0.22, -0.06); hd.rotation.x = -0.22; hd.castShadow = true; headG.add(hd);
  } else if (o.hat === 'wizard') {
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.68, 0.08, 16), stdMat(o.accent ?? 0x243484, { r: 0.82 }));
    brim.position.y = 0.24; brim.castShadow = true; headG.add(brim);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.98, 12), stdMat(o.accent ?? 0x243484, { r: 0.82 }));
    cone.position.set(0, 0.72, -0.05); cone.rotation.x = -0.15; cone.castShadow = true; headG.add(cone);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.37, 0.38, 0.09, 12), stdMat(0xf5c852, { m: 0.85, r: 0.25 }));
    band.position.y = 0.32; headG.add(band);
  } else if (o.hat === 'cap') {
    const cp = new THREE.Mesh(new THREE.SphereGeometry(0.38, 10, 7, 0, TAU, 0, Math.PI * 0.5), stdMat(o.accent ?? 0x304570));
    cp.position.y = 0.05; headG.add(cp);
  }
  bodyG.add(headG); parts.head = headG;

  // 2 tay có khớp vai
  const armL = new THREE.Group(); armL.position.set(-0.52, 1.5, 0);
  const aMeshL = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.66, 0.22), torsoMat);
  aMeshL.position.y = -0.28; aMeshL.castShadow = true; armL.add(aMeshL);
  const hL = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 8), skinMat);
  hL.position.y = -0.64; armL.add(hL);
  bodyG.add(armL); parts.armL = armL;

  const armR = armL.clone(); armR.position.x = 0.52;
  bodyG.add(armR); parts.armR = armR;

  // Vũ khí theo class
  if (o.weapon === 'sword') {
    const bladeMat = stdMat(0xdde3ed, { m: 0.86, r: 0.22, em: 0x000000, ei: 0 });
    parts.weaponMat = bladeMat;
    const sw = new THREE.Group(); sw.position.set(0, -0.62, 0.14); sw.rotation.x = Math.PI * 0.38;
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.38, 6), stdMat(0x52321a)); sw.add(grip);
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.08, 0.12), stdMat(0xd8a842, { m: 0.85, r: 0.25 }));
    guard.position.y = 0.2; sw.add(guard);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.48, 0.04), bladeMat);
    blade.position.y = 0.96; blade.castShadow = true; sw.add(blade);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.28, 4), bladeMat);
    tip.position.y = 1.8; tip.rotation.y = Math.PI / 4; sw.add(tip);
    armR.add(sw); parts.weapon = sw;
    // khiên ở tay trái
    const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.36, 0.08, 6), stdMat(0x8a2c2c, { m: 0.4, r: 0.45 }));
    sh.position.set(-0.14, -0.45, 0.2); sh.rotation.set(0, 0, Math.PI / 2); sh.castShadow = true;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.39, 0.045, 6, 6), stdMat(0xd9b04a, { m: 0.85, r: 0.28 }));
    rim.rotation.y = Math.PI / 2; sh.add(rim);
    armL.add(sh);
  } else if (o.weapon === 'bow') {
    const bowMat = stdMat(0x9a6532, { m: 0.15, r: 0.55 });
    parts.weaponMat = bowMat;
    const bow = new THREE.Group(); bow.position.set(0, -0.58, 0.24); bow.rotation.z = 0.15;
    const arc = new THREE.Mesh(new THREE.TorusGeometry(0.65, 0.055, 6, 16, Math.PI * 1.15), bowMat);
    arc.rotation.set(0, Math.PI / 2, -Math.PI * 0.575); arc.castShadow = true; bow.add(arc);
    const str = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.24, 4), new THREE.MeshBasicMaterial({ color: 0xfff5de }));
    str.position.set(0, 0, -0.15); bow.add(str);
    armL.add(bow); parts.weapon = bow;
    // bao tên sau lưng
    const qv = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.12, 0.72, 7), stdMat(0x52341c));
    qv.position.set(0.24, 1.4, -0.3); qv.rotation.z = -0.32; bodyG.add(qv);
  } else if (o.weapon === 'staff') {
    const orbMat = new THREE.MeshBasicMaterial({ color: 0x72b8ff });
    parts.weaponMat = orbMat;
    const st = new THREE.Group(); st.position.set(0, -0.55, 0.18); st.rotation.x = 0.28;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.065, 2.35, 8), stdMat(0x634224, { r: 0.8 }));
    pole.position.y = 0.65; pole.castShadow = true; st.add(pole);
    const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.26, 1), orbMat);
    orb.position.y = 1.98; st.add(orb); parts.orb = orb;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.028, 6, 18), stdMat(0xf5c852, { m: 0.85, r: 0.2 }));
    ring.position.y = 1.98; st.add(ring); parts.orbRing = ring;
    armR.add(st); parts.weapon = st;
  }

  // vòng hào quang lửa cho Thiên Hỏa Trảm
  if (o.isHero) {
    const aura = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.08, 8, 32), new THREE.MeshBasicMaterial({ color: 0xff8c30, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending }));
    aura.rotation.x = Math.PI / 2; aura.position.y = 0.2; aura.visible = false;
    root.add(aura); parts.aura = aura;
  }
  return parts;
}

export function createHeroModel(cls) {
  if (cls === 'warrior') return makeHumanoid({ isHero: true, body: 0x992e2e, legs: 0x262836, cape: 0x6b181c, hat: 'helm', armor: true, weapon: 'sword' });
  if (cls === 'archer') return makeHumanoid({ isHero: true, body: 0x2c6e42, legs: 0x453521, cape: 0x1d4a2b, hat: 'hood', accent: 0x1f5230, weapon: 'bow' });
  return makeHumanoid({ isHero: true, body: 0x364db8, legs: 0x252447, cape: 0x24317f, hat: 'wizard', accent: 0x233384, weapon: 'staff' });
}

export function updateHeroWeaponVisual(parts, item) {
  if (!parts || !parts.weaponMat) return;
  const rar = item ? item.rar : 0;
  const hex = RARITY[rar].hex;
  if (parts.weaponMat.isMeshBasicMaterial) {
    parts.weaponMat.color.setHex(rar === 0 ? 0x72b8ff : hex);
  } else {
    parts.weaponMat.color.setHex(rar === 0 ? 0xdde3ed : hex);
    parts.weaponMat.emissive.setHex(rar >= 1 ? hex : 0x000000);
    parts.weaponMat.emissiveIntensity = rar >= 1 ? 0.28 + rar * 0.28 : 0;
  }
}

export function createNpcModel(id) {
  const d = NPCS[id];
  const color = parseInt(d.body.slice(1), 16);
  const hair = parseInt(d.hair.slice(1), 16);
  const parts = makeHumanoid({
    body: color, hair, hat: d.hat, beard: d.beard, apron: d.apron,
    cape: d.cloak ? parseInt(d.cloak.slice(1), 16) : null,
    accent: color, legs: 0x322b26,
  });
  return parts;
}

/* ----- 5 loại quái + Boss 3D ----- */
export function createEnemyModel(type) {
  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);
  const parts = { root, body, flashMats: [] };

  if (type === 'slime') {
    const outer = new THREE.MeshPhysicalMaterial({ color: 0x56d85a, roughness: 0.14, clearcoat: 1.0, clearcoatRoughness: 0.1, transparent: true, opacity: 0.82, emissive: 0x1a5c1a, emissiveIntensity: 0.28 });
    const core = new THREE.MeshBasicMaterial({ color: 0xaaff9a });
    parts.flashMats.push(outer);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.72, 16, 12, 0, TAU, 0, Math.PI * 0.68), outer);
    dome.position.y = 0.24; dome.scale.y = 0.92; dome.castShadow = true; body.add(dome);
    const inner = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), core);
    inner.position.y = 0.45; body.add(inner);
    [-0.22, 0.22].forEach((ex) => {
      const e = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 8), eyeMat);
      e.position.set(ex, 0.56, 0.56); body.add(e);
    });
  } else if (type === 'wolf') {
    const fur = stdMat(0x787e8a, { r: 0.92 });
    const dark = stdMat(0x464a55, { r: 0.92 });
    const eyeM = new THREE.MeshBasicMaterial({ color: 0xffd060 });
    parts.flashMats.push(fur, dark); parts.eyeMat = eyeM;
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.56, 1.38), fur);
    torso.position.y = 0.72; torso.castShadow = true; body.add(torso);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.48, 0.54), fur);
    head.position.set(0, 1.0, 0.76); head.castShadow = true; body.add(head);
    const snout = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.24, 0.42), dark);
    snout.position.set(0, 0.92, 1.15); body.add(snout);
    [-0.18, 0.18].forEach((ex) => {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.26, 4), dark);
      ear.position.set(ex, 1.34, 0.68); body.add(ear);
      const ey = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.06), eyeM);
      ey.position.set(ex * 0.85, 1.06, 1.03); body.add(ey);
    });
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.72, 6), fur);
    tail.position.set(0, 0.85, -0.88); tail.rotation.x = -0.95; body.add(tail); parts.tail = tail;
    parts.legs = [];
    [[-0.24, 0.48], [0.24, 0.48], [-0.24, -0.46], [0.24, -0.46]].forEach(([lx, lz]) => {
      const lg = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.58, 0.18), dark);
      lg.position.set(lx, 0.29, lz); lg.castShadow = true; body.add(lg); parts.legs.push(lg);
    });
  } else if (type === 'bat') {
    const bm = stdMat(0x4b2a5e, { r: 0.78 }); parts.flashMats.push(bm);
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 8), bm);
    core.position.y = 1.6; core.castShadow = true; body.add(core);
    const wL = new THREE.Group(); wL.position.set(-0.22, 1.65, 0);
    const wmL = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.06, 0.52), stdMat(0x361e45, { r: 0.85 }));
    wmL.position.x = -0.48; wL.add(wmL); body.add(wL); parts.wingL = wL;
    const wR = new THREE.Group(); wR.position.set(0.22, 1.65, 0);
    const wmR = wmL.clone(); wmR.position.x = 0.48; wR.add(wmR); body.add(wR); parts.wingR = wR;
    [-0.12, 0.12].forEach((ex) => {
      const e = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 6), new THREE.MeshBasicMaterial({ color: 0xff3b42 }));
      e.position.set(ex, 1.65, 0.28); body.add(e);
    });
  } else if (type === 'skeleton') {
    const bone = stdMat(0xe6e0c8, { r: 0.6 }); parts.flashMats.push(bone);
    const legs = [];
    [-0.18, 0.18].forEach((lx) => {
      const l = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.78, 6), bone);
      l.position.set(lx, 0.39, 0); l.castShadow = true; body.add(l); legs.push(l);
    });
    parts.legs = legs;
    const spine = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.85, 6), bone);
    spine.position.y = 1.2; body.add(spine);
    for (let i = 0; i < 3; i++) {
      const rib = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.035, 5, 10, Math.PI * 1.4), bone);
      rib.position.y = 1.05 + i * 0.2; rib.rotation.x = Math.PI / 2; rib.rotation.z = Math.PI * 0.8; body.add(rib);
    }
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 8), bone);
    skull.position.y = 1.9; skull.castShadow = true; body.add(skull);
    [-0.1, 0.1].forEach((ex) => {
      const e = new THREE.Mesh(new THREE.SphereGeometry(0.065, 6, 6), new THREE.MeshBasicMaterial({ color: 0xff5a28 }));
      e.position.set(ex, 1.9, 0.26); body.add(e);
    });
    const bow = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.045, 5, 12, Math.PI * 1.1), stdMat(0x705030));
    bow.position.set(0.32, 1.35, 0.45); bow.rotation.set(0, Math.PI / 2, -Math.PI * 0.55); body.add(bow);
  } else if (type === 'golem') {
    const stone = stdMat(0x7c8390, { r: 0.92, m: 0.12 });
    const coreM = new THREE.MeshBasicMaterial({ color: 0xffa638 });
    parts.flashMats.push(stone);
    [-0.48, 0.48].forEach((lx) => {
      const l = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.92, 0.58), stone);
      l.position.set(lx, 0.46, 0); l.castShadow = true; body.add(l);
    });
    const torso = new THREE.Mesh(new THREE.BoxGeometry(1.75, 1.48, 1.05), stone);
    torso.position.y = 1.62; torso.castShadow = true; body.add(torso);
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), coreM);
    core.position.set(0, 1.62, 0.54); body.add(core);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.72, 0.75), stone);
    head.position.y = 2.68; head.castShadow = true; body.add(head);
    [-0.2, 0.2].forEach((ex) => {
      const e = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.06), coreM);
      e.position.set(ex, 2.72, 0.38); body.add(e);
    });
    const armL = new THREE.Group(); armL.position.set(-1.18, 2.2, 0);
    const amL = new THREE.Mesh(new THREE.BoxGeometry(0.62, 1.55, 0.62), stone);
    amL.position.y = -0.65; amL.castShadow = true; armL.add(amL);
    body.add(armL); parts.armL = armL;
    const armR = armL.clone(); armR.position.x = 1.18; body.add(armR); parts.armR = armR;
  } else if (type === 'boss') {
    const dark = stdMat(0x2d2c36, { m: 0.72, r: 0.35 });
    const trim = stdMat(0x6b6778, { m: 0.85, r: 0.25 });
    const glow = new THREE.MeshBasicMaterial({ color: 0xff8c30 });
    const capeM = stdMat(0x4f0e1c, { r: 0.85 });
    parts.flashMats.push(dark, trim); parts.glowMat = glow;
    // thân khổng lồ
    [-0.45, 0.45].forEach((lx) => {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.25, 0.58), dark);
      leg.position.set(lx, 0.62, 0); leg.castShadow = true; body.add(leg);
    });
    const chest = new THREE.Mesh(new THREE.BoxGeometry(1.72, 1.75, 1.05), dark);
    chest.position.y = 2.05; chest.castShadow = true; body.add(chest);
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.4, 0), glow);
    core.position.set(0, 2.15, 0.55); body.add(core);
    [-1.08, 1.08].forEach((px) => {
      const pd = new THREE.Mesh(new THREE.DodecahedronGeometry(0.62, 0), trim);
      pd.position.set(px, 2.75, 0); pd.castShadow = true; body.add(pd);
    });
    const cape = new THREE.Group(); cape.position.set(0, 2.85, -0.58);
    const cm = new THREE.Mesh(new THREE.BoxGeometry(1.85, 2.75, 0.1), capeM);
    cm.position.y = -1.3; cm.castShadow = true; cape.add(cm); cape.rotation.x = 0.24;
    body.add(cape); parts.cape = cape;
    // đầu sừng + vương miện lửa
    const helm = new THREE.Mesh(new THREE.SphereGeometry(0.58, 12, 10), dark);
    helm.position.y = 3.35; helm.castShadow = true; body.add(helm);
    [-0.45, 0.45].forEach((hx) => {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.16, 1.05, 6), trim);
      horn.position.set(hx * 1.1, 3.92, -0.05); horn.rotation.z = hx > 0 ? -0.45 : 0.45; horn.castShadow = true; body.add(horn);
    });
    [-0.2, 0.2].forEach((ex) => {
      const eye = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, 0.08), glow);
      eye.position.set(ex, 3.36, 0.52); body.add(eye);
    });
    const crown = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.09, 6, 16), glow);
    crown.position.y = 3.95; crown.rotation.x = Math.PI / 2; body.add(crown); parts.crown = crown;
    // Đại kiếm tro tàn
    const armR = new THREE.Group(); armR.position.set(1.25, 2.55, 0);
    const aR = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.35, 0.45), dark); aR.position.y = -0.6; aR.castShadow = true; armR.add(aR);
    const sw = new THREE.Group(); sw.position.set(0, -1.25, 0.28); sw.rotation.x = Math.PI * 0.4;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.28, 3.6, 0.08), stdMat(0x52505d, { m: 0.8, r: 0.28 }));
    blade.position.y = 1.85; blade.castShadow = true; sw.add(blade);
    const edge = new THREE.Mesh(new THREE.BoxGeometry(0.32, 3.2, 0.04), glow);
    edge.position.y = 1.75; sw.add(edge);
    armR.add(sw); body.add(armR); parts.armR = armR;

    const ring = new THREE.Mesh(new THREE.TorusGeometry(2.1, 0.09, 6, 32), new THREE.MeshBasicMaterial({ color: 0xff7a2a, transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending }));
    ring.rotation.x = Math.PI / 2; ring.position.y = 0.14; root.add(ring); parts.aura = ring;
  }
  return parts;
}

/* ----- Hoạt ảnh mượt theo thời gian ----- */
export function animateHumanoid(parts, t, moving, atkAnim, spin, rollFrac) {
  if (!parts) return;
  const sw = moving ? Math.sin(t * 11) * 0.55 : 0;
  parts.legL.rotation.x = sw;
  parts.legR.rotation.x = -sw;
  parts.body.position.y = moving ? Math.abs(Math.sin(t * 11)) * 0.09 : Math.sin(t * 2.8) * 0.035;
  if (parts.cape) parts.cape.rotation.x = 0.18 + (moving ? 0.35 : 0.06) + Math.sin(t * 5.2) * 0.08;
  if (parts.orb) {
    parts.orb.rotation.y = t * 2.5;
    if (parts.orbRing) { parts.orbRing.rotation.x = Math.sin(t * 2) * 0.8; parts.orbRing.rotation.y = t * 3; }
  }
  if (spin > 0) {
    parts.body.rotation.y = t * 20;
    parts.armR.rotation.x = -Math.PI * 0.48;
  } else if (rollFrac > 0) {
    parts.body.rotation.x = rollFrac * TAU;
    parts.body.rotation.y = 0;
  } else {
    parts.body.rotation.y = 0;
    parts.body.rotation.x = 0;
    if (atkAnim > 0) {
      const u = 1 - atkAnim / 0.24;
      parts.armR.rotation.x = -1.6 + u * 2.2;
      parts.armR.rotation.z = -0.3 + u * 0.7;
    } else {
      parts.armR.rotation.x = -sw * 0.6;
      parts.armR.rotation.z = 0;
    }
  }
  parts.armL.rotation.x = sw * 0.5;
}

export function animateEnemy(e, t) {
  const p = e.model; if (!p) return;
  if (e.type === 'slime') {
    const hop = e.state === 'windup' ? -0.3 : Math.abs(Math.sin(t * 4.5 + e.seed));
    p.body.scale.set(1 + (e.state === 'windup' ? 0.35 : -hop * 0.12), e.state === 'windup' ? 0.55 : 0.9 + hop * 0.28, 1 + (e.state === 'windup' ? 0.35 : -hop * 0.12));
    p.body.position.y = e.state === 'windup' ? 0 : hop * 0.32;
  } else if (e.type === 'wolf') {
    const run = (e.state === 'chase' || e.state === 'lunge') ? Math.sin(t * 16) * 0.6 : 0;
    if (p.legs) p.legs.forEach((lg, i) => (lg.rotation.x = i % 2 ? -run : run));
    if (p.tail) p.tail.rotation.y = Math.sin(t * 8) * 0.3;
    if (p.eyeMat) p.eyeMat.color.setHex(e.state === 'idle' ? 0xffd060 : 0xff3636);
  } else if (e.type === 'bat') {
    const fl = Math.sin(t * 18 + e.seed) * 0.65;
    p.wingL.rotation.z = fl; p.wingR.rotation.z = -fl;
    p.body.position.y = Math.sin(t * 4 + e.seed) * 0.3;
  } else if (e.type === 'skeleton') {
    const mv = e.state === 'chase' ? Math.sin(t * 9) * 0.45 : 0;
    if (p.legs) { p.legs[0].rotation.x = mv; p.legs[1].rotation.x = -mv; }
  } else if (e.type === 'golem') {
    const up = e.state === 'windup' ? Math.min(1, 1 - e.st / 0.95) : 0;
    p.armL.rotation.x = -up * 2.1; p.armR.rotation.x = -up * 2.1;
    p.body.position.y = e.state === 'chase' ? Math.abs(Math.sin(t * 4)) * 0.12 : 0;
  } else if (e.type === 'boss') {
    const gcol = e.phase === 3 ? 0xff2e22 : e.phase === 2 ? 0xff6e24 : 0xffa642;
    if (p.glowMat) p.glowMat.color.setHex(gcol);
    if (p.aura) { p.aura.material.color.setHex(gcol); p.aura.rotation.z = t * 1.4; }
    if (p.crown) p.crown.rotation.z = t * 2;
    if (p.cape) p.cape.rotation.x = 0.25 + Math.sin(t * 4) * 0.1;
    if (p.armR) p.armR.rotation.x = e.state === 'cast' ? -1.85 : (e.state === 'charge' ? -0.9 : Math.sin(t * 3) * 0.15 - 0.35);
  }
  const fl = e.flash > 0;
  for (const m of p.flashMats) {
    if (m.emissive) {
      m.emissive.setHex(fl ? 0xffffff : (e.type === 'slime' ? 0x1a5c1a : 0x000000));
      m.emissiveIntensity = fl ? 0.9 : (e.type === 'slime' ? 0.2 : 0);
    }
  }
}

export function drawNpcPortrait(canvas, id) {
  if (!canvas) return;
  const g = canvas.getContext('2d'), d = NPCS[id]; if (!d) return;
  const w = canvas.width, h = canvas.height;
  g.clearRect(0, 0, w, h);
  const bg = g.createRadialGradient(w * 0.5, h * 0.36, 6, w * 0.5, h * 0.5, w * 0.72);
  bg.addColorStop(0, shade(d.body, 22)); bg.addColorStop(1, '#10121e');
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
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
