#!/usr/bin/env node
/**
 * Grow365 app icon (Lou's "365 + drop" design, redrawn as vectors on 2026-12-17).
 *
 * One vector definition makes every icon file the app uses:
 *   assets/images/app-icon/source/*.svg   the vector artwork (hand these to a designer)
 *   assets/images/app-icon/*.png          the exports app.config.ts and the app point at
 *
 * The digits are Nunito ExtraBold (SIL Open Font License) converted to outlines, so the SVGs
 * need no font. Rendering needs two packages that are not app dependencies, so install them
 * somewhere else and point NODE_PATH at them:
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
const SRC_DIR = path.join(OUT_DIR, 'source');

/** The artwork is drawn on a 1024 × 1024 canvas, the size of the iOS icon. */
const S = 1024;

// Colours sampled from Lou's PNG, then evened out: a sky-to-ocean blue ground, near-white digits.
const C = {
  skyTop: '#19B0F0',
  skyMid: '#1684E0',
  skyBottom: '#0B4DC4',
  deep: '#06318A',
  digitTop: '#FFFFFF',
  digitBottom: '#E2F1FC',
  white: '#FFFFFF',
};

/** Nunito ExtraBold outlines at 1000 units per em, baseline at y = 0 (y grows downwards). */
const GLYPHS = {
  3: 'M283 11Q230 11 175.5-1.5Q121-14 81-37Q55-51 45.5-70.5Q36-90 38.5-109Q41-128 54-142.5Q67-157 87.5-161Q108-165 133-153Q172-134 207-126Q242-118 277-118Q317-118 344-128.5Q371-139 385-159Q399-179 399-209Q399-251 370-272Q341-293 285-293L226-293Q193-293 175.5-309.5Q158-326 158-355Q158-385 175.5-401.5Q193-418 226-418L270-418Q304-418 327.5-428.5Q351-439 364.5-458Q378-477 378-505Q378-545 350.5-566Q323-587 271-587Q239-587 208-579.5Q177-572 141-553Q119-542 100-546Q81-550 68.5-564Q56-578 52.5-596.5Q49-615 57.5-634Q66-653 89-665Q132-690 182.5-703Q233-716 285-716Q361-716 415-693Q469-670 498-627.5Q527-585 527-525Q527-484 511-450Q495-416 466.5-392.5Q438-369 397-359L397-372Q468-360 508-313Q548-266 548-195Q548-132 516-85.5Q484-39 424.5-14Q365 11 283 11',
  6: 'M327 11Q237 11 174-31Q111-73 78-152Q45-231 45-343Q45-432 66.5-501Q88-570 128-618Q168-666 226.5-691Q285-716 358-716Q401-716 445-704Q489-692 527-668Q547-658 554.5-639.5Q562-621 559-602Q556-583 544-568.5Q532-554 513.5-549.5Q495-545 471-556Q440-573 411.5-580Q383-587 356-587Q303-587 266-563Q229-539 210.5-491Q192-443 192-372L192-307L178-307Q187-355 211.5-388.5Q236-422 274-440Q312-458 358-458Q418-458 464.5-428.5Q511-399 538-347.5Q565-296 565-230Q565-160 535-105.5Q505-51 451.5-20Q398 11 327 11M319-110Q350-110 373.5-124Q397-138 409.5-164Q422-190 422-224Q422-258 409.5-283.5Q397-309 373.5-323.5Q350-338 319-338Q288-338 264.5-323.5Q241-309 228-283.5Q215-258 215-224Q215-190 228-164Q241-138 264.5-124Q288-110 319-110',
  5: 'M301 11Q250 11 196-2Q142-15 97-41Q74-54 65.5-73Q57-92 60.5-112Q64-132 76.5-146.5Q89-161 108.5-165Q128-169 152-156Q187-138 223.5-128Q260-118 298-118Q336-118 363-131Q390-144 404-167Q418-190 418-221Q418-269 387.5-298Q357-327 305-327Q279-327 252.5-318.5Q226-310 198-289Q188-281 172-274Q156-267 138-267Q107-267 92-281.5Q77-296 77-324L77-638Q77-671 94.5-688Q112-705 144-705L465-705Q498-705 515-688.5Q532-672 532-641Q532-611 515-594.5Q498-578 465-578L226-578L226-387L188-387Q213-418 254-435Q295-452 344-452Q411-452 461-423.5Q511-399 539-344Q567-293 567-226Q567-156 535-102.5Q503-49 443-19Q383 11 301 11',
};
/** Horizontal ink extents of each glyph, for centring the column. */
const GLYPH_X = { 3: [38, 548], 6: [45, 565], 5: [59, 567] };

