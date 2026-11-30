import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

// Pure-Node anti-aliased PNG renderer for PWA icons (180, 192, 512, maskable 512)
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePNG(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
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
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    sig,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function blend(dst, r, g, b, a) {
  const inv = 1 - a;
  dst[0] = r * a + dst[0] * inv;
  dst[1] = g * a + dst[1] * inv;
  dst[2] = b * a + dst[2] * inv;
  dst[3] = Math.min(1, a + dst[3] * inv);
}

function sampleIcon(nx, ny, maskable) {
  // Normalized coordinates [-1, 1]
  const scale = maskable ? 0.78 : 0.94;
  const x = nx / scale;
  const y = ny / scale;

  // Background Deep Navy #102A43
  const c = [16, 42, 67, 1];

  // Subtle rounded corners if not maskable (maskable must be full bleed!)
  if (!maskable) {
    const corner = 0.78;
    const dx = Math.max(Math.abs(nx) - corner, 0);
    const dy = Math.max(Math.abs(ny) - corner, 0);
    const dCorner = Math.hypot(dx, dy) - (1 - corner);
    if (dCorner > 0.015) return [0, 0, 0, 0];
  }

  // Outer warm gold ring #C5A46D
  const distCenter = Math.hypot(x, y);
  if (Math.abs(distCenter - 0.84) < 0.022) {
    blend(c, 197, 164, 109, 0.38);
  }

  // Location pin silhouette: circle top at (0, -0.14) r=0.52 + tapered point to (0, 0.72)
  const py = y + 0.14;
  const inCircle = Math.hypot(x, py) <= 0.52;
  let inTail = false;
  if (y > -0.05 && y <= 0.72) {
    const t = (y - (-0.05)) / (0.72 - (-0.05));
    const halfW = 0.505 * Math.pow(1 - t, 1.12);
    if (Math.abs(x) <= halfW) inTail = true;
  }

  if (inCircle || inTail) {
    // Medical Teal #0D9488
    blend(c, 13, 148, 136, 1);
  }

  // Inner soft white circle #F8FAFC
  const dInner = Math.hypot(x, y + 0.15);
  if (dInner <= 0.30) {
    blend(c, 248, 250, 252, 1);
  } else if (Math.abs(dInner - 0.32) < 0.018) {
    blend(c, 197, 164, 109, 0.85);
  }

  // Deep Navy medical cross inside white circle
  const cx = x;
  const cy = y + 0.15;
  const inVert = Math.abs(cx) <= 0.068 && Math.abs(cy) <= 0.19;
  const inHorz = Math.abs(cy) <= 0.068 && Math.abs(cx) <= 0.19;
  if (inVert || inHorz) {
    blend(c, 16, 42, 67, 1);
  }

  // Gold center dot
  if (Math.hypot(cx, cy) <= 0.036) {
    blend(c, 197, 164, 109, 1);
  }

  return c;
}

function renderIcon(size, maskable, outFile) {
  const rgba = Buffer.alloc(size * size * 4);
  const sub = 2; // 2x2 supersampling for crisp edges
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < sub; sy++) {
        for (let sx = 0; sx < sub; sx++) {
          const nx = ((x + (sx + 0.5) / sub) / size) * 2 - 1;
          const ny = ((y + (sy + 0.5) / sub) / size) * 2 - 1;
          const s = sampleIcon(nx, ny, maskable);
          r += s[0] * s[3];
          g += s[1] * s[3];
          b += s[2] * s[3];
          a += s[3];
        }
      }
      const n = sub * sub;
      const idx = (y * size + x) * 4;
      const avgA = a / n;
      rgba[idx] = avgA > 0 ? Math.round(r / a) : 0;
      rgba[idx + 1] = avgA > 0 ? Math.round(g / a) : 0;
      rgba[idx + 2] = avgA > 0 ? Math.round(b / a) : 0;
      rgba[idx + 3] = Math.round(avgA * 255);
    }
  }
  const png = encodePNG(size, size, rgba);
  fs.writeFileSync(path.resolve(outFile), png);
  console.log(`Generated ${outFile} (${size}x${size}, maskable=${maskable}, ${png.length} bytes)`);
}

renderIcon(180, false, 'public/apple-touch-icon.png');
renderIcon(192, false, 'public/pwa-192x192.png');
renderIcon(512, false, 'public/pwa-512x512.png');
renderIcon(512, true, 'public/pwa-maskable-512x512.png');
