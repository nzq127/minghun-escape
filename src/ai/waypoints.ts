import * as THREE from 'three';
import {
  ROOMS, DOOR_ANCHORS, STAIR_LINKS, FLOOR_Y, roomAtFloor,
  type RoomDef, type FloorId,
} from '../scene/layout';

export interface NavNode {
  id: string;
  x: number;
  z: number;
  level: FloorId;
}

export const PATROL_ROUTES: string[][] = [
  ['courtyard', 'corridor_n', 'xi_tang', 'link_nw_a', 'link_nw_b', 'ling_tang', 'cellar', 'link_sw', 'zha_shop', 'ci_tang', 'corridor_s'],
  ['courtyard', 'corridor_e', 'side_a', 'attic', 'side_b', 'ci_tang', 'corridor_s'],
  ['courtyard', 'corridor_w', 'ling_tang', 'link_nw_b', 'link_nw_a', 'xi_tang', 'corridor_n'],
];

export class NavGraph {
  private nodes = new Map<string, NavNode>();
  private edges = new Map<string, string[]>();
  private rooms: RoomDef[] = ROOMS;

  constructor() {
    for (const room of this.rooms) {
      const id = `room:${room.id}`;
      this.nodes.set(id, {
        id,
        x: (room.x1 + room.x2) / 2,
        z: (room.z1 + room.z2) / 2,
        level: room.level ?? 'ground',
      });
      this.edges.set(id, []);
    }
    for (const anchor of DOOR_ANCHORS) {
      const id = `door:${anchor.id}`;
      this.nodes.set(id, { id, x: anchor.x, z: anchor.z, level: 'ground' });
      this.edges.set(id, []);
      for (const roomId of anchor.rooms) {
        const rid = `room:${roomId}`;
        this.edges.get(id)!.push(rid);
        this.edges.get(rid)!.push(id);
      }
    }
    for (const link of STAIR_LINKS) {
      const gId = `stair:${link.id}:g`;
      const oId = `stair:${link.id}:o`;
      this.nodes.set(gId, { id: gId, x: link.ground.x, z: link.ground.z, level: 'ground' });
      this.nodes.set(oId, { id: oId, x: link.other.x, z: link.other.z, level: link.other.level });
      this.edges.set(gId, []);
      this.edges.set(oId, []);
      this.edges.get(gId)!.push(oId);
      this.edges.get(oId)!.push(gId);
      const gRoom = roomAtFloor(link.ground.x, link.ground.z, 'ground');
      const oRoom = roomAtFloor(link.other.x, link.other.z, link.other.level);
      if (gRoom) {
        const rid = `room:${gRoom.id}`;
        this.edges.get(gId)!.push(rid);
        this.edges.get(rid)!.push(gId);
      }
      if (oRoom) {
        const rid = `room:${oRoom.id}`;
        this.edges.get(oId)!.push(rid);
        this.edges.get(rid)!.push(oId);
      }
    }
  }

  roomAt(x: number, z: number, level: FloorId = 'ground'): RoomDef | null {
    return roomAtFloor(x, z, level);
  }

  nearestNode(x: number, z: number, level: FloorId = 'ground'): string {
    const room = this.roomAt(x, z, level);
    if (room) return `room:${room.id}`;
    let best = '';
    let bd = Infinity;
    for (const [id, node] of this.nodes) {
      if (!id.startsWith('room:') || node.level !== level) continue;
      const d = Math.hypot(node.x - x, node.z - z);
      if (d < bd) {
        bd = d;
        best = id;
      }
    }
    return best;
  }

  nodePos(id: string): THREE.Vector3 {
    const node = this.nodes.get(id);
    return node ? new THREE.Vector3(node.x, FLOOR_Y[node.level], node.z) : new THREE.Vector3();
  }

  path(from: string, to: string, blockedDoors: Set<string>): THREE.Vector3[] {
    if (from === to) return [];
    const prev = new Map<string, string>();
    const visited = new Set<string>([from]);
    const queue: string[] = [from];
    while (queue.length) {
      const cur = queue.shift()!;
      if (cur === to) break;
      for (const next of this.edges.get(cur) ?? []) {
        if (visited.has(next)) continue;
        if (next.startsWith('door:') && blockedDoors.has(next.slice(5))) continue;
        visited.add(next);
        prev.set(next, cur);
        queue.push(next);
      }
    }
    if (!visited.has(to)) return [];
    const chain: string[] = [];
    let cur: string | undefined = to;
    while (cur) {
      chain.push(cur);
      cur = prev.get(cur);
    }
    chain.reverse();
    chain.shift();
    return chain.map((id) => this.nodePos(id));
  }
}