// Layout, measured from Lou's PNG (319 px) and scaled to 1024: a column of digits on the left,
// a drop on the right, both centred vertically.
const DIGIT_HEIGHT = 228; // cap height of each digit
const DIGIT_SCALE = DIGIT_HEIGHT / 716;
const DIGIT_CENTRE_X = 238;
const BASELINES = { 3: 356, 6: 626, 5: 896 };
const DROP = { cx: 656, cy: 670, r: 232, tipY: 120 };

const n = (v) => Number(v.toFixed(1));

function digitsPath() {
  return Object.keys(BASELINES)
    .map((ch) => {
      const [l, r] = GLYPH_X[ch];
      const x = DIGIT_CENTRE_X - ((l + r) / 2) * DIGIT_SCALE;
      return `<path transform="translate(${n(x)} ${BASELINES[ch]}) scale(${DIGIT_SCALE.toFixed(5)})" d="${GLYPHS[ch]}"/>`;
    })
    .join('');
}

/** A drop: a pointed tip that flares into a round body (a half circle at the bottom). */
function dropPath({ cx, cy, r, tipY }, inset = 0) {
  const rr = r - inset;
  const ty = tipY + inset * 2.4;
  const h = cy - ty;
  return [
    `M${n(cx)} ${n(ty)}`,
    `C${n(cx + 0.05 * rr)} ${n(ty + 0.36 * h)} ${n(cx + rr)} ${n(cy - 0.72 * rr)} ${n(cx + rr)} ${n(cy)}`,
    `A${n(rr)} ${n(rr)} 0 0 1 ${n(cx - rr)} ${n(cy)}`,
    `C${n(cx - rr)} ${n(cy - 0.72 * rr)} ${n(cx - 0.05 * rr)} ${n(ty + 0.36 * h)} ${n(cx)} ${n(ty)}`,
    'Z',
  ].join('');
}

/** The ground: sky blue at the top to ocean blue at the bottom, with a soft light from above. */
function groundDefs(y1 = 0, y2 = S) {
  return `
    <linearGradient id="sky" gradientUnits="userSpaceOnUse" x1="0" y1="${y1}" x2="0" y2="${y2}">
      <stop offset="0" stop-color="${C.skyTop}"/>
      <stop offset="0.48" stop-color="${C.skyMid}"/>
      <stop offset="1" stop-color="${C.skyBottom}"/>
    </linearGradient>
    <radialGradient id="glow" gradientUnits="userSpaceOnUse" cx="${S / 2}" cy="${y1 - (y2 - y1) * 0.08}" r="${(y2 - y1) * 0.78}">
      <stop offset="0" stop-color="${C.white}" stop-opacity="0.1"/>
      <stop offset="1" stop-color="${C.white}" stop-opacity="0"/>
    </radialGradient>`;
}

function ground() {
  return `<rect width="${S}" height="${S}" fill="url(#sky)"/><rect width="${S}" height="${S}" fill="url(#glow)"/>`;
}

/** The digits and the glass drop, in colour. */
function artDefs() {
  const { cx, cy, r, tipY } = DROP;
  return `
    <linearGradient id="digitFill" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${C.digitTop}"/>
      <stop offset="1" stop-color="${C.digitBottom}"/>
    </linearGradient>
    <filter id="digitShadow" x="-20%" y="-20%" width="140%" height="140%">
      <feDropShadow dx="0" dy="9" stdDeviation="11" flood-color="${C.deep}" flood-opacity="0.38"/>
    </filter>
    <filter id="soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="16"/></filter>
    <filter id="blur6" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="6"/></filter>
    <filter id="blur2" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="2"/></filter>
    <clipPath id="dropClip"><path d="${dropPath(DROP)}"/></clipPath>
    <linearGradient id="dropBody" gradientUnits="userSpaceOnUse" x1="0" y1="${tipY}" x2="0" y2="${cy + r}">
      <stop offset="0" stop-color="#4FB0EE" stop-opacity="0.45"/>
      <stop offset="0.5" stop-color="#8AC8F1" stop-opacity="0.6"/>
      <stop offset="1" stop-color="#DDF1FC" stop-opacity="0.97"/>
    </linearGradient>
    <radialGradient id="caustic" gradientUnits="userSpaceOnUse" cx="${cx + 0.12 * r}" cy="${cy + 0.62 * r}" r="${r * 0.95}">
      <stop offset="0" stop-color="${C.white}" stop-opacity="0.75"/>
      <stop offset="0.55" stop-color="#D9F1FF" stop-opacity="0.28"/>
      <stop offset="1" stop-color="#D9F1FF" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="rim" gradientUnits="userSpaceOnUse" x1="${cx - r}" y1="${cy + r}" x2="${cx + r}" y2="${tipY}">
      <stop offset="0" stop-color="#082F7E"/>
      <stop offset="0.5" stop-color="#1557B8"/>
      <stop offset="1" stop-color="#8CCDF5"/>
    </linearGradient>
    <linearGradient id="innerLight" gradientUnits="userSpaceOnUse" x1="${cx - r}" y1="${tipY + 0.35 * (cy - tipY)}" x2="${cx + 0.6 * r}" y2="${cy + r}">
      <stop offset="0" stop-color="${C.white}" stop-opacity="0"/>
      <stop offset="0.55" stop-color="${C.white}" stop-opacity="0.35"/>
      <stop offset="1" stop-color="${C.white}" stop-opacity="0.95"/>
    </linearGradient>
    <linearGradient id="streak" gradientUnits="userSpaceOnUse" x1="0" y1="${tipY + 120}" x2="0" y2="${cy + 0.35 * r}">
      <stop offset="0" stop-color="${C.white}" stop-opacity="0"/>
      <stop offset="0.35" stop-color="${C.white}" stop-opacity="0.85"/>
      <stop offset="1" stop-color="${C.white}" stop-opacity="0"/>
    </linearGradient>`;
}

