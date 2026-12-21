// Whole sets of pictures: converting, resizing, turning, trimming and framing.
import { sel, check, color, range, num, file, whole, positive } from './f.js';
import { image, pictures, saveAs, each, canvasOf, brush, blobOf, flatten, open, formatOf, delivered, list, IMG } from './imagekit.js';
import { size, baseName, uniqueName } from '../ui.js';

const optional = (value, name, max = 16000) => value === '' || Number.isNaN(value) ? 0 : whole(value, name, 1, max);
const draw = (w, h, paint) => { const c = canvasOf(w, h); paint(brush(c), c); return c; };
async function resized(canvas, width, height) {
  const { render } = await import('../imaging.js');
  return width === canvas.width && height === canvas.height ? canvas : render(canvas, width, height);
}
const quality = (value = 90) => range('quality', 'Quality (JPG and WebP)', value, 30, 100, 1);
const matte = () => color('matte', 'Colour behind clear areas in JPG', '#ffffff');

// Space around a finished shape, with an optional shadow and background colour.
function finished(shape, { pad = 0, shadow = 0, back = null }) {
  const p = Math.round(Math.min(shape.width, shape.height) * pad / 100);
  if (!p && !back) return shape;
  return draw(shape.width + p * 2, shape.height + p * 2, (g, out) => {
    if (back) { g.fillStyle = back; g.fillRect(0, 0, out.width, out.height); }
    if (shadow && p) { g.shadowColor = `rgba(6,16,10,${shadow / 160})`; g.shadowBlur = p * .6; g.shadowOffsetY = p * .25; }
    g.drawImage(shape, p, p);
  });
}
const around = () => [range('pad', 'Space around, %', 0, 0, 25, 1), range('shadow', 'Shadow (needs space around)', 0, 0, 100, 1)];

/* turning and mirroring */
function turned(canvas, degrees, flip, fill) {
  const rad = degrees * Math.PI / 180, cos = Math.abs(Math.cos(rad)), sin = Math.abs(Math.sin(rad));
  const w = Math.round(canvas.width * cos + canvas.height * sin), h = Math.round(canvas.width * sin + canvas.height * cos);
  return draw(w, h, g => {
    if (fill) { g.fillStyle = fill; g.fillRect(0, 0, w, h); }
    g.translate(w / 2, h / 2); g.rotate(rad);
    g.scale(flip === 'h' || flip === 'both' ? -1 : 1, flip === 'v' || flip === 'both' ? -1 : 1);
    g.drawImage(canvas, -canvas.width / 2, -canvas.height / 2);
  });
}
const FLIPS = [['none', 'None'], ['h', 'Left to right'], ['v', 'Top to bottom'], ['both', 'Both']];

/* cropping */
export const RATIOS = [['1:1', 'Square 1:1'], ['4:5', 'Portrait 4:5'], ['3:4', 'Portrait 3:4'], ['2:3', 'Portrait 2:3'], ['9:16', 'Tall 9:16'], ['5:4', 'Landscape 5:4'], ['4:3', 'Landscape 4:3'], ['3:2', 'Landscape 3:2'], ['16:9', 'Wide 16:9'], ['21:9', 'Cinema 21:9']];
export function cropBox(w, h, ratio, at = 'centre') {
  const [a, b] = ratio.split(':').map(Number);
  const cw = Math.min(w, Math.round(h * a / b)), ch = Math.min(h, Math.round(w * b / a));
  const x = at === 'left' ? 0 : at === 'right' ? w - cw : Math.round((w - cw) / 2), y = at === 'top' ? 0 : at === 'bottom' ? h - ch : Math.round((h - ch) / 2);
  return { x, y, w: cw, h: ch };
}
const piece = (canvas, r) => draw(r.w, r.h, g => g.drawImage(canvas, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h));

export const rounded = (g, x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, Math.max(0, Math.min(r, w / 2, h / 2))); };

/* sizing */
export function sizeFor(w, h, mode, value, grow) {
  const k = mode === 'percent' ? value / 100 : mode === 'width' ? value / w : mode === 'height' ? value / h : value / Math.max(w, h);
  const s = grow || mode === 'percent' ? k : Math.min(1, k);
  return [Math.max(1, Math.round(w * s)), Math.max(1, Math.round(h * s))];
}

