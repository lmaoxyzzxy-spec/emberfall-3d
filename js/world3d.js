'use strict';
import * as THREE from 'three';
import { TAU, clamp, lerp, fbm, hash2, mulberry32 } from './core.js';

export const WORLD_SIZE = 140;
export const WORLD_HALF = WORLD_SIZE / 2;
export const VILLAGE = { x: -6, z: 6 };
export const CAMPFIRE = { x: -6, z: 6 };
export const LAKE = { x: -32, z: 8, rx: 13.5, rz: 15.5 };
export const ARENA = { x: 33, z: -33, r: 16 };
export const GATE = { x: 20, z: -20 };
export const WATER_Y = -0.52;

/* ----- Phân vùng & Cao độ liên tục ----- */
export function getZone(x, z) {
  if (x > 13 && x < 54 && z < -13 && z > -54) return 2; // Hầm Ngục Tro Tàn
  if (Math.hypot(x - VILLAGE.x, z - VILLAGE.z) < 16.5) return 3; // Làng Embervale
  if (x > 8 && z > 8) return 1; // Đầm Lầy Sương Độc
  return 0; // Rừng Thì Thầm
}

export function getHeight(x, z) {
  // nền đồi núi mềm
  let h = (fbm(x * 0.032 + 12, z * 0.032 + 12, 7, 4) - 0.5) * 4.4;
  // làm phẳng Làng Embervale
  const dv = Math.hypot(x - VILLAGE.x, z - VILLAGE.z);
  if (dv < 23) {
    const f = clamp((dv - 14) / 9, 0, 1);
    const s = f * f * (3 - 2 * f);
    h = lerp(0, h, s);
  }
  // nâng nhẹ thung lũng viền ngoài thành núi bao quanh
  const edge = Math.max(Math.abs(x), Math.abs(z));
  if (edge > 50) {
    const t = clamp((edge - 50) / 18, 0, 1);
    h += t * t * 14;
  }
  // lòng hồ phía Tây (đào sâu để không lộ đỉnh cát xuyên mặt nước)
  const dl = Math.hypot((x - LAKE.x) / LAKE.rx, (z - LAKE.z) / LAKE.rz);
  if (dl < 1.38) {
    // tăng độ dốc bờ hồ để mặt nước liền mạch, tránh lộ mảng cát lơ lửng
    const f = clamp((dl - 0.85) / 0.55, 0, 1);
    const s = f * f * (3 - 2 * f);
    h = lerp(-2.7, h, s);
  }
  // đầm lầy Đông Nam thấp & bằng
  if (x > 5 && z > 5) {
    const fs = clamp(Math.min(x - 5, z - 5) / 10, 0, 1);
    const swampH = -0.3 + (fbm(x * 0.09, z * 0.09, 29, 3) - 0.5) * 0.75;
    h = lerp(h, swampH, fs * 0.9);
  }
  // cao nguyên Đấu Trường Hầm Ngục Đông Bắc + bậc dốc mượt từ cổng
  const dxA = x - ARENA.x, dzA = z - ARENA.z;
  const boxDist = Math.max(Math.abs(dxA), Math.abs(dzA));
  if (boxDist < 24) {
    const f = clamp((boxDist - 17.5) / 6.5, 0, 1);
    const s = f * f * (3 - 2 * f);
    h = lerp(1.5, h, s);
  }
  return h;
}

export function isOnPath(x, z) {
  // quảng trường làng
  if (Math.hypot(x - VILLAGE.x, z - VILLAGE.z) < 8.4) return true;
  // đường từ làng lên cổng hầm ngục
  const seg = (ax, az, bx, bz, w) => {
    const vx = bx - ax, vz = bz - az, l2 = vx * vx + vz * vz;
    const t = clamp(((x - ax) * vx + (z - az) * vz) / l2, 0, 1);
    return Math.hypot(x - (ax + vx * t), z - (az + vz * t)) < w;
  };
  return (
    seg(VILLAGE.x + 4, VILLAGE.z - 2, GATE.x, GATE.z, 2.3) ||
    seg(VILLAGE.x + 2, VILLAGE.z + 5, 24, 24, 2.1) ||
    seg(VILLAGE.x - 6, VILLAGE.z + 2, -22, 22, 2.0) ||
    seg(VILLAGE.x - 2, VILLAGE.z - 6, -16, -24, 2.0) ||
    seg(GATE.x, GATE.z, ARENA.x, ARENA.z, 3.0)
  );
}

