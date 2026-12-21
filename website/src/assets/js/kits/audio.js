// Working on a recording: look at it, cut it, change it, save it as WAV.
import { tool, line, num, sel, check, color, range, file, plural } from './f.js';
import * as D from './dsp.js';
import { SOUNDS, sound, media, open, decode, made, named, clock, moment, soundRows } from './media.js';
import { el, size, baseName } from '../ui.js';

const audio = (id, icon, name, desc, more) => tool(id, 'media', icon, name, desc, { accept: SOUNDS, manual: true, ...more });
const within = (v, name, low, high) => {
  if (!(v >= low && v <= high)) throw new Error(`${name} has to be from ${low} to ${high}.`);
  return v;
};
// Most tools read the sound, change it and give back a WAV file.
const change = (id, icon, name, desc, suffix, fields, work, button = 'Make the new file') => audio(id, icon, name, desc, {
  button, fields: [sound(), ...fields],
  run: async (v, ctx) => {
    const before = await decode(v.files, ctx);
    await ctx.step(1, 1, 'Working…');
    const { sound: after = before, rows, note, bits } = work(before, v);
    return made(after, named(v.files, suffix), { rows, note, bits });
  },
});

const canvas = (w, h) => el('canvas', { width: w, height: h });
function drawOutline(s, width, height, ink, back) {
  const c = canvas(width, height), g = c.getContext('2d');
  if (back) { g.fillStyle = back; g.fillRect(0, 0, width, height); }
  const lanes = D.outline(s, width), tall = height / lanes.length;
  g.fillStyle = ink;
  lanes.forEach((lane, i) => {
    const middle = tall * (i + .5);
    lane.forEach(([low, high], x) => g.fillRect(x, middle - Math.min(1, high) * tall * .47, 1, Math.max(1, (Math.min(1, high) - Math.max(-1, low)) * tall * .47)));
  });
  return c;
}
// Dark to pale through pine and sand.
const heat = t => {
  const stops = [[10, 14, 12], [26, 70, 60], [38, 122, 88], [200, 160, 70], [250, 240, 205]];
  const x = Math.max(0, Math.min(.9999, t)) * (stops.length - 1), i = x | 0, f = x - i;
  return stops[i].map((v, k) => Math.round(v + (stops[i + 1][k] - v) * f));
};

export async function facts(f) {
  const { M, input } = await open(f);
  try {
    const format = await input.getFormat(), length = await input.computeDuration(), tracks = await input.getTracks(), tags = await input.getMetadataTags();
    const rows = [['File', f.name], ['Size', size(f.size)], ['Container', format.name], ['Length', clock(length)], ['Overall bit rate', length ? `${Math.round(f.size * 8 / length / 1000)} kb/s` : '—'], ['Tracks', tracks.length]];
    const list = [];
    for (const t of tracks) {
      const stats = await t.computePacketStats(200).catch(() => null), codec = await t.getCodec();
      const rate = stats?.averageBitrate ? `${Math.round(stats.averageBitrate / 1000)} kb/s` : '—';
      if (t.type === 'video') {
        const turn = await t.getRotation();
        list.push(['Video', codec || 'unknown', `${await t.getDisplayWidth()} × ${await t.getDisplayHeight()} px${turn ? `, turned ${turn}°` : ''}${stats?.averagePacketRate ? `, ${+stats.averagePacketRate.toFixed(2)} frames a second` : ''}`, rate]);
      } else if (t.type === 'audio') {
        const count = await t.getNumberOfChannels();
        list.push(['Sound', codec || 'unknown', `${(await t.getSampleRate()).toLocaleString('en-US')} Hz, ${count === 1 ? 'mono' : count === 2 ? 'stereo' : plural(count, 'channel')}`, rate]);
      } else list.push([t.type, codec || 'unknown', '', rate]);
    }
    for (const [key, label] of [['title', 'Title'], ['artist', 'Artist'], ['album', 'Album'], ['genre', 'Genre']]) if (tags[key]) rows.push([label, tags[key]]);
    if (tags.date instanceof Date && !Number.isNaN(+tags.date)) rows.push(['Date', tags.date.toISOString().slice(0, 10)]);
    return { rows, table: { head: ['Track', 'Codec', 'Details', 'Bit rate'], rows: list, name: `${baseName(f.name)}-tracks.csv` } };
  } finally { input.dispose(); }
}

