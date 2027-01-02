import * as THREE from 'three';
import { config } from '../config';
import { HIDE_SPOTS } from '../scene/layout';
import type { MatLib } from '../scene/materials';

interface MaskDesign {
  openHalfW: number;
  openHalfH: number;
  tex: THREE.Texture;
  tint: number;
  slats: { x: number; w: number }[];
}

const BIG = 1.0;

export class HidingMask {
  readonly group = new THREE.Group();
  private readonly perSpot = new Map<string, THREE.Group>();
  activeSpotId: string | null = null;

  constructor(m: MatLib) {
    const designs: Record<string, MaskDesign> = {
      bed_a: {
        openHalfW: 0.65, openHalfH: 0.095,
        tex: m.woodDark.map as THREE.Texture, tint: 0xffffff,
        slats: [{ x: -0.15, w: 0.04 }, { x: 0, w: 0.04 }, { x: 0.15, w: 0.04 }],
      },
      ward_a: {
        openHalfW: 0.055, openHalfH: 0.65,
        tex: m.woodDark.map as THREE.Texture, tint: 0xffffff,
        slats: [],
      },
      ward_b: {
        openHalfW: 0.055, openHalfH: 0.65,
        tex: m.woodDark.map as THREE.Texture, tint: 0xffffff,
        slats: [],
      },
      paper_pile: {
        openHalfW: 0.05, openHalfH: 0.65,
        tex: m.paperWhite.map as THREE.Texture, tint: 0xa89c82,
        slats: [],
      },
      tablet_shelf: {
        openHalfW: 0.045, openHalfH: 0.65,
        tex: m.woodDark.map as THREE.Texture, tint: 0xffffff,
        slats: [],
      },
      coffin_c: {
        openHalfW: 0.55, openHalfH: 0.075,
        tex: m.gateWood.map as THREE.Texture, tint: 0xffffff,
        slats: [{ x: -0.12, w: 0.035 }, { x: 0.12, w: 0.035 }],
      },
      jar_c: {
        openHalfW: 0.05, openHalfH: 0.65,
        tex: m.stone.map as THREE.Texture, tint: 0xb8b4a8,
        slats: [],
      },
    };
    for (const spot of HIDE_SPOTS) {
      const d = designs[spot.id];
      if (!d) continue;
      const g = this.buildMask(d);
      g.visible = false;
      this.group.add(g);
      this.perSpot.set(spot.id, g);
    }
  }

  private buildMask(d: MaskDesign): THREE.Group {
    const dist = config.hiding.maskDistance;
    const g = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ map: d.tex, color: d.tint });
    const add = (w: number, h: number, x: number, y: number): void => {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
      p.position.set(x, y, -dist);
      g.add(p);
    };
    add(2 * (d.openHalfW + BIG), BIG, 0, d.openHalfH + BIG / 2);
    add(2 * (d.openHalfW + BIG), BIG, 0, -(d.openHalfH + BIG / 2));
    add(BIG, 2 * d.openHalfH, -(d.openHalfW + BIG / 2), 0);
    add(BIG, 2 * d.openHalfH, d.openHalfW + BIG / 2, 0);
    for (const s of d.slats) add(s.w, 2 * d.openHalfH, s.x, 0);
    return g;
  }

  has(spotId: string): boolean {
    return this.perSpot.has(spotId);
  }

  show(spotId: string): void {
    const g = this.perSpot.get(spotId);
    if (!g) return;
    this.activeSpotId = spotId;
    for (const [id, grp] of this.perSpot) grp.visible = id === spotId;
  }

  hide(): void {
    this.activeSpotId = null;
    for (const grp of this.perSpot.values()) grp.visible = false;
  }
}