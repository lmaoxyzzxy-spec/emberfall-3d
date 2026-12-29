'use strict';
import * as THREE from 'three';
import { hash2, fbm, TAU } from './core.js';

function makeCanvas(w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}
function toTex(cv, rx = 1, ry = 1, srgb = true) {
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function createTextures() {
  // Đá lát quảng trường / hầm ngục + bump
  const [cobC, cg] = makeCanvas(256, 256);
  const [cobB, cb] = makeCanvas(256, 256);
  cg.fillStyle = '#332f2b'; cg.fillRect(0, 0, 256, 256);
  cb.fillStyle = '#202020'; cb.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 8; row++) {
    const off = (row % 2) * 20;
    for (let col = -1; col < 7; col++) {
      const x = col * 42 + off + 3, y = row * 32 + 3, w = 36, h = 26;
      const n = hash2(col + 10, row + 10, 41);
      const l = 42 + n * 16;
      cg.fillStyle = `hsl(30,9%,${l}%)`;
      cg.beginPath(); cg.roundRect(x, y, w, h, 6); cg.fill();
      cg.fillStyle = 'rgba(255,245,220,.09)';
      cg.fillRect(x + 3, y + 2, w - 6, 4);
      const bl = Math.floor(165 + n * 75);
      cb.fillStyle = `rgb(${bl},${bl},${bl})`;
      cb.beginPath(); cb.roundRect(x, y, w, h, 6); cb.fill();
    }
  }
  const cobbleMap = toTex(cobC, 2, 2, true);
  const cobbleBump = toTex(cobB, 2, 2, false);

  // Đá hầm ngục tối hơn
  const [dC, dg] = makeCanvas(256, 256);
  dg.fillStyle = '#181820'; dg.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 4; row++) {
    const off = (row % 2) * 32;
    for (let col = -1; col < 5; col++) {
      const x = col * 64 + off + 2, y = row * 64 + 2, n = hash2(col + 5, row + 5, 19);
      dg.fillStyle = `hsl(245,10%,${22 + n * 8}%)`;
      dg.beginPath(); dg.roundRect(x, y, 60, 60, 4); dg.fill();
      dg.fillStyle = 'rgba(255,240,220,.05)'; dg.fillRect(x + 4, y + 4, 52, 4);
      if (n > 0.68) {
        dg.strokeStyle = 'rgba(0,0,0,.45)'; dg.lineWidth = 2;
        dg.beginPath(); dg.moveTo(x + 12, y + 10); dg.lineTo(x + 28, y + 32); dg.lineTo(x + 22, y + 52); dg.stroke();
      }
    }
  }
  const dungeonMap = toTex(dC, 3, 3, true);

  // Gỗ ván
  const [wC, wg] = makeCanvas(128, 128);
  wg.fillStyle = '#6c492a'; wg.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y++) {
    const v = Math.sin(y * 0.45) * 6 + (hash2(1, y, 7) - 0.5) * 14;
    wg.fillStyle = `rgb(${108 + v},${72 + v * 0.7},${42 + v * 0.5})`; wg.fillRect(0, y, 128, 1);
  }
  for (let y = 0; y < 128; y += 32) { wg.fillStyle = 'rgba(0,0,0,.35)'; wg.fillRect(0, y, 128, 2); }
  const woodMap = toTex(wC, 1, 1, true);

  // Ngói mái nhà
  const [rC, rg] = makeCanvas(128, 128);
  const [rB, rb] = makeCanvas(128, 128);
  rg.fillStyle = '#c8c8c8'; rg.fillRect(0, 0, 128, 128);
  rb.fillStyle = '#808080'; rb.fillRect(0, 0, 128, 128);
  for (let row = 0; row < 8; row++) {
    const off = (row % 2) * 10;
    for (let col = -1; col < 8; col++) {
      const x = col * 20 + off, y = row * 16, n = hash2(col + 8, row, 23);
      const v = Math.floor(175 + n * 65);
      rg.fillStyle = `rgb(${v},${v},${v})`;
      rg.beginPath(); rg.roundRect(x + 1, y + 1, 18, 15, [2, 2, 7, 7]); rg.fill();
      rg.strokeStyle = 'rgba(0,0,0,.35)'; rg.lineWidth = 1.5; rg.stroke();
      const b = Math.floor(140 + n * 95);
      rb.fillStyle = `rgb(${b},${b},${b})`;
      rb.beginPath(); rb.roundRect(x + 1, y + 1, 18, 15, [2, 2, 7, 7]); rb.fill();
    }
  }
  const roofMap = toTex(rC, 2, 2, true);
  const roofBump = toTex(rB, 2, 2, false);

  // Tường nhà gỗ khung plaster
  const [pC, pg] = makeCanvas(128, 128);
  pg.fillStyle = '#dfd0ad'; pg.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 2) for (let x = 0; x < 128; x += 2) {
    const n = (hash2(x, y, 5) - 0.5) * 14;
    pg.fillStyle = `rgba(${210 + n},${194 + n},${156 + n},.35)`; pg.fillRect(x, y, 2, 2);
  }
  pg.fillStyle = '#4f351d';
  pg.fillRect(0, 0, 128, 10); pg.fillRect(0, 118, 128, 10);
  pg.fillRect(0, 0, 10, 128); pg.fillRect(118, 0, 10, 128);
  pg.fillRect(59, 0, 10, 128); pg.fillRect(0, 62, 128, 7);
  const wallMap = toTex(pC, 1, 1, true);

  // Vỏ cây
  const [bC, bg] = makeCanvas(128, 128);
  bg.fillStyle = '#4f3520'; bg.fillRect(0, 0, 128, 128);
  for (let x = 0; x < 128; x += 3) {
    const n = hash2(x, 1, 91);
    bg.fillStyle = n > 0.5 ? 'rgba(98,68,42,.55)' : 'rgba(40,26,14,.55)';
    bg.fillRect(x, 0, 3, 128);
  }
  const barkMap = toTex(bC, 2, 1, true);

  // Vòng rune phát sáng trên sân đấu boss
  const [rnC, rng] = makeCanvas(512, 512);
  rng.clearRect(0, 0, 512, 512);
  rng.save(); rng.translate(256, 256);
  const gr = rng.createRadialGradient(0, 0, 40, 0, 0, 240);
  gr.addColorStop(0, 'rgba(255,140,50,.35)'); gr.addColorStop(0.65, 'rgba(255,95,30,.12)'); gr.addColorStop(1, 'rgba(255,80,20,0)');
  rng.fillStyle = gr; rng.beginPath(); rng.arc(0, 0, 240, 0, TAU); rng.fill();
  rng.strokeStyle = '#ff9842'; rng.lineWidth = 8; rng.shadowColor = '#ff6a22'; rng.shadowBlur = 18;
  rng.beginPath(); rng.arc(0, 0, 224, 0, TAU); rng.stroke();
  rng.lineWidth = 4; rng.beginPath(); rng.arc(0, 0, 180, 0, TAU); rng.stroke();
  rng.beginPath(); rng.arc(0, 0, 118, 0, TAU); rng.stroke();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    rng.beginPath(); rng.moveTo(Math.cos(a) * 118, Math.sin(a) * 118); rng.lineTo(Math.cos(a) * 224, Math.sin(a) * 224); rng.stroke();
    rng.save(); rng.rotate(a + Math.PI / 8);
    rng.beginPath(); rng.moveTo(194, -10); rng.lineTo(208, 0); rng.lineTo(194, 10); rng.stroke();
    rng.restore();
  }
  rng.restore();
  const runeMap = new THREE.CanvasTexture(rnC);
  runeMap.colorSpace = THREE.SRGBColorSpace;

  // Sprite đốm sáng mềm cho particles
  const [gC, gg] = makeCanvas(64, 64);
  const ggr = gg.createRadialGradient(32, 32, 0, 32, 32, 32);
  ggr.addColorStop(0, 'rgba(255,255,255,1)');
  ggr.addColorStop(0.35, 'rgba(255,245,210,.65)');
  ggr.addColorStop(1, 'rgba(255,200,120,0)');
  gg.fillStyle = ggr; gg.fillRect(0, 0, 64, 64);
  const glowMap = new THREE.CanvasTexture(gC);

  // Terrain bump noise (tạo cảm giác bề mặt đất/cỏ thật hơn)
  const [tbC, tbg] = makeCanvas(256, 256);
  const im = tbg.createImageData(256, 256);
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
    const v = Math.floor(fbm(x / 18, y / 18, 33, 3) * 255);
    const i = (y * 256 + x) * 4;
    im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 255;
  }
  tbg.putImageData(im, 0, 0);
  const groundBump = toTex(tbC, 18, 18, false);

  return { cobbleMap, cobbleBump, dungeonMap, woodMap, roofMap, roofBump, wallMap, barkMap, runeMap, glowMap, groundBump };
}