/* ----- Xây dựng toàn bộ thế giới 3D ----- */
export function buildWorld(scene, tex) {
  const rng = mulberry32(2026);
  const colliders = []; // { x, z, r }
  const treeMeshes = [];
  const flames = [];
  const banners = [];
  const nightLights = [];
  const dungeonLights = [];
  const chests = [];
  const herbs = [];
  const chimneys = [];
  const spawns = [];
  const npcPos = {
    aldric: { x: -12.3, z: 2.8 },
    borin: { x: 1.3, z: 2.0 },
    mira: { x: -11.2, z: 11.2 },
    rowan: { x: 17.6, z: -18.2 },
  };
  const addCol = (x, z, r) => colliders.push({ x, z, r });
  const okSpot = (x, z, pad = 1.1) => {
    if (Math.abs(x) > 56 || Math.abs(z) > 56) return false;
    if (getHeight(x, z) < WATER_Y + 0.15 && getZone(x, z) !== 1) return false;
    for (const c of colliders) if (Math.hypot(x - c.x, z - c.z) < c.r + pad) return false;
    return true;
  };

  // 1) ĐỊA HÌNH 3D (Vertex-colored + Procedural Bump)
  const seg = 112;
  const terrGeo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, seg, seg);
  terrGeo.rotateX(-Math.PI / 2);
  const pos = terrGeo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const col = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const y = getHeight(x, z);
    pos.setY(i, y);
    const zn = getZone(x, z);
    const n = fbm(x * 0.1, z * 0.1, 14, 3);
    if (zn === 2) {
      col.setRGB(0.20 + n * 0.08, 0.19 + n * 0.07, 0.25 + n * 0.08);
    } else if (isOnPath(x, z) && zn !== 2) {
      col.setRGB(0.42 + n * 0.1, 0.32 + n * 0.08, 0.21 + n * 0.05);
    } else if (y < WATER_Y + 0.35 && zn === 0) {
      col.setRGB(0.68 + n * 0.08, 0.59 + n * 0.08, 0.42 + n * 0.06); // bãi cát
    } else if (zn === 1) {
      const m = fbm(x * 0.15, z * 0.15, 55, 2);
      col.setRGB(0.14 + m * 0.1, 0.24 + m * 0.12, 0.17 + m * 0.07);
    } else if (y > 4.2) {
      col.setRGB(0.32 + n * 0.1, 0.31 + n * 0.09, 0.34 + n * 0.09); // sườn đá núi
    } else {
      col.setRGB(0.21 + n * 0.12, 0.36 + n * 0.15, 0.14 + n * 0.07); // thảm cỏ xanh ấm
    }
    colors[i * 3] = col.r; colors[i * 3 + 1] = col.g; colors[i * 3 + 2] = col.b;
  }
  terrGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrGeo.computeVertexNormals();
  const terrain = new THREE.Mesh(
    terrGeo,
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, metalness: 0.02, bumpMap: tex.groundBump, bumpScale: 0.18 })
  );
  terrain.receiveShadow = true;
  scene.add(terrain);

  // 2) MẶT NƯỚC HỒ & ĐẦM LẦY ĐỘNG
  const waterGeo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, 28, 28);
  waterGeo.rotateX(-Math.PI / 2);
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x266c96, roughness: 0.16, metalness: 0.42, transparent: true, opacity: 0.82,
    emissive: 0x0a2b3d, emissiveIntensity: 0.25,
  });
  const water = new THREE.Mesh(waterGeo, waterMat);
  water.position.y = WATER_Y;
  water.receiveShadow = true;
  scene.add(water);

  // 3) QUẢNG TRƯỜNG ĐÁ LÀNG EMBERVALE
  const plaza = new THREE.Mesh(
    new THREE.CylinderGeometry(8.2, 8.6, 0.16, 36),
    new THREE.MeshStandardMaterial({ map: tex.cobbleMap, bumpMap: tex.cobbleBump, bumpScale: 0.08, roughness: 0.86 })
  );
  plaza.position.set(VILLAGE.x, 0.02, VILLAGE.z);
  plaza.receiveShadow = true;
  scene.add(plaza);

  // 4) LỬA TRẠI TRUNG TÂM (có ánh sáng ấm & hồi máu)
  const fireGroup = new THREE.Group();
  fireGroup.position.set(CAMPFIRE.x, 0.08, CAMPFIRE.z);
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x6f737d, roughness: 0.92 });
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU;
    const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32, 0), stoneMat);
    st.position.set(Math.cos(a) * 1.15, 0.16, Math.sin(a) * 1.15);
    st.scale.set(1.1, 0.72, 1); st.castShadow = true; st.receiveShadow = true;
    fireGroup.add(st);
  }
  const logMat = new THREE.MeshStandardMaterial({ map: tex.woodMap, color: 0x5c3a1f, roughness: 0.9 });
  for (let i = 0; i < 3; i++) {
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 1.5, 8), logMat);
    log.rotation.z = Math.PI / 2 - 0.15;
    log.rotation.y = (i / 3) * TAU;
    log.position.y = 0.18; log.castShadow = true;
    fireGroup.add(log);
  }
  const flameMesh = makeFlameCluster(1.0);
  flameMesh.position.y = 0.25;
  fireGroup.add(flameMesh);
  flames.push({ obj: flameMesh, phase: 0, base: 1.0 });
  const campLight = new THREE.PointLight(0xff9b40, 22, 22, 1.5);
  campLight.position.y = 1.6;
  fireGroup.add(campLight);
  nightLights.push({ light: campLight, base: 22, fl: 1.0 });
  scene.add(fireGroup);
  addCol(CAMPFIRE.x, CAMPFIRE.z, 1.25);

  // 5) 4 NGÔI NHÀ TRUNG CỔ THỦ CÔNG
  function makeHouse(hx, hz, rotY, roofHex, signColor) {
    const g = new THREE.Group();
    const gy = getHeight(hx, hz);
    g.position.set(hx, gy, hz);
    g.rotation.y = rotY;
    // móng đá
    const base = new THREE.Mesh(new THREE.BoxGeometry(6.6, 0.65, 5.2), new THREE.MeshStandardMaterial({ map: tex.cobbleMap, roughness: 0.95 }));
    base.position.y = 0.3; base.castShadow = true; base.receiveShadow = true; g.add(base);
    // tường gỗ plaster
    const walls = new THREE.Mesh(new THREE.BoxGeometry(6.2, 3.1, 4.8), new THREE.MeshStandardMaterial({ map: tex.wallMap, roughness: 0.88 }));
    walls.position.y = 2.15; walls.castShadow = true; walls.receiveShadow = true; g.add(walls);
    // mái ngói nhọn dốc 2 bên
    const roofShape = new THREE.Shape();
    roofShape.moveTo(-3.65, 0); roofShape.lineTo(0, 2.55); roofShape.lineTo(3.65, 0); roofShape.closePath();
    const roofGeo = new THREE.ExtrudeGeometry(roofShape, { depth: 5.5, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.08, bevelSegments: 1 });
    roofGeo.translate(0, 0, -2.75);
    const roof = new THREE.Mesh(roofGeo, new THREE.MeshStandardMaterial({ color: roofHex, map: tex.roofMap, bumpMap: tex.roofBump, bumpScale: 0.14, roughness: 0.78 }));
    roof.position.y = 3.55; roof.rotation.y = Math.PI / 2; roof.castShadow = true; roof.receiveShadow = true; g.add(roof);
    // ống khói
    const chim = new THREE.Mesh(new THREE.BoxGeometry(0.85, 2.4, 0.85), stoneMat);
    chim.position.set(1.6, 4.9, -1.2); chim.castShadow = true; g.add(chim);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.22, 1.05), stoneMat);
    cap.position.set(1.6, 6.15, -1.2); g.add(cap);
    const cWorld = new THREE.Vector3(1.6, 6.3, -1.2).applyAxisAngle(new THREE.Vector3(0, 1, 0), rotY).add(g.position);
    chimneys.push(cWorld);
    // cửa gỗ
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.25, 2.0, 0.16), new THREE.MeshStandardMaterial({ map: tex.woodMap, color: 0x4d3018, roughness: 0.85 }));
    door.position.set(0, 1.55, 2.42); g.add(door);
    // cửa sổ ấm phát sáng
    const winMat = new THREE.MeshStandardMaterial({ color: 0xffd27a, emissive: 0xffae42, emissiveIntensity: 1.4, roughness: 0.3 });
    [-1.95, 1.95].forEach((wx) => {
      const w = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.92, 0.14), winMat);
      w.position.set(wx, 2.15, 2.42); g.add(w);
      const wb = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.92, 0.14), winMat);
      wb.position.set(wx, 2.15, -2.42); g.add(wb);
    });
    // biển hiệu tròn nhỏ cạnh cửa
    const sign = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.1, 12), new THREE.MeshStandardMaterial({ color: signColor, emissive: signColor, emissiveIntensity: 0.45, roughness: 0.4 }));
    sign.rotation.x = Math.PI / 2; sign.position.set(1.05, 2.45, 2.65); g.add(sign);
    // đèn hiên
    const lamp = new THREE.PointLight(0xffb85e, 7, 11, 1.8);
    lamp.position.set(0, 2.75, 3.2); g.add(lamp);
    nightLights.push({ light: lamp, base: 7, fl: 0.3 });
    scene.add(g);
    addCol(hx, hz, 3.7);
  }
  makeHouse(-16.5, -2.5, Math.atan2(VILLAGE.x + 16.5, VILLAGE.z + 2.5), 0x8f382e, 0xa86cf5); // Aldric
  makeHouse(4.5, -3.5, Math.atan2(VILLAGE.x - 4.5, VILLAGE.z + 3.5), 0x3b5e8a, 0xcad0dc);    // Borin
  makeHouse(-15.5, 14.5, Math.atan2(VILLAGE.x + 15.5, VILLAGE.z - 14.5), 0x4f7d3a, 0x5be38c); // Mira
  makeHouse(5.5, 14.5, Math.atan2(VILLAGE.x - 5.5, VILLAGE.z - 14.5), 0x8e692c, 0xf6c95b);    // Quán trọ

  // Đe rèn & lò than bên cạnh Borin
  const anvil = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.72, 0.55), new THREE.MeshStandardMaterial({ color: 0x353844, metalness: 0.75, roughness: 0.35 }));
  anvil.position.set(2.9, 0.36, 0.4); anvil.castShadow = true; scene.add(anvil); addCol(2.9, 0.4, 0.75);
  // Giếng đá
  const well = new THREE.Group(); well.position.set(-4.5, 0, 14.5);
  const wr = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.35, 1.0, 16), stoneMat); wr.position.y = 0.5; wr.castShadow = true; wr.receiveShadow = true; well.add(wr);
  const ww = new THREE.Mesh(new THREE.CircleGeometry(0.95, 16), new THREE.MeshStandardMaterial({ color: 0x266c96, roughness: 0.15 })); ww.rotation.x = -Math.PI / 2; ww.position.y = 0.85; well.add(ww);
  [-1.05, 1.05].forEach((px) => { const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.3, 0.16), logMat); post.position.set(px, 1.5, 0); post.castShadow = true; well.add(post); });
  const wRoof = new THREE.Mesh(new THREE.ConeGeometry(1.75, 1.0, 4), new THREE.MeshStandardMaterial({ color: 0x6f4324, roughness: 0.85 }));
  wRoof.position.y = 2.95; wRoof.rotation.y = Math.PI / 4; wRoof.castShadow = true; well.add(wRoof);
  scene.add(well); addCol(-4.5, 14.5, 1.45);

  // Đèn đường đá quanh làng & lối lên hầm ngục
  function makeLamp(lx, lz, intensity = 10) {
    const g = new THREE.Group(); g.position.set(lx, getHeight(lx, lz), lz);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.15, 3.1, 8), new THREE.MeshStandardMaterial({ color: 0x3b3530, roughness: 0.85 }));
    pole.position.y = 1.55; pole.castShadow = true; g.add(pole);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.1, 0.1), new THREE.MeshStandardMaterial({ color: 0x3b3530 }));
    arm.position.set(0.3, 3.05, 0); g.add(arm);
    const bulb = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), new THREE.MeshBasicMaterial({ color: 0xffe29a }));
    bulb.position.set(0.6, 2.8, 0); g.add(bulb);
    const pl = new THREE.PointLight(0xffb858, intensity, 15, 1.7);
    pl.position.set(0.6, 2.7, 0); g.add(pl);
    nightLights.push({ light: pl, base: intensity, fl: 0.45 });
    scene.add(g); addCol(lx, lz, 0.35);
  }
  [[-11, 2], [-1, 2], [-11, 10], [-1, 10], [2, -3], [8, -9], [14, -15]].forEach(([x, z]) => makeLamp(x, z, x > 4 ? 11 : 10));

  // Biển chỉ đường
  const signPost = new THREE.Group(); signPost.position.set(0.8, 0, -1.5);
  const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 2.4, 8), logMat); sp.position.y = 1.2; sp.castShadow = true; signPost.add(sp);
  const sb1 = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.32, 0.08), logMat); sb1.position.set(0.45, 2.0, 0); sb1.rotation.y = Math.PI / 4; signPost.add(sb1);
  const sb2 = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.3, 0.08), logMat); sb2.position.set(-0.35, 1.55, 0.1); sb2.rotation.y = -Math.PI / 4; signPost.add(sb2);
  scene.add(signPost);

  // Thùng gỗ & ghế dài
  [[-12.8, 0.2], [2.4, 3.2], [3.5, 3.4], [-9, 13.5], [3.2, 12.6]].forEach(([bx, bz]) => {
    const br = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.38, 0.95, 10), logMat);
    br.position.set(bx, getHeight(bx, bz) + 0.47, bz); br.castShadow = true; br.receiveShadow = true;
    scene.add(br); addCol(bx, bz, 0.5);
  });

  // 6) HẦM NGỤC TRO TÀN & ĐẤU TRƯỜNG BOSS (ĐÔNG BẮC)
  const cryptMat = new THREE.MeshStandardMaterial({ map: tex.dungeonMap, roughness: 0.92, metalness: 0.08 });
  const pillarMat = new THREE.MeshStandardMaterial({ color: 0x3b3847, map: tex.cobbleMap, roughness: 0.88 });
  const arenaFloor = new THREE.Mesh(new THREE.CylinderGeometry(ARENA.r + 1.5, ARENA.r + 2.4, 0.32, 48), cryptMat);
  arenaFloor.position.set(ARENA.x, 1.48, ARENA.z); arenaFloor.receiveShadow = true;
  scene.add(arenaFloor);

  // Vòng Rune phát sáng trung tâm đấu trường (Bloom cực đẹp!)
  const runeMat = new THREE.MeshBasicMaterial({ map: tex.runeMap, transparent: true, opacity: 0.92, depthWrite: false, blending: THREE.AdditiveBlending });
  const runeCircle = new THREE.Mesh(new THREE.PlaneGeometry(16, 16), runeMat);
  runeCircle.rotation.x = -Math.PI / 2;
  runeCircle.position.set(ARENA.x, 1.66, ARENA.z);
  scene.add(runeCircle);

  // Cổng đá vòm khổng lồ
  const gateG = new THREE.Group(); gateG.position.set(GATE.x, getHeight(GATE.x, GATE.z), GATE.z);
  gateG.rotation.y = Math.PI / 4;
  [-3.8, 3.8].forEach((gx) => {
    const colMesh = new THREE.Mesh(new THREE.BoxGeometry(2.1, 8.2, 2.2), pillarMat);
    colMesh.position.set(gx, 3.8, 0); colMesh.castShadow = true; colMesh.receiveShadow = true; gateG.add(colMesh);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.8, 2.6), pillarMat);
    cap.position.set(gx, 8.1, 0); gateG.add(cap);
  });
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(10.6, 1.8, 2.4), pillarMat);
  lintel.position.set(0, 8.4, 0); lintel.castShadow = true; gateG.add(lintel);
  const archGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.65, 0), new THREE.MeshBasicMaterial({ color: 0xff7a30 }));
  archGem.position.set(0, 8.4, 1.35); gateG.add(archGem);
  scene.add(gateG);
  // 2 cột cổng collider
  const gxOff = Math.cos(Math.PI / 4) * 3.8, gzOff = -Math.sin(Math.PI / 4) * 3.8;
  addCol(GATE.x + gxOff, GATE.z + gzOff, 1.45);
  addCol(GATE.x - gxOff, GATE.z - gzOff, 1.45);

  // Vòng trụ đá & tường vỡ + lò lửa + cờ rách quanh đấu trường
  function makeBrazier(bx, bz, by) {
    const bg = new THREE.Group(); bg.position.set(bx, by, bz);
    const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.55, 1.35, 8), new THREE.MeshStandardMaterial({ color: 0x262630, metalness: 0.7, roughness: 0.4 }));
    stand.position.y = 0.65; stand.castShadow = true; bg.add(stand);
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.45, 0.55, 8), new THREE.MeshStandardMaterial({ color: 0x353542, metalness: 0.75, roughness: 0.35 }));
    bowl.position.y = 1.45; bg.add(bowl);
    const fl = makeFlameCluster(0.75); fl.position.y = 1.68; bg.add(fl);
    flames.push({ obj: fl, phase: rng() * 10, base: 0.75 });
    const pt = new THREE.PointLight(0xff7d30, 18, 22, 1.6); pt.position.y = 2.6; bg.add(pt);
    dungeonLights.push({ light: pt, base: 18, fl: 1.0 });
    scene.add(bg);
  }
  const b1 = new THREE.Vector3(-4.2, 0, 2.2).applyAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 4);
  const b2 = new THREE.Vector3(4.2, 0, 2.2).applyAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 4);
  makeBrazier(GATE.x + b1.x, GATE.z + b1.z, getHeight(GATE.x + b1.x, GATE.z + b1.z));
  makeBrazier(GATE.x + b2.x, GATE.z + b2.z, getHeight(GATE.x + b2.x, GATE.z + b2.z));

  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    const px = ARENA.x + Math.cos(a) * (ARENA.r + 0.3), pz = ARENA.z + Math.sin(a) * (ARENA.r + 0.3);
    // chừa lối cổng phía Tây Nam
    if (Math.hypot(px - GATE.x, pz - GATE.z) < 8.5) continue;
    const ph = 5.4 + hash2(i, 3, 7) * 2.2;
    const pil = new THREE.Mesh(new THREE.BoxGeometry(1.5, ph, 1.5), pillarMat);
    pil.position.set(px, 1.5 + ph / 2, pz); pil.rotation.y = -a; pil.castShadow = true; pil.receiveShadow = true;
    scene.add(pil); addCol(px, pz, 1.15);
    if (i % 2 === 0) makeBrazier(ARENA.x + Math.cos(a) * (ARENA.r - 1.9), ARENA.z + Math.sin(a) * (ARENA.r - 1.9), 1.6);
    if (i % 3 === 0) {
      const ban = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 2.8), new THREE.MeshStandardMaterial({ color: 0x7e1820, side: THREE.DoubleSide, roughness: 0.9 }));
      ban.position.set(ARENA.x + Math.cos(a) * (ARENA.r - 0.65), 1.5 + ph * 0.62, ARENA.z + Math.sin(a) * (ARENA.r - 0.65));
      ban.rotation.y = -a + Math.PI / 2; scene.add(ban); banners.push({ mesh: ban, phase: i * 1.1 });
    }
  }

  // 7) CẦU GỖ BẮC QUA VỊNH HỒ PHÍA TÂY
  const brg = new THREE.Group();
  brg.position.set(-28.5, WATER_Y + 0.55, -2.5);
  brg.rotation.y = -0.35;
  const deck = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.35, 3.2), logMat);
  deck.castShadow = true; deck.receiveShadow = true; brg.add(deck);
  [-1.5, 1.5].forEach((rz) => {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.2, 0.2), logMat);
    rail.position.set(0, 0.9, rz); brg.add(rail);
    for (let px = -4.5; px <= 4.5; px += 3) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.1, 0.24), logMat);
      p.position.set(px, 0.45, rz); brg.add(p);
    }
  });
  scene.add(brg);

  // 8) CÂY CỐI 3D PHONG CÁCH VẼ TAY (xanh rừng, olive vàng thu, cây chết đầm lầy)
  const trunkMat = new THREE.MeshStandardMaterial({ map: tex.barkMap, roughness: 0.96 });
  const canopyMats = [0x2f6327, 0x3b7230, 0x567a2c, 0x9b802c].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.88, flatShading: true }));
  const swampMat = new THREE.MeshStandardMaterial({ color: 0x264838, roughness: 0.92, flatShading: true });
  const deadMat = new THREE.MeshStandardMaterial({ color: 0x3e3530, roughness: 0.98 });

  function makeTree(tx, tz, kind, scale) {
    const g = new THREE.Group();
    g.position.set(tx, getHeight(tx, tz) - 0.15, tz);
    g.scale.setScalar(scale);
    if (kind === 'dead') {
      const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.42, 4.6, 6), deadMat);
      tr.position.y = 2.2; tr.castShadow = true; g.add(tr);
      [[-0.65, 3.2, 0.7], [0.7, 3.6, -0.75]].forEach(([bx, by, rz]) => {
        const br = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.16, 2.2, 5), deadMat);
        br.position.set(bx, by, 0); br.rotation.z = rz; br.castShadow = true; g.add(br);
      });
    } else {
      const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.46, 2.9, 7), trunkMat);
      tr.position.y = 1.4; tr.castShadow = true; tr.receiveShadow = true; g.add(tr);
      const cm = kind === 'swamp' ? swampMat : canopyMats[Math.floor(rng() * canopyMats.length)];
      const tiers = kind === 'pine'
        ? [[0, 3.1, 0, 2.25, 2.5], [0, 4.7, 0, 1.75, 2.3], [0, 6.0, 0, 1.15, 2.0]]
        : [[0, 3.9, 0, 2.1], [1.1, 3.3, 0.45, 1.35], [-1.05, 3.2, -0.5, 1.4], [0.2, 4.95, -0.2, 1.45]];
      tiers.forEach((t) => {
        const mesh = kind === 'pine'
          ? new THREE.Mesh(new THREE.ConeGeometry(t[3], t[4], 7), cm)
          : new THREE.Mesh(new THREE.DodecahedronGeometry(t[3], 0), cm);
        mesh.position.set(t[0], t[1], t[2]);
        mesh.rotation.set(rng() * 0.4, rng() * TAU, rng() * 0.4);
        mesh.castShadow = true; mesh.receiveShadow = true;
        g.add(mesh);
      });
    }
    scene.add(g);
    addCol(tx, tz, 0.65 * scale);
    treeMeshes.push({ obj: g, phase: rng() * TAU });
  }
  let placed = 0, tries = 0;
  while (placed < 128 && tries++ < 2200) {
    const x = (rng() - 0.5) * 114, z = (rng() - 0.5) * 114;
    const zn = getZone(x, z);
    if (zn === 2 || zn === 3 || isOnPath(x, z)) continue;
    if (Math.hypot(x - GATE.x, z - GATE.z) < 9.5) continue;
    if (!okSpot(x, z, 2.1)) continue;
    const kind = zn === 1 ? (rng() < 0.48 ? 'dead' : 'swamp') : (rng() < 0.45 ? 'pine' : 'oak');
    makeTree(x, z, kind, 0.85 + rng() * 0.55);
    placed++;
  }

  // Đá tảng & bụi cỏ + nấm đỏ + bào tử phát sáng đầm lầy
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x767c87, roughness: 0.94, flatShading: true });
  for (let i = 0, tr = 0; i < 34 && tr++ < 600;) {
    const x = (rng() - 0.5) * 112, z = (rng() - 0.5) * 112;
    if (getZone(x, z) === 2 || getZone(x, z) === 3 || isOnPath(x, z) || !okSpot(x, z, 1.5)) continue;
    const s = 0.7 + rng() * 1.1;
    const rk = new THREE.Mesh(new THREE.DodecahedronGeometry(s, 0), rockMat);
    rk.position.set(x, getHeight(x, z) + s * 0.35, z);
    rk.scale.set(1.2, 0.78, 1.0); rk.rotation.set(rng(), rng(), rng());
    rk.castShadow = true; rk.receiveShadow = true;
    scene.add(rk); addCol(x, z, s * 0.95); i++;
  }
  const sporeMat = new THREE.MeshBasicMaterial({ color: 0x70f5be });
  for (let i = 0; i < 14; i++) {
    const x = 14 + rng() * 34, z = 14 + rng() * 34;
    if (!okSpot(x, z, 0.8)) continue;
    const y = getHeight(x, z);
    const sp = new THREE.Group(); sp.position.set(x, y, z);
    const st = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.65, 6), deadMat); st.position.y = 0.32; sp.add(st);
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), sporeMat); orb.position.y = 0.72; sp.add(orb);
    scene.add(sp);
  }

  // 9) THẢM CỎ 3D INSTANCED (dày & sống động hơn)
  const grassBlade = new THREE.ConeGeometry(0.18, 0.62, 4);
  grassBlade.translate(0, 0.3, 0);
  const grassMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, flatShading: true });
  const GRASS_N = 1250;
  const grassInst = new THREE.InstancedMesh(grassBlade, grassMat, GRASS_N);
  const dm = new THREE.Object3D(), gc = new THREE.Color();
  let gi = 0;
  for (let t = 0; t < 4000 && gi < GRASS_N; t++) {
    const x = (rng() - 0.5) * 108, z = (rng() - 0.5) * 108;
    const zn = getZone(x, z);
    if (zn === 2 || isOnPath(x, z)) continue;
    const y = getHeight(x, z);
    if (y < WATER_Y + 0.58) continue;
    dm.position.set(x, y, z);
    dm.rotation.set(0, rng() * TAU, (rng() - 0.5) * 0.22);
    const s = 0.65 + rng() * 0.95;
    dm.scale.set(s, s, s); dm.updateMatrix();
    grassInst.setMatrixAt(gi, dm.matrix);
    if (zn === 1) gc.setRGB(0.22, 0.42 + rng() * 0.1, 0.28);
    else gc.setRGB(0.26 + rng() * 0.14, 0.5 + rng() * 0.16, 0.16);
    grassInst.setColorAt(gi, gc);
    gi++;
  }
  grassInst.count = gi;
  grassInst.instanceMatrix.needsUpdate = true;
  if (grassInst.instanceColor) grassInst.instanceColor.needsUpdate = true;
  grassInst.receiveShadow = true;
  scene.add(grassInst);

  // 10) CỎ HUYẾT ĐẦM LẦY (nhiệm vụ Mira)
  function makeHerb(hx, hz) {
    const g = new THREE.Group();
    const y = getHeight(hx, hz);
    g.position.set(hx, y, hz);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.7, 6), new THREE.MeshStandardMaterial({ color: 0x2e6e2e }));
    stem.position.y = 0.35; g.add(stem);
    const bMat = new THREE.MeshBasicMaterial({ color: 0xff3b5c });
    [[0, 0.78, 0, 0.2], [0.22, 0.62, 0.12, 0.14], [-0.2, 0.66, -0.1, 0.15]].forEach(([bx, by, bz, br]) => {
      const bl = new THREE.Mesh(new THREE.OctahedronGeometry(br, 1), bMat);
      bl.position.set(bx, by, bz); g.add(bl);
    });
    const pl = new THREE.PointLight(0xff4262, 4.5, 6, 1.8); pl.position.y = 0.9; g.add(pl);
    scene.add(g);
    herbs.push({ x: hx, z: hz, mesh: g, taken: false, respawn: 0 });
  }
  for (let i = 0, tr = 0; i < 8 && tr++ < 500;) {
    const x = 13 + rng() * 35, z = 13 + rng() * 35;
    if (getZone(x, z) !== 1 || !okSpot(x, z, 1.2)) continue;
    if (herbs.some((h) => Math.hypot(h.x - x, h.z - z) < 5.5)) continue;
    makeHerb(x, z); i++;
  }

  // 11) RƯƠNG KHO BÁU 3D (có nắp mở quay được & đảm bảo nằm trên đất khô!)
  function makeChest(cx, cz, bias) {
    if (getHeight(cx, cz) < WATER_Y + 0.2 && getZone(cx, cz) !== 1) {
      for (let r = 1; r < 14; r++) {
        let found = false;
        for (let a = 0; a < 8; a++) {
          const tx = cx + Math.cos(a * TAU / 8) * r, tz = cz + Math.sin(a * TAU / 8) * r;
          if (getHeight(tx, tz) >= WATER_Y + 0.35 && okSpot(tx, tz, 1.0)) { cx = tx; cz = tz; found = true; break; }
        }
        if (found) break;
      }
    }
    const g = new THREE.Group();
    const y = getHeight(cx, cz);
    g.position.set(cx, y, cz);
    g.rotation.y = Math.atan2(VILLAGE.x - cx, VILLAGE.z - cz);
    const wMat = new THREE.MeshStandardMaterial({ map: tex.woodMap, color: 0x7c4b22, roughness: 0.8 });
    const gMat = new THREE.MeshStandardMaterial({ color: 0xeec458, metalness: 0.8, roughness: 0.25 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.72, 0.9), wMat);
    body.position.y = 0.36; body.castShadow = true; body.receiveShadow = true; g.add(body);
    const clasp = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.32, 0.08), gMat);
    clasp.position.set(0, 0.56, 0.46); g.add(clasp);
    const pivot = new THREE.Group(); pivot.position.set(0, 0.72, -0.45);
    const lid = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.38, 0.94), wMat);
    lid.position.set(0, 0.19, 0.45); lid.castShadow = true; pivot.add(lid);
    const trim = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.1, 0.96), gMat);
    trim.position.set(0, 0.04, 0.45); pivot.add(trim);
    g.add(pivot);
    let beacon = null;
    if (bias >= 2) {
      beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.55, 6.5, 10, 1, true), new THREE.MeshBasicMaterial({ color: 0xffcf5a, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
      beacon.position.y = 3.25; g.add(beacon);
    }
    scene.add(g);
    chests.push({ x: cx, z: cz, bias, open: false, mesh: g, lidPivot: pivot, beacon, openAnim: 0 });
  }
  [
    [ARENA.x + 11, ARENA.z - 8, 3], [ARENA.x - 11, ARENA.z - 7, 2], [23, -29, 2],
    [-22, -19, 0], [5, -34, 1], [-38, 32, 0], [-14, 38, 1], [32, 22, 1], [42, 34, 2], [-3, 30, 0],
  ].forEach(([cx, cz, b]) => makeChest(cx, cz, b));

  // 12) VỊ TRÍ SPAWN QUÁI VẬT & BOSS
  const addSpawns = (type, n, fn) => {
    for (let i = 0, tr = 0; i < n && tr++ < 800;) {
      const p = fn();
      if (!p || !okSpot(p.x, p.z, 1.3)) continue;
      if (spawns.some((s) => Math.hypot(s.x - p.x, s.z - p.z) < 4.2)) continue;
      spawns.push({ type, x: p.x, z: p.z }); i++;
    }
  };
  addSpawns('slime', 14, () => {
    const a = rng() * TAU, d = 14 + rng() * 14;
    const x = VILLAGE.x + Math.cos(a) * d, z = VILLAGE.z + Math.sin(a) * d;
    return getZone(x, z) === 0 ? { x, z } : null;
  });
  addSpawns('wolf', 11, () => {
    const a = rng() * TAU, d = 24 + rng() * 20;
    const x = VILLAGE.x + Math.cos(a) * d, z = VILLAGE.z + Math.sin(a) * d;
    return getZone(x, z) === 0 ? { x, z } : null;
  });
  addSpawns('bat', 11, () => ({ x: 14 + rng() * 34, z: 14 + rng() * 34 }));
  addSpawns('skeleton', 6, () => {
    const a = rng() * TAU, d = 7 + rng() * 7;
    return { x: ARENA.x + Math.cos(a) * d, z: ARENA.z + Math.sin(a) * d };
  });
  spawns.push({ type: 'golem', x: 25, z: -26 });
  spawns.push({ type: 'golem', x: 39, z: -24 });
  spawns.push({ type: 'boss', x: ARENA.x, z: ARENA.z - 2 });

  // 13) NỀN BẢN ĐỒ NHỎ / BẢN ĐỒ THẾ GIỚI
  const mapRes = 140;
  const miniBase = document.createElement('canvas'); miniBase.width = mapRes; miniBase.height = mapRes;
  const mg = miniBase.getContext('2d');
  for (let py = 0; py < mapRes; py++) for (let px = 0; px < mapRes; px++) {
    const x = (px / mapRes) * WORLD_SIZE - WORLD_HALF;
    const z = (py / mapRes) * WORLD_SIZE - WORLD_HALF;
    const h = getHeight(x, z), zn = getZone(x, z);
    let c = '#355f2e';
    if (zn === 2) c = '#423a52';
    else if (isOnPath(x, z)) c = '#9d7b52';
    else if (h < WATER_Y) c = zn === 1 ? '#29574b' : '#266194';
    else if (zn === 1) c = '#284a39';
    else if (h > 4.2) c = '#5c5966';
    else if (h < WATER_Y + 0.35) c = '#bfa977';
    mg.fillStyle = c; mg.fillRect(px, py, 1, 1);
  }
  const miniFog = document.createElement('canvas'); miniFog.width = mapRes; miniFog.height = mapRes;
  const explored = new Uint8Array(mapRes * mapRes);

  // 14) HẠT MÔI TRƯỜNG (đom đóm, phấn hoa, tàn lửa hầm ngục)
  const ambCount = 240;
  const ambGeo = new THREE.BufferGeometry();
  const ambPos = new Float32Array(ambCount * 3);
  const ambCol = new Float32Array(ambCount * 3);
  for (let i = 0; i < ambCount; i++) {
    ambPos[i * 3] = (rng() - 0.5) * 100;
    ambPos[i * 3 + 1] = 0.6 + rng() * 6.5;
    ambPos[i * 3 + 2] = (rng() - 0.5) * 100;
    ambCol[i * 3] = 1; ambCol[i * 3 + 1] = 0.9; ambCol[i * 3 + 2] = 0.55;
  }
  ambGeo.setAttribute('position', new THREE.BufferAttribute(ambPos, 3));
  ambGeo.setAttribute('color', new THREE.BufferAttribute(ambCol, 3));
  const ambPoints = new THREE.Points(ambGeo, new THREE.PointsMaterial({
    size: 0.52, map: tex.glowMap, transparent: true, opacity: 0.78, depthWrite: false,
    blending: THREE.AdditiveBlending, vertexColors: true,
  }));
  scene.add(ambPoints);

  return {
    terrain, water, runeCircle, grassInst, ambPoints,
    colliders, treeMeshes, flames, banners, nightLights, dungeonLights,
    chests, herbs, chimneys, spawns, npcPos,
    miniBase, miniFog, explored, mapRes,
  };
}