function digits() {
  return `<g fill="url(#digitFill)" filter="url(#digitShadow)">${digitsPath()}</g>`;
}

function drop() {
  const { cx, cy, r, tipY } = DROP;
  const d = dropPath(DROP);
  const h = cy - tipY;
  // The light catching the left side: a thin streak just inside the edge, fading at both ends.
  const streak = `M${n(cx - 0.12 * r)} ${n(tipY + 0.3 * h)}C${n(cx - 0.42 * r)} ${n(tipY + 0.55 * h)} ${n(cx - 0.8 * r)} ${n(cy - 0.32 * r)} ${n(cx - 0.8 * r)} ${n(cy + 0.08 * r)}`;
  // A fainter streak on the right, under the tip.
  const streakRight = `M${n(cx + 0.1 * r)} ${n(tipY + 0.4 * h)}C${n(cx + 0.3 * r)} ${n(tipY + 0.55 * h)} ${n(cx + 0.55 * r)} ${n(cy - 0.62 * r)} ${n(cx + 0.66 * r)} ${n(cy - 0.36 * r)}`;
  // Light passing through the drop lands on its inner bottom-right edge.
  const a0 = (12 * Math.PI) / 180;
  const a1 = (78 * Math.PI) / 180;
  const ri = r * 0.84;
  const glow = `M${n(cx + ri * Math.cos(a0))} ${n(cy + ri * Math.sin(a0))}A${n(ri)} ${n(ri)} 0 0 1 ${n(cx + ri * Math.cos(a1))} ${n(cy + ri * Math.sin(a1))}`;
  return `
    <path d="${d}" fill="${C.deep}" opacity="0.42" transform="translate(0 24)" filter="url(#soft)"/>
    <path d="${d}" fill="url(#dropBody)"/>
    <g clip-path="url(#dropClip)">
      <path d="${d}" fill="none" stroke="#0A44A8" stroke-opacity="0.42" stroke-width="56" filter="url(#blur6)"/>
      <path d="${d}" fill="url(#caustic)"/>
      <path d="${d}" fill="none" stroke="url(#innerLight)" stroke-width="26" filter="url(#blur2)"/>
      <path d="${glow}" fill="none" stroke="${C.white}" stroke-opacity="0.85" stroke-width="12" stroke-linecap="round" filter="url(#blur2)"/>
      <path d="${streak}" fill="none" stroke="url(#streak)" stroke-width="20" stroke-linecap="round" filter="url(#blur2)"/>
      <path d="${streakRight}" fill="none" stroke="${C.white}" stroke-opacity="0.45" stroke-width="9" stroke-linecap="round" filter="url(#blur2)"/>
    </g>
    <path d="${d}" fill="none" stroke="url(#rim)" stroke-width="10" stroke-linejoin="round"/>
    <ellipse cx="${n(cx - 0.56 * r)}" cy="${n(cy + 0.5 * r)}" rx="15" ry="8" fill="${C.white}" transform="rotate(42 ${n(cx - 0.56 * r)} ${n(cy + 0.5 * r)})"/>
    <circle cx="${n(cx + 0.62 * r)}" cy="${n(cy - 0.28 * r)}" r="7" fill="${C.white}" opacity="0.9"/>`;
}

/** The art centred on the canvas at a scale (1 = the iOS icon's layout). */
function scaled(scale, body) {
  if (scale === 1) return body;
  const t = S / 2;
  return `<g transform="translate(${t} ${t}) scale(${scale}) translate(${-t} ${-t})">${body}</g>`;
}