// Saves whichever is smaller: the new encoding or, if nothing was changed, the file as it came.
async function squeeze(v, ctx, formats) {
  const made = [], taken = new Set(), failed = [];
  const side = optional(v.side, 'the longest side');
  let before = 0, after = 0;
  const files = list(v.files);
  for (const [i, f] of files.entries()) {
    if (files.length > 1) await ctx.step(i, files.length, `Working on ${i + 1} of ${files.length}…`);
    try {
      const bitmap = await open(f);
      let canvas = flatten(bitmap); bitmap.close?.();
      const shrunk = side && Math.max(canvas.width, canvas.height) > side;
      if (shrunk) canvas = await resized(canvas, ...sizeFor(canvas.width, canvas.height, 'side', side));
      const options = [];
      for (const format of formats(f)) try { options.push({ format, blob: await blobOf(canvas, format, Number(v.quality), v.matte) }); } catch (error) { if (formats(f).length === 1) throw error; }
      if (!options.length) throw new Error('This browser cannot save that kind of picture.');
      const best = options.sort((a, b) => a.blob.size - b.blob.size)[0];
      const keepOriginal = !shrunk && best.blob.size >= f.size && f.type === { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }[best.format];
      const blob = keepOriginal ? f : best.blob;
      const name = uniqueName(keepOriginal ? f.name : `${baseName(f.name)}-small.${best.format}`, taken);
      made.push({ name, blob, note: keepOriginal ? 'Already as small as it gets, kept as it was' : `${canvas.width} × ${canvas.height}, ${size(blob.size)} (was ${size(f.size)})` });
      before += f.size; after += blob.size;
    } catch (error) { if (files.length === 1) throw error; console.warn(error); failed.push(f.name); }
  }
  if (!made.length) throw new Error('None of these pictures could be processed.');
  const saved = before ? Math.round((1 - after / before) * 100) : 0;
  return delivered(made, { zip: 'smaller-pictures.zip', rows: [['Before', size(before)], ['After', size(after)], [saved >= 0 ? 'Saved' : 'Grew by', `${Math.abs(saved)}%`]], note: failed.length ? `Could not process: ${failed.join(', ')}` : undefined });
}

const NAMES = { jpg: 'JPG', png: 'PNG', webp: 'WebP', avif: 'AVIF', bmp: 'BMP', gif: 'GIF' };
const ACCEPT = { jpg: '.jpg,.jpeg,.jfif,image/jpeg', png: '.png,image/png', webp: '.webp,image/webp', avif: '.avif,image/avif', bmp: '.bmp,image/bmp', gif: '.gif,image/gif' };
const converter = (from, to, desc, help) => image(`${from}-to-${to}`, 'repeat', `${NAMES[from]} to ${NAMES[to]}`, desc, {
  accept: ACCEPT[from], help,
  fields: [file('files', `Drop ${NAMES[from]} files`, ACCEPT[from], { multiple: true }), ...(to === 'png' ? [] : [quality(92), ...(to === 'jpg' ? [matte()] : [])])],
  run: (v, ctx) => each(v, ctx, canvas => canvas, { format: to, zip: `${to}-pictures.zip` }),
});

