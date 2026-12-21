import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "public", "icons");
mkdirSync(root, { recursive: true });

function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i += 1) {
    c ^= buf[i];
    for (let k = 0; k < 8; k += 1) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

function encodePng(width, height, pixels) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (width * 4 + 1)] = 0;
    pixels.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function mix(a, b, t) {
  return a.map((value, index) => Math.round(value + (b[index] - value) * t));
}

function setPixel(pixels, size, x, y, rgba) {
  if (x < 0 || y < 0 || x >= size || y >= size) return;
  const i = (y * size + x) * 4;
  const alpha = rgba[3] / 255;
  pixels[i] = Math.round(rgba[0] * alpha + pixels[i] * (1 - alpha));
  pixels[i + 1] = Math.round(rgba[1] * alpha + pixels[i + 1] * (1 - alpha));
  pixels[i + 2] = Math.round(rgba[2] * alpha + pixels[i + 2] * (1 - alpha));
  pixels[i + 3] = Math.min(255, Math.round(rgba[3] + pixels[i + 3] * (1 - alpha)));
}

function roundedRect(pixels, size, x, y, w, h, r, color) {
  for (let py = Math.floor(y); py < y + h; py += 1) {
    for (let px = Math.floor(x); px < x + w; px += 1) {
      const dx = px < x + r ? x + r - px : px > x + w - r ? px - (x + w - r) : 0;
      const dy = py < y + r ? y + r - py : py > y + h - r ? py - (y + h - r) : 0;
      const dist = Math.hypot(dx, dy);
      if (dist <= r) setPixel(pixels, size, px, py, color);
      else if (dist < r + 1) setPixel(pixels, size, px, py, [...color.slice(0, 3), Math.round(color[3] * (r + 1 - dist))]);
    }
  }
}

function drawIcon(size, maskable) {
  const pixels = Buffer.alloc(size * size * 4);
  const bg = [31, 107, 86, 255];
  const inset = maskable ? size * 0.08 : 0;
  roundedRect(pixels, size, inset, inset, size - inset * 2, size - inset * 2, size * 0.22, bg);

  const cardX = size * 0.22;
  const cardY = size * 0.24;
  const cardW = size * 0.56;
  const cardH = size * 0.54;
  roundedRect(pixels, size, cardX, cardY, cardW, cardH, size * 0.06, [251, 249, 245, 255]);
  roundedRect(pixels, size, cardX, cardY, cardW, cardH * 0.22, size * 0.06, [196, 92, 38, 255]);
  roundedRect(pixels, size, cardX, cardY + cardH * 0.14, cardW, cardH * 0.1, 0, [196, 92, 38, 255]);

  const ringY = cardY - size * 0.035;
  roundedRect(pixels, size, cardX + cardW * 0.22, ringY, size * 0.045, size * 0.09, size * 0.02, [243, 240, 234, 255]);
  roundedRect(pixels, size, cardX + cardW * 0.7, ringY, size * 0.045, size * 0.09, size * 0.02, [243, 240, 234, 255]);

  const dot = size * 0.055;
  const colors = [
    [47, 93, 159, 255],
    [31, 122, 77, 255],
    [196, 92, 38, 255],
  ];
  colors.forEach((color, index) => {
    roundedRect(
      pixels,
      size,
      cardX + cardW * 0.16 + index * (dot + size * 0.05),
      cardY + cardH * 0.48,
      dot,
      dot,
      dot / 2,
      color,
    );
  });

  // Soft inner highlight
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const i = (y * size + x) * 4;
      if (pixels[i + 3] === 0) continue;
      const t = (x + y) / (size * 2);
      const highlight = mix([pixels[i], pixels[i + 1], pixels[i + 2]], [255, 255, 255], 0.04 * (1 - t));
      pixels[i] = highlight[0];
      pixels[i + 1] = highlight[1];
      pixels[i + 2] = highlight[2];
    }
  }
  return encodePng(size, size, pixels);
}

writeFileSync(join(root, "icon-192.png"), drawIcon(192, false));
writeFileSync(join(root, "icon-512.png"), drawIcon(512, false));
writeFileSync(join(root, "icon-512-maskable.png"), drawIcon(512, true));
writeFileSync(join(root, "apple-touch-icon.png"), drawIcon(180, false));
writeFileSync(join(root, "favicon-32.png"), drawIcon(32, false));
console.log("icons written");
