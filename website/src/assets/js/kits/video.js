// Working with video, using the codecs the browser already has.
import { tool, line, num, sel, check, range, file, plural } from './f.js';
import { VIDEOS, video, open, decode, named, clock, moment } from './media.js';
import { stretch, speed, resample, frames, seconds } from './dsp.js';
import { facts } from './audio.js';
import { readGif } from './gifread.js';
import imageTools from './image-more.js';
import { el, size, baseName } from '../ui.js';
import { lib } from './lib.js';

const vid = (id, icon, name, desc, more) => tool(id, 'media', icon, name, desc, { accept: VIDEOS, manual: true, browserOnly: true, ...more });
const within = (v, name, low, high) => {
  if (!(v >= low && v <= high)) throw new Error(`${name} has to be from ${low} to ${high}.`);
  return v;
};
const even = n => Math.max(2, Math.round(n / 2) * 2);
const canvas = (w, h) => el('canvas', { width: w, height: h });
const picture = (c, type = 'image/png') => new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error('The picture is too large for this browser.')), type, .92));
const SAVE = [['keep', 'Same kind as the video'], ['mp4', 'MP4'], ['webm', 'WebM']];
const saveAs = () => sel('format', 'Save as', SAVE);
// A typed time that also gets a slider once the file's length is known.
const time = (id, label, value, placeholder) => ({ ...line(id, label, value, { placeholder }), scrub: id });

// Opens a video and hands over what every tool needs to know about it.
async function watch(f) {
  const { M, input } = await open(f);
  const track = await input.getPrimaryVideoTrack();
  if (!track) { input.dispose(); throw new Error(`There is no picture in ${f.name}. The audio tools can work with it.`); }
  const first = await track.getFirstTimestamp(), end = await track.computeDuration();
  return { M, input, track, first, length: end - first, width: await track.getDisplayWidth(), height: await track.getDisplayHeight(), sound: await input.getPrimaryAudioTrack(), codec: await track.getCodec() };
}
const readable = async v => { if (!await v.track.canDecode()) throw new Error(`This browser cannot decode ${v.codec || 'this kind of'} video. Try Chrome or Edge, or convert the file first.`); };

function container(M, f, chosen) {
  const ext = chosen && chosen !== 'keep' ? chosen : /\.webm$/i.test(f.name) ? 'webm' : /\.mkv$/i.test(f.name) ? 'mkv' : /\.mov$/i.test(f.name) ? 'mov' : 'mp4';
  const [format, type] = ext === 'webm' ? [new M.WebMOutputFormat(), 'video/webm'] : ext === 'mkv' ? [new M.MkvOutputFormat(), 'video/x-matroska']
    : ext === 'mov' ? [new M.MovOutputFormat({ fastStart: 'in-memory' }), 'video/quicktime'] : [new M.Mp4OutputFormat({ fastStart: 'in-memory' }), 'video/mp4'];
  return { ext, format, type };
}
const WHY = {
  undecodable_source_codec: 'this browser cannot decode it', unknown_source_codec: 'its codec is not known', no_encodable_target_codec: 'this browser cannot encode it for that kind of file',
};

// One finished video file, described.
async function result(blob, name, f, { rows = [], note } = {}) {
  const v = await watch(new File([blob], name, { type: blob.type }));
  const out = {
    note, rows: [...rows, ['Length', clock(v.length)], ['Picture', `${v.width} × ${v.height} px, ${v.codec}`], ['Sound', v.sound ? await v.sound.getCodec() : 'None'], ['File size', `${size(blob.size)} (was ${size(f.size)})`]],
    media: { blob, name, kind: 'video' },
  };
  v.input.dispose();
  return out;
}

