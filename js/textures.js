'use strict';
import * as THREE from 'three';
import { hash2, fbm, lerp, clamp, TAU } from './core.js';

function makeCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function toTex(cv, rx = 1, ry = 1, srgb = true, aniso = 8) {
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  return t;
}

/* Chuyển bản đồ độ cao (Float32Array) -> Tangent-Space Normal Map chuẩn bằng Sobel */
function heightToNormal(hData, w, h, strength = 2.5) {
  const [cv, g] = makeCanvas(w, h);
  const im = g.createImageData(w, h);
  const d = im.data;
  const at = (x, y) => hData[((y + h) % h) * w + ((x + w) % w)];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const tl = at(x - 1, y - 1), l = at(x - 1, y), bl = at(x - 1, y + 1);
    const t = at(x, y - 1), b = at(x, y + 1);
    const tr = at(x + 1, y - 1), r = at(x + 1, y), br = at(x + 1, y + 1);
    const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
    const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
    let nx = -dx, ny = -dy, nz = 1;
    const inv = 1 / Math.hypot(nx, ny, nz);
    const i = (y * w + x) * 4;
    d[i] = Math.floor((nx * inv * 0.5 + 0.5) * 255);
    d[i + 1] = Math.floor((ny * inv * 0.5 + 0.5) * 255);
    d[i + 2] = Math.floor((nz * inv * 0.5 + 0.5) * 255);
    d[i + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  return cv;
}

/* Sinh cặp Albedo + Normal + Roughness cho cỏ/đá/đất có độ sắc nét cao */
function makeNoisePBR(sz, seed, colFn, roughFn, normStr, repeat) {
  const [aC, ag] = makeCanvas(sz, sz);
  const [rC, rg] = makeCanvas(sz, sz);
  const ai = ag.createImageData(sz, sz), ri = rg.createImageData(sz, sz);
  const hData = new Float32Array(sz * sz);
  for (let y = 0; y < sz; y++) for (let x = 0; x < sz; x++) {
    // tiled periodic-feel sampling via cosine wrap trick
    const nx = x / sz, ny = y / sz;
    const s1 = fbm(Math.cos(nx * TAU) * 1.4 + 3, Math.sin(ny * TAU) * 1.4 + 3, seed, 4);
    const s2 = fbm(Math.sin(nx * TAU) * 3.1 + 9, Math.cos(ny * TAU) * 3.1 + 9, seed + 13, 3);
    const gr = (hash2(x, y, seed + 7) - 0.5) * 0.14;
    const v = clamp(s1 * 0.65 + s2 * 0.35 + gr, 0, 1);
    hData[y * sz + x] = v;
    const [cr, cg, cb] = colFn(v, s1, s2);
    const i = (y * sz + x) * 4;
    ai.data[i] = clamp(cr, 0, 255); ai.data[i + 1] = clamp(cg, 0, 255); ai.data[i + 2] = clamp(cb, 0, 255); ai.data[i + 3] = 255;
    const rv = Math.floor(clamp(roughFn(v), 0, 1) * 255);
    ri.data[i] = ri.data[i + 1] = ri.data[i + 2] = rv; ri.data[i + 3] = 255;
  }
  ag.putImageData(ai, 0, 0);
  rg.putImageData(ri, 0, 0);
  const nC = heightToNormal(hData, sz, sz, normStr);
  return {
    map: toTex(aC, repeat, repeat, true),
    normalMap: toTex(nC, repeat, repeat, false),
    roughnessMap: toTex(rC, repeat, repeat, false),
  };
}

export function createTextures(maxAniso = 8) {
  const aniso = Math.min(8, maxAniso || 4);

  // 1) Đá cuội quảng trường Làng Embervale (256x256 PBR + Normal + Roughness)
  const [cobC, cg] = makeCanvas(256, 256);
  const cobH = new Float32Array(256 * 256);
  cg.fillStyle = '#2d2925'; cg.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 8; row++) {
    const off = (row % 2) * 20;
    for (let col = -1; col < 7; col++) {
      const x = col * 42 + off + 3, y = row * 32 + 3, w = 36, h = 26;
      const n = hash2(col + 10, row + 10, 41);
      cg.fillStyle = `hsl(30,7%,${40 + n * 16}%)`;
      cg.beginPath(); cg.roundRect(x, y, w, h, 5); cg.fill();
      cg.fillStyle = `rgba(255,245,225,${0.06 + n * 0.05})`;
      cg.fillRect(x + 3, y + 2, w - 6, 3);
      // rêu kẽ đá
      if (n > 0.62) { cg.fillStyle = 'rgba(72,98,52,.42)'; cg.fillRect(x - 1, y + h - 2, w + 2, 3); }
      for (let py = Math.max(0, y); py < Math.min(256, y + h); py++) {
        for (let px = Math.max(0, x); px < Math.min(256, x + w); px++) {
          const ex = Math.min(px - x, x + w - px) / 5, ey = Math.min(py - y, y + h - py) / 5;
          const bev = clamp(Math.min(ex, ey), 0, 1);
          cobH[py * 256 + px] = 0.28 + bev * (0.52 + n * 0.16) + (hash2(px, py, 3) - 0.5) * 0.07;
        }
      }
    }
  }
  const cobbleMap = toTex(cobC, 5, 5, true, aniso);
  const cobbleNormal = toTex(heightToNormal(cobH, 256, 256, 2.4), 5, 5, false, aniso);

  // 2) Đá hoa cương Hầm Ngục (tối, rêu, nứt sâu)
  const [dC, dg] = makeCanvas(256, 256);
  const dH = new Float32Array(256 * 256);
  dg.fillStyle = '#15141c'; dg.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 4; row++) {
    const off = (row % 2) * 32;
    for (let col = -1; col < 5; col++) {
      const x = col * 64 + off + 2, y = row * 64 + 2, n = hash2(col + 5, row + 5, 19);
      dg.fillStyle = `hsl(245,9%,${19 + n * 11}%)`;
      dg.beginPath(); dg.roundRect(x, y, 60, 60, 4); dg.fill();
      dg.fillStyle = 'rgba(255,235,215,.05)'; dg.fillRect(x + 4, y + 4, 52, 5);
      if (n > 0.62) {
        dg.strokeStyle = 'rgba(0,0,0,.55)'; dg.lineWidth = 2.2;
        dg.beginPath(); dg.moveTo(x + 12, y + 10); dg.lineTo(x + 28, y + 32); dg.lineTo(x + 22, y + 52); dg.stroke();
      }
      for (let py = Math.max(0, y); py < Math.min(256, y + 60); py++) {
        for (let px = Math.max(0, x); px < Math.min(256, x + 60); px++) {
          const ex = Math.min(px - x, x + 60 - px) / 5, ey = Math.min(py - y, y + 60 - py) / 5;
          dH[py * 256 + px] = 0.2 + clamp(Math.min(ex, ey), 0, 1) * 0.65 + (fbm(px / 14, py / 14, 9, 2) - 0.5) * 0.2;
        }
      }
    }
  }
  const dungeonMap = toTex(dC, 3, 3, true, aniso);
  const dungeonNormal = toTex(heightToNormal(dH, 256, 256, 4.0), 3, 3, false, aniso);

  // 3) Gỗ già có thớ + Normal
  const [wC, wg] = makeCanvas(256, 256);
  const wH = new Float32Array(256 * 256);
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
    const gr = Math.sin(y * 0.35 + fbm(x / 36, y / 18, 4, 3) * 5) * 0.5 + 0.5;
    const seam = (y % 64 < 3) ? 0.15 : 1;
    wH[y * 256 + x] = gr * 0.65 * seam + hash2(x, y, 12) * 0.1;
  }
  const wi = wg.createImageData(256, 256);
  for (let i = 0; i < 256 * 256; i++) {
    const v = wH[i];
    wi.data[i * 4] = 74 + v * 68; wi.data[i * 4 + 1] = 48 + v * 46; wi.data[i * 4 + 2] = 28 + v * 28; wi.data[i * 4 + 3] = 255;
  }
  wg.putImageData(wi, 0, 0);
  const woodMap = toTex(wC, 1, 1, true, aniso);
  const woodNormal = toTex(heightToNormal(wH, 256, 256, 2.8), 1, 1, false, aniso);

  // 4) Ngói mái nhà 3D nổi khối
  const [rC, rg] = makeCanvas(256, 256);
  const rH = new Float32Array(256 * 256);
  rg.fillStyle = '#909090'; rg.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 8; row++) {
    const off = (row % 2) * 18;
    for (let col = -1; col < 8; col++) {
      const x = col * 36 + off, y = row * 32, n = hash2(col + 8, row, 23);
      const v = Math.floor(165 + n * 75);
      rg.fillStyle = `rgb(${v},${v},${v})`;
      rg.beginPath(); rg.roundRect(x + 2, y + 1, 32, 30, [2, 2, 12, 12]); rg.fill();
      rg.strokeStyle = 'rgba(0,0,0,.42)'; rg.lineWidth = 2; rg.stroke();
      for (let py = Math.max(0, y); py < Math.min(256, y + 32); py++) {
        for (let px = Math.max(0, x + 2); px < Math.min(256, x + 34); px++) {
          const ly = (py - y) / 32;
          rH[py * 256 + px] = ly * 0.78 + n * 0.16;
        }
      }
    }
  }
  const roofMap = toTex(rC, 2, 2, true, aniso);
  const roofNormal = toTex(heightToNormal(rH, 256, 256, 4.2), 2, 2, false, aniso);

  // 5) Tường nhà trung cổ wattle-and-daub
  const [pC, pg] = makeCanvas(256, 256);
  const pH = new Float32Array(256 * 256);
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) pH[y * 256 + x] = fbm(x / 20, y / 20, 5, 3) * 0.4;
  pg.fillStyle = '#ddd0b2'; pg.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 2) for (let x = 0; x < 256; x += 2) {
    const n = (pH[y * 256 + x] - 0.2) * 48;
    pg.fillStyle = `rgb(${216 + n},${202 + n},${168 + n})`; pg.fillRect(x, y, 2, 2);
  }
  const beam = (bx, by, bw, bh) => {
    pg.fillStyle = '#4a301a'; pg.fillRect(bx, by, bw, bh);
    for (let y = by; y < Math.min(256, by + bh); y++) for (let x = bx; x < Math.min(256, bx + bw); x++) pH[y * 256 + x] = 0.92;
  };
  beam(0, 0, 256, 18); beam(0, 238, 256, 18); beam(0, 0, 18, 256); beam(238, 0, 18, 256); beam(120, 0, 16, 256); beam(0, 122, 256, 14);
  const wallMap = toTex(pC, 1, 1, true, aniso);
  const wallNormal = toTex(heightToNormal(pH, 256, 256, 3.6), 1, 1, false, aniso);

  // 6) Vỏ cây sần sùi có Normal sâu
  const [bC, bg] = makeCanvas(128, 256);
  const bH = new Float32Array(128 * 256);
  for (let y = 0; y < 256; y++) for (let x = 0; x < 128; x++) {
    bH[y * 128 + x] = fbm(x / 6, y / 28, 91, 4);
  }
  const bi = bg.createImageData(128, 256);
  for (let i = 0; i < 128 * 256; i++) {
    const v = bH[i];
    bi.data[i * 4] = 44 + v * 58; bi.data[i * 4 + 1] = 32 + v * 40; bi.data[i * 4 + 2] = 20 + v * 26; bi.data[i * 4 + 3] = 255;
  }
  bg.putImageData(bi, 0, 0);
  const barkMap = toTex(bC, 2, 1, true, aniso);
  const barkNormal = toTex(heightToNormal(bH, 128, 256, 4.5), 2, 1, false, aniso);

  // 7) Tán lá vẽ alpha-cutout chân thực (thay cho khối cầu cứng!)
  const [lfC, lfg] = makeCanvas(256, 256);
  lfg.clearRect(0, 0, 256, 256);
  for (let i = 0; i < 82; i++) {
    const a = hash2(i, 1, 61) * TAU, r = Math.sqrt(hash2(i, 2, 61)) * 84;
    const lx = 128 + Math.cos(a) * r, ly = 128 + Math.sin(a) * r;
    const s = 18 + hash2(i, 3, 61) * 18;
    const shade = 0.65 + (1 - r / 96) * 0.45 + (hash2(i, 4, 61) - 0.5) * 0.25;
    lfg.save(); lfg.translate(lx, ly); lfg.rotate(hash2(i, 5, 61) * TAU);
    lfg.fillStyle = `rgb(${Math.floor(195 * shade)},${Math.floor(215 * shade)},${Math.floor(175 * shade)})`;
    lfg.beginPath(); lfg.ellipse(0, 0, s, s * 0.56, 0, 0, TAU); lfg.fill();
    lfg.strokeStyle = `rgba(30,50,20,.28)`; lfg.lineWidth = 1.2;
    lfg.beginPath(); lfg.moveTo(-s * 0.7, 0); lfg.lineTo(s * 0.7, 0); lfg.stroke();
    lfg.restore();
  }
  const leafMap = new THREE.CanvasTexture(lfC); leafMap.colorSpace = THREE.SRGBColorSpace; leafMap.anisotropy = aniso;

  // 8) Nhánh thông dày nhiều tầng alpha-cutout chân thực
  const [pnC, png] = makeCanvas(256, 256);
  png.clearRect(0, 0, 256, 256);
  for (let i = 0; i < 165; i++) {
    const t = i / 165;
    const y = 238 - t * 212;
    const tier = Math.sin(t * Math.PI * 5) * 0.14 + 0.92;
    const span = (1 - t * 0.72) * 104 * tier;
    const side = i % 2 ? 1 : -1;
    const shade = 0.72 + t * 0.42 + (hash2(i, 7, 19) - 0.5) * 0.22;
    png.strokeStyle = `rgb(${Math.floor(88 * shade)},${Math.floor(142 * shade)},${Math.floor(82 * shade)})`;
    png.lineWidth = 7 + (1 - t) * 5;
    png.lineCap = 'round';
    png.beginPath(); png.moveTo(128, y);
    png.quadraticCurveTo(128 + side * span * 0.58, y - 10, 128 + side * span, y + 14);
    png.stroke();
  }
  for (let i = 0; i < 140; i++) {
    const t = hash2(i, 1, 77), side = i % 2 ? 1 : -1;
    const y = 232 - t * 200, span = (1 - t * 0.72) * 86 * hash2(i, 2, 77);
    const x = 128 + side * span;
    png.fillStyle = `rgb(${Math.floor(72 + t * 48)},${Math.floor(118 + t * 52)},${Math.floor(66 + t * 32)})`;
    png.beginPath(); png.ellipse(x, y + 6, 10, 4.2, side * 0.35, 0, TAU); png.fill();
  }
  const pineMap = new THREE.CanvasTexture(pnC); pineMap.colorSpace = THREE.SRGBColorSpace; pineMap.anisotropy = aniso;

  // 9) Water Normal Map cuộn 2 lớp cho sóng & phản xạ Fresnel siêu thật
  const wSize = 256;
  const watH = new Float32Array(wSize * wSize);
  for (let y = 0; y < wSize; y++) for (let x = 0; x < wSize; x++) {
    const u = (x / wSize) * TAU, v = (y / wSize) * TAU;
    watH[y * wSize + x] =
      Math.sin(u * 2 + v * 1) * 0.25 +
      Math.cos(u * 3 - v * 2) * 0.2 +
      Math.sin(u * 5 + v * 4) * 0.12 +
      Math.cos(u * 8 - v * 6) * 0.06 + 0.5;
  }
  const waterNormal = toTex(heightToNormal(watH, wSize, wSize, 2.2), 12, 12, false, aniso);

  // 10) Terrain splat noise textures (Cỏ, Vách đá, Cát)
  const grassDetail = makeNoisePBR(256, 17, (v) => [72 + v * 58, 108 + v * 64, 42 + v * 34], (v) => 0.85 + v * 0.12, 2.4, 24);
  const rockDetail = makeNoisePBR(256, 53, (v) => [74 + v * 62, 72 + v * 58, 76 + v * 56], (v) => 0.78 + v * 0.18, 4.4, 18);

  // 11) Vòng rune phát sáng sân đấu Boss
  const [rnC, rng] = makeCanvas(512, 512);
  rng.clearRect(0, 0, 512, 512);
  rng.save(); rng.translate(256, 256);
  const gr = rng.createRadialGradient(0, 0, 30, 0, 0, 244);
  gr.addColorStop(0, 'rgba(255,140,48,.42)'); gr.addColorStop(0.65, 'rgba(255,95,28,.16)'); gr.addColorStop(1, 'rgba(255,70,20,0)');
  rng.fillStyle = gr; rng.beginPath(); rng.arc(0, 0, 244, 0, TAU); rng.fill();
  rng.strokeStyle = '#ffa24a'; rng.lineWidth = 8; rng.shadowColor = '#ff6a22'; rng.shadowBlur = 22;
  rng.beginPath(); rng.arc(0, 0, 224, 0, TAU); rng.stroke();
  rng.lineWidth = 4; rng.beginPath(); rng.arc(0, 0, 180, 0, TAU); rng.stroke();
  rng.beginPath(); rng.arc(0, 0, 118, 0, TAU); rng.stroke();
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    rng.beginPath(); rng.moveTo(Math.cos(a) * 118, Math.sin(a) * 118); rng.lineTo(Math.cos(a) * 224, Math.sin(a) * 224); rng.stroke();
    rng.save(); rng.rotate(a + Math.PI / 12);
    rng.beginPath(); rng.moveTo(192, -10); rng.lineTo(210, 0); rng.lineTo(192, 10); rng.stroke();
    rng.restore();
  }
  rng.restore();
  const runeMap = new THREE.CanvasTexture(rnC); runeMap.colorSpace = THREE.SRGBColorSpace;

  // 12) Soft glow & volumetric smoke sprites
  const [gC, gg] = makeCanvas(64, 64);
  const ggr = gg.createRadialGradient(32, 32, 0, 32, 32, 32);
  ggr.addColorStop(0, 'rgba(255,255,255,1)'); ggr.addColorStop(0.32, 'rgba(255,244,210,.65)'); ggr.addColorStop(1, 'rgba(255,200,120,0)');
  gg.fillStyle = ggr; gg.fillRect(0, 0, 64, 64);
  const glowMap = new THREE.CanvasTexture(gC);

  const [smC, smg] = makeCanvas(64, 64);
  const sgr = smg.createRadialGradient(32, 32, 2, 32, 32, 31);
  sgr.addColorStop(0, 'rgba(220,218,214,.65)'); sgr.addColorStop(0.55, 'rgba(180,178,176,.28)'); sgr.addColorStop(1, 'rgba(160,160,160,0)');
  smg.fillStyle = sgr; smg.fillRect(0, 0, 64, 64);
  const smokeMap = new THREE.CanvasTexture(smC);

  return {
    cobbleMap, cobbleNormal, dungeonMap, dungeonNormal,
    woodMap, woodNormal, roofMap, roofNormal, wallMap, wallNormal,
    barkMap, barkNormal, leafMap, pineMap, waterNormal,
    grassDetail, rockDetail, runeMap, glowMap, smokeMap,
  };
}

