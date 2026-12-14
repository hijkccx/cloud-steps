/** Original, locally synthesized music and feedback. No audio downloads. */
const STORAGE_KEY = 'cloudsteps-audio-v1';
const DEFAULTS = { musicEnabled: true, sfxEnabled: true, volume: 0.6 };
const frequency = midi => 440 * 2 ** ((midi - 69) / 12);
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

// Eight four-beat bars at 60 BPM. The two phrases resolve back into D major.
const HARMONY = [
  [50, 57, 61, 66], [47, 54, 57, 62], [43, 50, 54, 59], [45, 52, 59, 62],
  [50, 57, 61, 66], [47, 54, 57, 62], [43, 50, 54, 59], [45, 52, 57, 64],
];
const MELODY = [
  [[0, 74], [1.5, 78], [2.5, 81]],
  [[0.5, 78], [2, 76], [3, 74]],
  [[0, 71], [1.5, 74], [3, 78]],
  [[0.5, 76], [2, 73], [3.5, 69]],
  [[0, 74], [1, 78], [2.5, 81], [3.5, 85]],
  [[0.5, 83], [2, 81], [3, 78]],
  [[0, 79], [1.5, 78], [2.5, 74]],
  [[0, 76], [1.5, 73], [3, 69]],
];

export class AudioEngine {
  constructor() {
    this._settings = { ...DEFAULTS };
    try {
      const stored = JSON.parse(globalThis.localStorage?.getItem(STORAGE_KEY) || 'null');
      if (stored && typeof stored === 'object') {
        if (typeof stored.musicEnabled === 'boolean') this._settings.musicEnabled = stored.musicEnabled;
        if (typeof stored.sfxEnabled === 'boolean') this._settings.sfxEnabled = stored.sfxEnabled;
        if (typeof stored.volume === 'number' && Number.isFinite(stored.volume)) {
          this._settings.volume = clamp(stored.volume, 0, 1);
        }
      }
    } catch { /* Private browsing and denied storage must not block play. */ }
    this._ctx = null;
    this._timer = null;
    this._destroyed = false;
    this._voices = new Set();
    this._eventIndex = 0;
    this._cycleStart = 0;
    this._lastStep = -Infinity;
    this._events = [];
    HARMONY.forEach((notes, bar) => {
      this._events.push({ offset: bar * 4, kind: 'pad', notes });
      this._events.push({ offset: bar * 4, kind: 'piano', note: notes[0] + 12, strength: 0.58 });
      this._events.push({ offset: bar * 4 + 2, kind: 'piano', note: notes[1] + 12, strength: 0.36 });
      MELODY[bar].forEach(([beat, note], index) => {
        this._events.push({ offset: bar * 4 + beat, kind: 'piano', note, strength: index === 0 ? 0.82 : 0.65 });
      });
    });
    this._events.sort((a, b) => a.offset - b.offset);
  }

  get settings() { return { ...this._settings }; }

