#!/usr/bin/env node
/**
 * Grow365 app icon: Lou's "365 and a drop" artwork (supplied 2026-12-17 as new-icon.svg, a
 * Pixelmator export that wraps one high-resolution picture). The human asked for this exact
 * icon everywhere, so nothing is redrawn: every export is Lou's pixels, resized.
 *
 *   assets/images/app-icon/source/grow365-icon.svg   Lou's file, unchanged (the only input)
 *   assets/images/app-icon/*.png                     the exports app.config.ts and the app use
 *
 * The one thing made here is the blue ground behind Lou's rounded corners: a smooth fit of the
 * artwork's own background (it fills the corners of the square icons, which iOS and the app round
 * again, and makes the Android adaptive icon's background layer). The Android monochrome and
 * notification icons are silhouettes traced from the artwork's digits and drop.
 *
 * Rendering needs two packages that are not app dependencies, so install them somewhere else
 * and point NODE_PATH at them:
 *
 *   npm install --prefix <folder> @resvg/resvg-js pngjs
 *   NODE_PATH=<folder>/node_modules node scripts/make-icons.cjs
 *
 * src/__tests__/app-config.test.ts checks the sizes and transparency of the exports.
 */
const fs = require('node:fs');
const path = require('node:path');

let Resvg;
let PNG;
try {
  ({ Resvg } = require('@resvg/resvg-js'));
  ({ PNG } = require('pngjs'));
} catch {
  console.error(
    'make-icons needs @resvg/resvg-js and pngjs. Install them outside the app and set NODE_PATH:\n' +
      '  npm install --prefix <folder> @resvg/resvg-js pngjs\n' +
      '  NODE_PATH=<folder>/node_modules node scripts/make-icons.cjs',
  );
  process.exit(1);
}

const ROOT = path.join(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'assets', 'images', 'app-icon');
const SOURCE = path.join(OUT_DIR, 'source', 'grow365-icon.svg');

/** Android adaptive icon: the artwork's width on the 108 dp canvas, so all of it shows in the 66 dp circle. */
const ADAPTIVE_ART = 0.61;
/** The splash shows the rounded tile at half the 1024 canvas, inside Android 12's circle. */
const SPLASH_TILE = 0.5;
/** The foreground fades into the background layer over this share of its width (only blue there). */
const FEATHER = 0.08;
/** Where the drop begins (in Lou's 1500 px artwork); the digits are to its left. */
const DROP_LEFT = 560;

// ---------------------------------------------------------------------------------------------
// Images are { w, h, d: Float32Array } with straight (not premultiplied) RGBA in 0..1.

function image(w, h) {
  return { w, h, d: new Float32Array(w * h * 4) };
}

function fromPng(buffer) {
  const png = PNG.sync.read(buffer);
  const img = image(png.width, png.height);
  for (let i = 0; i < png.data.length; i += 1) img.d[i] = png.data[i] / 255;
  return img;
}

function crop(img, x0, y0, w, h) {
  const out = image(w, h);
  for (let y = 0; y < h; y += 1) {
    const from = ((y + y0) * img.w + x0) * 4;
    out.d.set(img.d.subarray(from, from + w * 4), y * w * 4);
  }
  return out;
}

/** Area-weighted resize (a box filter over premultiplied colour), good for large reductions. */
function resize(img, w, h) {
  // One direction at a time: `n` source samples become `dn` along that direction.
  const pass = (src, sw, sh, dn, horizontal) => {
    const n = horizontal ? sw : sh;
    const other = horizontal ? sh : sw;
    const ow = horizontal ? dn : sw;
    const out = new Float32Array(ow * (horizontal ? sh : dn) * 4);
    const scale = n / dn;
    for (let o = 0; o < dn; o += 1) {
      const a = o * scale;
      const b = a + scale;
      for (let k = 0; k < other; k += 1) {
        const acc = [0, 0, 0, 0];
        for (let s = Math.floor(a); s < Math.min(n, Math.ceil(b)); s += 1) {
          const weight = Math.min(b, s + 1) - Math.max(a, s);
          const i = (horizontal ? k * sw + s : s * sw + k) * 4;
          for (let c = 0; c < 4; c += 1) acc[c] += src[i + c] * weight;
        }
        const j = (horizontal ? k * ow + o : o * ow + k) * 4;
        for (let c = 0; c < 4; c += 1) out[j + c] = acc[c] / scale;
      }
    }
    return out;
  };
  const pre = new Float32Array(img.d.length);
  for (let i = 0; i < pre.length; i += 4) {
    const a = img.d[i + 3];
    pre[i] = img.d[i] * a;
    pre[i + 1] = img.d[i + 1] * a;
    pre[i + 2] = img.d[i + 2] * a;
    pre[i + 3] = a;
  }
  const across = pass(pre, img.w, img.h, w, true);
  const down = pass(across, w, img.h, h, false);
  const out = image(w, h);
  for (let i = 0; i < down.length; i += 4) {
    const a = down[i + 3];
    out.d[i] = a > 0 ? down[i] / a : 0;
    out.d[i + 1] = a > 0 ? down[i + 1] / a : 0;
    out.d[i + 2] = a > 0 ? down[i + 2] / a : 0;
    out.d[i + 3] = a;
  }
  return out;
}

