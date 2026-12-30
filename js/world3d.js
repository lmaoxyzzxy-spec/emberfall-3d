'use strict';
import * as THREE from 'three';
import { TAU, clamp, lerp, smoothstep, fbm, hash2, mulberry32 } from './core.js';

export const WORLD_SIZE = 180;
export const WORLD_HALF = WORLD_SIZE / 2;
export const VILLAGE = { x: -8, z: 8 };
export const CAMPFIRE = { x: -8, z: 8 };
export const LAKE = { x: -38, z: 12, rx: 14.5, rz: 16.5 };
export const RUINS = { x: -42, z: -30, r: 14 };
export const ARENA = { x: 46, z: -46, r: 18 };
export const GATE = { x: 29, z: -29 };
export const WATER_Y = -0.55;

/* 6 Phân vùng theo cấp độ (0..5 khớp ZONES trong data.js) */
export function getZone(x, z) {
  if (Math.hypot(x - VILLAGE.x, z - VILLAGE.z) < 17.5) return 5; // Làng Embervale (An toàn)
  if (Math.hypot(x - ARENA.x, z - ARENA.z) < 22.5) return 4;     // Hầm Ngục Tro Tàn (Lv 15-16)
  if (x > 16 && z < -14 && Math.hypot(x - ARENA.x, z - ARENA.z) < 38) return 3; // Cao Nguyên Tro Tàn (Lv 12-14)
  if (x > 8 && z > 8 && Math.hypot(Math.min(x - 24, 0), Math.min(z - 24, 0)) < 14) return 2; // Đầm Lầy Sương Độc (Lv 8-11)
  if (Math.hypot(x - VILLAGE.x, z - VILLAGE.z) > 29 || Math.hypot(x - RUINS.x, z - RUINS.z) < 20) return 1; // Rừng Sâu & Phế Tích (Lv 4-7)
  return 0;                                                       // Đồng Cỏ & Rìa Rừng (Lv 1-3)
}

export function getHeight(x, z) {
  let h = (fbm(x * 0.025 + 12, z * 0.025 + 12, 7, 4) - 0.5) * 5.2;
  // phẳng Làng Embervale
  const dv = Math.hypot(x - VILLAGE.x, z - VILLAGE.z);
  if (dv < 25) h = lerp(0, h, smoothstep(15, 25, dv));
  // phẳng nhẹ Phế Tích Cổ
  const dr = Math.hypot(x - RUINS.x, z - RUINS.z);
  if (dr < 17) h = lerp(0.85, h, smoothstep(10, 17, dr));
  // giữ đồng cỏ khô ráo (chỉ cho phép nước ở Hồ Lam và Đầm Lầy, tránh vũng nước lạ sau nhà!)
  const dl = Math.hypot((x - LAKE.x) / LAKE.rx, (z - LAKE.z) / LAKE.rz);
  if (h < WATER_Y + 0.58) h = WATER_Y + 0.58;
  if (dl < 1.42) h = lerp(-2.95, h, smoothstep(0.84, 1.42, dl));
  // đầm lầy Đông Nam thấp & ẩm
  if (x > 6 && z > 6) {
    const corner = 1 - smoothstep(11, 16, Math.hypot(Math.min(x - 24, 0), Math.min(z - 24, 0)));
    const fs = clamp(Math.min(x - 6, z - 6) / 11, 0, 1) * corner;
    const swampH = -0.32 + (fbm(x * 0.08, z * 0.08, 29, 3) - 0.5) * 0.72;
    h = lerp(h, swampH, fs * 0.92);
  }
  // cao nguyên Tro & Đấu trường Boss Đông Bắc
  const da = Math.hypot(x - ARENA.x, z - ARENA.z);
  if (da < 36) h = lerp(1.9, h, smoothstep(19, 36, da));
  // dãy núi bao quanh thung lũng
  const edge = Math.max(Math.abs(x), Math.abs(z));
  if (edge > 64) {
    const t = clamp((edge - 64) / 22, 0, 1);
    h += t * t * 19;
  }
  return h;
}

export function isOnPath(x, z) {
  if (Math.hypot(x - VILLAGE.x, z - VILLAGE.z) < 8.8) return true;
  const seg = (ax, az, bx, bz, w) => {
    const vx = bx - ax, vz = bz - az, l2 = vx * vx + vz * vz;
    const t = clamp(((x - ax) * vx + (z - az) * vz) / l2, 0, 1);
    return Math.hypot(x - (ax + vx * t), z - (az + vz * t)) < w;
  };
  return (
    seg(VILLAGE.x + 5, VILLAGE.z - 3, GATE.x, GATE.z, 2.5) ||
    seg(GATE.x, GATE.z, ARENA.x, ARENA.z, 3.2) ||
    seg(VILLAGE.x + 3, VILLAGE.z + 5, 32, 32, 2.2) ||
    seg(VILLAGE.x - 6, VILLAGE.z - 4, RUINS.x, RUINS.z, 2.1) ||
    seg(VILLAGE.x - 5, VILLAGE.z + 6, -24, 34, 2.0)
  );
}

