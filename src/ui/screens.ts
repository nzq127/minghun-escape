export interface ScreenCallbacks {
  onStart: () => void;
  onResume: () => void;
  onSettings: () => void;
}

export class Screens {
  private startEl: HTMLElement;
  private pauseEl: HTMLElement;
  private winEl: HTMLElement;
  private loseEl: HTMLElement;

  constructor(root: HTMLElement, cb: ScreenCallbacks) {
    this.startEl = document.createElement('div');
    this.startEl.className = 'overlay';
    this.startEl.innerHTML = `
      <h1>冥婚·深宅</h1>
      <div class="sub">中式冥婚恐怖逃脱 · 七日逃出深宅</div>
      <div class="keys">
        <span class="k">W / A / S / D</span><span class="d">移动</span>
        <span class="k">鼠标</span><span class="d">视角</span>
        <span class="k">Shift</span><span class="d">奔跑（消耗体力，脚步声更响）</span>
        <span class="k">C</span><span class="d">蹲伏（脚步更轻，可钻床底）</span>
        <span class="k">Space</span><span class="d">屏息（躲藏时按住，延缓被察觉）</span>
        <span class="k">E</span><span class="d">拾取 / 交互</span>
        <span class="k">Tab</span><span class="d">查看线索与当前目标</span>
        <span class="k">数字键</span><span class="d">使用物品（Tab 面板内查看编号）</span>
        <span class="k">M</span><span class="d">小地图开关</span>
        <span class="k">Esc</span><span class="d">暂停</span>
        <span class="k">F9</span><span class="d">模拟被抓（调试）</span>
        <span class="k">F10</span><span class="d">墙体封闭自检（调试）</span>
      </div>
      <div class="note">你被困在一座清末民初的深宅里，须在七天内集齐线索、烧毁阴婚契、从大门逃出。第一天宅中全亮、没有鬼影——趁此熟悉地图与解谜线索。自第二日起，红衣冥婚新娘逐日现形、逐日变强，靠听觉与视觉找人。被抓住就会被拖回起点，迎来下一天；也可在厢房·甲的床边入睡，主动进入下一天（第七天不可入睡）。第七天结束仍未逃出，即为失败。你手持一支蜡烛，火光照亮周身有限范围，且随天数推移渐弱。</div>
      <button class="cn" id="btn-start">入 宅</button>
      <button class="cn ghost" id="btn-start-settings" style="margin-top:10px;">设 置</button>
    `;

    this.pauseEl = document.createElement('div');
    this.pauseEl.className = 'overlay hidden';
    this.pauseEl.innerHTML = `
      <h1 style="font-size:40px; letter-spacing:10px;">暂 停</h1>
      <button class="cn" id="btn-resume">继 续</button>
      <button class="cn ghost" id="btn-settings">设 置</button>
      <button class="cn ghost" id="btn-restart">重新开始</button>
    `;

    this.winEl = document.createElement('div');
    this.winEl.className = 'overlay hidden';
    this.winEl.innerHTML = `
      <h1 style="font-size:46px;">逃出生天</h1>
      <div class="win-tier"></div>
      <div class="sub win-sub">阴婚契已焚，大门洞开——你在天亮前走出了深宅。</div>
      <div class="win-stats hidden"></div>
      <div class="win-epi hidden"></div>
      <button class="cn" id="btn-win-restart">再 玩 一 次</button>
    `;

    this.loseEl = document.createElement('div');
    this.loseEl.className = 'overlay hidden';
    this.loseEl.innerHTML = `
      <h1 style="font-size:46px; color:#8a1a22;">未能逃脱</h1>
      <div class="sub">第七天结束，你仍被困在深宅里。红衣的身影立在回廊尽头，望着你……</div>
      <button class="cn" id="btn-lose-restart">重 新 开 始</button>
    `;

    root.appendChild(this.startEl);
    root.appendChild(this.pauseEl);
    root.appendChild(this.winEl);
    root.appendChild(this.loseEl);

    this.startEl.querySelector('#btn-start')!.addEventListener('click', cb.onStart);
    this.startEl.querySelector('#btn-start-settings')!.addEventListener('click', cb.onSettings);
    this.pauseEl.querySelector('#btn-resume')!.addEventListener('click', cb.onResume);
    this.pauseEl.querySelector('#btn-settings')!.addEventListener('click', cb.onSettings);
    this.pauseEl.querySelector('#btn-restart')!.addEventListener('click', () => {
      location.reload();
    });
    this.winEl.querySelector('#btn-win-restart')!.addEventListener('click', () => {
      location.reload();
    });
    this.loseEl.querySelector('#btn-lose-restart')!.addEventListener('click', () => {
      location.reload();
    });
  }

  hideAll(): void {
    this.startEl.classList.add('hidden');
    this.pauseEl.classList.add('hidden');
    this.winEl.classList.add('hidden');
    this.loseEl.classList.add('hidden');
  }

  showPause(): void {
    this.pauseEl.classList.remove('hidden');
  }

  showWin(
    info?: { tier: string; desc: string; escaped: number; total: number },
    epilogue?: string,
    stats?: { timeSec: number; picks: number; day: number },
  ): void {
    const tierEl = this.winEl.querySelector('.win-tier') as HTMLElement | null;
    const subEl = this.winEl.querySelector('.win-sub') as HTMLElement | null;
    const epiEl = this.winEl.querySelector('.win-epi') as HTMLElement | null;
    const statsEl = this.winEl.querySelector('.win-stats') as HTMLElement | null;
    if (statsEl) {
      if (stats) {
        const m = Math.floor(stats.timeSec / 60);
        const s = Math.floor(stats.timeSec % 60);
        statsEl.textContent = `用时 ${m} 分 ${s} 秒 · 拾取 ${stats.picks} 件 · 第 ${stats.day} 天`;
        statsEl.classList.remove('hidden');
      } else {
        statsEl.classList.add('hidden');
      }
    }
    if (info && tierEl && subEl) {
      tierEl.textContent = info.tier;
      tierEl.style.display = '';
      subEl.textContent = `${info.desc}（逃出 ${info.escaped}/${info.total} 人）`;
    } else if (tierEl) {
      tierEl.style.display = 'none';
    }
    if (epiEl) {
      if (epilogue) {
        epiEl.textContent = epilogue;
        epiEl.classList.remove('hidden');
      } else {
        epiEl.classList.add('hidden');
      }
    }
    this.winEl.classList.remove('hidden');
  }

  showLose(): void {
    this.loseEl.classList.remove('hidden');
  }
}