/** Draws `top` over `bottom` at (x, y) (straight alpha), changing `bottom`. */
function drawOver(bottom, top, x, y) {
  for (let ty = 0; ty < top.h; ty += 1) {
    for (let tx = 0; tx < top.w; tx += 1) {
      const bx = tx + x;
      const by = ty + y;
      if (bx < 0 || by < 0 || bx >= bottom.w || by >= bottom.h) continue;
      const t = (ty * top.w + tx) * 4;
      const b = (by * bottom.w + bx) * 4;
      const ta = top.d[t + 3];
      const ba = bottom.d[b + 3];
      const a = ta + ba * (1 - ta);
      for (let c = 0; c < 3; c += 1) {
        bottom.d[b + c] = a > 0 ? (top.d[t + c] * ta + bottom.d[b + c] * ba * (1 - ta)) / a : 0;
      }
      bottom.d[b + 3] = a;
    }
  }
  return bottom;
}

function toPng(img, { opaque }) {
  const png = new PNG({ width: img.w, height: img.h });
  for (let i = 0; i < img.d.length; i += 1) {
    png.data[i] = Math.max(0, Math.min(255, Math.round(img.d[i] * 255)));
  }
  return PNG.sync.write(png, opaque ? { colorType: 2 } : { colorType: 6 });
}

function write(file, img, opts) {
  fs.writeFileSync(path.join(OUT_DIR, file), toPng(img, opts));
  console.log(`  ${file} ${img.w}×${img.h}`);
}

// ---------------------------------------------------------------------------------------------
// Lou's artwork, exactly as the SVG shows it, cropped to a square.

const rendered = fromPng(
  new Resvg(fs.readFileSync(SOURCE), { fitTo: { mode: 'original' } }).render().asPng(),
);
// The SVG is 1500 × 1504: take the middle 1500 rows.
const SIZE = Math.min(rendered.w, rendered.h);
const art = crop(
  rendered,
  Math.floor((rendered.w - SIZE) / 2),
  Math.floor((rendered.h - SIZE) / 2),
  SIZE,
  SIZE,
);

// ---------------------------------------------------------------------------------------------
// The blue ground: a least-squares fit of the artwork's background, per channel, with
// terms 1, u, v, u², v², uv (u and v from 0 to 1 across the artwork).

const at = (x, y) => (y * SIZE + x) * 4;
const terms = (u, v) => [1, u, v, u * u, v * v, u * v];
const s = (v) => v * (SIZE / 1500); // layout measured on Lou's 1500 px artwork
const isFigure = (x, y) =>
  (x >= s(190) && x <= s(520) && y >= s(170) && y <= s(1345)) || // the digits
  (x >= s(580) && x <= s(1335) && y >= s(140) && y <= s(1335)); // the drop