export default [
  image('batch-resize', 'proportions', 'Batch resizer', 'Give a whole set of pictures the same width, height or longest side.', {
    manual: true, button: 'Resize pictures',
    fields: [pictures(), sel('mode', 'Set the', [['side', 'Longest side, pixels'], ['width', 'Width, pixels'], ['height', 'Height, pixels'], ['percent', 'Scale, percent']]), num('value', 'To', 1600), check('grow', 'Also enlarge smaller pictures'), saveAs('keep', true), quality(), matte()],
    run: (v, ctx) => { const value = positive(v.value, 'the size'); return each(v, ctx, canvas => resized(canvas, ...sizeFor(canvas.width, canvas.height, v.mode, value, v.grow)), { suffix: 'resized', zip: 'resized.zip' }); },
  }),
  image('batch-convert', 'repeat-2', 'Batch converter', 'Change the format of many pictures at once.', {
    manual: true, button: 'Convert pictures', fields: [pictures(), saveAs('jpg'), quality(92), matte()],
    run: (v, ctx) => each(v, ctx, canvas => canvas, { zip: 'converted.zip' }),
  }),
  image('batch-compress', 'shrink', 'Batch compressor', 'Make a whole folder of pictures lighter.', {
    manual: true, button: 'Compress pictures',
    fields: [pictures(), sel('format', 'Save as', [['jpg', 'JPG'], ['webp', 'WebP'], ['keep', 'Same as now']]), range('quality', 'Quality', 72, 30, 95, 1), num('side', 'Longest side, pixels (optional)', ''), matte()],
    run: (v, ctx) => squeeze(v, ctx, f => [formatOf(f, v.format)]),
  }),
  image('image-optimizer', 'gauge', 'Image optimizer', 'Try the likely formats and keep the lightest result.', {
    manual: true, button: 'Optimize',
    fields: [pictures(), num('side', 'Longest side, pixels (optional)', 2400), range('quality', 'Quality', 80, 40, 95, 1), check('webp', 'Allow WebP', true)],
    help: 'Pictures with transparent areas are never saved as JPG.',
    run: async (v, ctx) => {
      const clear = new Set();
      for (const f of v.files) if (!/jpe?g/.test(f.type)) {
        try { const b = await open(f), c = flatten(b, { max: 1e6 }), d = brush(c).getImageData(0, 0, c.width, c.height).data; for (let i = 3; i < d.length; i += 4) if (d[i] < 250) { clear.add(f); break; } b.close?.(); } catch {}
      }
      return squeeze(v, ctx, f => [...(v.webp ? ['webp'] : []), clear.has(f) ? 'png' : 'jpg']);
    },
  }),

  image('image-transform', 'move-3d', 'Image transformer', 'Rotate by any angle, mirror and scale in one pass.', {
    fields: [pictures(), range('angle', 'Rotate, degrees', 15, -180, 180, 1), sel('flip', 'Mirror', FLIPS), range('scale', 'Scale, percent', 100, 10, 300, 5), check('clear', 'Keep new corners transparent', true), color('fill', 'Or fill them with', '#ffffff'), saveAs('png')],
    run: (v, ctx) => each(v, ctx, async canvas => { const c = v.scale === 100 ? canvas : await resized(canvas, ...sizeFor(canvas.width, canvas.height, 'percent', v.scale, true)); return turned(c, v.angle, v.flip, v.clear ? null : v.fill); }, { suffix: 'transformed' }),
  }),
  image('image-flip', 'flip-horizontal-2', 'Flip image', 'Mirror pictures left to right or top to bottom.', {
    fields: [pictures(), sel('flip', 'Mirror', FLIPS.slice(1)), saveAs('keep', true)],
    run: (v, ctx) => each(v, ctx, canvas => turned(canvas, 0, v.flip), { suffix: 'flipped' }),
  }),
  image('batch-rotate', 'rotate-ccw-square', 'Batch rotate', 'Turn many pictures the same way.', {
    fields: [pictures(), sel('turn', 'Turn', [[90, 'Right, 90°'], [180, 'Half turn'], [270, 'Left, 90°']]), sel('only', 'Apply to', [['all', 'Every picture'], ['wide', 'Only wide ones'], ['tall', 'Only tall ones']]), saveAs('keep', true)],
    run: (v, ctx) => each(v, ctx, canvas => v.only === 'all' || (v.only === 'wide') === (canvas.width > canvas.height) ? turned(canvas, Number(v.turn), 'none') : canvas, { suffix: 'turned' }),
  }),
  image('batch-crop', 'crop', 'Batch crop', 'Trim many pictures to one shape, or cut the same margin off each.', {
    fields: [pictures(), sel('mode', 'Crop', [['ratio', 'To a shape'], ['margin', 'Margins, in pixels']]), sel('ratio', 'Shape', RATIOS), sel('at', 'Keep the', [['centre', 'Middle'], ['top', 'Top'], ['bottom', 'Bottom'], ['left', 'Left'], ['right', 'Right']]), num('top', 'Top margin', 0), num('right', 'Right margin', 0), num('bottom', 'Bottom margin', 0), num('left', 'Left margin', 0), saveAs('keep', true)],
    run: (v, ctx) => each(v, ctx, canvas => {
      if (v.mode === 'ratio') return piece(canvas, cropBox(canvas.width, canvas.height, v.ratio, v.at));
      const [t, r, b, l] = ['top', 'right', 'bottom', 'left'].map(k => whole(v[k], `the ${k} margin`, 0, 16000));
      if (canvas.width - l - r < 1 || canvas.height - t - b < 1) throw new Error('Those margins are bigger than the picture.');
      return piece(canvas, { x: l, y: t, w: canvas.width - l - r, h: canvas.height - t - b });
    }, { suffix: 'cropped' }),
  }),
  image('image-border', 'frame', 'Image border', 'Put a frame around pictures, plain, double or like an instant photo.', {
    fields: [pictures(), sel('style', 'Style', [['solid', 'Plain'], ['double', 'Double line'], ['instant', 'Instant photo'], ['blur', 'Blurred copy of the picture']]), range('width', 'Width, % of the picture', 4, 1, 25, 1), color('colour', 'Colour', '#f6f4ec'), color('second', 'Second colour', '#26583f'), range('radius', 'Corner roundness, %', 0, 0, 50, 1), ...around(), color('back', 'Colour around it', '#ffffff'), saveAs('png')],
    run: (v, ctx) => each(v, ctx, canvas => {
      const b = Math.max(1, Math.round(Math.min(canvas.width, canvas.height) * v.width / 100)), foot = v.style === 'instant' ? b * 4 : b;
      const frame = draw(canvas.width + b * 2, canvas.height + b + foot, (g, out) => {
        if (v.radius) { rounded(g, 0, 0, out.width, out.height, Math.min(out.width, out.height) * v.radius / 100); g.clip(); }
        g.fillStyle = v.colour; g.fillRect(0, 0, out.width, out.height);
        if (v.style === 'blur') { g.filter = `blur(${b}px)`; g.drawImage(canvas, -b, -b, out.width + b * 2, out.height + b * 2); g.filter = 'none'; }
        if (v.style === 'double') { g.strokeStyle = v.second; g.lineWidth = Math.max(1, b / 5); g.strokeRect(b / 2, b / 2, out.width - b, out.height - b); }
        g.drawImage(canvas, b, b);
      });
      return finished(frame, { pad: v.pad, shadow: v.shadow, back: v.pad ? v.back : null });
    }, { suffix: 'framed' }),
  }),
  image('rounded-corners', 'square-round-corner', 'Rounded corners', 'Soften the corners of pictures and screenshots.', {
    fields: [pictures(), range('radius', 'Roundness, % of the short side', 8, 1, 50, 1), check('fill', 'Fill the background with a colour'), color('colour', 'Background colour', '#ffffff'), range('border', 'Outline, %', 0, 0, 10, .5), color('line', 'Outline colour', '#26583f'), ...around(), saveAs('png')],
    run: (v, ctx) => each(v, ctx, canvas => {
      const unit = Math.min(canvas.width, canvas.height);
      const shape = draw(canvas.width, canvas.height, g => {
        rounded(g, 0, 0, canvas.width, canvas.height, unit * v.radius / 100); g.clip(); g.drawImage(canvas, 0, 0);
        // The clip keeps the inner half of the stroke, so it is drawn twice as wide.
        if (v.border) { g.strokeStyle = v.line; g.lineWidth = unit * v.border / 50; g.stroke(); }
      });
      return finished(shape, { pad: v.pad, shadow: v.shadow, back: v.fill ? v.colour : null });
    }, { suffix: 'rounded' }),
  }),
  image('circle-crop', 'circle', 'Circle crop', 'Cut pictures into circles, with an optional ring.', {
    fields: [pictures(), num('side', 'Output size, pixels (optional)', 800), range('ring', 'Ring, % of the size', 0, 0, 15, 1), color('colour', 'Ring colour', '#26583f'), ...around(), sel('at', 'Keep the', [['centre', 'Middle'], ['top', 'Top'], ['bottom', 'Bottom'], ['left', 'Left'], ['right', 'Right']])],
    run: (v, ctx) => { const wanted = optional(v.side, 'the output size', 8000); return each(v, ctx, canvas => {
      const r = cropBox(canvas.width, canvas.height, '1:1', v.at), side = wanted || r.w;
      const disc = draw(side, side, g => {
        const ring = side * v.ring / 100;
        g.save(); g.beginPath(); g.arc(side / 2, side / 2, side / 2, 0, 7); g.clip(); g.drawImage(canvas, r.x, r.y, r.w, r.h, 0, 0, side, side); g.restore();
        if (ring) { g.strokeStyle = v.colour; g.lineWidth = ring; g.beginPath(); g.arc(side / 2, side / 2, (side - ring) / 2, 0, 7); g.stroke(); }
      });
      return finished(disc, { pad: v.pad, shadow: v.shadow });
    }, { suffix: 'circle', format: 'png' }); },
  }),

  converter('jpg', 'png', 'Turn JPG photos into PNG files.'),
  converter('png', 'jpg', 'Turn PNG pictures into smaller JPG files.', 'JPG has no transparency, so clear areas take the colour you pick.'),
  converter('jpg', 'webp', 'Make JPG photos lighter for the web.'),
  converter('png', 'webp', 'Shrink PNG graphics, keeping transparency.'),
  converter('webp', 'jpg', 'Turn WebP downloads into ordinary JPG files.', 'Clear areas take the colour you pick.'),
  converter('webp', 'png', 'Turn WebP pictures into PNG files.'),
  converter('avif', 'jpg', 'Open AVIF pictures anywhere as JPG.', 'Needs a browser that can show AVIF: current Chrome, Firefox and Safari can.'),
  converter('avif', 'png', 'Turn AVIF pictures into PNG files.', 'Needs a browser that can show AVIF.'),
  converter('bmp', 'png', 'Turn old BMP bitmaps into compact PNG files.'),
  converter('gif', 'png', 'Save the first frame of a GIF as a PNG.', 'Only the first frame of an animation is saved.'),
];
