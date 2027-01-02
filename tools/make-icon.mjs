import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SIZE = 32;

function pixel(x, y) {
  let r = 20;
  let g = 9;
  let b = 11;
  const dx = x - 16;
  const dy = y - 13;
  const d = Math.hypot(dx, dy);
  if (d < 9) {
    const t = 1 - d / 9;
    r = 150 + 105 * t;
    g = 30 + 40 * t;
    b = 25 + 20 * t;
  }
  if (y >= 3 && y <= 6 && Math.abs(dx) <= 5) {
    r = 44;
    g = 28;
    b = 20;
  }
  if (y >= 7 && y <= 9 && Math.abs(dx) <= 2) {
    r = 60;
    g = 36;
    b = 24;
  }
  if (y > 22 && y <= 29 && Math.abs(dx) <= 1) {
    r = 175;
    g = 62;
    b = 42;
  }
  return [b, g, r, 255];
}

const pixBuf = Buffer.alloc(SIZE * SIZE * 4);
for (let row = 0; row < SIZE; row++) {
  for (let x = 0; x < SIZE; x++) {
    const [b, g, r, a] = pixel(x, SIZE - 1 - row);
    const o = (row * SIZE + x) * 4;
    pixBuf[o] = b;
    pixBuf[o + 1] = g;
    pixBuf[o + 2] = r;
    pixBuf[o + 3] = a;
  }
}
const andBuf = Buffer.alloc(SIZE * 4);

const bmp = Buffer.alloc(40 + pixBuf.length + andBuf.length);
bmp.writeUInt32LE(40, 0);
bmp.writeInt32LE(SIZE, 4);
bmp.writeInt32LE(SIZE * 2, 8);
bmp.writeUInt16LE(1, 12);
bmp.writeUInt16LE(32, 14);
bmp.writeUInt32LE(0, 16);
bmp.writeUInt32LE(0, 20);
bmp.writeInt32LE(0, 24);
bmp.writeInt32LE(0, 28);
bmp.writeUInt32LE(0, 32);
bmp.writeUInt32LE(0, 36);
pixBuf.copy(bmp, 40);
andBuf.copy(bmp, 40 + pixBuf.length);

const ico = Buffer.alloc(22 + bmp.length);
ico.writeUInt32LE(1, 0);
ico.writeUInt16LE(1, 2);
ico[6] = SIZE;
ico[7] = SIZE;
ico.writeUInt16LE(0, 8);
ico.writeUInt16LE(0, 10);
ico.writeUInt16LE(1, 12);
ico.writeUInt16LE(32, 14);
ico.writeUInt32LE(bmp.length, 16);
ico.writeUInt32LE(22, 20);
bmp.copy(ico, 22);

const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'desktop-icon.ico');
writeFileSync(out, ico);
console.log(`icon written: ${out} (${ico.length} bytes)`);