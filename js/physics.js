'use strict';
import { clamp, sampleWind } from './core.js';

/* ===== ENGINE VẬT LÝ THỰC (Trọng lực, Pháp tuyến dốc, Lực đẩy nổi nước, Đàn hồi theo khối lượng, Đạn đạo Parabol, Mảnh vỡ & Vải Verlet) ===== */
export const GRAVITY = 22.0; // m/s² (tỉ lệ cảm giác hành động sắc nét)
export const AIR_DRAG = 0.38;
export const WATER_DRAG = 3.2;

/* Lấy vector pháp tuyến địa hình tại (x, z) bằng sai phân trung tâm */
export function getTerrainNormal(getHeight, x, z, out = { x: 0, y: 1, z: 0 }) {
  const e = 0.35;
  const hL = getHeight(x - e, z), hR = getHeight(x + e, z);
  const hD = getHeight(x, z - e), hU = getHeight(x, z + e);
  const nx = hL - hR, ny = 2 * e, nz = hD - hU;
  const inv = 1 / Math.hypot(nx, ny, nz);
  out.x = nx * inv; out.y = ny * inv; out.z = nz * inv;
  return out;
}

/* Tính góc trượt dốc & lực cản/tăng tốc khi leo/xuống đồi */
export function applySlopePhysics(ent, n, dt) {
  // slope = 1 khi phẳng, nhỏ hơn khi dốc đứng
  if (n.y < 0.78 && ent.grounded) {
    // dốc gắt (>38°) -> trượt tự nhiên theo hướng trọng lực tiếp tuyến!
    const slide = (0.78 - n.y) * 26 * dt;
    ent.vx += n.x * slide;
    ent.vz += n.z * slide;
  }
}

/* Giải quyết va chạm đàn hồi theo khối lượng giữa tất cả các cặp thực thể sống */
export function resolveActorCollisions(actors) {
  for (let i = 0; i < actors.length; i++) {
    const a = actors[i]; if (!a || a.dead) continue;
    for (let j = i + 1; j < actors.length; j++) {
      const b = actors[j]; if (!b || b.dead) continue;
      // không va chạm mạnh nếu 1 trong 2 đang bay cao hơn nhiều
      if (Math.abs((a.y || 0) - (b.y || 0)) > 2.2) continue;
      const dx = b.x - a.x, dz = b.z - a.z;
      const dist = Math.hypot(dx, dz), minD = (a.r || 0.65) + (b.r || 0.65);
      if (dist >= minD || dist < 0.0001) continue;
      const nx = dx / dist, nz = dz / dist, overlap = minD - dist;
      const invA = 1 / (a.mass || 70), invB = 1 / (b.mass || 70), sum = invA + invB;
      // đẩy tách theo tỉ lệ nghịch khối lượng (Golem nặng gần như không bị Slime đẩy!)
      a.x -= nx * overlap * (invA / sum);
      a.z -= nz * overlap * (invA / sum);
      b.x += nx * overlap * (invB / sum);
      b.z += nz * overlap * (invB / sum);
      // trao đổi xung lượng đàn hồi nhẹ (restitution = 0.25)
      const rvx = (b.vx || 0) - (a.vx || 0), rvz = (b.vz || 0) - (a.vz || 0);
      const vn = rvx * nx + rvz * nz;
      if (vn < 0) {
        const jImp = (-1.25 * vn) / sum;
        a.vx = (a.vx || 0) - jImp * invA * nx; a.vz = (a.vz || 0) - jImp * invA * nz;
        b.vx = (b.vx || 0) + jImp * invB * nx; b.vz = (b.vz || 0) + jImp * invB * nz;
      }
    }
  }
}

/* Tích phân trọng lực, nhảy, coyote time, nổi trong nước & tiếp đất */
export function stepVerticalPhysics(ent, dt, getHeight, waterY, onLand, onSplash) {
  const groundY = getHeight(ent.x, ent.z);
  const inDeepWater = groundY < waterY - 0.35;
  const swimSurface = waterY - 0.6;
  const floorY = inDeepWater ? Math.max(groundY, swimSurface) : groundY;
  ent.inWater = groundY < waterY + 0.05;
  ent.waterDepth = Math.max(0, waterY - groundY);

  const prevY = ent.y ?? floorY;
  if (ent.y === undefined) ent.y = floorY;
  if (ent.vy === undefined) ent.vy = 0;

  if (inDeepWater && ent.y <= swimSurface + 0.35) {
    // Lực đẩy nổi Archimedes mượt mà giữ nhân vật nổi trên mặt nước!
    const sub = clamp((waterY - ent.y) * 1.4, 0, 1.8);
    ent.vy += (-GRAVITY * 0.5 + sub * 24) * dt;
    ent.vy *= Math.exp(-WATER_DRAG * dt);
    ent.grounded = true;
    ent.coyote = 0.14;
    if (!ent.wasInWater && onSplash) onSplash(ent.x, waterY, ent.z);
  } else {
    ent.vy -= GRAVITY * dt;
    ent.grounded = false;
  }
  ent.y += ent.vy * dt;

  if (ent.y <= floorY) {
    const impact = -ent.vy;
    ent.y = floorY;
    ent.vy = 0;
    if (!ent.wasGrounded && impact > 4.5 && onLand) onLand(impact);
    ent.grounded = true;
    ent.coyote = 0.14;
  } else if (ent.coyote > 0) ent.coyote -= dt;

  if (ent.inWater && !ent.wasInWater && Math.abs(prevY - waterY) < 1.2 && onSplash) onSplash(ent.x, waterY, ent.z);
  ent.wasGrounded = ent.grounded;
  ent.wasInWater = ent.inWater;
}