function makeFlameCluster(scale = 1) {
  const g = new THREE.Group();
  const f1 = new THREE.Mesh(new THREE.ConeGeometry(0.45 * scale, 1.45 * scale, 7), new THREE.MeshBasicMaterial({ color: 0xff5a18, transparent: true, opacity: 0.9 }));
  f1.position.y = 0.65 * scale; g.add(f1);
  const f2 = new THREE.Mesh(new THREE.ConeGeometry(0.28 * scale, 1.05 * scale, 6), new THREE.MeshBasicMaterial({ color: 0xffbe3a, transparent: true, opacity: 0.95 }));
  f2.position.y = 0.52 * scale; g.add(f2);
  const f3 = new THREE.Mesh(new THREE.ConeGeometry(0.16 * scale, 0.7 * scale, 5), new THREE.MeshBasicMaterial({ color: 0xfff5aa }));
  f3.position.y = 0.42 * scale; g.add(f3);
  return g;
}

export function revealMap(world, x, z) {
  const mr = world.mapRes, r = 11;
  const cx = Math.floor(((x + WORLD_HALF) / WORLD_SIZE) * mr);
  const cz = Math.floor(((z + WORLD_HALF) / WORLD_SIZE) * mr);
  const mg = world.miniFog.getContext('2d');
  for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
    if (dx * dx + dz * dz > r * r) continue;
    const px = cx + dx, pz = cz + dz;
    if (px < 0 || pz < 0 || px >= mr || pz >= mr) continue;
    const i = pz * mr + px;
    if (world.explored[i]) continue;
    world.explored[i] = 1;
    mg.drawImage(world.miniBase, px, pz, 1, 1, px, pz, 1, 1);
  }
}
export function rebuildMapFog(world) {
  const mr = world.mapRes, mg = world.miniFog.getContext('2d');
  mg.clearRect(0, 0, mr, mr);
  for (let i = 0; i < mr * mr; i++) if (world.explored[i]) {
    mg.drawImage(world.miniBase, i % mr, (i / mr) | 0, 1, 1, i % mr, (i / mr) | 0, 1, 1);
  }
}