export function buildWorld(scene, tex) {
  const rng = mulberry32(2027);
  const colliders = [];
  const treeMeshes = [];
  const flames = [];
  const banners = [];
  const lanterns = [];
  const nightLights = [];
  const dungeonLights = [];
  const chests = [];
  const herbs = [];
  const relics = [];
  const crates = [];
  const chimneys = [];
  const spawns = [];
  const godRays = [];
  const npcPos = {
    aldric: { x: -14.8, z: 4.0 },
    borin: { x: 0.4, z: 3.2 },
    mira: { x: -13.5, z: 13.8 },
    rowan: { x: 25.4, z: -26.4 },
  };
  const addCol = (x, z, r) => colliders.push({ x, z, r });
  const okSpot = (x, z, pad = 1.2) => {
    if (Math.abs(x) > 70 || Math.abs(z) > 70) return false;
    if (getHeight(x, z) < WATER_Y + 0.2 && getZone(x, z) !== 2) return false;
    for (const c of colliders) if (Math.hypot(x - c.x, z - c.z) < c.r + pad) return false;
    return true;
  };

  // 1) ĐỊA HÌNH 3D PBR VỚI NORMAL MAP & TÁCH VÁCH ĐÁ THEO ĐỘ DỐC
  const seg = 144;
  const terrGeo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, seg, seg);
  terrGeo.rotateX(-Math.PI / 2);
  const pos = terrGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, getHeight(pos.getX(i), pos.getZ(i)));
  terrGeo.computeVertexNormals();
  const nrm = terrGeo.attributes.normal;
  const colors = new Float32Array(pos.count * 3);
  const col = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), ny = nrm.getY(i);
    const zn = getZone(x, z);
    const n = fbm(x * 0.09, z * 0.09, 14, 3);
    const slopeRock = smoothstep(0.92, 0.72, ny);
    if (zn === 4) col.setRGB(0.26 + n * 0.08, 0.23 + n * 0.07, 0.29 + n * 0.08);
    else if (zn === 3) col.setRGB(0.32 + n * 0.1, 0.26 + n * 0.08, 0.24 + n * 0.07);
    else if (isOnPath(x, z)) col.setRGB(0.62 + n * 0.14, 0.47 + n * 0.11, 0.3 + n * 0.07);
    else if (y < WATER_Y + 0.48 && zn !== 2) col.setRGB(0.84 + n * 0.1, 0.73 + n * 0.09, 0.52 + n * 0.08);
    else if (zn === 2) { const m = fbm(x * 0.14, z * 0.14, 55, 2); col.setRGB(0.24 + m * 0.11, 0.36 + m * 0.14, 0.26 + m * 0.09); }
    else if (zn === 1) col.setRGB(0.26 + n * 0.14, 0.44 + n * 0.15, 0.2 + n * 0.08);
    else col.setRGB(0.36 + n * 0.14, 0.58 + n * 0.16, 0.23 + n * 0.08);
    // pha vách đá xám tại sườn núi dốc!
    if (slopeRock > 0.01) col.lerp(new THREE.Color(0.46 + n * 0.12, 0.44 + n * 0.11, 0.46 + n * 0.1), slopeRock * 0.88);
    colors[i * 3] = col.r; colors[i * 3 + 1] = col.g; colors[i * 3 + 2] = col.b;
  }
  terrGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const terrain = new THREE.Mesh(
    terrGeo,
    new THREE.MeshStandardMaterial({
      vertexColors: true, map: tex.grassDetail.map, normalMap: tex.grassDetail.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85), roughnessMap: tex.grassDetail.roughnessMap,
      roughness: 0.94, metalness: 0.03,
    })
  );
  terrain.receiveShadow = true; scene.add(terrain);

  // 2) SHADER NƯỚC GLSL SIÊU THỰC (Fresnel + dual scrolling normal ripples + sun sparkle + swamp tint!)
  const waterGeo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, 1, 1);
  waterGeo.rotateX(-Math.PI / 2);
  const waterMat = new THREE.ShaderMaterial({
    transparent: true,
    uniforms: {
      uTime: { value: 0 },
      uNormal: { value: tex.waterNormal },
      uSunDir: { value: new THREE.Vector3(0.45, 0.5, -0.7).normalize() },
      uSunCol: { value: new THREE.Color(0xffe6b8) },
      uSkyCol: { value: new THREE.Color(0x6c9ecc) },
      uFogCol: { value: new THREE.Color(0x3a2e44) },
      uFogDensity: { value: 0.009 },
    },
    vertexShader: `
      varying vec3 vWPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime, uFogDensity;
      uniform sampler2D uNormal;
      uniform vec3 uSunDir, uSunCol, uSkyCol, uFogCol;
      varying vec3 vWPos;
      void main() {
        vec2 uv1 = vWPos.xz * 0.075 + vec2(uTime * 0.032, uTime * 0.018);
        vec2 uv2 = vWPos.xz * 0.135 - vec2(uTime * 0.024, -uTime * 0.034);
        vec3 n1 = texture2D(uNormal, uv1).xyz * 2.0 - 1.0;
        vec3 n2 = texture2D(uNormal, uv2).xyz * 2.0 - 1.0;
        vec3 N = normalize(vec3((n1.x + n2.x) * 0.85, 1.0, (n1.y + n2.y) * 0.85));
        vec3 V = normalize(cameraPosition - vWPos);
        vec3 L = normalize(uSunDir);
        float fres = pow(1.0 - max(dot(N, V), 0.0), 3.4);
        vec3 H = normalize(L + V);
        float spec = pow(max(dot(N, H), 0.0), 110.0) * 2.2;
        float caust = smoothstep(0.55, 0.95, sin(vWPos.x * 0.9 + n1.x * 3.0 + uTime * 1.4) * cos(vWPos.z * 0.85 + n2.y * 3.0 - uTime * 1.1) * 0.5 + 0.5);
        float swamp = smoothstep(6.0, 24.0, vWPos.x) * smoothstep(6.0, 24.0, vWPos.z);
        vec3 deepCol = mix(vec3(0.03, 0.15, 0.25), vec3(0.04, 0.15, 0.10), swamp);
        vec3 shallowTint = mix(vec3(0.08, 0.34, 0.42), vec3(0.10, 0.28, 0.19), swamp);
        vec3 col = mix(deepCol, shallowTint, caust * 0.28);
        col = mix(col, uSkyCol * 0.72, clamp(fres * 0.68, 0.0, 0.66));
        col += uSunCol * spec + shallowTint * caust * 0.08;
        float dist = length(cameraPosition - vWPos);
        float fogF = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
        col = mix(col, uFogCol, clamp(fogF, 0.0, 1.0));
        gl_FragColor = vec4(col, mix(0.76, 0.94, fres));
      }
    `,
  });
  const water = new THREE.Mesh(waterGeo, waterMat);
  water.position.y = WATER_Y; scene.add(water);

  // 3) QUẢNG TRƯỜNG ĐÁ CUỘI LÀNG EMBERVALE
  const cobMat = new THREE.MeshStandardMaterial({ map: tex.cobbleMap, normalMap: tex.cobbleNormal, normalScale: new THREE.Vector2(0.62, 0.62), roughness: 0.86, metalness: 0.04 });
  const plaza = new THREE.Mesh(new THREE.CylinderGeometry(8.8, 9.2, 0.18, 40), cobMat);
  plaza.position.set(VILLAGE.x, 0.02, VILLAGE.z); plaza.receiveShadow = true; scene.add(plaza);

  // 4) LỬA TRẠI & ĐÈN ĐƯỜNG
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x6f737d, normalMap: tex.rockDetail.normalMap, roughness: 0.9, metalness: 0.06 });
  const logMat = new THREE.MeshStandardMaterial({ map: tex.woodMap, normalMap: tex.woodNormal, roughness: 0.88 });
  const fireGroup = new THREE.Group(); fireGroup.position.set(CAMPFIRE.x, 0.08, CAMPFIRE.z);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU;
    const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32, 1), stoneMat);
    st.position.set(Math.cos(a) * 1.2, 0.15, Math.sin(a) * 1.2); st.scale.set(1.1, 0.72, 1); st.castShadow = true; st.receiveShadow = true; fireGroup.add(st);
  }
  for (let i = 0; i < 3; i++) {
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 1.55, 8), logMat);
    log.rotation.z = Math.PI / 2 - 0.16; log.rotation.y = (i / 3) * TAU; log.position.y = 0.18; log.castShadow = true; fireGroup.add(log);
  }
  const fMesh = makeFlameCluster(1.05); fMesh.position.y = 0.25; fireGroup.add(fMesh);
  flames.push({ obj: fMesh, phase: 0, base: 1.05 });
  const campLight = new THREE.PointLight(0xff9b40, 26, 24, 1.5); campLight.position.y = 1.8; fireGroup.add(campLight);
  nightLights.push({ light: campLight, base: 26, fl: 1.0 });
  scene.add(fireGroup); addCol(CAMPFIRE.x, CAMPFIRE.z, 1.3);

  // 5) 4 NGÔI NHÀ TRUNG CỔ CHI TIẾT CAO (móng đá, tường PBR, mái ngói có gờ, cửa sổ phát sáng, ống khói, đèn treo đung đưa!)
  function makeHouse(hx, hz, rotY, roofHex, signColor, isForge = false) {
    const g = new THREE.Group(); g.position.set(hx, getHeight(hx, hz), hz); g.rotation.y = rotY;
    const base = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.7, 5.4), cobMat);
    base.position.y = 0.32; base.castShadow = true; base.receiveShadow = true; g.add(base);
    const walls = new THREE.Mesh(new THREE.BoxGeometry(6.4, 3.2, 5.0), new THREE.MeshStandardMaterial({ map: tex.wallMap, normalMap: tex.wallNormal, normalScale: new THREE.Vector2(1.0, 1.0), roughness: 0.88 }));
    walls.position.y = 2.25; walls.castShadow = true; walls.receiveShadow = true; g.add(walls);
    const roofShape = new THREE.Shape();
    roofShape.moveTo(-3.75, 0); roofShape.lineTo(0, 2.7); roofShape.lineTo(3.75, 0); roofShape.closePath();
    const roofGeo = new THREE.ExtrudeGeometry(roofShape, { depth: 5.7, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.08, bevelSegments: 2 });
    roofGeo.translate(0, 0, -2.85);
    const roof = new THREE.Mesh(roofGeo, new THREE.MeshStandardMaterial({ color: roofHex, map: tex.roofMap, normalMap: tex.roofNormal, normalScale: new THREE.Vector2(1.3, 1.3), roughness: 0.72 }));
    roof.position.y = 3.7; roof.rotation.y = Math.PI / 2; roof.castShadow = true; roof.receiveShadow = true; g.add(roof);
    const ridge = new THREE.Mesh(new THREE.BoxGeometry(5.9, 0.22, 0.26), stoneMat);
    ridge.position.y = 6.45; g.add(ridge);
    // ống khói
    const chim = new THREE.Mesh(new THREE.BoxGeometry(0.88, 2.5, 0.88), stoneMat);
    chim.position.set(1.7, 5.1, -1.25); chim.castShadow = true; g.add(chim);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.24, 1.12), stoneMat);
    cap.position.set(1.7, 6.4, -1.25); g.add(cap);
    chimneys.push(new THREE.Vector3(1.7, 6.55, -1.25).applyAxisAngle(new THREE.Vector3(0, 1, 0), rotY).add(g.position));
    // cửa vòm gỗ
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.32, 2.1, 0.18), logMat);
    door.position.set(0, 1.62, 2.52); g.add(door);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.52, 2.25, 0.12), new THREE.MeshStandardMaterial({ color: 0x3a2614, roughness: 0.9 }));
    frame.position.set(0, 1.65, 2.48); g.add(frame);
    // cửa sổ phát sáng + bậu cửa
    const winMat = new THREE.MeshStandardMaterial({ color: 0xffd284, emissive: 0xff9d30, emissiveIntensity: 0.95, roughness: 0.28 });
    [-2.05, 2.05].forEach((wx) => {
      const w = new THREE.Mesh(new THREE.BoxGeometry(0.96, 1.0, 0.14), winMat); w.position.set(wx, 2.25, 2.52); g.add(w);
      const sill = new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.14, 0.28), logMat); sill.position.set(wx, 1.7, 2.6); g.add(sill);
      const wb = new THREE.Mesh(new THREE.BoxGeometry(0.96, 1.0, 0.14), winMat); wb.position.set(wx, 2.25, -2.52); g.add(wb);
    });
    // đèn treo đung đưa trước cửa
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.9), new THREE.MeshStandardMaterial({ color: 0x262630, metalness: 0.8, roughness: 0.35 }));
    arm.position.set(1.25, 2.95, 2.8); g.add(arm);
    const lanPiv = new THREE.Group(); lanPiv.position.set(1.25, 2.9, 3.15);
    const lan = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), new THREE.MeshBasicMaterial({ color: signColor }));
    lan.position.y = -0.35; lanPiv.add(lan); g.add(lanPiv); lanterns.push({ obj: lanPiv, phase: rng() * 10 });
    const pl = new THREE.PointLight(0xffb454, 9, 13, 1.7); pl.position.set(0, 2.7, 3.3); g.add(pl);
    nightLights.push({ light: pl, base: 9, fl: 0.35 });
    // mái hiên lò rèn Borin
    if (isForge) {
      const forgeGlow = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.45, 1.1), new THREE.MeshBasicMaterial({ color: 0xff6218 }));
      forgeGlow.position.set(3.4, 0.9, 1.5); g.add(forgeGlow);
      const fp = new THREE.PointLight(0xff6218, 12, 10, 1.6); fp.position.set(3.4, 1.5, 1.5); g.add(fp);
      dungeonLights.push({ light: fp, base: 12, fl: 1.0 });
    }
    scene.add(g); addCol(hx, hz, 3.8);
  }
  makeHouse(-18.5, -1.0, Math.atan2(VILLAGE.x + 18.5, VILLAGE.z + 1.0), 0x8f382e, 0xb87cff);      // Aldric
  makeHouse(3.0, -2.0, Math.atan2(VILLAGE.x - 3.0, VILLAGE.z + 2.0), 0x3b5e8a, 0xd8dee8, true);   // Borin Forge
  makeHouse(-17.8, 16.5, Math.atan2(VILLAGE.x + 17.8, VILLAGE.z - 16.5), 0x4f7d3a, 0x62f094);     // Mira
  makeHouse(4.0, 16.5, Math.atan2(VILLAGE.x - 4.0, VILLAGE.z - 16.5), 0x8e692c, 0xf6c95b);        // Inn

  const anvil = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.72, 0.58), new THREE.MeshStandardMaterial({ color: 0x3a3d4a, metalness: 0.88, roughness: 0.25 }));
  anvil.position.set(1.8, 0.36, 2.0); anvil.castShadow = true; scene.add(anvil); addCol(1.8, 2.0, 0.75);
  const well = new THREE.Group(); well.position.set(-6.5, 0, 16.8);
  const wr = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.4, 1.05, 18), stoneMat); wr.position.y = 0.52; wr.castShadow = true; wr.receiveShadow = true; well.add(wr);
  const ww = new THREE.Mesh(new THREE.CircleGeometry(0.98, 18), new THREE.MeshStandardMaterial({ color: 0x266c96, roughness: 0.12, metalness: 0.4 })); ww.rotation.x = -Math.PI / 2; ww.position.y = 0.9; well.add(ww);
  [-1.08, 1.08].forEach((px) => { const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.35, 0.16), logMat); post.position.set(px, 1.5, 0); post.castShadow = true; well.add(post); });
  const wRoof = new THREE.Mesh(new THREE.ConeGeometry(1.82, 1.05, 4), new THREE.MeshStandardMaterial({ color: 0x6f4324, normalMap: tex.roofNormal, roughness: 0.8 }));
  wRoof.position.y = 3.0; wRoof.rotation.y = Math.PI / 4; wRoof.castShadow = true; well.add(wRoof);
  scene.add(well); addCol(-6.5, 16.8, 1.5);

  function makeLamp(lx, lz, intensity = 11) {
    const g = new THREE.Group(); g.position.set(lx, getHeight(lx, lz), lz);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.16, 3.25, 8), new THREE.MeshStandardMaterial({ color: 0x35302c, metalness: 0.35, roughness: 0.78 }));
    pole.position.y = 1.62; pole.castShadow = true; g.add(pole);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.1, 0.1), new THREE.MeshStandardMaterial({ color: 0x2e2a26 })); arm.position.set(0.32, 3.15, 0); g.add(arm);
    const bulb = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), new THREE.MeshBasicMaterial({ color: 0xffe49e })); bulb.position.set(0.62, 2.88, 0); g.add(bulb);
    const pl = new THREE.PointLight(0xffb858, intensity, 16, 1.65); pl.position.set(0.62, 2.75, 0); g.add(pl);
    nightLights.push({ light: pl, base: intensity, fl: 0.45 }); scene.add(g); addCol(lx, lz, 0.36);
  }
  [[-13, 4], [-3, 4], [-13, 12], [-3, 12], [5, -6], [13, -14], [21, -22]].forEach(([x, z]) => makeLamp(x, z, x > 4 ? 12 : 10));

  // 6) PHẾ TÍCH CỔ BỜ TÂY BẮC HỒ LAM (Cổ vật đá nhiệm vụ Rowan!)
  const ruinMat = new THREE.MeshStandardMaterial({ color: 0x7a7f86, map: tex.cobbleMap, normalMap: tex.cobbleNormal, roughness: 0.92 });
  const rPlaza = new THREE.Mesh(new THREE.CylinderGeometry(8.2, 8.8, 0.3, 12), ruinMat);
  rPlaza.position.set(RUINS.x, getHeight(RUINS.x, RUINS.z), RUINS.z); rPlaza.receiveShadow = true; scene.add(rPlaza);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + 0.3;
    const px = RUINS.x + Math.cos(a) * 6.8, pz = RUINS.z + Math.sin(a) * 6.8;
    const ph = 3.2 + hash2(i, 9, 4) * 3.4;
    const pil = new THREE.Mesh(new THREE.BoxGeometry(1.15, ph, 1.15), ruinMat);
    pil.position.set(px, getHeight(px, pz) + ph / 2, pz); pil.rotation.set((rng() - 0.5) * 0.08, -a, (rng() - 0.5) * 0.08);
    pil.castShadow = true; pil.receiveShadow = true; scene.add(pil); addCol(px, pz, 0.88);
  }
  [
    [RUINS.x - 4.2, RUINS.z + 2.5], [RUINS.x + 3.8, RUINS.z - 3.6], [RUINS.x - 1.0, RUINS.z - 5.2],
  ].forEach(([rx, rz]) => {
    const g = new THREE.Group(); g.position.set(rx, getHeight(rx, rz), rz);
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.6, 0.9, 8), ruinMat); ped.position.y = 0.45; ped.castShadow = true; g.add(ped);
    const cry = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), new THREE.MeshBasicMaterial({ color: 0x52c8ff }));
    cry.position.y = 1.45; g.add(cry);
    const pl = new THREE.PointLight(0x52c8ff, 9, 9, 1.6); pl.position.y = 1.6; g.add(pl);
    scene.add(g); relics.push({ x: rx, z: rz, mesh: g, crystal: cry, taken: false });
  });

  // 7) HẦM NGỤC TRO TÀN & ĐẤU TRƯỜNG BOSS (ĐÔNG BẮC)
  const cryptMat = new THREE.MeshStandardMaterial({ map: tex.dungeonMap, normalMap: tex.dungeonNormal, normalScale: new THREE.Vector2(1.4, 1.4), roughness: 0.84, metalness: 0.14 });
  const pillarMat = new THREE.MeshStandardMaterial({ color: 0x3e3a4a, map: tex.dungeonMap, normalMap: tex.dungeonNormal, roughness: 0.86, metalness: 0.12 });
  const arenaFloor = new THREE.Mesh(new THREE.CylinderGeometry(ARENA.r + 1.6, ARENA.r + 2.8, 0.36, 48), cryptMat);
  arenaFloor.position.set(ARENA.x, 1.88, ARENA.z); arenaFloor.receiveShadow = true; scene.add(arenaFloor);
  const runeCircle = new THREE.Mesh(new THREE.PlaneGeometry(18.5, 18.5), new THREE.MeshBasicMaterial({ map: tex.runeMap, transparent: true, opacity: 0.94, depthWrite: false, blending: THREE.AdditiveBlending }));
  runeCircle.rotation.x = -Math.PI / 2; runeCircle.position.set(ARENA.x, 2.08, ARENA.z); scene.add(runeCircle);

  // Cổng đá vòm khổng lồ
  const gateG = new THREE.Group(); gateG.position.set(GATE.x, getHeight(GATE.x, GATE.z), GATE.z); gateG.rotation.y = Math.PI / 4;
  [-4.2, 4.2].forEach((gx) => {
    const colM = new THREE.Mesh(new THREE.BoxGeometry(2.3, 9.2, 2.4), pillarMat); colM.position.set(gx, 4.4, 0); colM.castShadow = true; colM.receiveShadow = true; gateG.add(colM);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.85, 2.8), pillarMat); cap.position.set(gx, 9.1, 0); gateG.add(cap);
  });
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(11.8, 2.0, 2.6), pillarMat); lintel.position.set(0, 9.5, 0); lintel.castShadow = true; gateG.add(lintel);
  const archGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.75, 0), new THREE.MeshBasicMaterial({ color: 0xff7a2e })); archGem.position.set(0, 9.5, 1.45); gateG.add(archGem);
  scene.add(gateG);
  const gxo = Math.cos(Math.PI / 4) * 4.2, gzo = -Math.sin(Math.PI / 4) * 4.2;
  addCol(GATE.x + gxo, GATE.z + gzo, 1.6); addCol(GATE.x - gxo, GATE.z - gzo, 1.6);

  function makeBrazier(bx, bz, by) {
    const bg = new THREE.Group(); bg.position.set(bx, by, bz);
    const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.58, 1.4, 8), new THREE.MeshStandardMaterial({ color: 0x262630, metalness: 0.85, roughness: 0.3 }));
    stand.position.y = 0.68; stand.castShadow = true; bg.add(stand);
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.88, 0.45, 0.58, 8), new THREE.MeshStandardMaterial({ color: 0x383846, metalness: 0.82, roughness: 0.28 }));
    bowl.position.y = 1.48; bg.add(bowl);
    const fl = makeFlameCluster(0.82); fl.position.y = 1.7; bg.add(fl); flames.push({ obj: fl, phase: rng() * 10, base: 0.82 });
    const pt = new THREE.PointLight(0xff7d30, 22, 24, 1.55); pt.position.y = 2.7; bg.add(pt); dungeonLights.push({ light: pt, base: 22, fl: 1.0 });
    scene.add(bg);
  }
  const b1 = new THREE.Vector3(-4.8, 0, 2.5).applyAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 4);
  const b2 = new THREE.Vector3(4.8, 0, 2.5).applyAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 4);
  makeBrazier(GATE.x + b1.x, GATE.z + b1.z, getHeight(GATE.x + b1.x, GATE.z + b1.z));
  makeBrazier(GATE.x + b2.x, GATE.z + b2.z, getHeight(GATE.x + b2.x, GATE.z + b2.z));
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * TAU;
    const px = ARENA.x + Math.cos(a) * (ARENA.r + 0.4), pz = ARENA.z + Math.sin(a) * (ARENA.r + 0.4);
    if (Math.hypot(px - GATE.x, pz - GATE.z) < 9.5) continue;
    const ph = 6.2 + hash2(i, 3, 7) * 2.5;
    const pil = new THREE.Mesh(new THREE.BoxGeometry(1.65, ph, 1.65), pillarMat);
    pil.position.set(px, 1.9 + ph / 2, pz); pil.rotation.y = -a; pil.castShadow = true; pil.receiveShadow = true; scene.add(pil); addCol(px, pz, 1.2);
    if (i % 2 === 0) makeBrazier(ARENA.x + Math.cos(a) * (ARENA.r - 2.0), ARENA.z + Math.sin(a) * (ARENA.r - 2.0), 2.0);
    if (i % 3 === 0) {
      const ban = new THREE.Mesh(new THREE.PlaneGeometry(1.25, 3.1), new THREE.MeshStandardMaterial({ color: 0x821822, side: THREE.DoubleSide, roughness: 0.9 }));
      ban.position.set(ARENA.x + Math.cos(a) * (ARENA.r - 0.65), 1.9 + ph * 0.62, ARENA.z + Math.sin(a) * (ARENA.r - 0.65));
      ban.rotation.y = -a + Math.PI / 2; scene.add(ban); banners.push({ mesh: ban, phase: i * 1.1 });
    }
  }

  // 8) CẦU TÀU GỖ NỐI BỜ ĐÔNG HỒ LAM (cọc cắm sâu đáy hồ, không lơ lửng!)
  const brg = new THREE.Group(); brg.position.set(-28.0, WATER_Y + 0.52, 10.6); brg.rotation.y = 0.06;
  const deck = new THREE.Mesh(new THREE.BoxGeometry(11.8, 0.28, 3.0), logMat); deck.castShadow = true; deck.receiveShadow = true; brg.add(deck);
  for (let px = -5.4; px <= 5.5; px += 1.08) {
    const plank = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.08, 3.12), logMat);
    plank.position.set(px, 0.14, 0); plank.receiveShadow = true; brg.add(plank);
  }
  [-1.32, 1.32].forEach((rz) => {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.16, 0.16), logMat); rail.position.set(0, 0.96, rz); brg.add(rail);
    for (let px = -5.2; px <= 5.3; px += 2.6) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.15, 0.22), logMat); post.position.set(px, 0.45, rz); brg.add(post);
      const pile = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 3.2, 7), logMat); pile.position.set(px, -1.55, rz); brg.add(pile);
    }
  });
  const pierGlow = new THREE.Mesh(new THREE.OctahedronGeometry(0.2, 0), new THREE.MeshBasicMaterial({ color: 0xffd27a }));
  pierGlow.position.set(-5.2, 1.32, 1.32); brg.add(pierGlow);
  const pierPt = new THREE.PointLight(0xffb454, 8, 12, 1.6); pierPt.position.set(-5.2, 1.4, 1.32); brg.add(pierPt);
  nightLights.push({ light: pierPt, base: 8, fl: 0.35 });
  scene.add(brg);

  // 9) CÂY CỐI HỮU CƠ VỚI TÁN LÁ ALPHA-CUTOUT & VỎ CÂY NORMAL MAP (CHÂN THỰC HƠN HẲN!)
  const trunkMat = new THREE.MeshStandardMaterial({ map: tex.barkMap, normalMap: tex.barkNormal, normalScale: new THREE.Vector2(1.4, 1.4), roughness: 0.96 });
  const deadMat = new THREE.MeshStandardMaterial({ color: 0x3f3630, normalMap: tex.barkNormal, roughness: 0.98 });
  const leafTints = [0x3d6e2e, 0x4b7f36, 0x628032, 0xa8822f].map((c) => new THREE.MeshStandardMaterial({
    color: c, map: tex.leafMap, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.86,
  }));
  const swampLeafMat = new THREE.MeshStandardMaterial({ color: 0x2d5440, map: tex.leafMap, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.9 });
  const pineLeafMat = new THREE.MeshStandardMaterial({ color: 0x2d5932, map: tex.pineMap, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.88 });
  const cardGeo = new THREE.PlaneGeometry(3.8, 3.8);

  function makeTree(tx, tz, kind, scale) {
    const g = new THREE.Group(); g.position.set(tx, getHeight(tx, tz) - 0.18, tz); g.scale.setScalar(scale);
    if (kind === 'dead') {
      const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.44, 5.2, 8), deadMat); tr.position.y = 2.5; tr.castShadow = true; g.add(tr);
      [[-0.75, 3.5, 0.72, 0.2], [0.8, 3.8, -0.78, -0.15], [0.1, 4.4, 0.3, 0.65]].forEach(([bx, by, rz, rx]) => {
        const br = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.17, 2.5, 6), deadMat); br.position.set(bx, by, 0); br.rotation.set(rx, 0, rz); br.castShadow = true; g.add(br);
      });
    } else if (kind === 'pine') {
      const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.42, 6.2, 8), trunkMat); tr.position.y = 3.0; tr.castShadow = true; tr.receiveShadow = true; g.add(tr);
      for (let t = 0; t < 4; t++) {
        const y = 2.4 + t * 1.35, s = 1.35 - t * 0.24;
        for (let c = 0; c < 3; c++) {
          const card = new THREE.Mesh(cardGeo, pineLeafMat);
          card.position.y = y; card.rotation.y = (c / 3) * Math.PI + t * 0.5; card.scale.setScalar(s);
          card.castShadow = (c === 0); g.add(card);
        }
      }
    } else {
      // Thân cong nhẹ + 3 nhánh + cụm lá alpha-cutout đa hướng tạo chiều sâu tự nhiên!
      const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3((rng() - 0.5) * 0.4, 1.8, (rng() - 0.5) * 0.4), new THREE.Vector3((rng() - 0.5) * 0.3, 3.6, (rng() - 0.5) * 0.3)]);
      const tr = new THREE.Mesh(new THREE.TubeGeometry(curve, 6, 0.32, 7, false), trunkMat);
      tr.castShadow = true; tr.receiveShadow = true; g.add(tr);
      const lm = kind === 'swamp' ? swampLeafMat : leafTints[Math.floor(rng() * leafTints.length)];
      const centers = [[0, 4.4, 0, 1.25], [1.4, 3.7, 0.6, 0.95], [-1.3, 3.8, -0.7, 0.95], [0.2, 5.4, -0.3, 0.92]];
      centers.forEach(([cx, cy, cz, sc]) => {
        for (let k = 0; k < 3; k++) {
          const card = new THREE.Mesh(cardGeo, lm);
          card.position.set(cx, cy, cz);
          card.rotation.set((rng() - 0.5) * 0.6, (k / 3) * Math.PI + rng() * 0.4, (rng() - 0.5) * 0.4);
          card.scale.setScalar(sc); card.castShadow = (k === 0); g.add(card);
        }
      });
    }
    scene.add(g); addCol(tx, tz, 0.65 * scale); treeMeshes.push({ obj: g, phase: rng() * TAU });
  }
  for (let placed = 0, tries = 0; placed < 150 && tries++ < 2800;) {
    const x = (rng() - 0.5) * 142, z = (rng() - 0.5) * 142;
    const zn = getZone(x, z);
    if (zn === 4 || zn === 5 || isOnPath(x, z)) continue;
    if (Math.hypot(x - GATE.x, z - GATE.z) < 11 || Math.hypot(x - RUINS.x, z - RUINS.z) < 9.5) continue;
    if (!okSpot(x, z, 2.2)) continue;
    const kind = zn === 2 ? (rng() < 0.45 ? 'dead' : 'swamp') : zn === 3 ? 'dead' : (rng() < 0.46 ? 'pine' : 'oak');
    makeTree(x, z, kind, 0.85 + rng() * 0.6); placed++;
  }

  // Đá tảng Normal Map & Bào tử phát sáng đầm lầy
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x7a7e88, map: tex.rockDetail.map, normalMap: tex.rockDetail.normalMap, normalScale: new THREE.Vector2(1.5, 1.5), roughness: 0.9 });
  for (let i = 0, tr = 0; i < 42 && tr++ < 700;) {
    const x = (rng() - 0.5) * 138, z = (rng() - 0.5) * 138;
    if (getZone(x, z) === 4 || getZone(x, z) === 5 || isOnPath(x, z) || !okSpot(x, z, 1.6)) continue;
    const s = 0.75 + rng() * 1.25;
    const rk = new THREE.Mesh(new THREE.DodecahedronGeometry(s, 1), rockMat);
    rk.position.set(x, getHeight(x, z) + s * 0.35, z); rk.scale.set(1.2, 0.75, 1.0); rk.rotation.set(rng(), rng(), rng());
    rk.castShadow = true; rk.receiveShadow = true; scene.add(rk); addCol(x, z, s * 0.95); i++;
  }
  const sporeMat = new THREE.MeshBasicMaterial({ color: 0x62f5bc });
  for (let i = 0; i < 16; i++) {
    const x = 15 + rng() * 44, z = 15 + rng() * 44; if (!okSpot(x, z, 0.8)) continue;
    const sp = new THREE.Group(); sp.position.set(x, getHeight(x, z), z);
    const st = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.7, 6), deadMat); st.position.y = 0.35; sp.add(st);
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), sporeMat); orb.position.y = 0.78; sp.add(orb); scene.add(sp);
  }

  // 10) THẢM CỎ 3D INSTANCED MẢNH & TỰ NHIÊN (tránh hình nón sáng quá!)
  const grassBlade = new THREE.ConeGeometry(0.085, 0.48, 3); grassBlade.translate(0, 0.22, 0);
  const grassInst = new THREE.InstancedMesh(grassBlade, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.96, metalness: 0.0 }), 1800);
  const dm = new THREE.Object3D(), gc = new THREE.Color(); let gi = 0;
  for (let t = 0; t < 6000 && gi < 1800; t++) {
    const x = (rng() - 0.5) * 136, z = (rng() - 0.5) * 136;
    const zn = getZone(x, z); if (zn >= 3 || isOnPath(x, z)) continue;
    const y = getHeight(x, z); if (y < WATER_Y + 0.62) continue;
    dm.position.set(x, y, z); dm.rotation.set(0, rng() * TAU, (rng() - 0.5) * 0.34);
    const s = 0.72 + rng() * 0.78; dm.scale.set(s, s * (0.85 + rng() * 0.35), s); dm.updateMatrix();
    grassInst.setMatrixAt(gi, dm.matrix);
    if (zn === 2) gc.setRGB(0.14, 0.28 + rng() * 0.08, 0.19);
    else gc.setRGB(0.18 + rng() * 0.09, 0.34 + rng() * 0.12, 0.11);
    grassInst.setColorAt(gi, gc); gi++;
  }
  grassInst.count = gi; grassInst.instanceMatrix.needsUpdate = true; if (grassInst.instanceColor) grassInst.instanceColor.needsUpdate = true;
  grassInst.receiveShadow = true; scene.add(grassInst);

  // 11) TIA NẮNG GOD-RAYS MỀM MẠI (Shader Fresnel mờ dần ở cạnh, không cắt viền tam giác!)
  const makeRayMat = () => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { uColor: { value: new THREE.Color(0xffdfa0) }, uOpacity: { value: 0.05 } },
    vertexShader: `
      varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vN = normalize(mat3(modelMatrix) * normal);
        vV = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor; uniform float uOpacity;
      varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main() {
        float edge = pow(abs(dot(normalize(vN), normalize(vV))), 2.6);
        float vert = smoothstep(0.0, 0.28, vUv.y) * smoothstep(1.0, 0.18, vUv.y);
        float a = edge * vert * uOpacity;
        gl_FragColor = vec4(uColor, a);
      }
    `,
  });
  [[-6, 12, 7.5], [-22, 6, 6.8], [14, -14, 8.2], [44, -44, 9.5]].forEach(([rx, rz, rw]) => {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(rw, 34, 24, 1, true), makeRayMat());
    cone.position.set(rx, 15.5, rz); cone.rotation.z = -0.32; cone.rotation.x = 0.18;
    scene.add(cone); godRays.push(cone);
  });

  // 12) THÙNG GỖ PHÁ HỦY ĐƯỢC (Vật lý gỗ vỡ + rơi vàng / thuốc / nguyên liệu!)
  function makeCrate(cx, cz) {
    const y = getHeight(cx, cz);
    const m = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.05, 1.1), logMat);
    m.position.set(cx, y + 0.52, cz); m.rotation.y = rng() * TAU; m.castShadow = true; m.receiveShadow = true;
    scene.add(m); crates.push({ x: cx, z: cz, r: 0.72, mesh: m, broken: false });
  }
  [
    [-19, 10], [-22, 14], [-26, 20], [-20, 24], [-12, 26], [8, 12], [14, 18], [-26, -12], [16, -8], [24, -14],
  ].forEach(([cx, cz]) => { if (getHeight(cx, cz) > WATER_Y + 0.2) makeCrate(cx, cz); });

  // 13) CỎ HUYẾT ĐẦM LẦY
  for (let i = 0, tr = 0; i < 8 && tr++ < 600;) {
    const x = 16 + rng() * 42, z = 16 + rng() * 42;
    if (getZone(x, z) !== 2 || !okSpot(x, z, 1.2) || herbs.some((h) => Math.hypot(h.x - x, h.z - z) < 6)) continue;
    const g = new THREE.Group(); g.position.set(x, getHeight(x, z), z);
    const st = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.75, 6), new THREE.MeshStandardMaterial({ color: 0x2e6e2e })); st.position.y = 0.37; g.add(st);
    const bMat = new THREE.MeshBasicMaterial({ color: 0xff3b5c });
    [[0, 0.82, 0, 0.22], [0.22, 0.65, 0.12, 0.15], [-0.2, 0.69, -0.1, 0.16]].forEach(([bx, by, bz, br]) => { const bl = new THREE.Mesh(new THREE.OctahedronGeometry(br, 1), bMat); bl.position.set(bx, by, bz); g.add(bl); });
    const pl = new THREE.PointLight(0xff4262, 5.5, 7, 1.6); pl.position.y = 0.95; g.add(pl);
    scene.add(g); herbs.push({ x, z, mesh: g, taken: false, respawn: 0 }); i++;
  }

  // 14) RƯƠNG KHO BÁU 3D (mở nắp quay được & đặt trên đất khô)
  function makeChest(cx, cz, bias) {
    if (getHeight(cx, cz) < WATER_Y + 0.25 && getZone(cx, cz) !== 2) {
      for (let r = 1; r < 14; r++) { let ok = false; for (let a = 0; a < 8; a++) { const tx = cx + Math.cos(a * TAU / 8) * r, tz = cz + Math.sin(a * TAU / 8) * r; if (getHeight(tx, tz) >= WATER_Y + 0.4 && okSpot(tx, tz, 1)) { cx = tx; cz = tz; ok = true; break; } } if (ok) break; }
    }
    const g = new THREE.Group(); g.position.set(cx, getHeight(cx, cz), cz);
    g.rotation.y = Math.atan2(VILLAGE.x - cx, VILLAGE.z - cz);
    const gMat = new THREE.MeshStandardMaterial({ color: 0xf0c65a, metalness: 0.9, roughness: 0.22 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.74, 0.92), logMat); body.position.y = 0.37; body.castShadow = true; body.receiveShadow = true; g.add(body);
    const clasp = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.34, 0.1), gMat); clasp.position.set(0, 0.56, 0.47); g.add(clasp);
    const pivot = new THREE.Group(); pivot.position.set(0, 0.74, -0.46);
    const lid = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.4, 0.96), logMat); lid.position.set(0, 0.2, 0.46); lid.castShadow = true; pivot.add(lid);
    const trim = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.1, 0.98), gMat); trim.position.set(0, 0.04, 0.46); pivot.add(trim); g.add(pivot);
    let beacon = null;
    if (bias >= 2) {
      beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.58, 7.2, 10, 1, true), new THREE.MeshBasicMaterial({ color: 0xffcf5a, transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
      beacon.position.y = 3.6; g.add(beacon);
    }
    scene.add(g); chests.push({ x: cx, z: cz, bias, open: false, mesh: g, lidPivot: pivot, beacon, openAnim: 0 });
  }
  [
    [ARENA.x + 12, ARENA.z - 9, 3], [ARENA.x - 12, ARENA.z - 8, 2], [32, -36, 2],
    [RUINS.x + 2, RUINS.z - 1, 2], [-25, -22, 0], [-14, 42, 1], [-44, 38, 0],
    [32, 24, 1], [48, 42, 2], [18, -32, 1], [4, 34, 0], [-24, 4, 0],
  ].forEach(([cx, cz, b]) => makeChest(cx, cz, b));

  // 15) QUÁI VẬT PHÂN BỔ ĐÚNG THEO 5 VÙNG CẤP ĐỘ!
  const addSp = (type, n, znCheck, fn) => {
    for (let i = 0, tr = 0; i < n && tr++ < 1000;) {
      const p = fn(); if (!p || !okSpot(p.x, p.z, 1.3)) continue;
      if (znCheck !== null && getZone(p.x, p.z) !== znCheck) continue;
      if (spawns.some((s) => Math.hypot(s.x - p.x, s.z - p.z) < 4.5)) continue;
      spawns.push({ type, x: p.x, z: p.z }); i++;
    }
  };
  // Vùng 0: Đồng Cỏ & Rìa Rừng (Lv 1-3)
  addSp('slime_green', 10, 0, () => { const a = rng() * TAU, d = 18 + rng() * 10; return { x: VILLAGE.x + Math.cos(a) * d, z: VILLAGE.z + Math.sin(a) * d }; });
  addSp('slime_ash', 8, 0, () => { const a = rng() * TAU, d = 20 + rng() * 9; return { x: VILLAGE.x + Math.cos(a) * d, z: VILLAGE.z + Math.sin(a) * d }; });
  // Vùng 1: Rừng Sâu & Phế Tích (Lv 4-7)
  addSp('wolf', 10, 1, () => ({ x: -62 + rng() * 72, z: -56 + rng() * 108 }));
  addSp('shadow_wolf', 6, 1, () => ({ x: -62 + rng() * 48, z: -56 + rng() * 72 }));
  spawns.push({ type: 'moss_golem', x: RUINS.x + 1, z: RUINS.z + 4 });
  // Vùng 2: Đầm Lầy Sương Độc (Lv 8-11)
  addSp('bat', 8, 2, () => ({ x: 14 + rng() * 46, z: 14 + rng() * 46 }));
  addSp('poison_slime', 7, 2, () => ({ x: 14 + rng() * 46, z: 14 + rng() * 46 }));
  addSp('blood_bat', 5, 2, () => ({ x: 24 + rng() * 38, z: 24 + rng() * 38 }));
  spawns.push({ type: 'swamp_witch', x: 34, z: 34 });
  spawns.push({ type: 'swamp_witch', x: 46, z: 26 });
  // Vùng 3: Cao Nguyên Tro (Lv 12-14)
  addSp('skeleton', 6, 3, () => ({ x: 16 + rng() * 42, z: -58 + rng() * 40 }));
  addSp('skeleton_knight', 6, 3, () => ({ x: 16 + rng() * 42, z: -58 + rng() * 40 }));
  spawns.push({ type: 'ash_golem', x: 28, z: -42 });
  spawns.push({ type: 'ash_golem', x: 40, z: -22 });
  // Vùng 4: Hầm Ngục Tro Tàn / Boss (Lv 15-16)
  spawns.push({ type: 'ash_knight', x: ARENA.x - 8, z: ARENA.z + 6 });
  spawns.push({ type: 'ash_knight', x: ARENA.x + 8, z: ARENA.z + 6 });
  spawns.push({ type: 'boss', x: ARENA.x, z: ARENA.z - 2 });

  // 16) NỀN BẢN ĐỒ
  const mapRes = 180;
  const miniBase = document.createElement('canvas'); miniBase.width = mapRes; miniBase.height = mapRes;
  const mg = miniBase.getContext('2d');
  for (let py = 0; py < mapRes; py++) for (let px = 0; px < mapRes; px++) {
    const x = (px / mapRes) * WORLD_SIZE - WORLD_HALF, z = (py / mapRes) * WORLD_SIZE - WORLD_HALF;
    const h = getHeight(x, z), zn = getZone(x, z);
    let c = '#427035';
    if (zn === 4) c = '#453b54';
    else if (zn === 3) c = '#54463f';
    else if (isOnPath(x, z)) c = '#a48155';
    else if (h < WATER_Y) c = zn === 2 ? '#29574b' : '#256092';
    else if (zn === 2) c = '#294d3b';
    else if (zn === 1) c = '#30572b';
    else if (h > 4.5) c = '#625e6b';
    else if (h < WATER_Y + 0.45) c = '#c9b17b';
    mg.fillStyle = c; mg.fillRect(px, py, 1, 1);
  }
  const miniFog = document.createElement('canvas'); miniFog.width = mapRes; miniFog.height = mapRes;
  const explored = new Uint8Array(mapRes * mapRes);

  // 17) HẠT MÔI TRƯỜNG (đom đóm, phấn hoa, sương độc, tàn lửa tro)
  const ambCount = 300;
  const ambGeo = new THREE.BufferGeometry();
  const ambPos = new Float32Array(ambCount * 3), ambCol = new Float32Array(ambCount * 3);
  for (let i = 0; i < ambCount; i++) {
    ambPos[i * 3] = (rng() - 0.5) * 120; ambPos[i * 3 + 1] = 0.6 + rng() * 7; ambPos[i * 3 + 2] = (rng() - 0.5) * 120;
    ambCol[i * 3] = 1; ambCol[i * 3 + 1] = 0.9; ambCol[i * 3 + 2] = 0.55;
  }
  ambGeo.setAttribute('position', new THREE.BufferAttribute(ambPos, 3));
  ambGeo.setAttribute('color', new THREE.BufferAttribute(ambCol, 3));
  const ambPoints = new THREE.Points(ambGeo, new THREE.PointsMaterial({ size: 0.55, map: tex.glowMap, transparent: true, opacity: 0.78, depthWrite: false, blending: THREE.AdditiveBlending, vertexColors: true }));
  scene.add(ambPoints);

  return {
    terrain, water, runeCircle, grassInst, ambPoints, godRays,
    colliders, treeMeshes, flames, banners, lanterns, nightLights, dungeonLights,
    chests, herbs, relics, crates, chimneys, spawns, npcPos,
    miniBase, miniFog, explored, mapRes,
  };
}