// Runs a Mediabunny conversion over the first picture and sound tracks.
async function convert(f, ctx, { suffix, format = 'keep', picture: change = () => ({}), sound, trim, rows, note }) {
  const v = await watch(f);
  const { M, input } = v;
  try {
    const kind = container(M, f, format), output = new M.Output({ format: kind.format, target: new M.BufferTarget() });
    const options = { input, output, tracks: 'primary', video: change(v, M), showWarnings: false };
    if (sound) options.audio = sound;
    if (trim) options.trim = trim(v);
    const job = await M.Conversion.init(options);
    const lost = job.discardedTracks.filter(d => d.reason !== 'discarded_by_user');
    const picture = lost.find(d => d.track.type === 'video');
    if (picture) throw new Error(`The picture could not be carried over: ${WHY[picture.reason] || picture.reason}. Try saving as the other kind of file, or use Chrome or Edge.`);
    if (!job.isValid) throw new Error('This video cannot be converted in this browser.');
    const missing = lost.find(d => d.track.type === 'audio');
    job.onProgress = p => { ctx.step(p, 1, `Working… ${Math.round(p * 100)}%`); };
    await job.execute();
    const blob = new Blob([output.target.buffer], { type: kind.type });
    return await result(blob, named(f, suffix, kind.ext), f, { rows: rows?.(), note: missing ? `The sound could not be carried over: ${WHY[missing.reason] || missing.reason}.` : note?.(blob) });
  } finally { input.dispose(); }
}

// Pictures taken from the video at the given moments.
async function stills(v, times, width, height) {
  await readable(v);
  const sink = new v.M.CanvasSink(v.track, width ? { width, height, fit: 'fill' } : {});
  return sink.canvasesAtTimestamps(times.map(t => v.first + Math.max(0, Math.min(t, v.length - .001))));
}
const spread = (length, n) => Array.from({ length: n }, (_, i) => (i + .5) * length / n);

async function changeSpeed(f, ctx, factor, voice, format) {
  const v = await watch(f), { M, input, track } = v;
  try {
    await readable(v);
    const kind = container(M, f, format), output = new M.Output({ format: kind.format, target: new M.BufferTarget() });
    const width = await track.getCodedWidth(), height = await track.getCodedHeight();
    const codec = await M.getFirstEncodableVideoCodec(kind.format.getSupportedVideoCodecs(), { width, height });
    if (!codec) throw new Error('This browser cannot encode video for that kind of file. Try the other kind, or Chrome or Edge.');
    const stats = await track.computePacketStats(200);
    const bitrate = Math.round(Math.max(600000, Math.min(20e6, (stats.averageBitrate || width * height * 3) * 1.1)));
    const pictures = new M.VideoSampleSource({ codec, bitrate });
    output.addVideoTrack(pictures, { rotation: await track.getRotation() });
    let wave = null, voiceTrack = null, note;
    if (voice !== 'none' && v.sound) {
      await ctx.step(0, 1, 'Reading the sound…');
      const original = await decode(f);
      wave = voice === 'keep' && factor >= .5 && factor <= 2 ? stretch(original, factor) : speed(original, factor);
      if (voice === 'keep' && (factor < .5 || factor > 2)) note = 'Keeping the pitch works from 0.5× to 2×, so the sound moved in pitch.';
      const audioCodec = await M.getFirstEncodableAudioCodec(kind.format.getSupportedAudioCodecs().filter(c => !c.startsWith('pcm') && c !== 'ulaw' && c !== 'alaw'), { numberOfChannels: wave.ch.length, sampleRate: 48000 });
      if (audioCodec) { wave = resample(wave, 48000); voiceTrack = new M.AudioSampleSource({ codec: audioCodec, bitrate: 128000 }); output.addAudioTrack(voiceTrack); }
      else { wave = null; note = 'This browser cannot encode sound for that kind of file, so the new video is silent.'; }
    }
    await output.start();
    let heard = 0;
    const hear = async until => {
      while (wave && heard < frames(wave) && heard / wave.rate <= until) {
        const n = Math.min(4800, frames(wave) - heard), data = new Float32Array(n * wave.ch.length);
        wave.ch.forEach((c, i) => data.set(c.subarray(heard, heard + n), i * n));
        const sample = new M.AudioSample({ data, format: 'f32-planar', numberOfChannels: wave.ch.length, sampleRate: wave.rate, timestamp: heard / wave.rate });
        await voiceTrack.add(sample); sample.close(); heard += n;
      }
    };
    let next = 0, count = 0;
    for await (const sample of new M.VideoSampleSink(track).samples()) {
      const t = Math.max(0, (sample.timestamp - v.first) / factor);
      if (t < next - .002) { sample.close(); continue; }
      const shown = Math.max(sample.duration / factor, 1 / 60);
      sample.setTimestamp(t); sample.setDuration(shown);
      await hear(t + .5);
      await pictures.add(sample); sample.close();
      next = t + 1 / 60;
      if (++count % 15 === 0) await ctx.step(Math.min(1, t * factor / v.length), 1, `Working… ${Math.round(Math.min(1, t * factor / v.length) * 100)}%`);
    }
    await hear(Infinity);
    await output.finalize();
    const blob = new Blob([output.target.buffer], { type: kind.type });
    return await result(blob, named(f, `${factor}x`, kind.ext), f, { note, rows: [['Speed', `${factor}×`]] });
  } finally { input.dispose(); }
}

