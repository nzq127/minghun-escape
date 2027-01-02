import * as THREE from 'three';
import { buildMansion } from '../src/scene/mansion';
import {
  ROOMS, DOOR_ANCHORS, WALL_H, floorFromY,
  type RoomDef, type SideId, type DoorAnchor, type FloorId,
} from '../src/scene/layout';
import { config } from '../src/config';

const SIDES: SideId[] = ['north', 'south', 'east', 'west'];

function installCanvasStub(): void {
  const ctxStub: any = new Proxy({} as any, {
    get(_t, prop: string) {
      if (prop === 'getImageData') {
        return (_x: number, _y: number, w: number, h: number) => ({
          data: new Uint8ClampedArray(w * h * 4),
          width: w,
          height: h,
        });
      }
      if (prop === 'createRadialGradient' || prop === 'createLinearGradient') {
        return () => ({ addColorStop: () => undefined });
      }
      if (prop === 'measureText') return () => ({ width: 0 });
      return () => undefined;
    },
    set() {
      return true;
    },
  });
  (globalThis as any).document = {
    createElement: (tag: string) =>
      tag === 'canvas'
        ? { width: 0, height: 0, getContext: () => ctxStub }
        : {},
  };
}

interface AABB {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  level: FloorId;
}

function sideSpan(room: RoomDef, side: SideId): { dir: 'x' | 'z'; fixed: number; from: number; to: number } {
  switch (side) {
    case 'north':
      return { dir: 'x', fixed: room.z1, from: room.x1, to: room.x2 };
    case 'south':
      return { dir: 'x', fixed: room.z2, from: room.x1, to: room.x2 };
    case 'west':
      return { dir: 'z', fixed: room.x1, from: room.z1, to: room.z2 };
    case 'east':
      return { dir: 'z', fixed: room.x2, from: room.z1, to: room.z2 };
  }
}

function openingOf(anchor: DoorAnchor): { a: number; b: number } {
  const w = anchor.width ?? config.doors.width;
  const c = anchor.dir === 'x' ? anchor.x : anchor.z;
  return { a: c - w / 2, b: c + w / 2 };
}

function sideName(side: SideId): string {
  switch (side) {
    case 'north': return '北';
    case 'south': return '南';
    case 'east': return '东';
    case 'west': return '西';
  }
}

function fmt(n: number): string {
  return n.toFixed(2);
}

function collectWallMeshes(scene: THREE.Scene, plaster: THREE.Material): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (mesh.material !== plaster) return;
    const g = mesh.geometry as THREE.BoxGeometry;
    if (!g || g.type !== 'BoxGeometry') return;
    if (Math.abs(g.parameters.height - WALL_H) > 1e-9) return;
    out.push(mesh);
  });
  return out;
}

function meshAABB(mesh: THREE.Mesh): AABB {
  const g = mesh.geometry as THREE.BoxGeometry;
  const p = mesh.position;
  return {
    minX: p.x - g.parameters.width / 2,
    maxX: p.x + g.parameters.width / 2,
    minZ: p.z - g.parameters.depth / 2,
    maxZ: p.z + g.parameters.depth / 2,
    level: floorFromY(p.y),
  };
}

interface CheckOutput {
  lines: string[];
  ok: boolean;
}

