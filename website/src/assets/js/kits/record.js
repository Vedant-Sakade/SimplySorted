// Recording the screen, the camera or the microphone. Nothing leaves the page.
import { tool } from './f.js';
import { media, decode, clock } from './media.js';
import { wav } from './dsp.js';
import { el, size, save, check, field } from '../ui.js';

const rec = (id, icon, name, desc, mount) => tool(id, 'media', icon, name, desc, { browserOnly: true, mount });
const stamp = () => new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-');
const box = (id) => { const input = el('input', { type: 'checkbox', 'data-id': id }); return input; };
const option = (id, label, on) => { const input = box(id); input.checked = on; return [check(label, input), input]; };
const explain = (error, what) => {
  if (error?.name === 'NotAllowedError') return `${what} was not allowed. Press the button again and choose Allow, or change the permission in the address bar.`;
  if (error?.name === 'NotFoundError') return `No ${what.toLowerCase()} was found on this device.`;
  if (error?.name === 'NotReadableError') return `${what} is being used by another program.`;
  return error?.message || String(error);
};
const need = () => {
  if (!navigator.mediaDevices?.getUserMedia || !globalThis.MediaRecorder) throw new Error('This browser cannot record. Try a current version of Chrome, Edge, Firefox or Safari.');
};
const stopAll = streams => streams.forEach(s => s?.getTracks().forEach(t => t.stop()));
const pickType = list => list.find(t => MediaRecorder.isTypeSupported(t)) || '';
const VIDEO_TYPES = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'];
const SOUND_TYPES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];

// A browser recording often has no length written in it, so players cannot seek. Writing it again fixes that.
async function tidy(blob) {
  try {
    const M = await media();
    const input = new M.Input({ source: new M.BlobSource(blob), formats: M.ALL_FORMATS });
    const mp4 = blob.type.includes('mp4'), ogg = blob.type.includes('ogg');
    const format = mp4 ? new M.Mp4OutputFormat({ fastStart: 'in-memory' }) : ogg ? new M.OggOutputFormat() : new M.WebMOutputFormat();
    const output = new M.Output({ format, target: new M.BufferTarget() });
    const job = await M.Conversion.init({ input, output, showWarnings: false });
    if (!job.isValid || job.discardedTracks.length) return { blob, length: null };
    await job.execute();
    const length = await input.computeDuration();
    input.dispose();
    return { blob: new Blob([output.target.buffer], { type: blob.type.split(';')[0] }), length };
  } catch (error) { console.warn(error); return { blob, length: null }; }
}