function fitGround() {
  const n = 6;
  const ata = Array.from({ length: n }, () => new Array(n).fill(0));
  const atb = [0, 1, 2].map(() => new Array(n).fill(0));
  const margin = Math.round(s(60));
  for (let y = margin; y < SIZE - margin; y += 2) {
    for (let x = margin; x < SIZE - margin; x += 2) {
      const i = at(x, y);
      if (art.d[i + 3] < 1 || isFigure(x, y)) continue;
      const t = terms(x / SIZE, y / SIZE);
      for (let r = 0; r < n; r += 1) {
        for (let c = 0; c < n; c += 1) ata[r][c] += t[r] * t[c];
        for (let ch = 0; ch < 3; ch += 1) atb[ch][r] += t[r] * art.d[i + ch];
      }
    }
  }
  const solve = (m, b) => {
    const a = m.map((row, r) => [...row, b[r]]);
    for (let col = 0; col < n; col += 1) {
      let pivot = col;
      for (let r = col + 1; r < n; r += 1) {
        if (Math.abs(a[r][col]) > Math.abs(a[pivot][col])) pivot = r;
      }
      [a[col], a[pivot]] = [a[pivot], a[col]];
      for (let r = 0; r < n; r += 1) {
        if (r === col) continue;
        const f = a[r][col] / a[col][col];
        for (let c = col; c <= n; c += 1) a[r][c] -= f * a[col][c];
      }
    }
    return a.map((row, r) => row[n] / row[r]);
  };
  return [0, 1, 2].map((ch) => solve(ata, atb[ch]));
}

const GROUND = fitGround();
/** The ground's colour at artwork position (u, v); outside 0..1 it is held near the edge. */
function groundAt(u, v) {
  const t = terms(Math.max(-0.2, Math.min(1.2, u)), Math.max(-0.2, Math.min(1.2, v)));
  return GROUND.map((k) =>
    Math.max(
      0,
      Math.min(
        1,
        k.reduce((sum, c, i) => sum + c * t[i], 0),
      ),
    ),
  );
}

function groundImage(w, h, toU, toV) {
  const img = image(w, h);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const [r, g, b] = groundAt(toU(x), toV(y));
      img.d.set([r, g, b, 1], (y * w + x) * 4);
    }
  }
  return img;
}

// Lou's artwork over its own ground: a full-bleed square for the icons that get rounded again.
const fullBleed = drawOver(
  groundImage(
    SIZE,
    SIZE,
    (x) => x / SIZE,
    (y) => y / SIZE,
  ),
  art,
  0,
  0,
);

// ---------------------------------------------------------------------------------------------
// Silhouettes: where the artwork is much lighter than its ground (the white digits, the drop's
// rim and light body). The drop's inside is filled so it reads as one shape; the digits' holes stay.

let silhouetteCache;
function silhouette() {
  if (silhouetteCache) return silhouetteCache;
  const mask = new Float32Array(SIZE * SIZE);
  for (let y = 0; y < SIZE; y += 1) {
    for (let x = 0; x < SIZE; x += 1) {
      if (!isFigure(x, y)) continue;
      const ground = groundAt(x / SIZE, y / SIZE);
      const i = at(x, y);
      let t;
      if (x < s(DROP_LEFT)) {
        // The digits: red is low in the blue ground and high in their white.
        const lift = fullBleed.d[i] - ground[0];
        t = (lift - 0.18) / 0.2;
      } else {
        // The drop: its glass is only a little lighter than the ground and its rim has dark
        // lines, so take any change of colour from the ground.
        const dist = Math.hypot(
          fullBleed.d[i] - ground[0],
          fullBleed.d[i + 1] - ground[1],
          fullBleed.d[i + 2] - ground[2],
        );
        t = (dist - 0.05) / 0.05;
      }
      t = Math.max(0, Math.min(1, t));
      mask[y * SIZE + x] = t * t * (3 - 2 * t);
    }
  }
  // Fill the drop: anything inside it that can't reach the edge through background.
  const outside = new Uint8Array(SIZE * SIZE);
  const stack = [];
  for (let k = 0; k < SIZE; k += 1) {
    stack.push(k, (SIZE - 1) * SIZE + k, k * SIZE, k * SIZE + SIZE - 1);
  }
  while (stack.length > 0) {
    const p = stack.pop();
    if (outside[p] || mask[p] >= 0.5) continue;
    outside[p] = 1;
    const x = p % SIZE;
    const y = (p - x) / SIZE;
    if (x > 0) stack.push(p - 1);
    if (x < SIZE - 1) stack.push(p + 1);
    if (y > 0) stack.push(p - SIZE);
    if (y < SIZE - 1) stack.push(p + SIZE);
  }
  for (let p = 0; p < mask.length; p += 1) {
    if (!outside[p] && p % SIZE >= s(DROP_LEFT)) mask[p] = 1;
  }
  silhouetteCache = mask;
  return mask;
}

