export class Input {
  keys = new Set<string>();
  locked = false;
  onLockChange?: (locked: boolean) => void;
  onEscape?: () => void;
  onInteract?: () => void;
  onTab?: () => void;
  onDebugDay?: () => void;
  onDebugWalls?: () => void;
  onMap?: () => void;
  onUseSlot?: (n: number) => void;
  onDigit?: (n: number) => void;
  onCodeKey?: (key: 'back' | 'enter') => void;
  private dx = 0;
  private dy = 0;
  private el: HTMLElement;

  constructor(el: HTMLElement) {
    this.el = el;
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Tab') e.preventDefault();
      this.retryLockIfWanted();
      if (e.code === 'Escape') {
        this.onEscape?.();
        return;
      }
      if (e.code === 'KeyE' && !e.repeat) this.onInteract?.();
      if (e.code === 'Tab' && !e.repeat) this.onTab?.();
      if (e.code === 'F9') this.onDebugDay?.();
      if (e.code === 'F10') this.onDebugWalls?.();
      if (e.code === 'KeyM') this.onMap?.();
      const m = /^(?:Digit|Numpad)([0-9])$/.exec(e.code);
      if (m) this.onDigit?.(parseInt(m[1], 10));
      if (e.code === 'Backspace') this.onCodeKey?.('back');
      if (e.code === 'Enter') this.onCodeKey?.('enter');
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
    window.addEventListener('mousedown', () => this.retryLockIfWanted());
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === this.el;
      this.onLockChange?.(this.locked);
    });
    window.addEventListener('mousemove', (e) => {
      if (!this.locked) return;
      this.dx += e.movementX;
      this.dy += e.movementY;
    });
  }

  consumeMouse(): [number, number] {
    const out: [number, number] = [this.dx, this.dy];
    this.dx = 0;
    this.dy = 0;
    return out;
  }

  clearMouse(): void {
    this.dx = 0;
    this.dy = 0;
  }

  private lockWanted = false;

  lock(): void {
    this.lockWanted = true;
    this.requestLock();
  }

  cancelLockWanted(): void {
    this.lockWanted = false;
  }

  private requestLock(): void {
    if (!this.lockWanted) return;
    if (document.pointerLockElement === this.el) return;
    try {
      const p = this.el.requestPointerLock() as unknown as Promise<void> | undefined;
      if (p && typeof p.catch === 'function') p.catch(() => undefined);
    } catch {
      // 非手势时机调用会被浏览器拒绝，等待下一次用户手势重试
    }
  }

  private retryLockIfWanted(): void {
    if (this.lockWanted && document.pointerLockElement !== this.el) this.requestLock();
  }

  unlock(): void {
    this.lockWanted = false;
    if (document.pointerLockElement === this.el) document.exitPointerLock();
  }
}