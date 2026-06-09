// generate-icons.js
// Creates 16x16, 48x48, and 128x128 PNG icons using Canvas API
// Run with: node generate-icons.js

const { createCanvas } = require('canvas');
const fs = require('fs');
const path = require('path');

function drawIcon(size) {
  const canvas = createCanvas(size, size);
  const ctx = canvas.getContext('2d');

  // Background gradient (purple → indigo)
  const grad = ctx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, '#8b5cf6');
  grad.addColorStop(1, '#6366f1');

  // Rounded rect background
  const r = size * 0.22;
  roundRect(ctx, 0, 0, size, size, r);
  ctx.fillStyle = grad;
  ctx.fill();

  // Image icon (mountain + sun)
  const pad = size * 0.22;
  const ix = pad, iy = pad;
  const iw = size - pad * 2, ih = size - pad * 2;

  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = Math.max(1.5, size * 0.06);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Frame
  roundRect(ctx, ix, iy, iw, ih, size * 0.08);
  ctx.stroke();

  // Mountain
  ctx.beginPath();
  const baseY = iy + ih * 0.78;
  ctx.moveTo(ix + iw * 0.1, baseY);
  ctx.lineTo(ix + iw * 0.35, iy + ih * 0.35);
  ctx.lineTo(ix + iw * 0.55, baseY * 0.85 + iy * 0.15);
  ctx.lineTo(ix + iw * 0.65, baseY * 0.75 + iy * 0.25);
  ctx.lineTo(ix + iw * 0.9, baseY);
  ctx.stroke();

  // Sun
  ctx.beginPath();
  ctx.arc(ix + iw * 0.72, iy + ih * 0.3, size * 0.07, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.fill();

  // Download badge (green circle + arrow)
  const br = size * 0.22;
  const bx = size - br - size * 0.04;
  const by = size - br - size * 0.04;

  ctx.beginPath();
  ctx.arc(bx + br / 2, by + br / 2, br / 2, 0, Math.PI * 2);
  ctx.fillStyle = '#10b981';
  ctx.fill();

  // Arrow down in badge
  const acx = bx + br / 2;
  const acy = by + br / 2;
  const as = br * 0.3;

  ctx.strokeStyle = 'white';
  ctx.lineWidth = Math.max(1, size * 0.04);
  ctx.beginPath();
  ctx.moveTo(acx, acy - as);
  ctx.lineTo(acx, acy + as * 0.6);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(acx - as * 0.6, acy);
  ctx.lineTo(acx, acy + as * 0.6);
  ctx.lineTo(acx + as * 0.6, acy);
  ctx.stroke();

  // Underline
  ctx.beginPath();
  ctx.moveTo(acx - as * 0.7, acy + as);
  ctx.lineTo(acx + as * 0.7, acy + as);
  ctx.stroke();

  return canvas.toBuffer('image/png');
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

const iconsDir = path.join(__dirname, 'icons');

[16, 48, 128].forEach(size => {
  const buf = drawIcon(size);
  const out = path.join(iconsDir, `icon${size}.png`);
  fs.writeFileSync(out, buf);
  console.log(`Created ${out}`);
});