/* Đạn đạo parabol có trọng lực, lực cản không khí và gió */
export function stepBallisticProjectile(pr, dt, t, getHeight, onGroundHit) {
  const wind = sampleWind(pr.x, pr.z, t);
  if (pr.grav !== 0) pr.vy -= (pr.grav ?? (pr.arrow ? 6.8 : 4.5)) * dt;
  const drag = Math.exp(-(pr.drag ?? AIR_DRAG) * dt);
  pr.vx = (pr.vx + wind.x * (pr.windScale ?? 0.25) * dt) * drag;
  pr.vz = (pr.vz + wind.z * (pr.windScale ?? 0.25) * dt) * drag;
  pr.x += pr.vx * dt; pr.y += pr.vy * dt; pr.z += pr.vz * dt;
  const gy = getHeight(pr.x, pr.z);
  if (pr.y <= gy + 0.08) {
    pr.y = gy + 0.08;
    if (onGroundHit) onGroundHit(pr);
    return true;
  }
  return false;
}

/* Mảnh vỡ / vàng / nguyên liệu nảy đàn hồi theo pháp tuyến địa hình */
export function stepDebrisBody(b, dt, getHeight, restitution = 0.5, friction = 4.2) {
  b.vy -= GRAVITY * dt;
  b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
  if (b.rx !== undefined) {
    b.mesh.rotation.x += b.rx * dt;
    b.mesh.rotation.y += b.ry * dt;
    b.mesh.rotation.z += b.rz * dt;
  }
  const gy = getHeight(b.x, b.z) + (b.rad ?? 0.16);
  if (b.y < gy) {
    const n = getTerrainNormal(getHeight, b.x, b.z);
    const vn = b.vx * n.x + b.vy * n.y + b.vz * n.z;
    if (vn < 0) {
      b.vx -= (1 + restitution) * vn * n.x;
      b.vy -= (1 + restitution) * vn * n.y;
      b.vz -= (1 + restitution) * vn * n.z;
      const damp = Math.exp(-friction * dt * 6);
      b.vx *= damp; b.vz *= damp;
      if (b.rx !== undefined) { b.rx *= 0.72; b.rz *= 0.72; }
    }
    b.y = gy;
    if (Math.abs(b.vy) < 0.7) b.vy = 0;
  }
  b.mesh.position.set(b.x, b.y, b.z);
}

/* Bộ mô phỏng vải áo choàng 4 đốt Verlet thực sự phản ứng với gió & chuyển động */
export function createVerletCape(nodes = 4, segLen = 0.34) {
  const pts = [];
  for (let i = 0; i < nodes; i++) pts.push({ x: 0, y: -i * segLen, z: 0, ox: 0, oy: -i * segLen, oz: 0 });
  return { pts, segLen, inited: false };
}
export function stepVerletCape(cape, dt, anchorX, anchorY, anchorZ, fwdX, fwdZ, t) {
  const pts = cape.pts;
  if (!cape.inited) {
    cape.inited = true;
    for (let i = 0; i < pts.length; i++) {
      const px = anchorX - fwdX * i * 0.08, py = anchorY - i * cape.segLen, pz = anchorZ - fwdZ * i * 0.08;
      pts[i].x = pts[i].ox = px; pts[i].y = pts[i].oy = py; pts[i].z = pts[i].oz = pz;
    }
    return;
  }
  const wind = sampleWind(anchorX, anchorZ, t);
  const d2 = dt * dt;
  pts[0].x = anchorX; pts[0].y = anchorY; pts[0].z = anchorZ;
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i];
    let vx = (p.x - p.ox) * 0.82, vy = (p.y - p.oy) * 0.82, vz = (p.z - p.oz) * 0.82;
    const spd = Math.hypot(vx, vy, vz);
    if (spd > 0.22) { const s = 0.22 / spd; vx *= s; vy *= s; vz *= s; }
    p.ox = p.x; p.oy = p.y; p.oz = p.z;
    p.x += vx + (wind.x * 0.9 - fwdX * 2.2) * d2 * 6;
    p.y += vy - GRAVITY * 0.55 * d2;
    p.z += vz + (wind.z * 0.9 - fwdZ * 2.2) * d2 * 6;
  }
  // Ràng buộc chiều dài đốt & giữ áo luôn phía sau vai
  for (let iter = 0; iter < 4; iter++) {
    pts[0].x = anchorX; pts[0].y = anchorY; pts[0].z = anchorZ;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      const dot = (b.x - anchorX) * fwdX + (b.z - anchorZ) * fwdZ;
      if (dot > -0.06 * i) {
        const push = dot + 0.06 * i;
        b.x -= fwdX * push; b.z -= fwdZ * push;
      }
      const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
      const d = Math.hypot(dx, dy, dz) || 0.0001;
      const diff = (d - cape.segLen) / d;
      b.x -= dx * diff; b.y -= dy * diff; b.z -= dz * diff;
    }
  }
}