function makeFlameCluster(scale = 1) {
  const g = new THREE.Group();
  const f1 = new THREE.Mesh(new THREE.ConeGeometry(0.45 * scale, 1.5 * scale, 8), new THREE.MeshBasicMaterial({ color: 0xff5a18, transparent: true, opacity: 0.9 })); f1.position.y = 0.68 * scale; g.add(f1);
  const f2 = new THREE.Mesh(new THREE.ConeGeometry(0.28 * scale, 1.08 * scale, 7), new THREE.MeshBasicMaterial({ color: 0xffbe3a, transparent: true, opacity: 0.95 })); f2.position.y = 0.52 * scale; g.add(f2);
  const f3 = new THREE.Mesh(new THREE.ConeGeometry(0.16 * scale, 0.72 * scale, 6), new THREE.MeshBasicMaterial({ color: 0xfff5aa })); f3.position.y = 0.42 * scale; g.add(f3);
  return g;
}

export function revealMap(world, x, z) {
  const mr = world.mapRes, r = 13;
  const cx = Math.floor(((x + WORLD_HALF) / WORLD_SIZE) * mr), cz = Math.floor(((z + WORLD_HALF) / WORLD_SIZE) * mr);
  const mg = world.miniFog.getContext('2d');
  for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
    if (dx * dx + dz * dz > r * r) continue;
    const px = cx + dx, pz = cz + dz; if (px < 0 || pz < 0 || px >= mr || pz >= mr) continue;
    const i = pz * mr + px; if (world.explored[i]) continue;
    world.explored[i] = 1; mg.drawImage(world.miniBase, px, pz, 1, 1, px, pz, 1, 1);
  }
}
export function rebuildMapFog(world) {
  const mr = world.mapRes, mg = world.miniFog.getContext('2d');
  mg.clearRect(0, 0, mr, mr);
  for (let i = 0; i < mr * mr; i++) if (world.explored[i]) mg.drawImage(world.miniBase, i % mr, (i / mr) | 0, 1, 1, i % mr, (i / mr) | 0, 1, 1);
}