// The sound as it is stored, moved into a new file without compressing it again.
async function copySound(f, ctx) {
  const { M, input } = await open(f);
  try {
    const track = await input.getPrimaryAudioTrack();
    if (!track) throw new Error(`There is no sound in ${f.name}.`);
    const codec = await track.getCodec();
    const [format, ext, type] = codec === 'aac' ? [new M.Mp4OutputFormat({ fastStart: 'in-memory' }), 'm4a', 'audio/mp4']
      : codec === 'mp3' ? [new M.Mp3OutputFormat(), 'mp3', 'audio/mpeg']
      : codec === 'opus' || codec === 'vorbis' ? [new M.OggOutputFormat(), 'ogg', 'audio/ogg']
      : codec === 'flac' ? [new M.FlacOutputFormat(), 'flac', 'audio/flac'] : [];
    if (!format) throw new Error(`The sound is stored as ${codec || 'an unknown codec'}, which cannot be copied out on its own. Choose WAV instead.`);
    const output = new M.Output({ format, target: new M.BufferTarget() });
    const job = await M.Conversion.init({ input, output, tracks: 'primary', video: { discard: true }, copy: { mode: 'forced', shiftTolerance: Infinity }, showWarnings: false });
    if (!job.isValid) throw new Error('The sound could not be copied out. Choose WAV instead.');
    job.onProgress = p => { ctx.step(p, 1, 'Copying the sound…'); };
    await job.execute();
    const blob = new Blob([output.target.buffer], { type });
    return { rows: [['Codec', codec], ['File size', size(blob.size)]], note: 'Copied exactly as stored: no quality is lost.', media: { blob, name: `${baseName(f.name)}.${ext}`, kind: 'audio' } };
  } finally { input.dispose(); }
}

