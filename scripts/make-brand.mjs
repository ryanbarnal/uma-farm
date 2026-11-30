// Builds every Uma Farm logo file from one mark definition.
// Run: npm run brand. Writes branding/, branding/web/ and build/ (app icons for electron-builder).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import opentype from 'opentype.js';
import { Resvg } from '@resvg/resvg-js';
import pngToIco from 'png-to-ico';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = (...p) => path.join(root, ...p);
for (const d of ['branding', 'branding/web', 'build']) fs.mkdirSync(out(d), { recursive: true });

const INK = '#111111', MUTED = '#6e6e6b', MUTED_DARK = '#a3a3a0', WHITE = '#ffffff';

// The mark: a single-line "U" whose right stroke grows into a leaf. 512 x 512 canvas.
const MARK = '<g transform="translate(-39 10)">'
  + '<path d="M150 110V290A106 106 0 0 0 362 290V232"/>'
  + '<path d="M362 232C356 162 386 114 440 96C446 168 414 214 362 232Z"/>'
  + '<path d="M362 232Q390 166 432 108"/></g>';
const stroke = (color, width) =>
  `<g fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round">${MARK}</g>`;

// Wordmark "Uma Farm" in Inter Regular, turned into outlines so it looks the same everywhere.
const fontFile = require.resolve('@fontsource/inter/files/inter-latin-400-normal.woff');
const buf = fs.readFileSync(fontFile);
const font = opentype.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
const SIZE = 150, SPACING = -2 / SIZE;
// Glyph by glyph with kerning (opentype.js can't read Inter's contextual substitutions).
const word = (text, x, y) => {
  const glyphs = [...text].map(c => font.charToGlyph(c));
  const scale = SIZE / font.unitsPerEm;
  let cx = x, d = '';
  glyphs.forEach((g, i) => {
    d += g.getPath(cx, y, SIZE).toPathData(2);
    cx += g.advanceWidth * scale + SPACING * SIZE;
    if (glyphs[i + 1]) cx += font.getKerningValue(g, glyphs[i + 1]) * scale;
  });
  return { d, width: cx - x };
};
const uma = word('Uma', 0, 0);
const space = font.charToGlyph(' ').advanceWidth * SIZE / font.unitsPerEm;
const farm = word('Farm', uma.width + space, 0);
const wordWidth = uma.width + space + farm.width;
const wordmark = (a, b) => `<path d="${uma.d}" fill="${a}"/><path d="${farm.d}" fill="${b}"/>`;

const svg = (vb, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}">${body}</svg>\n`;
const files = {};

files['uma-farm-mark.svg'] = svg('40 40 432 432', stroke(INK, 9));
files['uma-farm-mark-on-dark.svg'] = svg('40 40 432 432', stroke(WHITE, 9));
const appIcon = svg('0 0 512 512', `<rect width="512" height="512" rx="112" fill="${INK}"/>`
  + `<g transform="translate(256 256) scale(.7) translate(-256 -256)">${stroke(WHITE, 16)}</g>`);
files['uma-farm-app-icon.svg'] = appIcon;

// Horizontal logo: mark left, wordmark right (same layout as Tala PDF).
const W = Math.ceil(470 + wordWidth + 40);
const horiz = (bg, mark, a, b) => svg(`0 0 ${W} 512`, bg
  + `<g transform="translate(20 40) scale(.84) translate(-40 -40)">${mark}</g>`
  + `<g transform="translate(470 310)">${wordmark(a, b)}</g>`);
files['uma-farm-logo.svg'] = horiz('', stroke(INK, 9), INK, MUTED);
files['uma-farm-logo-on-dark.svg'] = horiz(`<rect width="${W}" height="512" fill="${INK}"/>`, stroke(WHITE, 9), WHITE, MUTED_DARK);

// Stacked logo: mark above, wordmark centred below.
const WS = 0.72; // wordmark scale in the stacked logo
const SW = Math.ceil(Math.max(560, wordWidth * WS + 120));
const stacked = (bg, mark, a, b) => svg(`0 0 ${SW} 620`, bg
  + `<g transform="translate(${(SW - 432) / 2 - 40} 0)">${mark}</g>`
  + `<g transform="translate(${(SW - wordWidth * WS) / 2} 560) scale(${WS})">${wordmark(a, b)}</g>`);
files['uma-farm-logo-stacked.svg'] = stacked('', stroke(INK, 9), INK, MUTED);
files['uma-farm-logo-stacked-on-dark.svg'] = stacked(`<rect width="${SW}" height="620" fill="${INK}"/>`, stroke(WHITE, 9), WHITE, MUTED_DARK);

const png = (s, width) => new Resvg(s, { fitTo: { mode: 'width', value: width } }).render().asPng();
for (const [name, s] of Object.entries(files)) {
  fs.writeFileSync(out('branding', name), s);
  fs.writeFileSync(out('branding', name.replace('.svg', '.png')), png(s, name.includes('logo') ? 1200 : 1024));
}

// Web: favicons and PWA icons.
fs.writeFileSync(out('branding/web/favicon.svg'), appIcon);
for (const [name, w] of [['favicon-32.png', 32], ['apple-touch-icon.png', 180], ['icon-192.png', 192], ['icon-512.png', 512]])
  fs.writeFileSync(out('branding/web', name), png(appIcon, w));

// Desktop: electron-builder makes the macOS .icns and Linux sizes from build/icon.png.
fs.writeFileSync(out('build/icon.png'), png(appIcon, 1024));
const icoSizes = [16, 24, 32, 48, 64, 128, 256].map(w => png(appIcon, w));
fs.writeFileSync(out('build/icon.ico'), await pngToIco(icoSizes));
fs.writeFileSync(out('branding/web/favicon.ico'), await pngToIco(icoSizes.slice(0, 3)));

console.log('Wrote', Object.keys(files).length, 'logo files, web icons and build/icon.png + icon.ico');