/* ===== Bầu trời 3D Shader (Rayleigh/Mie, mây FBM trôi, mặt trời/trăng, ngân hà & sao) ===== */
export function createSkyDome() {
  const geo = new THREE.SphereGeometry(260, 40, 24);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTop: { value: new THREE.Color(0x1f4b8c) },
      uMid: { value: new THREE.Color(0x6394c9) },
      uHorizon: { value: new THREE.Color(0xf4c992) },
      uSunDir: { value: new THREE.Vector3(0.45, 0.42, -0.78).normalize() },
      uSunCol: { value: new THREE.Color(0xffe6b0) },
      uCloudCol: { value: new THREE.Color(0xfff0dd) },
      uStars: { value: 0.0 },
      uTime: { value: 0.0 },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: `
      uniform vec3 uTop, uMid, uHorizon, uSunDir, uSunCol, uCloudCol;
      uniform float uStars, uTime;
      varying vec3 vDir;
      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }
      float vnoise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash21(i), hash21(i + vec2(1, 0)), u.x), mix(hash21(i + vec2(0, 1)), hash21(i + vec2(1, 1)), u.x), u.y);
      }
      float fbm(vec2 p) {
        float v = 0.0, a = 0.5;
        for (int i = 0; i < 4; i++) { v += a * vnoise(p); p *= 2.03; a *= 0.5; }
        return v;
      }
      float hash3(vec3 p) {
        p = fract(p * 0.3183099 + 0.1); p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }
      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y, 0.0, 1.0);
        vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.25, h));
        col = mix(col, uTop, smoothstep(0.22, 0.85, h));
        vec3 sun = normalize(uSunDir);
        float sd = max(dot(d, sun), 0.0);
        col += uSunCol * pow(sd, 10.0) * 0.42;
        col += uSunCol * pow(sd, 260.0) * 1.85;
        // Mây FBM trôi mềm theo gió
        if (d.y > 0.03) {
          vec2 cuv = d.xz / (d.y + 0.18) * 1.35 + vec2(uTime * 0.012, uTime * 0.006);
          float cl = fbm(cuv);
          float mask = smoothstep(0.47, 0.78, cl) * smoothstep(0.03, 0.22, d.y);
          vec3 ccol = mix(uCloudCol * 0.72, uCloudCol + uSunCol * 0.45 * pow(sd, 4.0), smoothstep(0.48, 0.82, cl));
          col = mix(col, ccol, mask * 0.62);
        }
        // Dải Ngân Hà & Sao ban đêm
        if (uStars > 0.01 && h > 0.04) {
          float mw = exp(-pow(d.x * 0.8 + d.z * 0.5 - 0.15, 2.0) * 12.0);
          col += vec3(0.14, 0.18, 0.32) * mw * uStars * smoothstep(0.05, 0.4, h);
          vec3 grid = floor(d * 210.0);
          float r = hash3(grid);
          if (r > 0.9962) {
            float tw = 0.6 + 0.4 * sin(uTime * 3.2 + r * 220.0);
            col += vec3(0.9, 0.94, 1.0) * uStars * tw * smoothstep(0.04, 0.32, h) * 1.35;
          }
        }
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  return new THREE.Mesh(geo, mat);
}

/* Tạo Environment Map IBL động từ Sky Dome để kim loại/nước phản chiếu chân thực */
export function bakeSkyEnv(renderer, skyMesh) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envScene = new THREE.Scene();
  const clone = new THREE.Mesh(skyMesh.geometry, skyMesh.material);
  envScene.add(clone);
  const rt = pmrem.fromScene(envScene, 0.04);
  pmrem.dispose();
  return rt.texture;
}