const svg = (defs, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${S} ${S}" width="${S}" height="${S}">\n  <defs>${defs}\n  </defs>\n  ${body}\n</svg>\n`;

/** The rounded tile used where the icon stands alone (favicon, splash), iOS-like corners. */
const tile = (size, offset) =>
  `<rect x="${offset}" y="${offset}" width="${size}" height="${size}" rx="${n(size * 0.2237)}"/>`;

// Android adaptive icons show the middle two thirds of each layer, often as a circle. The art is
// scaled so the digits' corners stay inside that circle, and the ground's gradient is stretched
// over the visible part so it looks like the iOS icon.
const ADAPTIVE_ART = 0.62;
const ADAPTIVE_VISIBLE = [S * (1 / 6), S * (5 / 6)];
// Android 12+ splash screens mask the image to a circle of two thirds of its width: the tile stays inside.
const SPLASH_TILE = 0.5;

const SOURCES = {
  // The full icon: ground, digits and drop, square and full bleed (iOS adds the corners).
  'grow365-icon.svg': svg(groundDefs() + artDefs(), `${ground()}\n  ${digits()}\n  ${drop()}`),
  // Digits and drop on transparent: Android's adaptive foreground.
  'grow365-mark.svg': svg(artDefs(), scaled(ADAPTIVE_ART, `${digits()}${drop()}`)),
  // The ground alone: Android's adaptive background.
  'grow365-background.svg': svg(groundDefs(...ADAPTIVE_VISIBLE), ground()),
  // One colour: Android 13 themed icons.
  'grow365-monochrome.svg': svg(
    '',
    scaled(ADAPTIVE_ART, `<g fill="${C.white}">${digitsPath()}<path d="${dropPath(DROP)}"/></g>`),
  ),
  // The rounded tile on transparent: the splash screen and the favicon.
  'grow365-tile.svg': svg(
    groundDefs() + artDefs() + `<clipPath id="tile">${tile(S, 0)}</clipPath>`,
    `<g clip-path="url(#tile)">${ground()}${digits()}${drop()}</g>`,
  ),
  // The drop alone in white: Android's notification icon, which is shown far too small for digits.
  'grow365-notification.svg': svg(
    '',
    `<path fill="${C.white}" transform="translate(${S / 2} ${S / 2}) scale(1.1) translate(${-DROP.cx} ${-(DROP.tipY + DROP.cy + DROP.r) / 2})" d="${dropPath(DROP)}"/>`,
  ),
};

function render(svgText, size) {
  const png = new Resvg(svgText, { fitTo: { mode: 'width', value: size } }).render();
  return PNG.sync.read(png.asPng());
}

/** Writes RGB (no alpha) for images that must not be transparent, RGBA otherwise. */
function writePng(file, image, { opaque }) {
  const buffer = PNG.sync.write(image, opaque ? { colorType: 2 } : { colorType: 6 });
  fs.writeFileSync(path.join(OUT_DIR, file), buffer);
  console.log(`wrote assets/images/app-icon/${file} (${image.width}×${image.height})`);
}

/** The tile, smaller, in the middle of a transparent square (Android 12's splash circle). */
function splashSvg() {
  const size = S * SPLASH_TILE;
  const offset = (S - size) / 2;
  return svg(
    groundDefs() +
      artDefs() +
      `<clipPath id="tile">${tile(S, 0)}</clipPath>` +
      `<filter id="tileShadow" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="14" stdDeviation="22" flood-color="#000814" flood-opacity="0.35"/></filter>`,
    `<g filter="url(#tileShadow)"><g transform="translate(${offset} ${offset}) scale(${SPLASH_TILE})"><g clip-path="url(#tile)">${ground()}${digits()}${drop()}</g></g></g>`,
  );
}

fs.mkdirSync(SRC_DIR, { recursive: true });
for (const [file, text] of Object.entries(SOURCES)) {
  fs.writeFileSync(path.join(SRC_DIR, file), text);
  console.log(`wrote assets/images/app-icon/source/${file}`);
}

const EXPORTS = [
  // iOS and the stores: 1024, square, full bleed, no transparency (iOS adds the corners).
  ['icon.png', SOURCES['grow365-icon.svg'], 1024, true],
  // In the app (Welcome, the study opening screen): shown at about 96 pt, so 4× is plenty.
  ['logo.png', SOURCES['grow365-icon.svg'], 384, true],
  ['android-foreground.png', SOURCES['grow365-mark.svg'], 1024, false],
  ['android-background.png', SOURCES['grow365-background.svg'], 1024, true],
  ['android-monochrome.png', SOURCES['grow365-monochrome.svg'], 1024, false],
  ['splash.png', splashSvg(), 1024, false],
  ['favicon.png', SOURCES['grow365-tile.svg'], 48, false],
  // Android's status-bar icon: white on transparent; Android tints it.
  ['notification-icon.png', SOURCES['grow365-notification.svg'], 96, false],
];
for (const [file, text, size, opaque] of EXPORTS) {
  writePng(file, render(text, size), { opaque });
}