const gifMaker = imageTools.find(t => t.id === 'gif-maker');

export default [
  vid('video-inspector', 'file-search', 'Video details', 'See the codec, size, frame rate and length of a video.', {
    manual: false, browserOnly: false, fields: [video()],
    run: async v => facts(v.files),
  }),
  vid('video-frames', 'images', 'Video frame extractor', 'Save still pictures from a video.', {
    button: 'Take the pictures',
    fields: [video(), sel('mode', 'Take', [['one', 'One picture, at a moment'], ['count', 'A number of pictures, evenly spread'], ['every', 'One every few seconds']]), line('at', 'Moment', '0', { placeholder: '0:05' }), num('count', 'How many', 8), num('every', 'Every, seconds', 1), sel('format', 'Save as', [['jpg', 'JPG'], ['png', 'PNG']])],
    run: async (o, ctx) => {
      const v = await watch(o.files);
      try {
        const times = o.mode === 'one' ? [moment(o.at, 0, 'the moment')] : o.mode === 'count' ? spread(v.length, Math.round(within(o.count, 'The number', 1, 200)))
          : Array.from({ length: Math.min(201, Math.ceil(v.length / within(o.every, 'The step', .05, 3600))) }, (_, i) => i * o.every);
        if (times.length > 200) throw new Error('That would be more than 200 pictures. Choose a longer step.');
        if (o.mode === 'one' && times[0] > v.length) throw new Error(`The video is only ${clock(v.length)} long.`);
        const files = [];
        let i = 0;
        for await (const shot of await stills(v, times)) {
          await ctx.step(i, times.length, `Picture ${i + 1} of ${times.length}…`);
          if (shot) files.push({ name: `${baseName(o.files.name)}-${Math.min(times[i], v.length).toFixed(2)}s.${o.format}`, blob: await picture(shot.canvas, o.format === 'jpg' ? 'image/jpeg' : 'image/png') });
          i++;
        }
        return { files, zipName: `${baseName(o.files.name)}-frames.zip`, rows: [['Pictures', files.length], ['Each', `${v.width} × ${v.height} px`]] };
      } finally { v.input.dispose(); }
    },
  }),
  vid('video-thumbnails', 'layout-grid', 'Video contact sheet', 'One picture showing moments from the whole video.', {
    button: 'Make the sheet',
    fields: [video(), num('columns', 'Across', 4), num('rows', 'Down', 4), num('width', 'Width of the sheet, px', 1600), check('times', 'Write the time on each', true)],
    run: async (o, ctx) => {
      const cols = Math.round(within(o.columns, 'The number across', 1, 10)), rows = Math.round(within(o.rows, 'The number down', 1, 20)), width = Math.round(within(o.width, 'The width', 200, 6000));
      const v = await watch(o.files);
      try {
        const gap = Math.round(width / 200), w = Math.floor((width - gap * (cols + 1)) / cols), h = Math.max(1, Math.round(w * v.height / v.width));
        const sheet = canvas(width, gap + rows * (h + gap)), g = sheet.getContext('2d');
        if (sheet.height > 12000) throw new Error('The sheet would be too tall. Use fewer rows or a smaller width.');
        g.fillStyle = '#121712'; g.fillRect(0, 0, sheet.width, sheet.height);
        const times = spread(v.length, cols * rows);
        let i = 0;
        for await (const shot of await stills(v, times, w, h)) {
          await ctx.step(i, times.length, `Picture ${i + 1} of ${times.length}…`);
          const x = gap + (i % cols) * (w + gap), y = gap + Math.floor(i / cols) * (h + gap);
          if (shot) g.drawImage(shot.canvas, x, y, w, h);
          if (o.times) {
            const text = clock(times[i]), px = Math.max(10, Math.round(w / 18));
            g.font = `600 ${px}px sans-serif`; g.fillStyle = '#000a'; g.fillRect(x, y + h - px * 1.7, g.measureText(text).width + px, px * 1.7);
            g.fillStyle = '#fff'; g.fillText(text, x + px / 2, y + h - px * .5);
          }
          i++;
        }
        const blob = await picture(sheet, 'image/jpeg');
        return { rows: [['Pictures', times.length], ['Sheet', `${sheet.width} × ${sheet.height} px`]], media: { blob, name: `${baseName(o.files.name)}-sheet.jpg`, kind: 'image' } };
      } finally { v.input.dispose(); }
    },
  }),
  vid('video-to-gif', 'film', 'Video to GIF', 'Turn a short part of a video into an animated GIF.', {
    button: 'Make the GIF',
    fields: [video(), time('start', 'Start', '0', '0:00'), range('length', 'Length, seconds', 5, 0.5, 30, 0.5), range('fps', 'Frames a second', 10, 1, 30), range('width', 'Width, px', 480, 16, 1280, 8), check('loop', 'Repeat forever', true)],
    run: async (o, ctx) => {
      const length = within(o.length, 'The length', .1, 30), fps = within(o.fps, 'The frame rate', 1, 30), width = Math.round(within(o.width, 'The width', 16, 1280));
      const v = await watch(o.files);
      try {
        const start = moment(o.start, 0, 'the start');
        if (start >= v.length) throw new Error(`The video is only ${clock(v.length)} long.`);
        const w = Math.min(width, v.width), h = Math.max(1, Math.round(w * v.height / v.width));
        const count = Math.max(1, Math.round(Math.min(length, v.length - start) * fps));
        if (w * h * count > 150e6) throw new Error('That GIF would be too large. Use a smaller width, fewer frames a second or a shorter part.');
        const { GIFEncoder, quantize, applyPalette } = await import('../../vendor/gifenc.js');
        const gif = GIFEncoder();
        let i = 0;
        for await (const shot of await stills(v, Array.from({ length: count }, (_, k) => start + k / fps), w, h)) {
          await ctx.step(i, count, `Frame ${i + 1} of ${count}…`);
          if (shot) { const data = shot.canvas.getContext('2d').getImageData(0, 0, w, h).data, palette = quantize(data, 256); gif.writeFrame(applyPalette(data, palette), w, h, { palette, delay: Math.round(1000 / fps), repeat: o.loop ? 0 : -1 }); }
          i++;
        }
        gif.finish();
        const blob = new Blob([gif.bytes()], { type: 'image/gif' });
        return { rows: [['Frames', count], ['Size', `${w} × ${h} px`], ['Length', `${(count / fps).toFixed(1)} seconds`], ['File size', size(blob.size)]], media: { blob, name: `${baseName(o.files.name)}.gif`, kind: 'image' } };
      } finally { v.input.dispose(); }
    },
  }),
  vid('gif-frames', 'gallery-thumbnails', 'GIF frame extractor', 'Save every frame of an animated GIF as a PNG.', {
    accept: 'image/gif', manual: false,
    fields: [file('files', 'Drop a GIF', 'image/gif,.gif')],
    run: async (o, ctx) => {
      const gif = readGif(new Uint8Array(await o.files.arrayBuffer()));
      if (gif.frames.length > 600) throw new Error('This GIF has more than 600 frames.');
      const c = canvas(gif.width, gif.height), g = c.getContext('2d'), files = [], digits = String(gif.frames.length).length;
      for (const [i, frame] of gif.frames.entries()) {
        await ctx.step(i, gif.frames.length, `Frame ${i + 1} of ${gif.frames.length}…`);
        g.putImageData(new ImageData(frame.data, gif.width, gif.height), 0, 0);
        files.push({ name: `${baseName(o.files.name)}-${String(i + 1).padStart(digits, '0')}.png`, blob: await picture(c), note: `${frame.delay} ms` });
      }
      return { files, zipName: `${baseName(o.files.name)}-frames.zip`, rows: [['Frames', files.length], ['Size', `${gif.width} × ${gif.height} px`], ['One loop', `${(gif.frames.reduce((a, f) => a + f.delay, 0) / 1000).toFixed(2)} seconds`]] };
    },
  }),
  vid('video-trim', 'scissors', 'Trim video', 'Keep one part of a video.', {
    button: 'Trim',
    fields: [video(), time('start', 'Start', '0', '0:00'), time('end', 'End', '', 'to the end'), saveAs()],
    run: async (o, ctx) => {
      let span;
      return convert(o.files, ctx, {
        suffix: 'trim', format: o.format,
        trim: v => {
          const start = moment(o.start, 0, 'the start'), end = Math.min(v.length, moment(o.end, v.length, 'the end'));
          if (!(end > start)) throw new Error(`The end has to come after the start. The video is ${clock(v.length)} long.`);
          span = [start, end];
          return { start: v.first + start, end: v.first + end };
        },
        rows: () => [['Kept', `${clock(span[0])} to ${clock(span[1])}`]],
      });
    },
  }),
  vid('video-crop', 'crop', 'Crop video', 'Cut away the edges, or make a video square or upright.', {
    button: 'Crop',
    fields: [video(), sel('shape', 'Shape', [['1:1', 'Square 1:1'], ['9:16', 'Upright 9:16'], ['4:5', 'Portrait 4:5'], ['16:9', 'Wide 16:9'], ['4:3', 'Classic 4:3'], ['own', 'My own numbers']]), num('width', 'Own width, px', ''), num('height', 'Own height, px', ''), range('across', 'Keep: left to right, %', 50, 0, 100, 1), range('down', 'Keep: top to bottom, %', 50, 0, 100, 1), saveAs()],
    run: async (o, ctx) => convert(o.files, ctx, {
      suffix: 'crop', format: o.format,
      picture: v => {
        let w, h;
        if (o.shape === 'own') { w = within(o.width, 'The width', 2, v.width); h = within(o.height, 'The height', 2, v.height); }
        else { const [a, b] = o.shape.split(':').map(Number); w = Math.min(v.width, v.height * a / b); h = Math.min(v.height, v.width * b / a); }
        w = Math.floor(w / 2) * 2; h = Math.floor(h / 2) * 2;
        const left = Math.floor((v.width - w) * within(o.across, 'The left to right position', 0, 100) / 100);
        const top = Math.floor((v.height - h) * within(o.down, 'The top to bottom position', 0, 100) / 100);
        return { crop: { left: Math.round(left), top: Math.round(top), width: w, height: h }, forceTranscode: true, allowTransformationMetadata: false };
      },
    }),
  }),
  vid('video-compress', 'file-archive', 'Compress video', 'Make a video file smaller.', {
    button: 'Compress',
    fields: [video(), sel('level', 'Aim for', [['medium', 'A good balance'], ['small', 'The smallest file'], ['high', 'The best picture'], ['target', 'A size I choose']]), range('target', 'Size I choose, MB', 10, 0.5, 200, 0.5, { limit: 4000 }), sel('max', 'Largest height', [['keep', 'As it is'], ['1080', '1080 px'], ['720', '720 px'], ['480', '480 px'], ['360', '360 px']], '720'), saveAs()],
    run: async (o, ctx) => {
      let target = null;
      if (o.level === 'target') target = within(o.target, 'The size', .1, 4000) * 1048576;
      return convert(o.files, ctx, {
        suffix: 'small', format: o.format,
        picture: v => {
          const max = o.max === 'keep' ? v.height : Math.min(v.height, Number(o.max)), height = even(max), width = even(v.width * max / v.height);
          let bitrate;
          if (target) {
            bitrate = target * 8 * .94 / v.length - (v.sound ? 96000 : 0);
            if (bitrate < 40000) throw new Error(`${o.target} MB is too small for ${clock(v.length)} of video. Choose a larger size or trim it first.`);
          } else bitrate = Math.max(80000, width * height * 30 * { small: .035, medium: .065, high: .12 }[o.level]);
          return { width, height, fit: 'fill', bitrate: Math.round(bitrate), forceTranscode: true };
        },
        sound: { bitrate: 96000, forceTranscode: true },
        note: blob => blob.size >= o.files.size ? 'The new file is not smaller: this video was already tightly compressed. Try “The smallest file” or a smaller height.' : undefined,
      });
    },
  }),
  vid('video-resize', 'maximize-2', 'Resize video', 'Change the width and height of a video.', {
    button: 'Resize',
    fields: [video(), sel('size', 'New height', [['1080', '1080 px'], ['720', '720 px'], ['480', '480 px'], ['360', '360 px'], ['240', '240 px'], ['own', 'My own width']], '480'), num('width', 'Own width, px', 640), saveAs()],
    run: async (o, ctx) => convert(o.files, ctx, {
      suffix: 'resized', format: o.format,
      picture: v => {
        const height = o.size === 'own' ? even(within(o.width, 'The width', 16, 7680) * v.height / v.width) : Number(o.size);
        const width = o.size === 'own' ? even(o.width) : even(v.width * height / v.height);
        return { width, height: even(height), fit: 'fill', forceTranscode: true };
      },
    }),
  }),
  vid('mute-video', 'volume-off', 'Remove sound from a video', 'Save a silent copy without losing picture quality.', {
    button: 'Remove the sound',
    fields: [video(), saveAs()],
    run: async (o, ctx) => convert(o.files, ctx, { suffix: 'silent', format: o.format, sound: { discard: true } }),
  }),
  vid('video-rotate', 'rotate-cw', 'Rotate or flip video', 'Turn a sideways video the right way up.', {
    button: 'Make the new video',
    fields: [video(), sel('turn', 'Turn', [['90', 'Right, 90°'], ['270', 'Left, 90°'], ['180', 'Upside down, 180°'], ['0', 'Do not turn']]), sel('mirror', 'Mirror', [['none', 'No'], ['across', 'Left to right'], ['down', 'Top to bottom']]), saveAs()],
    run: async (o, ctx) => {
      if (o.turn === '0' && o.mirror === 'none') throw new Error('Choose a turn or a mirror first.');
      const rotate = (Number(o.turn) + (o.mirror === 'down' ? 180 : 0)) % 360;
      return convert(o.files, ctx, { suffix: 'turned', format: o.format, picture: () => ({ rotate, flip: o.mirror !== 'none', forceTranscode: true, allowTransformationMetadata: false }) });
    },
  }),
  vid('video-speed', 'gauge', 'Change video speed', 'Make a video faster or slower.', {
    button: 'Change the speed',
    fields: [video(), range('factor', 'Speed, times', 2, 0.25, 4, 0.05), sel('voice', 'Sound', [['keep', 'Same pitch (0.5× to 2×)'], ['tape', 'Pitch moves with the speed'], ['none', 'No sound']]), saveAs()],
    run: async (o, ctx) => changeSpeed(o.files, ctx, within(Number(o.factor), 'The speed', 0.25, 4), o.voice, o.format),
  }),
  vid('video-converter', 'repeat', 'Video converter', 'Turn a video into MP4 or WebM.', {
    button: 'Convert',
    fields: [video(), sel('format', 'Convert to', [['mp4', 'MP4: plays almost everywhere'], ['webm', 'WebM: made for the web']])],
    run: async (o, ctx) => convert(o.files, ctx, { suffix: 'converted', format: o.format }),
  }),
  { ...gifMaker, id: 'gif-maker-media', cat: 'media', icon: 'clapperboard', name: 'Pictures to GIF', desc: 'Make an animated GIF from a series of pictures.' },
];
