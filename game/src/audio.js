// Emberfall — every sound is synthesized with WebAudio: no audio files,
// no network, just oscillators and filtered noise shaped into game sounds.
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this._master = null;
  }

  ensure() {
    if (!this.ctx) {
      try {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        this.ctx = new Ctx();
        this._master = this.ctx.createGain();
        this._master.gain.value = 0.32;
        this._master.connect(this.ctx.destination);
      } catch {
        this.ctx = null;
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') void this.ctx.resume();
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }

  _tone(freq, dur, type = 'sine', vol = 0.5, slideTo = null, delay = 0) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo !== null) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain);
    gain.connect(this._master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  _noise(dur, vol = 0.4, filterFreq = 1200, delay = 0) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = filterFreq;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this._master);
    src.start(t0);
  }

  chop() { this._noise(0.09, 0.5, 900); this._tone(140, 0.08, 'triangle', 0.35, 70); }
  pickup() { this._tone(620, 0.09, 'sine', 0.4, 920); }
  craft() { this._tone(523, 0.12, 'sine', 0.4); this._tone(784, 0.16, 'sine', 0.35, null, 0.09); }
  eat() { this._noise(0.08, 0.35, 500); this._noise(0.08, 0.3, 500, 0.12); }
  swing() { this._noise(0.12, 0.25, 2400); }
  hit() { this._tone(180, 0.12, 'square', 0.3, 90); this._noise(0.1, 0.35, 700); }
  hurt() { this._tone(110, 0.25, 'sawtooth', 0.45, 55); }
  growl() { this._tone(70, 0.7, 'sawtooth', 0.3, 48); this._tone(93, 0.6, 'sawtooth', 0.18, 60, 0.1); }
  dawn() { this._tone(392, 0.25, 'sine', 0.3); this._tone(523, 0.3, 'sine', 0.3, null, 0.15); this._tone(659, 0.4, 'sine', 0.28, null, 0.3); }
  night() { this._tone(220, 0.4, 'sine', 0.25, 110); this._tone(165, 0.5, 'triangle', 0.2, 82, 0.2); }
  win() { [523, 659, 784, 1047].forEach((f, i) => this._tone(f, 0.3, 'sine', 0.32, null, i * 0.14)); }
  lose() { [330, 262, 196, 131].forEach((f, i) => this._tone(f, 0.35, 'triangle', 0.3, null, i * 0.18)); }
  click() { this._tone(880, 0.05, 'sine', 0.25); }
}
