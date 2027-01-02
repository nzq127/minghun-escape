import * as THREE from 'three';
import { createMaterials } from './materials';
import type { PropCtx } from './props';
import { placeProps, type PropRefs } from './decor';
import type { Box } from './collision';
import { generateWalls, type WallSpan } from './wallgen';
import {
  ROOMS, LIGHT_ANCHORS, WALL_H, WALL_T, DOOR_H, FLOOR_Y,
  type LightAnchor,
} from './layout';

export interface MansionBuild {
  boxes: Box[];
  lightAnchors: LightAnchor[];
  walls: WallSpan[];
  ctx: PropCtx;
  refs: PropRefs;
}

export function buildMansion(scene: THREE.Scene): MansionBuild {
  const m = createMaterials();
  const boxes: Box[] = [];
  const ctx: PropCtx = { scene, boxes, m };

  const { spans, lintels } = generateWalls();

  for (const sp of spans) {
    const baseY = FLOOR_Y[sp.level];
    if (sp.dir === 'x') {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(sp.e - sp.s, WALL_H, WALL_T), m.plaster);
      mesh.position.set((sp.s + sp.e) / 2, baseY + WALL_H / 2, sp.fixed);
      scene.add(mesh);
      boxes.push({
        minX: sp.s, maxX: sp.e, minZ: sp.fixed - WALL_T / 2, maxZ: sp.fixed + WALL_T / 2,
        level: sp.level,
      });
    } else {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(WALL_T, WALL_H, sp.e - sp.s), m.plaster);
      mesh.position.set(sp.fixed, baseY + WALL_H / 2, (sp.s + sp.e) / 2);
      scene.add(mesh);
      boxes.push({
        minX: sp.fixed - WALL_T / 2, maxX: sp.fixed + WALL_T / 2, minZ: sp.s, maxZ: sp.e,
        level: sp.level,
      });
    }
  }

  for (const l of lintels) {
    const baseY = FLOOR_Y[l.level];
    const lw = l.b - l.a + 0.3;
    const lh = WALL_H - DOOR_H;
    if (l.dir === 'x') {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(lw, lh, WALL_T), m.woodDark);
      mesh.position.set((l.a + l.b) / 2, baseY + DOOR_H + lh / 2, l.fixed);
      scene.add(mesh);
    } else {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(WALL_T, lh, lw), m.woodDark);
      mesh.position.set(l.fixed, baseY + DOOR_H + lh / 2, (l.a + l.b) / 2);
      scene.add(mesh);
    }
  }

  for (const r of ROOMS) {
    const level = r.level ?? 'ground';
    const w = r.x2 - r.x1;
    const d = r.z2 - r.z1;
    const cx = (r.x1 + r.x2) / 2;
    const cz = (r.z1 + r.z2) / 2;
    const floor = new THREE.Mesh(new THREE.BoxGeometry(w, 0.2, d), r.floor === 'stone' ? m.stone : m.woodFloor);
    floor.position.set(cx, FLOOR_Y[level] - 0.1, cz);
    scene.add(floor);
    if (r.ceiling) {
      const ceil = new THREE.Mesh(new THREE.BoxGeometry(w, 0.16, d), m.woodDark);
      ceil.position.set(cx, FLOOR_Y[level] + WALL_H + 0.08, cz);
      scene.add(ceil);
    }
  }

  const skylight = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.1), m.latticeWindow);
  skylight.position.set(12, FLOOR_Y.attic + WALL_H - 0.1, 2);
  skylight.rotation.x = Math.PI / 2;
  scene.add(skylight);

  const hatch = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.08, 1.3), m.woodDark);
  hatch.position.set(-16.2, 0.04, 2.5);
  scene.add(hatch);
  const hatchCurtain = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 2.4), m.paperWhite);
  hatchCurtain.position.set(-17.8, 1.2, 2.5);
  hatchCurtain.rotation.y = Math.PI / 2;
  scene.add(hatchCurtain);
  const makeLadder = (x: number, z: number, yBase: number, h: number): void => {
    const g = new THREE.Group();
    const railGeo = new THREE.BoxGeometry(0.06, h, 0.06);
    for (const s of [-1, 1]) {
      const rail = new THREE.Mesh(railGeo, m.woodDark);
      rail.position.set(s * 0.22, yBase + h / 2, 0);
      g.add(rail);
    }
    const rungGeo = new THREE.BoxGeometry(0.5, 0.05, 0.05);
    const n = Math.max(2, Math.floor(h / 0.35));
    for (let i = 1; i < n; i++) {
      const rung = new THREE.Mesh(rungGeo, m.woodDark);
      rung.position.set(0, yBase + (i * h) / n, 0);
      g.add(rung);
    }
    g.position.set(x, 0, z);
    scene.add(g);
  };
  makeLadder(-16.6, 2.5, FLOOR_Y.cellar, 3.4);
  makeLadder(15.55, 0.6, 0, 3.4);
  makeLadder(15.55, 0.6, FLOOR_Y.attic, 3.4);

  const atticRoof = new THREE.Mesh(new THREE.BoxGeometry(8.4, 0.16, 16.4), m.woodDark);
  atticRoof.position.set(12, FLOOR_Y.attic + WALL_H + 0.08, 2);
  scene.add(atticRoof);
  for (const rx of [9.5, 12, 14.5]) {
    const rafter = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.22, 16.0), m.woodDark);
    rafter.position.set(rx, FLOOR_Y.attic + WALL_H - 0.15, 2);
    scene.add(rafter);
  }

  const beam = (cx: number, cz: number, lx: number, lz: number): void => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(lx, 0.2, lz), m.woodDark);
    mesh.position.set(cx, WALL_H - 0.1, cz);
    scene.add(mesh);
  };
  beam(0, -15, 16.4, 0.22);
  beam(0, -11, 16.4, 0.22);
  beam(-13, 0, 0.22, 10.4);
  beam(12, -2, 8.4, 0.22);
  beam(12, 6, 0.22, 8.4);
  beam(0, 12, 16.4, 0.22);
  beam(0, 16, 16.4, 0.22);
  beam(0, -6.5, 0.22, 3.3);
  beam(0, 6.5, 0.22, 3.3);
  beam(-6.5, 0, 3.3, 0.22);
  beam(6.5, 0, 3.3, 0.22);
  beam(-9.4, -12, 3.1, 0.22);
  beam(-12, -9, 0.22, 8.5);
  beam(9.4, -12, 3.1, 0.22);
  beam(12, -9.5, 0.22, 7.5);
  beam(-12, 6, 2.7, 0.22);
  beam(0, 20, 2.7, 0.22);
  beam(0, -3.8, 7.9, 0.22);
  beam(0, 3.8, 7.9, 0.22);
  beam(-3.8, 0, 0.22, 7.9);
  beam(3.8, 0, 0.22, 7.9);

  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, WALL_H, 0.16), m.woodDark);
      post.position.set(sx * 3.8, WALL_H / 2, sz * 3.8);
      scene.add(post);
      boxes.push({
        minX: sx * 3.8 - 0.08, maxX: sx * 3.8 + 0.08,
        minZ: sz * 3.8 - 0.08, maxZ: sz * 3.8 + 0.08,
      });
    }
  }

  const windowPane = (dir: 'x' | 'z', fixed: number, along: number, sign: number): void => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.1), m.latticeWindow);
    const off = WALL_T / 2 + 0.02;
    if (dir === 'z') {
      mesh.position.set(along, 2.2, fixed + sign * off);
      if (sign < 0) mesh.rotation.y = Math.PI;
    } else {
      mesh.position.set(fixed + sign * off, 2.2, along);
      mesh.rotation.y = sign > 0 ? Math.PI / 2 : -Math.PI / 2;
    }
    scene.add(mesh);
  };
  windowPane('z', -18, -4.5, 1);
  windowPane('z', -18, 4.5, 1);
  windowPane('x', -18, -3.2, 1);
  windowPane('x', -18, 3.2, 1);
  windowPane('x', 16, -2.5, -1);
  windowPane('x', 16, 5.5, -1);
  windowPane('x', -18, 13.5, 1);

  const refs = placeProps(ctx);

  return { boxes, lightAnchors: LIGHT_ANCHORS, walls: spans, ctx, refs };
}