function whiteFromMask(mask, keep = () => true) {
  const img = image(SIZE, SIZE);
  for (let p = 0; p < mask.length; p += 1) {
    img.d.set([1, 1, 1, keep(p % SIZE) ? mask[p] : 0], p * 4);
  }
  return img;
}

function bounds(img) {
  let [x0, y0, x1, y1] = [img.w, img.h, 0, 0];
  for (let y = 0; y < img.h; y += 1) {
    for (let x = 0; x < img.w; x += 1) {
      if (img.d[(y * img.w + x) * 4 + 3] > 0.02) {
        x0 = Math.min(x0, x);
        y0 = Math.min(y0, y);
        x1 = Math.max(x1, x);
        y1 = Math.max(y1, y);
      }
    }
  }
  return { x0, y0, x1, y1 };
}

// ---------------------------------------------------------------------------------------------
// The exports.

/** `img` scaled to `fraction` of a `size` canvas, and where it goes to be centred. */
function centred(img, size, fraction) {
  const side = Math.round(size * fraction);
  const offset = Math.round((size - side) / 2);
  return { scaled: resize(img, side, side), offset, side };
}

/** Fades the outer band of `img` to transparent (only the blue ground is there). */
function feathered(img) {
  const out = image(img.w, img.h);
  out.d.set(img.d);
  const band = img.w * FEATHER;
  for (let y = 0; y < img.h; y += 1) {
    for (let x = 0; x < img.w; x += 1) {
      const edge = Math.min(x + 0.5, y + 0.5, img.w - x - 0.5, img.h - y - 0.5);
      const t = Math.max(0, Math.min(1, edge / band));
      out.d[(y * img.w + x) * 4 + 3] *= t * t * (3 - 2 * t);
    }
  }
  return out;
}

console.log('Grow365 icon exports from', path.relative(ROOT, SOURCE));

write('icon.png', resize(fullBleed, 1024, 1024), { opaque: true });
write('logo.png', resize(fullBleed, 384, 384), { opaque: true });

{
  const canvas = 1024;
  const { scaled, offset, side } = centred(fullBleed, canvas, ADAPTIVE_ART);
  // The background layer continues the artwork's ground beyond its edges, so the two meet unseen.
  const toArt = (p) => (p - offset) / side;
  write('android-background.png', groundImage(canvas, canvas, toArt, toArt), { opaque: true });
  write(
    'android-foreground.png',
    drawOver(image(canvas, canvas), feathered(scaled), offset, offset),
    { opaque: false },
  );
  const mono = centred(whiteFromMask(silhouette()), canvas, ADAPTIVE_ART);
  write(
    'android-monochrome.png',
    drawOver(image(canvas, canvas), mono.scaled, mono.offset, mono.offset),
    { opaque: false },
  );
}

{
  const { scaled, offset } = centred(art, 1024, SPLASH_TILE);
  write('splash.png', drawOver(image(1024, 1024), scaled, offset, offset), { opaque: false });
}

write('favicon.png', resize(art, 48, 48), { opaque: false });

{
  // The drop alone, white, filling the 96 px status-bar icon with a little room (digits would be
  // unreadable at that size).
  const drop = whiteFromMask(silhouette(), (x) => x >= s(DROP_LEFT));
  const b = bounds(drop);
  const w = b.x1 - b.x0 + 1;
  const h = b.y1 - b.y0 + 1;
  const box = Math.max(w, h);
  const square = drawOver(
    image(box, box),
    crop(drop, b.x0, b.y0, w, h),
    Math.round((box - w) / 2),
    Math.round((box - h) / 2),
  );
  const size = 96;
  const inner = 84;
  const pad = (size - inner) / 2;
  write(
    'notification-icon.png',
    drawOver(image(size, size), resize(square, inner, inner), pad, pad),
    {
      opaque: false,
    },
  );
}

const middle = groundAt(0.5, 0.5).map((v) => Math.round(v * 255));
console.log(
  'Ground middle (adaptiveIcon.backgroundColor): #' +
    middle
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase(),
);