function checkScene(
  scene: THREE.Scene,
  boxes: { minX: number; maxX: number; minZ: number; maxZ: number }[],
  plaster: THREE.Material,
): CheckOutput {
  const lines: string[] = [];
  let ok = true;
  const wallMeshes = collectWallMeshes(scene, plaster);
  const aabbs = wallMeshes.map(meshAABB);

  for (const room of ROOMS) {
    const roomLevel = room.level ?? 'ground';
    const sideResults: string[] = [];
    let roomOk = true;
    for (const side of SIDES) {
      const { dir, fixed, from, to } = sideSpan(room, side);
      const eps = 1e-6;
      const intervals: [number, number][] = [];
      for (const a of aabbs) {
        if (a.level !== roomLevel) continue;
        const center = dir === 'x' ? (a.minZ + a.maxZ) / 2 : (a.minX + a.maxX) / 2;
        if (Math.abs(center - fixed) > eps) continue;
        const s = dir === 'x' ? a.minX : a.minZ;
        const e = dir === 'x' ? a.maxX : a.maxZ;
        const cs = Math.max(s, from);
        const ce = Math.min(e, to);
        if (ce - cs > eps) intervals.push([cs, ce]);
      }
      intervals.sort((p, q) => p[0] - q[0]);
      const merged: [number, number][] = [];
      for (const [s, e] of intervals) {
        const last = merged[merged.length - 1];
        if (last && s <= last[1] + eps) last[1] = Math.max(last[1], e);
        else merged.push([s, e]);
      }
      const openings = room.sides[side]
        .map((id) => DOOR_ANCHORS.find((d) => d.id === id))
        .filter((d): d is DoorAnchor => !!d)
        .map((d) => {
          const o = openingOf(d);
          return [o.a, o.b] as [number, number];
        })
        .sort((p, q) => p[0] - q[0]);

      const all = [...merged, ...openings].sort((p, q) => p[0] - q[0]);
      let cursor = from;
      const problems: string[] = [];
      for (const [s, e] of all) {
        if (s > cursor + eps) problems.push(`未覆盖缺口[${fmt(cursor)},${fmt(s)}]`);
        else if (s < cursor - eps) problems.push(`墙段侵入开口[${fmt(s)},${fmt(cursor)}]`);
        cursor = Math.max(cursor, e);
      }
      if (to > cursor + eps) problems.push(`未覆盖缺口[${fmt(cursor)},${fmt(to)}]`);

      if (problems.length) {
        roomOk = false;
        ok = false;
        sideResults.push(`${sideName(side)}墙✗ ${problems.join('；')}`);
      } else {
        sideResults.push(`${sideName(side)}墙✓`);
      }
    }
    lines.push(`${roomOk ? '✓' : '✗'} ${room.name}（${room.id}）四面墙闭合（由场景实际网格反查）：${sideResults.join('，')}`);
  }

  for (const anchor of DOOR_ANCHORS) {
    const o = openingOf(anchor);
    const fixed = anchor.dir === 'x' ? anchor.z : anchor.x;
    const eps = 1e-6;
    let blocked = false;
    for (const a of aabbs) {
      if (a.level !== 'ground') continue;
      const center = anchor.dir === 'x' ? (a.minZ + a.maxZ) / 2 : (a.minX + a.maxX) / 2;
      if (Math.abs(center - fixed) > eps) continue;
      const s = anchor.dir === 'x' ? a.minX : a.minZ;
      const e = anchor.dir === 'x' ? a.maxX : a.maxZ;
      const overlap = Math.min(e, o.b) - Math.max(s, o.a);
      if (overlap > eps) {
        blocked = true;
        break;
      }
    }
    if (blocked) {
      ok = false;
      lines.push(`✗ 门洞 ${anchor.id} 开口区间[${fmt(o.a)},${fmt(o.b)}]被实际墙网格封堵`);
    } else {
      lines.push(`✓ 门洞 ${anchor.id} 开口在场景中实际敞开（无墙网格侵入）`);
    }
  }

  const used = new Set<number>();
  let matched = 0;
  const unmatched: string[] = [];
  for (const mesh of wallMeshes) {
    const a = meshAABB(mesh);
    let found = -1;
    for (let i = 0; i < boxes.length; i++) {
      if (used.has(i)) continue;
      const b = boxes[i];
      if (
        Math.abs(a.minX - b.minX) < 1e-9 &&
        Math.abs(a.maxX - b.maxX) < 1e-9 &&
        Math.abs(a.minZ - b.minZ) < 1e-9 &&
        Math.abs(a.maxZ - b.maxZ) < 1e-9
      ) {
        found = i;
        break;
      }
    }
    if (found >= 0) {
      used.add(found);
      matched++;
    } else {
      const p = mesh.position;
      unmatched.push(`(${fmt(p.x)},${fmt(p.z)})`);
    }
  }
  if (matched === wallMeshes.length && wallMeshes.length > 0) {
    lines.push(`✓ 墙网格↔碰撞体一一对应：${wallMeshes.length} 个墙网格全部匹配到唯一碰撞体（碰撞体总数 ${boxes.length}，含柱子/道具）`);
  } else {
    ok = false;
    lines.push(`✗ 墙网格↔碰撞体对应失败：墙网格 ${wallMeshes.length}，匹配 ${matched}，未匹配 ${unmatched.join('、') || '无'}`);
  }

  lines.push(`状态快照：墙网格 ${wallMeshes.length} / 碰撞体 ${boxes.length} / 场景对象 ${scene.children.length} / 房间 ${ROOMS.length} / 门洞锚点 ${DOOR_ANCHORS.length}`);
  return { lines, ok };
}

installCanvasStub();
const scene = new THREE.Scene();
const build = buildMansion(scene);
const plaster = build.ctx.m.plaster;

console.log('【阶段 A：正常场景运行时反查】');
const a = checkScene(scene, build.boxes, plaster);
for (const l of a.lines) console.log(l);
console.log(a.ok ? '阶段 A 结论：全部通过' : '阶段 A 结论：存在失败项');

const wallMeshes = collectWallMeshes(scene, plaster);
const victim = wallMeshes[0];
const victimAABB = meshAABB(victim);
const affected: string[] = [];
for (const room of ROOMS) {
  for (const side of SIDES) {
    if ((room.level ?? 'ground') !== victimAABB.level) continue;
    const { dir, fixed, from, to } = sideSpan(room, side);
    const center = dir === 'x' ? (victimAABB.minZ + victimAABB.maxZ) / 2 : (victimAABB.minX + victimAABB.maxX) / 2;
    if (Math.abs(center - fixed) > 1e-6) continue;
    const s = dir === 'x' ? victimAABB.minX : victimAABB.minZ;
    const e = dir === 'x' ? victimAABB.maxX : victimAABB.maxZ;
    if (Math.min(e, to) - Math.max(s, from) > 1e-6) affected.push(`${room.name}·${sideName(side)}墙`);
  }
}
console.log('');
console.log('【阶段 B：人为缺面注入（移除一个实际墙网格）】');
console.log(`被移除墙网格位置 (${fmt(victim.position.x)}, ${fmt(victim.position.z)})，AABB x[${fmt(victimAABB.minX)},${fmt(victimAABB.maxX)}] z[${fmt(victimAABB.minZ)},${fmt(victimAABB.maxZ)}]，影响 ${affected.join('、') || '无'}`);
scene.remove(victim);
const b = checkScene(scene, build.boxes, plaster);
for (const l of b.lines) console.log(l);
console.log(b.ok ? '阶段 B 结论：异常——注入缺面后自检仍通过，自检无效' : '阶段 B 结论：注入缺面后自检正确报错');

scene.add(victim);
console.log('');
console.log('【阶段 C：恢复被移除墙网格】');
const c = checkScene(scene, build.boxes, plaster);
console.log(c.ok ? '阶段 C 结论：恢复后自检重新通过' : '阶段 C 结论：异常——恢复后仍失败');

const finalOk = a.ok && !b.ok && c.ok;
console.log('');
console.log(finalOk ? '运行时反查总结论：通过（正常通过 + 缺面必报错 + 恢复必通过）' : '运行时反查总结论：失败');
process.exit(finalOk ? 0 : 1);