#!/usr/bin/env node
// Generates PLACEHOLDER app icons and splash art in assets/images/placeholder/.
//
// The designer's files can't be used directly (SPEC §8: rounded corners, margins and
// non-square canvases are baked in). Until full-bleed exports arrive, this draws a
// simple tree in brand colours: orange canopy, cream trunk, on brand blue. Replace the
// files (and the paths in app.config.ts) when the real exports arrive.
//
// Usage: node scripts/make-icons.mjs
// No dependencies: shapes are drawn with 4×4 supersampling and written as PNG with zlib.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const OUT_DIR = path.join('assets', 'images', 'placeholder');

const BRAND_BLUE = [0x00, 0x40, 0x80];
const BRAND_ORANGE = [0xf7, 0x97, 0x1c];
const CREAM = [0xf5, 0xf0, 0xe6];
const WHITE = [0xff, 0xff, 0xff];

// The tree in its own unit square (0..1 on both axes, y down).
const CANOPY = [
  { cx: 0.5, cy: 0.3, r: 0.24 },
  { cx: 0.3, cy: 0.44, r: 0.19 },
  { cx: 0.7, cy: 0.44, r: 0.19 },
  { cx: 0.5, cy: 0.5, r: 0.2 },
];
const TRUNK = { x0: 0.45, x1: 0.55, y0: 0.55, y1: 0.86 };
const GROUND = { cx: 0.5, cy: 0.88, rx: 0.26, ry: 0.04 };

function inCanopy(x, y) {
  return CANOPY.some(({ cx, cy, r }) => (x - cx) ** 2 + (y - cy) ** 2 <= r * r);
}
function inTrunk(x, y) {
  return x >= TRUNK.x0 && x <= TRUNK.x1 && y >= TRUNK.y0 && y <= TRUNK.y1;
}
function inGround(x, y) {
  return ((x - GROUND.cx) / GROUND.rx) ** 2 + ((y - GROUND.cy) / GROUND.ry) ** 2 <= 1;
}

/**
 * Renders one image.
 * @param {object} o
 * @param {number} o.size output width and height in pixels
 * @param {number} o.treeScale share of the canvas the tree's unit square covers
 * @param {number[] | null} o.background RGB, or null for transparent
 * @param {number[]} o.canopy RGB
 * @param {number[]} o.trunk RGB
 */
function render({ size, treeScale, background, canopy, trunk }) {
  const SS = 4; // samples per axis per pixel
  const alpha = background === null;
  const channels = alpha ? 4 : 3;
  const pixels = Buffer.alloc(size * size * channels);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          // Canvas position 0..1, then into the tree's unit square.
          const u = (px + (sx + 0.5) / SS) / size;
          const v = (py + (sy + 0.5) / SS) / size;
          const x = (u - 0.5) / treeScale + 0.5;
          const y = (v - 0.5) / treeScale + 0.5;
          const colour = inCanopy(x, y)
            ? canopy
            : inTrunk(x, y) || inGround(x, y)
              ? trunk
              : background;
          if (colour) {
            r += colour[0];
            g += colour[1];
            b += colour[2];
            a += 1;
          }
        }
      }
      const i = (py * size + px) * channels;
      const n = SS * SS;
      if (alpha) {
        // Straight (non-premultiplied) alpha: average colour of the covered samples.
        // Fully transparent pixels take the nearby shape's colour rather than black,
        // because resizers that don't premultiply (Android's) blend it into the edges.
        const treeY = ((py + 0.5) / size - 0.5) / treeScale + 0.5;
        const bleed = treeY < TRUNK.y0 ? canopy : trunk;
        pixels[i] = a ? Math.round(r / a) : bleed[0];
        pixels[i + 1] = a ? Math.round(g / a) : bleed[1];
        pixels[i + 2] = a ? Math.round(b / a) : bleed[2];
        pixels[i + 3] = Math.round((a / n) * 255);
      } else {
        pixels[i] = Math.round(r / n);
        pixels[i + 1] = Math.round(g / n);
        pixels[i + 2] = Math.round(b / n);
      }
    }
  }
  return encodePng(size, size, pixels, alpha);
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buffer) {
  let c = 0xffffffff;
  for (const byte of buffer) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

function encodePng(width, height, pixels, alpha) {
  const channels = alpha ? 4 : 3;
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = alpha ? 6 : 2; // colour type: RGBA or RGB
  // compression, filter and interlace stay 0
  const rows = Buffer.alloc((width * channels + 1) * height);
  for (let y = 0; y < height; y++) {
    rows[y * (width * channels + 1)] = 0; // filter: none
    pixels.copy(
      rows,
      y * (width * channels + 1) + 1,
      y * width * channels,
      (y + 1) * width * channels,
    );
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(rows, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const IMAGES = {
  // iOS and the store listing: full bleed, no transparency, no rounded corners.
  'icon.png': {
    size: 1024,
    treeScale: 0.62,
    background: BRAND_BLUE,
    canopy: BRAND_ORANGE,
    trunk: CREAM,
  },
  // Android adaptive icon layers. Launchers crop to the middle ~66% and may mask it to
  // a circle, so the tree stays well inside that; the background is #004080 in config.
  'android-foreground.png': {
    size: 1024,
    treeScale: 0.42,
    background: null,
    canopy: BRAND_ORANGE,
    trunk: CREAM,
  },
  'android-monochrome.png': {
    size: 1024,
    treeScale: 0.42,
    background: null,
    canopy: WHITE,
    trunk: WHITE,
  },
  // Splash: tree on transparent; the splash background colour is #004080 in config.
  'splash.png': {
    size: 1024,
    treeScale: 0.9,
    background: null,
    canopy: BRAND_ORANGE,
    trunk: CREAM,
  },
  // Android notification small icon (task 5.3): 96×96, all white on transparent; Android tints
  // it with the notification colour (#004080 in config).
  'notification-icon.png': {
    size: 96,
    treeScale: 0.9,
    background: null,
    canopy: WHITE,
    trunk: WHITE,
  },
  'favicon.png': {
    size: 48,
    treeScale: 0.8,
    background: BRAND_BLUE,
    canopy: BRAND_ORANGE,
    trunk: CREAM,
  },
};

fs.mkdirSync(OUT_DIR, { recursive: true });
for (const [file, options] of Object.entries(IMAGES)) {
  const target = path.join(OUT_DIR, file);
  fs.writeFileSync(target, render(options));
  console.log(`wrote ${target} (${options.size}×${options.size})`);
}
fs.writeFileSync(
  path.join(OUT_DIR, 'README.md'),
  '# Placeholder icons\n\nGenerated by `node scripts/make-icons.mjs`. Not final artwork: ' +
    "replace with the designer's full-bleed exports (SPEC §8) and update `app.config.ts`.\n",
);