// The record button, the running clock and what comes out. `start` returns { stream, streams, close }.
function recorder(root, { options, start, kind, prefix, button, help }) {
  const status = el('p', { class: 'status', role: 'status' }), time = el('p', { class: 'big-clock code-clock', 'data-time': true }, '0:00');
  const live = el('video', { class: 'live', muted: true, autoplay: true, playsinline: true, hidden: true });
  live.muted = true;
  const meter = el('meter', { class: 'level', min: 0, max: 1, value: 0, hidden: true, 'aria-label': 'Loudness' });
  const out = el('div', { class: 'result field', 'aria-live': 'polite' }, el('p', { class: 'hint' }, 'Your recording appears here.'));
  const go = el('button', { class: 'button button-solid', type: 'button', 'data-act': 'record' }, button);
  const hold = el('button', { class: 'button', type: 'button', 'data-act': 'pause', hidden: true }, 'Pause');
  let current = null, url = null;

  const cleanup = () => {
    if (!current) return;
    clearInterval(current.timer); cancelAnimationFrame(current.frame);
    stopAll(current.streams); current.close?.();
    live.srcObject = null; live.hidden = true; meter.hidden = true; hold.hidden = true; go.textContent = button;
    current = null;
  };
  const listen = stream => {
    if (!stream.getAudioTracks().length) return null;
    const context = new AudioContext(), analyser = context.createAnalyser(), data = new Float32Array(1024);
    analyser.fftSize = 1024; context.createMediaStreamSource(new MediaStream(stream.getAudioTracks())).connect(analyser);
    meter.hidden = false;
    const tick = () => { if (!current) return; analyser.getFloatTimeDomainData(data); let top = 0; for (const x of data) top = Math.max(top, Math.abs(x)); meter.value = top; current.frame = requestAnimationFrame(tick); };
    return { context, tick };
  };

  async function begin() {
    status.textContent = ''; delete status.dataset.error;
    go.disabled = true;
    let made;
    try {
      need();
      made = await start();
      const type = pickType(kind === 'video' ? VIDEO_TYPES : SOUND_TYPES);
      const machine = new MediaRecorder(made.stream, type ? { mimeType: type } : {});
      const parts = [];
      let spent = 0, since = performance.now();
      current = { machine, streams: made.streams, close: made.close };
      machine.ondataavailable = e => { if (e.data.size) parts.push(e.data); };
      machine.onstop = async () => {
        const raw = new Blob(parts, { type: machine.mimeType || type });
        cleanup();
        if (!raw.size) { status.textContent = 'Nothing was recorded.'; status.dataset.error = ''; return; }
        go.disabled = true; status.textContent = 'Finishing the file…';
        await show(await tidy(raw));
        status.textContent = ''; go.disabled = false;
      };
      // Stopping the share from the browser's own bar also ends the recording.
      made.streams.forEach(s => s.getVideoTracks().forEach(t => t.addEventListener('ended', () => { if (machine.state !== 'inactive') machine.stop(); })));
      if (kind === 'video') { live.srcObject = made.stream; live.hidden = false; live.toggleAttribute('data-mirror', !!made.mirror); live.play().catch(() => {}); }
      const heard = listen(made.stream);
      if (heard) { current.close = () => { heard.context.close(); made.close?.(); }; heard.tick(); }
      machine.start(500);
      current.timer = setInterval(() => { const s = (spent + (machine.state === 'recording' ? performance.now() - since : 0)) / 1000; time.textContent = clock(s).replace(/\.\d+$/, ''); }, 200);
      hold.hidden = !machine.pause; hold.textContent = 'Pause';
      hold.onclick = () => {
        if (machine.state === 'recording') { machine.pause(); spent += performance.now() - since; hold.textContent = 'Resume'; }
        else { machine.resume(); since = performance.now(); hold.textContent = 'Pause'; }
      };
      go.textContent = 'Stop';
    } catch (error) {
      console.warn(error);
      stopAll(made?.streams || []); cleanup();
      status.textContent = explain(error, prefix === 'screen' ? 'Screen sharing' : prefix === 'voice' ? 'Microphone' : 'Camera'); status.dataset.error = '';
    } finally { go.disabled = false; }
  }
  async function show({ blob, length }) {
    if (url) URL.revokeObjectURL(url);
    url = URL.createObjectURL(blob);
    const ext = blob.type.includes('mp4') ? (kind === 'video' ? 'mp4' : 'm4a') : blob.type.includes('ogg') ? 'ogg' : 'webm';
    const name = `${prefix}-${stamp()}.${ext}`;
    const status2 = el('p', { class: 'status', role: 'status' });
    out.replaceChildren(
      el('dl', { class: 'stats' }, ...[['Length', length ? clock(length) : time.textContent], ['File size', size(blob.size)]].map(([k, v]) => el('div', {}, el('dt', {}, k), el('dd', {}, v)))),
      el(kind, { controls: true, src: url, playsinline: true }),
      el('div', { class: 'row' }, el('button', { class: 'button button-solid', type: 'button', 'data-save': true, onclick: () => save(blob, name) }, `Download (${ext.toUpperCase()})`),
        kind === 'audio' ? el('button', { class: 'button', type: 'button', 'data-save': 'wav', onclick: async () => { try { save(new Blob([wav(await decode(new File([blob], name, { type: blob.type })))], { type: 'audio/wav' }), name.replace(/\w+$/, 'wav')); } catch (error) { status2.textContent = error.message; status2.dataset.error = ''; } } }, 'Download as WAV') : null),
      status2);
  }
  go.addEventListener('click', () => current ? (current.machine.state !== 'inactive' && current.machine.stop()) : begin());
  addEventListener('pagehide', cleanup);
  root.append(el('div', { class: 'work' },
    el('section', { class: 'box', 'aria-label': 'Recorder' }, ...options, live, meter, time, el('div', { class: 'row center' }, go, hold), status, el('p', { class: 'hint' }, help)),
    el('section', { class: 'box', 'aria-label': 'Result' }, el('h2', {}, 'Recording'), out)));
}

