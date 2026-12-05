// Picture maths and drawing.
export const MAX_SIDE = 16000;
const MAX_AREA = 250e6;

export async function loadImage(file) {
  if (/svg/.test(file.type) || /\.svg$/i.test(file.name)) {
    const url = URL.createObjectURL(new Blob([file], { type: 'image/svg+xml' }));
    try { const img = new Image(); img.src = url; await img.decode(); if (!img.width) throw new Error('empty'); return await createImageBitmap(img); }
    finally { URL.revokeObjectURL(url); }
  }
  // "from-image" turns sideways phone photos the right way up.
  return createImageBitmap(file, { imageOrientation: 'from-image' });
}

const STANDARDS = [[1280, 'HD'], [1920, 'Full HD'], [2048, '2K'], [2560, 'QHD'], [3840, '4K'], [5120, '5K'], [7680, '8K']];
export function resolutionName(side) {
  for (const [n, name] of STANDARDS) if (Math.abs(side - n) / n <= 0.02) return name;
  if (side > 7680) return 'beyond 8K';
  for (let i = 1; i < STANDARDS.length; i++) if (side > STANDARDS[i - 1][0] && side < STANDARDS[i][0]) return `between ${STANDARDS[i - 1][1]} and ${STANDARDS[i][1]}`;
  return '';
}

// The output size, keeping the shape. width and height act as a box to fit inside.
export function targetSize(src, { percent, width, height, grow = true }) {
  let scale = 1;
  if (percent) scale = percent / 100;
  else if (width || height) scale = Math.min(width ? width / src.width : Infinity, height ? height / src.height : Infinity);
  if (!grow) scale = Math.min(scale, 1);
  const limit = Math.min(MAX_SIDE / Math.max(src.width, src.height), Math.sqrt(MAX_AREA / (src.width * src.height)));
  const capped = scale > limit;
  scale = Math.min(scale, limit);
  return { width: Math.max(1, Math.round(src.width * scale)), height: Math.max(1, Math.round(src.height * scale)), capped };
}

const canvasOf = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });

export function render(source, width, height, { turn = 0, flip = 'none', background = null, sharpen = false } = {}) {
  // Big reductions look better when halved step by step.
  let from = source;
  while (from.width / 2 > width && from.height / 2 > height) {
    const half = canvasOf(Math.round(from.width / 2), Math.round(from.height / 2));
    draw(half.getContext('2d'), from, half.width, half.height);
    from = half;
  }
  const sideways = turn % 180 !== 0;
  const canvas = canvasOf(sideways ? height : width, sideways ? width : height);
  const g = canvas.getContext('2d');
  if (!g) throw new Error('out of memory');
  if (background) { g.fillStyle = background; g.fillRect(0, 0, canvas.width, canvas.height); }
  g.translate(canvas.width / 2, canvas.height / 2);
  if (flip === 'h') g.scale(-1, 1);
  if (flip === 'v') g.scale(1, -1);
  g.rotate(turn * Math.PI / 180);
  g.translate(-width / 2, -height / 2);
  draw(g, from, width, height);
  if (sharpen) unsharp(canvas);
  return canvas;
}

function draw(g, image, w, h) {
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  g.drawImage(image, 0, 0, w, h);
}

// A gentle 3x3 sharpen, worked through in strips so very large pictures fit in memory.
function unsharp(canvas, amount = 0.35) {
  const g = canvas.getContext('2d');
  const { width: w, height: h } = canvas;
  const STRIP = 512;
  let above = null;
  for (let y = 0; y < h; y += STRIP) {
    const rows = Math.min(STRIP, h - y);
    const take = Math.min(rows + 1, h - y);
    const src = g.getImageData(0, y, w, take);
    const out = g.createImageData(w, rows);
    const s = src.data, o = out.data, line = w * 4;
    for (let r = 0; r < rows; r++) for (let x = 0; x < w; x++) {
      const i = r * line + x * 4;
      for (let c = 0; c < 3; c++) {
        const v = s[i + c];
        const up = r ? s[i + c - line] : above ? above[x * 4 + c] : v;
        const down = r + 1 < take ? s[i + c + line] : v;
        const left = x ? s[i + c - 4] : v, right = x + 1 < w ? s[i + c + 4] : v;
        o[i + c] = v + amount * (4 * v - up - down - left - right);
      }
      o[i + 3] = s[i + 3];
    }
    above = s.slice((rows - 1) * line, rows * line);
    g.putImageData(out, 0, y);
  }
}

export const encode = (canvas, type, quality) => new Promise((res, rej) => canvas.toBlob(b => b && b.type === type ? res(b) : rej(new Error(b ? `this browser cannot save ${type}` : 'out of memory')), type, quality));

export async function canEncode(type) {
  try { await encode(canvasOf(2, 2), type, 0.8); return true; } catch { return false; }
}
