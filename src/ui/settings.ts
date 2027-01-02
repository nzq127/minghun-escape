export interface SettingsCallbacks {
  onVolume: (v: number) => void;
  onDifficulty: (tier: 'easy' | 'normal' | 'hard') => void;
  onSensitivity: (v: number) => void;
}

export class SettingsPanel {
  private el: HTMLElement;
  private volEl: HTMLInputElement;
  private sensEl: HTMLInputElement;
  private diffBtns: Map<string, HTMLElement>;

  constructor(root: HTMLElement, cb: SettingsCallbacks) {
    this.el = document.createElement('div');
    this.el.className = 'settings hidden';
    this.el.innerHTML = `
      <h2 style="font-size:26px; letter-spacing:6px; margin:0 0 18px;">设 置</h2>
      <div class="set-row">
        <span class="set-label">音量</span>
        <input type="range" min="0" max="100" value="80" class="set-range" id="set-vol">
        <span class="set-val" id="set-vol-val">80</span>
      </div>
      <div class="set-row">
        <span class="set-label">鼠标灵敏度</span>
        <input type="range" min="30" max="300" value="100" class="set-range" id="set-sens">
        <span class="set-val" id="set-sens-val">100</span>
      </div>
      <div class="set-row">
        <span class="set-label">难度</span>
        <span class="set-diff">
          <button class="set-diff-btn" data-tier="easy">简朴</button>
          <button class="set-diff-btn set-active" data-tier="normal">寻常</button>
          <button class="set-diff-btn" data-tier="hard">凶宅</button>
        </span>
      </div>
      <button class="cn" id="set-close">返 回</button>
    `;
    root.appendChild(this.el);
    this.volEl = this.el.querySelector('#set-vol') as HTMLInputElement;
    this.sensEl = this.el.querySelector('#set-sens') as HTMLInputElement;
    this.diffBtns = new Map(
      Array.from(this.el.querySelectorAll('.set-diff-btn')).map((b) => [
        (b as HTMLElement).dataset.tier as string,
        b as HTMLElement,
      ]),
    );
    this.volEl.addEventListener('input', () => {
      (this.el.querySelector('#set-vol-val') as HTMLElement).textContent = this.volEl.value;
      cb.onVolume(Number(this.volEl.value) / 100);
    });
    this.sensEl.addEventListener('input', () => {
      (this.el.querySelector('#set-sens-val') as HTMLElement).textContent = this.sensEl.value;
      cb.onSensitivity(Number(this.sensEl.value));
    });
    for (const [tier, btn] of this.diffBtns) {
      btn.addEventListener('click', () => {
        for (const [t, b] of this.diffBtns) b.classList.toggle('set-active', t === tier);
        cb.onDifficulty(tier as 'easy' | 'normal' | 'hard');
      });
    }
    this.el.querySelector('#set-close')!.addEventListener('click', () => this.hide());
  }

  show(): void {
    this.el.classList.remove('hidden');
  }

  hide(): void {
    this.el.classList.add('hidden');
  }

  get visible(): boolean {
    return !this.el.classList.contains('hidden');
  }
}