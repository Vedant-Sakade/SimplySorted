// Opening sound and video files. The heavy lifting is done by Mediabunny and the browser's own codecs.
import { lib } from './lib.js';
import { silence, wav, seconds, frames, peak, decibels } from './dsp.js';
import { file, plural } from './f.js';
import { size, baseName } from '../ui.js';

export const SOUNDS = 'audio/*,video/*,.mp3,.wav,.flac,.ogg,.oga,.m4a,.aac,.opus,.mp4,.m4v,.webm,.mov,.mkv';
export const VIDEOS = 'video/*,.mp4,.webm,.mov,.mkv,.m4v';
export const sound = (label = 'Drop a sound or video file', id = 'files', more) => file(id, label, SOUNDS, more);
export const video = (label = 'Drop a video') => file('files', label, VIDEOS);
export const media = () => lib('mediabunny');

export const clock = t => {
  if (!Number.isFinite(t)) return '—';
  const ms = Math.round(t * 1000), h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, sec = (ms % 60000) / 1000;
  return `${h ? `${h}:${String(m).padStart(2, '0')}` : m}:${sec.toFixed(2).padStart(5, '0')}`;
};
// "90", "1:30" or "0:01:30.5" in seconds; an empty box gives the fallback.
export function moment(text, fallback, name = 'the time') {
  const t = String(text ?? '').trim().replace(',', '.');
  if (!t) return fallback;
  if (!/^(\d+:){0,2}\d+(\.\d+)?$|^\.\d+$/.test(t)) throw new Error(`Write ${name} as seconds (90) or minutes and seconds (1:30).`);
  return t.split(':').reduce((a, part) => a * 60 + Number(part), 0);
}

export async function open(f) {
  if (!f) throw new Error('Add a file first.');
  const M = await media();
  const input = new M.Input({ source: new M.BlobSource(f), formats: M.ALL_FORMATS });
  let readable = false;
  try { readable = await input.canRead(); } catch {}
  if (!readable) { input.dispose(); throw new Error(`${f.name} is not a sound or video file this tool understands.`); }
  return { M, input };
}

// The whole sound of a file as numbers, at the file's own sample rate where the browser allows.
export async function decode(f, ctx) {
  const M = await media();
  let input = null, track = null;
  try { ({ input } = await open(f)); track = await input.getPrimaryAudioTrack(); } catch {}
  if (input && !track) { input.dispose(); throw new Error(`There is no sound in ${f.name}.`); }
  if (track && await track.canDecode()) {
    const rate = await track.getSampleRate(), count = await track.getNumberOfChannels();
    const length = await track.computeDuration();
    silence(rate, count, 0);
    if (!(length * rate * count < 160e6)) throw new Error('That is too much sound for the browser’s memory. Use a shorter piece.');
    const parts = [];
    let end = 0;
    for await (const piece of new M.AudioSampleSink(track).samples()) {
      const at = Math.round(piece.timestamp * rate), n = piece.numberOfFrames;
      const planes = Array.from({ length: piece.numberOfChannels }, (_, planeIndex) => { const d = new Float32Array(n); piece.copyTo(d, { planeIndex, format: 'f32-planar' }); return d; });
      piece.close();
      parts.push([at, planes]);
      end = Math.max(end, at + n);
      if (parts.length % 200 === 0) await ctx?.step(end / rate, length, 'Reading the sound…');
    }
    input.dispose();
    if (!end) throw new Error(`There is no sound in ${f.name}.`);
    const out = silence(rate, count, end);
    for (const [at, planes] of parts) out.ch.forEach((d, c) => { const p = planes[c] || planes[0]; d.set(at < 0 ? p.subarray(Math.min(-at, p.length)) : p.subarray(0, d.length - at), Math.max(0, at)); });
    return out;
  }
  input?.dispose();
  // The browser's older decoder reads a few formats the newer one does not.
  const Context = globalThis.OfflineAudioContext;
  if (Context) {
    try {
      const buffer = await new Context(1, 1, 48000).decodeAudioData(await f.arrayBuffer());
      return { rate: buffer.sampleRate, ch: Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c).slice()) };
    } catch {}
  }
  throw new Error(`This browser cannot decode the sound in ${f.name}. WAV files always work; for others try Chrome or Edge.`);
}

export const soundRows = (s, blob) => [['Length', clock(seconds(s))], ['Channels', s.ch.length === 1 ? 'Mono' : s.ch.length === 2 ? 'Stereo' : plural(s.ch.length, 'channel')], ['Sample rate', `${s.rate.toLocaleString('en-US')} Hz`], ['Loudest point', Number.isFinite(decibels(peak(s))) ? `${decibels(peak(s)).toFixed(1)} dBFS` : 'Silent'], ['File size', size(blob.size)]];
// A finished piece of sound, ready to play and save.
export function made(s, name, { rows = [], note, after, bits = 16, loop } = {}) {
  if (!frames(s)) throw new Error('Nothing would be left of the sound.');
  const blob = new Blob([wav(s, bits)], { type: 'audio/wav' });
  return { note, rows: [...rows, ...soundRows(s, blob)], media: { blob, name, kind: 'audio', loop }, after };
}
export const named = (f, suffix, ext = 'wav') => `${baseName(f.name)}-${suffix}.${ext}`;
