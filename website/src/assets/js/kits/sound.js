// Sound made from nothing: test tones, noise, sweeps, keypad tones and a click.
import { tool, num, sel, line, range } from './f.js';
import { tone, noise, sweep, binaural, dtmf, metronome, KEYS } from './dsp.js';
import { made } from './media.js';

const gen = (id, icon, name, desc, more) => tool(id, 'media', icon, name, desc, { resultTitle: 'Listen and save', ...more });
const within = (v, name, low, high) => {
  if (!(v >= low && v <= high)) throw new Error(`${name} has to be from ${low} to ${high.toLocaleString('en-US')}.`);
  return v;
};
const volume = (value = 40) => range('volume', 'Volume, %', value, 0, 100, 1);
const length = (value = 5) => num('length', 'Length, seconds', value, { min: 0.1, max: 600 });
const level = v => within(v.volume, 'The volume', 0, 100) / 100;
const long = v => within(v.length, 'The length in seconds', 0.1, 600);
const hz = (v, name = 'The frequency') => within(v, name, 1, 20000);

export default [
  gen('tone-generator', 'audio-waveform', 'Tone generator', 'Make a steady tone at any pitch and save it as WAV.', {
    fields: [range('frequency', 'Frequency, Hz', 440, 1, 2000, 1, { limit: 20000 }), sel('shape', 'Wave', [['sine', 'Sine'], ['square', 'Square'], ['triangle', 'Triangle'], ['sawtooth', 'Sawtooth']]), volume(30), length(5)],
    help: 'Start with a low volume. Very high and very loud tones can hurt ears and small speakers.',
    run: v => made(tone({ shape: v.shape, frequency: hz(v.frequency), length: long(v), level: level(v) }), `tone-${Math.round(v.frequency)}hz.wav`),
  }),
  gen('noise-generator', 'cloud-rain', 'White, pink and brown noise', 'Steady noise to cover other sounds or to test speakers.', {
    fields: [sel('kind', 'Colour', [['white', 'White: bright hiss'], ['pink', 'Pink: softer, like rain'], ['brown', 'Brown: deep rumble']], 'pink'), volume(40), length(30), sel('again', 'When it ends', [['loop', 'Start again'], ['stop', 'Stop']])],
    run: v => made(noise({ kind: v.kind, length: long(v), level: level(v) }), `${v.kind}-noise.wav`, { loop: v.again === 'loop' }),
  }),
  gen('frequency-sweep', 'trending-up', 'Frequency sweep', 'A tone that glides from one pitch to another.', {
    fields: [num('from', 'From, Hz', 20), num('to', 'To, Hz', 20000), sel('curve', 'Climbing', [['log', 'Evenly to the ear'], ['linear', 'Evenly in hertz']]), volume(30), length(10)],
    run: v => made(sweep({ from: hz(v.from, 'The first frequency'), to: hz(v.to, 'The last frequency'), curve: v.curve, length: long(v), level: level(v) }), `sweep-${Math.round(v.from)}-${Math.round(v.to)}hz.wav`),
  }),
  gen('binaural-beats', 'headphones', 'Binaural beats', 'Two tones a few hertz apart, one for each ear.', {
    fields: [range('carrier', 'Tone in the left ear, Hz', 200, 20, 1500), range('beat', 'Difference in the right ear, Hz', 10, 0.5, 100, 0.5), volume(30), length(60)],
    help: 'This needs headphones: through speakers the two tones mix in the air. No health effect is promised.',
    run: v => made(binaural({ carrier: within(v.carrier, 'The left tone', 20, 1500), beat: within(v.beat, 'The difference', 0.5, 100), length: long(v), level: level(v) }), 'binaural.wav', { rows: [['Right ear', `${+(v.carrier + v.beat).toFixed(2)} Hz`]] }),
  }),
  gen('dtmf-generator', 'grid-3x3', 'Telephone keypad tones', 'Turn a number into the tones a phone keypad sends.', {
    fields: [line('digits', 'Digits', '123 456 #', { placeholder: Object.keys(KEYS).join(' ') }), range('on', 'Each tone, milliseconds', 120, 40, 2000, 10), range('off', 'Silence between, milliseconds', 80, 20, 2000, 10), volume(50)],
    run: v => made(dtmf({ digits: v.digits, on: within(v.on, 'The tone length', 40, 2000) / 1000, off: within(v.off, 'The silence', 20, 2000) / 1000, level: level(v) }), 'keypad-tones.wav'),
  }),
  gen('metronome', 'timer', 'Metronome', 'A steady click with an accent on the first beat.', {
    fields: [range('bpm', 'Beats a minute', 100, 20, 400), range('beats', 'Beats in a bar', 4, 1, 16), volume(60), length(60)],
    help: 'The player repeats on its own. The length is rounded to whole bars so the repeat stays in time.',
    run: v => {
      const bpm = within(v.bpm, 'The tempo', 20, 400), beats = Math.round(within(v.beats, 'The beats in a bar', 1, 16)), bar = 60 / bpm * beats;
      const bars = Math.max(1, Math.round(long(v) / bar));
      return made(metronome({ bpm, beats, length: bars * bar, level: level(v) }), `metronome-${Math.round(bpm)}bpm.wav`, { loop: true, rows: [['Bars', bars]] });
    },
  }),
];