/* ===== Bầu trời 3D Shader (ngày / hoàng hôn / đêm có sao & mặt trời/trăng) ===== */
export function createSkyDome() {
  const geo = new THREE.SphereGeometry(210, 32, 20);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTop: { value: new THREE.Color(0x284b82) },
      uMid: { value: new THREE.Color(0x6e95c2) },
      uHorizon: { value: new THREE.Color(0xf2c998) },
      uSunDir: { value: new THREE.Vector3(0.4, 0.55, -0.7).normalize() },
      uSunCol: { value: new THREE.Color(0xffe6b0) },
      uStars: { value: 0.0 },
      uTime: { value: 0.0 },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uTop, uMid, uHorizon, uSunDir, uSunCol;
      uniform float uStars, uTime;
      varying vec3 vDir;
      float hash(vec3 p) {
        p = fract(p * 0.3183099 + 0.1);
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }
      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y, 0.0, 1.0);
        vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.28, h));
        col = mix(col, uTop, smoothstep(0.24, 0.85, h));
        float sd = max(dot(d, normalize(uSunDir)), 0.0);
        col += uSunCol * pow(sd, 12.0) * 0.38;
        col += uSunCol * pow(sd, 220.0) * 1.45;
        if (uStars > 0.01 && h > 0.05) {
          vec3 grid = floor(d * 180.0);
          float r = hash(grid);
          if (r > 0.9965) {
            float tw = 0.65 + 0.35 * sin(uTime * 3.0 + r * 200.0);
            col += vec3(0.85, 0.9, 1.0) * uStars * tw * smoothstep(0.05, 0.35, h) * 1.2;
          }
        }
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  return new THREE.Mesh(geo, mat);
}