export default [
  audio('audio-inspector', 'file-search', 'Audio inspector', 'See the codec, length, channels and loudness of a file.', {
    manual: false, fields: [sound()],
    run: async (v, ctx) => {
      const out = await facts(v.files);
      try {
        const s = await decode(v.files, ctx), top = D.decibels(D.peak(s)), mean = D.decibels(D.rms(s));
        out.rows.push(['Loudest point', Number.isFinite(top) ? `${top.toFixed(1)} dBFS` : 'Silent'], ['Average level (RMS)', Number.isFinite(mean) ? `${mean.toFixed(1)} dBFS` : 'Silent']);
      } catch (error) { out.note = error.message; }
      return out;
    },
  }),
  audio('audio-waveform', 'audio-lines', 'Waveform viewer', 'Draw the shape of a recording and save it as a picture.', {
    manual: false, browserOnly: true, fields: [sound(), num('width', 'Width, px', 1600), num('height', 'Height, px', 400), color('ink', 'Wave colour', '#26583f'), color('back', 'Background', '#ffffff')],
    run: async (v, ctx) => {
      const width = Math.round(within(v.width, 'The width', 200, 8000)), height = Math.round(within(v.height, 'The height', 60, 2000));
      const s = await decode(v.files, ctx);
      return { canvas: drawOutline(s, width, height, v.ink, v.back), name: named(v.files, 'waveform', 'png'), rows: [['Length', clock(D.seconds(s))], ['Lanes', s.ch.length === 1 ? 'One (mono)' : `${s.ch.length}, left on top`]] };
    },
  }),
  audio('audio-spectrogram', 'chart-column', 'Audio spectrogram', 'See which pitches sound at each moment.', {
    manual: false, browserOnly: true, fields: [sound(), num('width', 'Width, px', 1200), sel('detail', 'Detail', [['1024', 'Sharp in time'], ['2048', 'Balanced'], ['4096', 'Sharp in pitch']], '2048'), range('floor', 'Quietest level shown, dB', -90, -140, -40, 5)],
    run: async (v, ctx) => {
      const width = Math.round(within(v.width, 'The width', 200, 3000));
      const s = await decode(v.files, ctx), bins = Number(v.detail) / 2, height = 512;
      await ctx.step(1, 2, 'Measuring the pitches…');
      const columns = D.spectrum(s, width, bins * 2), c = canvas(width, height), g = c.getContext('2d'), image = g.createImageData(width, height);
      for (let x = 0; x < width; x++) for (let y = 0; y < height; y++) {
        const from = Math.floor((height - 1 - y) * bins / height), to = Math.max(from + 1, Math.floor((height - y) * bins / height));
        let loud = -Infinity; for (let k = from; k < to; k++) loud = Math.max(loud, columns[x][k]);
        const [r, gr, b] = heat((loud - v.floor) / -v.floor), at = (y * width + x) * 4;
        image.data.set([r, gr, b, 255], at);
      }
      g.putImageData(image, 0, 0);
      return { canvas: c, name: named(v.files, 'spectrogram', 'png'), rows: [['Across', `0 to ${clock(D.seconds(s))}`], ['Bottom to top', `0 to ${(s.rate / 2000).toFixed(1)} kHz, evenly spaced`]] };
    },
  }),
  audio('audio-trimmer', 'scissors', 'Audio trimmer', 'Keep one part of a recording, or cut it out.', {
    button: 'Trim',
    fields: [sound(), { ...line('start', 'Start', '0', { placeholder: '0:00' }), scrub: 'start' }, { ...line('end', 'End', '', { placeholder: 'to the end' }), scrub: 'end' }, sel('what', 'What to do', [['keep', 'Keep this part'], ['remove', 'Cut this part out']]), range('edge', 'Fade at the cuts, seconds', 0.01, 0, 1, 0.01, { limit: 10 }), range('rise', 'Fade in, seconds', 0, 0, 10, 0.5, { limit: 60 }), range('fall', 'Fade out, seconds', 0, 0, 10, 0.5, { limit: 60 }), range('volume', 'Volume, %', 100, 0, 200, 5, { limit: 400 })],
    run: async (v, ctx) => {
      const s = await decode(v.files, ctx), total = D.seconds(s);
      const a = moment(v.start, 0, 'the start'), b = Math.min(total, moment(v.end, total, 'the end')), edge = within(v.edge, 'The fade', 0, 10);
      const part = D.slice(s, a, b);
      // The fades and the volume apply to the finished piece.
      const finish = (piece, name, rows) => {
        const faded = D.fade(piece, within(v.rise, 'The fade in', 0, 60), within(v.fall, 'The fade out', 0, 60));
        if (v.volume === 100) return made(faded, name, { rows });
        const { sound: loud, clipped } = D.gain(faded, within(v.volume, 'The volume', 0, 400) / 100);
        return made(loud, name, { rows, note: clipped ? 'Some peaks were too loud and were flattened, which can distort. Lower the volume.' : undefined });
      };
      if (v.what === 'keep') return finish(D.fade(part, edge, edge), named(v.files, 'trim'), [['Kept', `${clock(a)} to ${clock(b)}`]]);
      const sides = [a > 0 ? D.fade(D.slice(s, 0, a), 0, edge) : null, b < total ? D.fade(D.slice(s, b, total), edge, 0) : null].filter(Boolean);
      if (!sides.length) throw new Error('That would cut out the whole recording.');
      return finish(sides.length > 1 ? D.join(sides) : sides[0], named(v.files, 'cut'), [['Removed', `${clock(a)} to ${clock(b)}`]]);
    },
  }),
  audio('extract-audio', 'file-audio', 'Extract sound from a video', 'Save just the sound of a video.', {
    button: 'Extract the sound',
    fields: [sound('Drop a video'), sel('format', 'Save as', [['wav', 'WAV: plays everywhere, large'], ['copy', 'As stored: small, nothing lost']])],
    run: async (v, ctx) => v.format === 'copy' ? copySound(v.files, ctx) : made(await decode(v.files, ctx), named(v.files, 'audio')),
  }),
  change('audio-volume', 'volume-2', 'Change audio volume', 'Make a recording louder or quieter.', 'volume',
    [range('amount', 'Change, dB', 6, -30, 30, 1, { limit: 40, hint: '+6 dB doubles the strength, -6 dB halves it.' })],
    (s, v) => {
      const db = within(v.amount, 'The change', -60, 40), { sound, clipped } = D.gain(s, 10 ** (db / 20));
      return { sound, note: clipped ? `${plural(clipped, 'sample')} hit the limit and will distort. Use a smaller change, or Normalise instead.` : undefined, rows: [['Change', `${db > 0 ? '+' : ''}${db} dB`]] };
    }),
  change('audio-fade', 'blend', 'Fade audio in and out', 'Start gently, end gently.', 'fade',
    [range('start', 'Fade in, seconds', 2, 0, 20, 0.5, { limit: 600 }), range('end', 'Fade out, seconds', 3, 0, 20, 0.5, { limit: 600 }), sel('shape', 'Shape', [['smooth', 'Smooth'], ['linear', 'Straight line']])],
    (s, v) => ({ sound: D.fade(s, within(v.start, 'The fade in', 0, 600), within(v.end, 'The fade out', 0, 600), v.shape) })),
  change('audio-speed', 'gauge', 'Change audio speed', 'Play faster or slower, like a tape: the pitch moves too.', 'speed',
    [range('factor', 'Speed, times', 1.25, 0.25, 4, 0.05)],
    (s, v) => ({ sound: D.speed(s, within(v.factor, 'The speed', 0.25, 4)), rows: [['Pitch moved', `${(12 * Math.log2(v.factor)).toFixed(2)} semitones`]] })),
  change('audio-tempo', 'metronome', 'Change tempo, keep pitch', 'Play faster or slower without the voice changing pitch.', 'tempo',
    [range('factor', 'Tempo, times', 1.25, 0.5, 2, 0.05)],
    (s, v) => ({ sound: D.stretch(s, within(v.factor, 'The tempo', 0.5, 2)), rows: [['Tempo', `${v.factor}×`]] })),
  change('audio-pitch', 'music', 'Pitch shifter', 'Move a recording higher or lower without changing its length.', 'pitch',
    [range('steps', 'Semitones up (or down with a minus)', 3, -12, 12), range('cents', 'Fine tune, cents', 0, -100, 100)],
    (s, v) => {
      const steps = within(v.steps, 'The number of semitones', -12, 12) + within(v.cents, 'The fine tuning', -100, 100) / 100;
      return { sound: D.pitch(s, steps), rows: [['Moved', `${steps > 0 ? '+' : ''}${+steps.toFixed(2)} semitones`]], note: 'Large moves sound less natural.' };
    }),
  change('reverse-audio', 'rewind', 'Reverse audio', 'Flip a sound so that it runs from the end to the start.', 'reversed', [], s => ({ sound: D.reverse(s) }), 'Reverse'),
  change('normalize-audio', 'sliders-vertical', 'Normalise audio', 'Raise a quiet recording until its loudest point reaches a set level.', 'normalised',
    [range('target', 'Loudest point afterwards, dBFS', -1, -60, 0)],
    (s, v) => { const { sound, change } = D.normalize(s, within(v.target, 'The level', -60, 0)); return { sound, rows: [['Changed by', `${change > 0 ? '+' : ''}${change.toFixed(1)} dB`]] }; }),
  change('remove-silence', 'volume-x', 'Remove silence', 'Cut the quiet gaps out of a recording.', 'tight',
    [range('below', 'Count as silence below, dBFS', -45, -90, -5), range('least', 'Only gaps longer than, seconds', 0.5, 0.05, 5, 0.05, { limit: 60 }), range('spare', 'Leave around speech, seconds', 0.1, 0, 1, 0.05, { limit: 5 }), sel('where', 'Where', [['all', 'Every gap'], ['ends', 'Only the start and end']])],
    (s, v) => {
      const out = D.trimQuiet(s, { below: within(v.below, 'The level', -90, -5), least: within(v.least, 'The gap length', 0.05, 60), spare: within(v.spare, 'The margin', 0, 5), where: v.where });
      return { sound: out.sound, rows: [['Gaps cut', out.cuts], ['Time saved', clock(out.removed)]], note: out.cuts ? undefined : 'No gap was long and quiet enough. Try a higher level or a shorter gap.' };
    }),
  change('stereo-to-mono', 'split', 'Stereo and mono', 'Mix two channels into one, pick one, swap them or make two.', 'channels',
    [sel('mode', 'Make', [['mono', 'Mono: mix both'], ['left', 'Mono: left only'], ['right', 'Mono: right only'], ['swap', 'Stereo: swap left and right'], ['stereo', 'Stereo: same sound in both']])],
    (s, v) => ({ sound: D.channels(s, v.mode) })),
  change('audio-converter', 'repeat', 'Convert audio to WAV', 'Turn MP3, M4A, OGG, FLAC or a video into a WAV file.', 'converted',
    [sel('bits', 'Bit depth', [['16', '16 bit'], ['24', '24 bit'], ['32', '32 bit float']]), sel('rate', 'Sample rate', [['keep', 'As the file'], ['48000', '48 kHz'], ['44100', '44.1 kHz'], ['22050', '22.05 kHz'], ['16000', '16 kHz'], ['8000', '8 kHz']]), sel('mix', 'Channels', [['keep', 'As the file'], ['mono', 'Mono'], ['stereo', 'Stereo']])],
    (s, v) => {
      let out = v.mix === 'keep' ? s : D.channels(s, v.mix);
      if (v.rate !== 'keep') out = D.resample(out, Number(v.rate));
      return { sound: out, bits: Number(v.bits) };
    }, 'Convert'),
  audio('audio-joiner', 'list-music', 'Audio joiner', 'Put several recordings one after another.', {
    button: 'Join',
    fields: [sound('Drop the recordings, in order', 'files', { multiple: true }), sel('order', 'Order', [['added', 'As added'], ['name', 'By file name']]), range('gap', 'Silence between, seconds', 0, 0, 10, 0.5, { limit: 60 }), range('cross', 'Or blend into each other, seconds', 0, 0, 10, 0.5, { limit: 30 })],
    run: async (v, ctx) => {
      if (v.files.length < 2) throw new Error('Add at least two files.');
      const gap = within(v.gap, 'The silence', 0, 60), cross = within(v.cross, 'The blend', 0, 30);
      const files = v.order === 'name' ? [...v.files].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })) : v.files;
      const parts = [];
      for (const [i, f] of files.entries()) { await ctx.step(i, files.length, `Reading ${f.name}…`); parts.push(await decode(f)); }
      return made(D.join(parts, { gap, cross }), 'joined.wav', { rows: [['Files', files.length]] });
    },
  }),
];