function screen(root) {
  const [tabRow, tabSound] = option('system', 'Include the sound of the shared tab or system', true);
  const [micRow, mic] = option('mic', 'Include my microphone', false);
  recorder(root, {
    options: [tabRow, micRow], kind: 'video', prefix: 'screen', button: 'Choose what to record',
    help: 'Your browser asks which screen, window or tab to share. Which sounds can be shared depends on the browser and system; Chrome shares tab sound.',
    start: async () => {
      if (!navigator.mediaDevices?.getDisplayMedia) throw new Error('This browser cannot record the screen. Phones usually cannot.');
      const display = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: tabSound.checked });
      const streams = [display];
      let voice = null;
      if (mic.checked) {
        try { voice = await navigator.mediaDevices.getUserMedia({ audio: true }); streams.push(voice); }
        catch (error) { stopAll(streams); throw new Error(explain(error, 'Microphone')); }
      }
      const sounds = streams.filter(s => s.getAudioTracks().length);
      if (sounds.length < 2) return { stream: new MediaStream([...display.getVideoTracks(), ...(sounds[0]?.getAudioTracks() || [])]), streams };
      // Two sources are mixed into one sound track.
      const context = new AudioContext(), mix = context.createMediaStreamDestination();
      sounds.forEach(s => context.createMediaStreamSource(new MediaStream(s.getAudioTracks())).connect(mix));
      return { stream: new MediaStream([...display.getVideoTracks(), ...mix.stream.getAudioTracks()]), streams, close: () => context.close() };
    },
  });
}
function webcam(root) {
  const [micRow, mic] = option('mic', 'Record the microphone', true);
  const [mirrorRow, mirror] = option('mirror', 'Mirror the preview (the saved video is not mirrored)', true);
  mirror.addEventListener('change', () => root.querySelector('.live')?.toggleAttribute('data-mirror', mirror.checked));
  recorder(root, {
    options: [micRow, mirrorRow], kind: 'video', prefix: 'webcam', button: 'Start recording',
    help: 'Your browser asks before the camera is used. The camera is switched off when you press Stop.',
    start: async () => { const stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 } }, audio: mic.checked }); return { stream, streams: [stream], mirror: mirror.checked }; },
  });
}
function voice(root) {
  const [cleanRow, clean] = option('clean', 'Reduce echo and background noise', true);
  recorder(root, {
    options: [cleanRow], kind: 'audio', prefix: 'voice', button: 'Start recording',
    help: 'Your browser asks before the microphone is used. The microphone is switched off when you press Stop.',
    start: async () => { const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: clean.checked, noiseSuppression: clean.checked, autoGainControl: clean.checked } }); return { stream, streams: [stream] }; },
  });
}
function photo(root) {
  const status = el('p', { class: 'status', role: 'status' });
  const live = el('video', { class: 'live', autoplay: true, playsinline: true, hidden: true, 'data-mirror': true });
  live.muted = true;
  const [mirrorRow, mirror] = option('mirror', 'Mirror, like a mirror (also in the saved photo)', true);
  mirror.addEventListener('change', () => live.toggleAttribute('data-mirror', mirror.checked));
  const wait = el('select', { class: 'input', 'data-id': 'wait' }, el('option', { value: '0' }, 'At once'), el('option', { value: '3' }, 'After 3 seconds'), el('option', { value: '10' }, 'After 10 seconds'));
  const power = el('button', { class: 'button button-solid', type: 'button', 'data-act': 'camera' }, 'Start the camera');
  const take = el('button', { class: 'button button-solid', type: 'button', 'data-act': 'shoot', hidden: true }, 'Take a photo');
  const count = el('p', { class: 'big-clock code-clock', hidden: true });
  const shots = el('ul', { class: 'shots' }, el('li', { class: 'hint' }, 'Your photos appear here.'));
  let stream = null, number = 0;
  const off = () => { stopAll([stream]); stream = null; live.srcObject = null; live.hidden = true; take.hidden = true; power.textContent = 'Start the camera'; };
  power.onclick = async () => {
    if (stream) return off();
    status.textContent = ''; delete status.dataset.error; power.disabled = true;
    try {
      need();
      stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1920 }, height: { ideal: 1080 } } });
      live.srcObject = stream; live.hidden = false; await live.play(); take.hidden = false; power.textContent = 'Stop the camera';
    } catch (error) { off(); status.textContent = explain(error, 'Camera'); status.dataset.error = ''; }
    finally { power.disabled = false; }
  };
  take.onclick = async () => {
    take.disabled = true;
    for (let s = Number(wait.value); s > 0 && stream; s--) { count.hidden = false; count.textContent = s; await new Promise(r => setTimeout(r, 1000)); }
    count.hidden = true; take.disabled = false;
    if (!stream || !live.videoWidth) return;
    const c = el('canvas', { width: live.videoWidth, height: live.videoHeight }), g = c.getContext('2d');
    if (mirror.checked) { g.translate(c.width, 0); g.scale(-1, 1); }
    g.drawImage(live, 0, 0);
    const name = `photo-${stamp()}-${++number}`;
    const keep = (type, ext) => el('button', { class: 'button button-small', type: 'button', 'data-save': ext, onclick: () => c.toBlob(b => save(b, `${name}.${ext}`), type, .92) }, `Save ${ext.toUpperCase()}`);
    if (number === 1) shots.replaceChildren();
    c.className = 'preview';
    shots.prepend(el('li', {}, c, el('div', { class: 'row' }, keep('image/jpeg', 'jpg'), keep('image/png', 'png'), el('span', { class: 'hint' }, `${c.width} × ${c.height} px`))));
  };
  addEventListener('pagehide', off);
  root.append(el('div', { class: 'work' },
    el('section', { class: 'box', 'aria-label': 'Camera' }, mirrorRow, field('Take the photo', wait), live, count, el('div', { class: 'row center' }, power, take), status, el('p', { class: 'hint' }, 'Your browser asks before the camera is used. Photos stay on this device.')),
    el('section', { class: 'box', 'aria-label': 'Result' }, el('h2', {}, 'Photos'), shots)));
}

export default [
  rec('screen-recorder', 'monitor', 'Screen recorder', 'Record your screen, a window or a tab.', screen),
  rec('webcam-recorder', 'video', 'Webcam recorder', 'Record a video with your camera.', webcam),
  rec('voice-recorder', 'mic', 'Voice recorder', 'Record from your microphone and save it.', voice),
  rec('webcam-photo', 'camera', 'Webcam photo', 'Take a picture with your camera.', photo),
];