  async start() {
    if (this._destroyed) return false;
    if (!this._ctx) {
      const Context = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!Context) return false;
      try {
        this._ctx = new Context();
        this._buildGraph();
        this._cycleStart = this._ctx.currentTime + 0.1;
      } catch {
        this._ctx = null;
        return false;
      }
    }
    try {
      if (this._ctx.state !== 'running') await this._ctx.resume();
      if (this._destroyed || this._ctx.state !== 'running') return false;
      if (this._timer === null) this._timer = globalThis.setInterval(() => this._tick(), 75);
      this._tick();
      return true;
    } catch { return false; }
  }

  _buildGraph() {
    const ctx = this._ctx;
    this._master = ctx.createGain();
    this._master.gain.value = this._settings.volume * 0.7;
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -17;
    compressor.knee.value = 20;
    compressor.ratio.value = 3;
    compressor.attack.value = 0.01;
    compressor.release.value = 0.3;
    this._master.connect(compressor);
    compressor.connect(ctx.destination);
    this._music = ctx.createGain();
    this._music.gain.value = this._settings.musicEnabled ? 0.65 : 0;
    this._sfx = ctx.createGain();
    this._sfx.gain.value = this._settings.sfxEnabled ? 0.72 : 0;
    this._music.connect(this._master);
    this._sfx.connect(this._master);
    this._musicWet = ctx.createGain();
    this._musicWet.gain.value = this._music.gain.value;
    this._sfxWet = ctx.createGain();
    this._sfxWet.gain.value = this._sfx.gain.value;

    const reverb = ctx.createConvolver();
    const length = Math.floor(ctx.sampleRate * 2.8);
    const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
    let seed = 17431;
    const random = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    for (let channel = 0; channel < 2; channel++) {
      const data = impulse.getChannelData(channel);
      for (let i = 0; i < length; i++) {
        const earlyFade = Math.min(1, i / (ctx.sampleRate * 0.018));
        data[i] = (random() * 2 - 1) * (1 - i / length) ** 3 * earlyFade * 0.55;
      }
    }
    reverb.buffer = impulse;
    const wet = ctx.createGain();
    wet.gain.value = 0.24;
    this._reverb = reverb;
    this._musicWet.connect(reverb);
    this._sfxWet.connect(reverb);
    reverb.connect(wet);
    // Wet sound uses the same master volume; source gains are before the sends.
    wet.connect(this._master);
    this._graph = [this._music, this._sfx, this._musicWet, this._sfxWet, this._master, compressor, reverb, wet];
  }

  _save() {
    try { globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(this._settings)); }
    catch { /* Settings still work for the current visit. */ }
  }

  _fade(param, value, seconds = 0.09) {
    if (!this._ctx || !param) return;
    const now = this._ctx.currentTime;
    if (typeof param.cancelAndHoldAtTime === 'function') param.cancelAndHoldAtTime(now);
    else {
      const current = param.value;
      param.cancelScheduledValues(now);
      param.setValueAtTime(current, now);
    }
    param.linearRampToValueAtTime(value, now + seconds);
  }

  setMusicEnabled(enabled) {
    this._settings.musicEnabled = Boolean(enabled);
    this._fade(this._music?.gain, enabled ? 0.65 : 0, 0.25);
    this._fade(this._musicWet?.gain, enabled ? 0.65 : 0, 0.25);
    this._save();
  }

  setSfxEnabled(enabled) {
    this._settings.sfxEnabled = Boolean(enabled);
    this._fade(this._sfx?.gain, enabled ? 0.72 : 0);
    this._fade(this._sfxWet?.gain, enabled ? 0.72 : 0);
    this._save();
  }

  setVolume(volume) {
    const number = Number(volume);
    if (!Number.isFinite(number)) return;
    this._settings.volume = clamp(number, 0, 1);
    this._fade(this._master?.gain, this._settings.volume * 0.7);
    this._save();
  }

  _tick() {
    const ctx = this._ctx;
    if (!ctx || ctx.state !== 'running' || this._destroyed) return;
    const now = ctx.currentTime;
    // Resume gracefully if a browser throttled the scheduler in the background.
    if (this._cycleStart + 32 < now - 0.3) {
      this._cycleStart += Math.floor((now - this._cycleStart) / 32) * 32;
      this._eventIndex = 0;
    }
    let guard = 0;
    while (guard++ < 200) {
      const event = this._events[this._eventIndex];
      const time = this._cycleStart + event.offset;
      if (time > now + 0.22) break;
      if (time >= now - 0.08 && this._settings.musicEnabled) {
        const at = Math.max(time, now + 0.005);
        if (event.kind === 'pad') {
          this._pad(this.clockEra ? event.notes.map(n=>n-12) : event.notes, at);
          if (this.clockEra===0) {
            this._piano(event.notes[1]+36,at+.65,.13,this._music,1.1);
            this._tone(1540,at+1.15,.14,.012,2460,'sine',this._music);
            this._tone(2260,at+1.34,.18,.009,1660,'sine',this._music);
          } else if (this.clockEra===1) {
            this._tone(147,at,2.8,.061,147,'sine',this._music);
            for(let i=0;i<4;i++)this._tone(i%2?660:430,at+.5+i,.071,.016,125,'triangle',this._music);
          }
        }
        else if(this.clockEra===1)this._piano(event.note-12,at,event.strength*.63,this._music,4.6);
        else this._piano(event.note, at, event.strength);
      }
      this._eventIndex++;
      if (this._eventIndex === this._events.length) {
        this._eventIndex = 0;
        this._cycleStart += 32;
      }
    }
  }

  _voice(sources, nodes) {
    const voice = { sources, nodes };
    this._voices.add(voice);
    let remaining = sources.length;
    for (const source of sources) {
      source.onended = () => {
        if (--remaining > 0) return;
        this._voices.delete(voice);
        for (const node of [...sources, ...nodes]) {
          try { node.disconnect(); } catch { /* Already disconnected. */ }
        }
      };
    }
  }

  _output(envelope, bus, reverbAmount = 0.24) {
    envelope.connect(bus);
    const send = this._ctx.createGain();
    send.gain.value = reverbAmount;
    envelope.connect(send);
    send.connect(bus === this._music ? this._musicWet : this._sfxWet);
    return send;
  }

  _piano(note, at, strength = 0.7, bus = this._music, duration = 3.8) {
    const ctx = this._ctx;
    const envelope = ctx.createGain();
    const peak = 0.13 * strength;
    envelope.gain.setValueAtTime(0.0001, at);
    envelope.gain.linearRampToValueAtTime(peak, at + 0.012);
    envelope.gain.exponentialRampToValueAtTime(peak * 0.2, at + 0.55);
    envelope.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    const send = this._output(envelope, bus, 0.38);
    const nodes = [envelope, send];
    const sources = [];
    [[1, 1], [2, 0.19], [3, 0.065]].forEach(([partial, level]) => {
      const oscillator = ctx.createOscillator();
      oscillator.type = 'sine';
      oscillator.frequency.value = frequency(note) * partial;
      const partialGain = ctx.createGain();
      partialGain.gain.value = level;
      oscillator.connect(partialGain);
      partialGain.connect(envelope);
      sources.push(oscillator);
      nodes.push(partialGain);
      oscillator.start(at);
      oscillator.stop(at + duration + 0.03);
    });
    this._voice(sources, nodes);
  }

  _pad(notes, at) {
    const ctx = this._ctx;
    const envelope = ctx.createGain();
    envelope.gain.setValueAtTime(0.0001, at);
    envelope.gain.linearRampToValueAtTime(0.018, at + 1.2);
    envelope.gain.setValueAtTime(0.018, at + 3.2);
    envelope.gain.exponentialRampToValueAtTime(0.0001, at + 5.5);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1100;
    filter.Q.value = 0.3;
    filter.connect(envelope);
    const send = this._output(envelope, this._music, 0.6);
    const sources = notes.map((note, index) => {
      const oscillator = ctx.createOscillator();
      oscillator.type = 'triangle';
      oscillator.frequency.value = frequency(note);
      oscillator.detune.value = index % 2 ? 3 : -3;
      oscillator.connect(filter);
      oscillator.start(at);
      oscillator.stop(at + 5.55);
      return oscillator;
    });
    this._voice(sources, [envelope, filter, send]);
  }

  _tone(hz, at, duration, strength, endHz = hz, shape = 'sine', bus = this._sfx) {
    const ctx = this._ctx;
    const oscillator = ctx.createOscillator();
    oscillator.type = shape;
    oscillator.frequency.setValueAtTime(hz, at);
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, endHz), at + duration);
    const envelope = ctx.createGain();
    envelope.gain.setValueAtTime(0.0001, at);
    envelope.gain.linearRampToValueAtTime(strength, at + Math.min(0.025, duration * 0.2));
    envelope.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    oscillator.connect(envelope);
    const send = this._output(envelope, bus, 0.18);
    oscillator.start(at);
    oscillator.stop(at + duration + 0.03);
    this._voice([oscillator], [envelope, send]);
  }

  play(type) {
    const ctx = this._ctx;
    if (!ctx || ctx.state !== 'running' || !this._settings.sfxEnabled || this._destroyed) return;
    const now = ctx.currentTime + 0.006;
    switch (type) {
      case 'step':
        if (now - this._lastStep < 0.12) return;
        this._lastStep = now;
        this._tone(190, now, 0.105, 0.048, 95);
        this._tone(620, now, 0.055, 0.008, 400);
        break;
      case 'rotate':
        this._tone(180, now, 0.62, 0.037, 420, 'triangle');
        this._tone(360, now + 0.06, 0.55, 0.022, 630);
        break;
      case 'bell-low':
        this._tone(196, now, 1.45, 0.095);
        this._tone(541, now, 0.53, 0.033);
        break;
      case 'bell-high':
        this._tone(392, now, 1.18, 0.082);
        this._tone(1082, now, 0.37, 0.029);
        break;
      case 'bell-echo':
        this._tone(293.66, now, 0.95, 0.081);
        this._tone(809, now, 0.36, 0.026);
        this._tone(293.66, now + 0.24, 0.67, 0.034);
        break;
      case 'connect':
        [74, 78, 81].forEach((note, index) => this._piano(note, now + index * 0.09, 0.65, this._sfx, 1.6));
        break;
      case 'deny':
        this._tone(220, now, 0.15, 0.05, 200);
        this._tone(185, now + 0.13, 0.2, 0.035, 175);
        break;
      case 'win':
        [74, 78, 81, 85, 86].forEach((note, index) => this._piano(note, now + index * 0.22, 0.82, this._sfx, 3));
        [62, 69, 78].forEach(note => this._piano(note, now + 0.9, 0.55, this._sfx, 3.8));
        break;
      case 'tap':
        this._tone(680, now, 0.095, 0.035, 530);
        break;
      default: break;
    }
  }

  async suspend() {
    if (!this._ctx || this._destroyed) return;
    try { await this._ctx.suspend(); } catch { /* Closing or interrupted audio. */ }
  }

  async resume() {
    if (!this._ctx || this._destroyed) return false;
    return this.start();
  }

  destroy() {
    if (this._destroyed) return;
    this._destroyed = true;
    if (this._timer !== null) globalThis.clearInterval(this._timer);
    this._timer = null;
    for (const voice of this._voices) {
      for (const source of voice.sources) {
        source.onended = null;
        try { source.stop(); } catch { /* Already ended. */ }
        try { source.disconnect(); } catch { /* Already disconnected. */ }
      }
      for (const node of voice.nodes) { try { node.disconnect(); } catch { /* Disposed. */ } }
    }
    this._voices.clear();
    for (const node of this._graph || []) { try { node.disconnect(); } catch { /* Disposed. */ } }
    if (this._ctx && this._ctx.state !== 'closed') this._ctx.close().catch(() => {});
    this._ctx = null;
  }
}
