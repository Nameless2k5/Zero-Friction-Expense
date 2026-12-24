import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const publicDir = path.resolve(process.cwd(), 'public');
fs.mkdirSync(publicDir, { recursive: true });

// CRC32 helper for PNG chunks
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter none
    rgba.copy(raw, rowStart + 1, y * stride, y * stride + stride);
  }
  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    chunk('IHDR', ihdr),
    chunk('IDAT', compressed),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function pointInPolygon(px, py, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0];
    const yi = poly[i][1];
    const xj = poly[j][0];
    const yj = poly[j][1];
    const intersect =
      yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  const t = clamp01(((px - x1) * dx + (py - y1) * dy) / lenSq);
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function sdfPolygon(px, py, poly) {
  let minD = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const d = distToSegment(px, py, poly[j][0], poly[j][1], poly[i][0], poly[i][1]);
    if (d < minD) minD = d;
  }
  return pointInPolygon(px, py, poly) ? -minD : minD;
}

function sdfRoundedRect(px, py, cx, cy, hw, hh, r) {
  const dx = Math.abs(px - cx) - hw + r;
  const dy = Math.abs(py - cy) - hh + r;
  const ox = Math.max(dx, 0);
  const oy = Math.max(dy, 0);
  return Math.hypot(ox, oy) + Math.min(Math.max(dx, dy), 0) - r;
}

function blendOver(dst, r, g, b, a) {
  const sa = clamp01(a);
  const da = dst[3];
  const outA = sa + da * (1 - sa);
  if (outA <= 0) {
    dst[0] = dst[1] = dst[2] = dst[3] = 0;
    return;
  }
  dst[0] = (r * sa + dst[0] * da * (1 - sa)) / outA;
  dst[1] = (g * sa + dst[1] * da * (1 - sa)) / outA;
  dst[2] = (b * sa + dst[2] * da * (1 - sa)) / outA;
  dst[3] = outA;
}

function generateIcon(size, maskable = false) {
  const buf = Buffer.alloc(size * size * 4);
  const bolt = [
    [286 / 512, 150 / 512],
    [186 / 512, 276 / 512],
    [252 / 512, 276 / 512],
    [226 / 512, 362 / 512],
    [326 / 512, 236 / 512],
    [260 / 512, 236 / 512],
  ];
  const pxScale = 1 / size;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size;
      const v = (y + 0.5) / size;
      const pixel = [0, 0, 0, 0];

      // Background rounded square (full bleed when maskable)
      const tGrad = clamp01((u + v) * 0.5);
      const bgR = lerp(13, 6, tGrad);
      const bgG = lerp(148, 95, tGrad);
      const bgB = lerp(136, 70, tGrad);

      if (maskable) {
        blendOver(pixel, bgR, bgG, bgB, 1);
      } else {
        const dBg = sdfRoundedRect(u, v, 0.5, 0.5, 0.5, 0.5, 112 / 512);
        const aBg = clamp01(0.5 - dBg / pxScale);
        blendOver(pixel, bgR, bgG, bgB, aBg);
      }

      if (pixel[3] > 0) {
        const distCenter = Math.hypot(u - 0.5, v - 0.5);

        // Outer translucent ring
        const ringOuter = 178 / 512;
        const ringInner = 158 / 512;
        const dRing = Math.max(distCenter - ringOuter, ringInner - distCenter);
        const aRing = clamp01(0.5 - dRing / pxScale) * 0.24;
        blendOver(pixel, 255, 255, 255, aRing);

        // Gold coin body
        const coinR = 136 / 512;
        const dCoin = distCenter - coinR;
        const aCoin = clamp01(0.5 - dCoin / pxScale);
        if (aCoin > 0) {
          const gGrad = clamp01(((u - 0.25) + (v - 0.25)) * 1.1);
          blendOver(
            pixel,
            lerp(253, 245, gGrad),
            lerp(230, 158, gGrad),
            lerp(138, 11, gGrad),
            aCoin
          );
          // Subtle inner coin bevel
          const dInner = Math.max(distCenter - 114 / 512, 106 / 512 - distCenter);
          const aInner = clamp01(0.5 - dInner / pxScale) * 0.4;
          blendOver(pixel, 217, 119, 6, aInner);
        }

        // Lightning bolt emblem (3-second speed)
        const dBolt = sdfPolygon(u, v, bolt) - 4 / 512;
        const aBolt = clamp01(0.5 - dBolt / pxScale);
        blendOver(pixel, 6, 78, 59, aBolt);
      }

      const idx = (y * size + x) * 4;
      buf[idx] = Math.round(pixel[0]);
      buf[idx + 1] = Math.round(pixel[1]);
      buf[idx + 2] = Math.round(pixel[2]);
      buf[idx + 3] = Math.round(pixel[3] * 255);
    }
  }

  return encodePng(size, size, buf);
}

const targets = [
  { file: 'icon-192.png', size: 192, maskable: false },
  { file: 'icon-512.png', size: 512, maskable: false },
  { file: 'apple-touch-icon.png', size: 180, maskable: true },
];

for (const t of targets) {
  const png = generateIcon(t.size, t.maskable);
  const outPath = path.join(publicDir, t.file);
  fs.writeFileSync(outPath, png);
  console.log(`Generated ${t.file} (${t.size}x${t.size}, ${png.length} bytes)`);
}
