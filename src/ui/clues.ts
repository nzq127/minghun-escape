import { ROOMS, INTERACT_POINTS, type FloorId } from '../scene/layout';

export class CluesPanel {
  private root: HTMLElement;
  private goalEl: HTMLElement;
  private listEl: HTMLElement;
  private invEl: HTMLElement;
  private fragEl: HTMLElement;
  private sketchEl: HTMLCanvasElement;
  private sctx: CanvasRenderingContext2D;

  constructor(root: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'clues hidden';
    this.root.innerHTML = `
      <div class="clues-title">线索与目标</div>
      <div class="clues-goal"></div>
      <canvas class="clues-sketch" width="240" height="170"></canvas>
      <div class="clues-list"></div>
      <div class="clues-inv-title">物品 <span class="clues-inv-hint">（按数字键使用）</span></div>
      <div class="clues-inv"></div>
      <div class="clues-frag"></div>
      <div class="clues-hint">按 Tab 关闭</div>
    `;
    root.appendChild(this.root);
    this.goalEl = this.root.querySelector('.clues-goal') as HTMLElement;
    this.listEl = this.root.querySelector('.clues-list') as HTMLElement;
    this.invEl = this.root.querySelector('.clues-inv') as HTMLElement;
    this.fragEl = this.root.querySelector('.clues-frag') as HTMLElement;
    this.sketchEl = this.root.querySelector('.clues-sketch') as HTMLCanvasElement;
    this.sctx = this.sketchEl.getContext('2d')!;
  }

  setSketch(
    px: number,
    pz: number,
    yaw: number,
    discoveredRooms: Set<string>,
    discoveredPoints: Set<string>,
    level: FloorId,
  ): void {
    const ctx = this.sctx;
    const W = this.sketchEl.width;
    const H = this.sketchEl.height;
    ctx.clearRect(0, 0, W, H);
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const r of ROOMS) {
      if ((r.level ?? 'ground') !== level) continue;
      minX = Math.min(minX, r.x1);
      maxX = Math.max(maxX, r.x2);
      minZ = Math.min(minZ, r.z1);
      maxZ = Math.max(maxZ, r.z2);
    }
    if (!Number.isFinite(minX)) return;
    const pad = 1;
    minX -= pad;
    maxX += pad;
    minZ -= pad;
    maxZ += pad;
    const scale = Math.min(W / (maxX - minX), H / (maxZ - minZ));
    const offX = (W - (maxX - minX) * scale) / 2;
    const offZ = (H - (maxZ - minZ) * scale) / 2;
    const mx = (x: number) => offX + (x - minX) * scale;
    const mz = (z: number) => offZ + (z - minZ) * scale;

    for (const r of ROOMS) {
      if ((r.level ?? 'ground') !== level) continue;
      const x = mx(r.x1);
      const y = mz(r.z1);
      const w = (r.x2 - r.x1) * scale;
      const h = (r.z2 - r.z1) * scale;
      if (discoveredRooms.has(r.id)) {
        ctx.fillStyle = 'rgba(90,64,44,0.45)';
        ctx.fillRect(x, y, w, h);
        ctx.strokeStyle = 'rgba(216,196,150,0.8)';
        ctx.lineWidth = 1;
        ctx.strokeRect(x, y, w, h);
        ctx.fillStyle = 'rgba(232,216,184,0.9)';
        ctx.font = '10px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(r.name, x + w / 2, y + h / 2 + 3);
      } else {
        ctx.strokeStyle = 'rgba(120,100,80,0.25)';
        ctx.lineWidth = 1;
        ctx.strokeRect(x, y, w, h);
      }
    }
    for (const p of INTERACT_POINTS) {
      if ((p.level ?? 'ground') !== level) continue;
      if (!discoveredPoints.has(p.id)) continue;
      ctx.fillStyle = '#e0b050';
      ctx.beginPath();
      ctx.arc(mx(p.x), mz(p.z), 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.save();
    ctx.translate(mx(px), mz(pz));
    ctx.rotate(-yaw);
    ctx.fillStyle = '#e05a3a';
    ctx.beginPath();
    ctx.moveTo(0, -5);
    ctx.lineTo(3.6, 4);
    ctx.lineTo(0, 2);
    ctx.lineTo(-3.6, 4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  setFragments(count: number, total: number, ending: string | null): void {
    this.fragEl.innerHTML =
      `<div class="clue-item">日记残页 ${count}/${total}${count >= total ? '——残页齐备，终章已显。' : ''}</div>` +
      (ending ? `<div class="clue-item">${ending}</div>` : '');
  }

  show(): void {
    this.root.classList.remove('hidden');
  }

  hide(): void {
    this.root.classList.add('hidden');
  }

  get visible(): boolean {
    return !this.root.classList.contains('hidden');
  }

  setGoal(goal: string): void {
    this.goalEl.textContent = `当前目标：${goal}`;
  }

  setClues(clues: string[]): void {
    this.listEl.innerHTML = clues.length
      ? clues.map((c) => `<div class="clue-item">${c}</div>`).join('')
      : '<div class="clue-item empty">尚无线索。搜刮深宅，留意字条。</div>';
  }

  setInventory(slots: { name: string; usable: boolean }[]): void {
    this.invEl.innerHTML = slots.length
      ? slots
          .map((s, i) => `<div class="inv-item">[${i + 1}] ${s.name}${s.usable ? ' · 可用' : ''}</div>`)
          .join('')
      : '<div class="inv-item empty">（空）</div>';
  }
}