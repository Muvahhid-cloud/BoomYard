// All sound is made here by the browser. There are no sound files.
const R = Math.random;
/** The pitch of a piano note */
const N = (m: number) => 440 * 2 ** ((m - 69) / 12);
const BASS = [40, 40, 52, 40, 43, 43, 55, 43, 45, 45, 57, 45, 38, 38, 50, 47],
  LEAD = [
    76, 0, 79, 83, 0, 81, 79, 0, 76, 0, 74, 76, 0, 71, 74, 0, 79, 0, 83, 86, 0, 84, 83, 0, 81, 0, 78, 81, 0, 74, 78, 0,
  ];
type Wave = OscillatorType;
class Sound {
  ready = false;
  private c!: AudioContext;
  private main!: GainNode;
  private out!: DynamicsCompressorNode;
  private tune!: GainNode;
  private n!: AudioBuffer;
  private i = 0;
  private at = 0;
  /** Browsers only allow sound after a click, so call this from one */
  start() {
    if (!this.c) {
      const c = (this.c = new AudioContext());
      this.main = c.createGain();
      this.main.gain.value = 0.55;
      this.main.connect(c.destination);
      this.out = c.createDynamicsCompressor();
      this.out.connect(this.main);
      this.tune = c.createGain();
      this.tune.gain.value = 0;
      this.tune.connect(this.main);
      const b = (this.n = c.createBuffer(1, c.sampleRate, c.sampleRate)).getChannelData(0);
      for (let i = 0; i < b.length; i++) b[i] = R() * 2 - 1;
      this.i = 0;
      this.at = 0;
    }
    this.c.resume();
    this.ready = true;
  }
  private noise(
    f0: number,
    f1: number,
    len: number,
    vol: number,
    to: AudioNode = this.out,
    t = this.c?.currentTime,
    type: BiquadFilterType = 'lowpass',
  ) {
    if (!this.ready) return;
    const s = this.c.createBufferSource(),
      f = this.c.createBiquadFilter(),
      g = this.c.createGain();
    s.buffer = this.n;
    s.loop = true;
    f.type = type;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(f1, t + len);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + len);
    s.connect(f).connect(g).connect(to);
    s.start(t, R() * 0.9);
    s.stop(t + len);
  }
  private tone(
    f0: number,
    f1: number,
    len: number,
    vol: number,
    type: Wave = 'square',
    to: AudioNode = this.out,
    t = this.c?.currentTime,
  ) {
    if (!this.ready) return;
    const o = this.c.createOscillator(),
      g = this.c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + len);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + len);
    o.connect(g).connect(to);
    o.start(t);
    o.stop(t + len);
  }
  /** Keeps the tune going. Call it every frame. */
  music(play: boolean, fast: boolean) {
    if (!this.ready) return;
    const c = this.c;
    this.tune.gain.setTargetAtTime(play ? 0.3 : 0, c.currentTime, 0.15);
    if (!play) {
      this.at = 0;
      return;
    }
    if (this.at < c.currentTime) this.at = c.currentTime + 0.05;
    const s = 60 / (fast ? 164 : 138) / 4;
    while (this.at < c.currentTime + 0.14) {
      const i = this.i++,
        t = this.at,
        bar = (i >> 4) % 8;
      if (i % 2 === 0)
        this.tone(N(BASS[(i >> 1) % 16]), N(BASS[(i >> 1) % 16]), s * 1.8, 0.2, 'triangle', this.tune, t);
      if (i % 4 === 0) this.tone(150, 42, 0.13, 0.45, 'sine', this.tune, t);
      if (i % 8 === 4) this.noise(2600, 900, 0.11, 0.17, this.tune, t);
      if (i % 2) this.noise(9000, 7000, 0.03, 0.05, this.tune, t, 'highpass');
      if (bar > 1) {
        const l = LEAD[i % 32];
        if (l) this.tone(N(l - 12), N(l - 12), s * 1.5, 0.05, 'square', this.tune, t);
      }
      this.at += s;
    }
  }
  bounce() {
    this.tone(300, 500, 0.06, 0.08);
  }
  boom(r: number, d: number) {
    const v = Math.min(1, 1.3 / (1 + d * 0.07));
    this.noise(2200, 60, 0.35 + r * 0.14, v);
    this.tone(140, 26, 0.3 + r * 0.08, v * 0.9, 'sine');
  }
  crash(n: number, d: number) {
    const v = Math.min(0.8, (0.15 + n * 0.05) / (1 + d * 0.06));
    this.noise(700, 90, 0.28, v);
    this.tone(85, 34, 0.2, v, 'sine');
  }
  shoot(size: number) {
    this.noise(3200, 400, 0.16, 0.3);
    this.tone(460 / size, 90 / size, 0.14, 0.12);
  }
  step() {
    this.noise(700, 250, 0.045, 0.07);
  }
  jump() {
    this.tone(240, 520, 0.1, 0.07);
  }
  land(k: number) {
    this.noise(500, 80, 0.14, 0.12 + k * 0.3);
  }
  dash() {
    this.noise(1400, 300, 0.22, 0.2);
  }
  pick() {
    if (!this.ready) return;
    [523, 659, 784, 1047].forEach((f, i) =>
      this.tone(f, f, 0.1, 0.11, 'square', this.out, this.c.currentTime + i * 0.055),
    );
  }
  power() {
    if (!this.ready) return;
    [392, 523, 784, 1175].forEach((f, i) =>
      this.tone(f, f * 1.5, 0.14, 0.09, 'triangle', this.out, this.c.currentTime + i * 0.05),
    );
  }
  powerEnd() {
    this.tone(620, 210, 0.22, 0.1, 'triangle');
  }
  block() {
    this.tone(1250, 620, 0.12, 0.13, 'triangle');
    this.noise(5000, 2500, 0.08, 0.08, this.out, undefined, 'highpass');
  }
  shieldBreak() {
    this.noise(7000, 1200, 0.3, 0.2, this.out, undefined, 'highpass');
    this.tone(900, 160, 0.3, 0.13);
  }
  jet() {
    this.noise(1100, 380, 0.14, 0.11);
  }
  hit() {
    this.tone(900, 1400, 0.06, 0.13);
  }
  kill() {
    this.tone(300, 1200, 0.22, 0.2);
    this.noise(4000, 1000, 0.12, 0.12);
  }
  hurt() {
    this.tone(180, 70, 0.18, 0.24, 'sawtooth');
  }
  alarm() {
    if (!this.ready) return;
    for (let i = 0; i < 4; i++)
      this.tone(i % 2 ? 392 : 523, i % 2 ? 392 : 523, 0.16, 0.13, 'square', this.out, this.c.currentTime + i * 0.18);
  }
  heal() {
    this.tone(520, 1040, 0.18, 0.12, 'triangle');
    this.tone(780, 1560, 0.22, 0.08, 'triangle');
  }
  go() {
    this.tone(880, 1760, 0.35, 0.16);
  }
  // The menus. Every key has its own pitch, so typing sounds a bit like music.
  menuKey(step = [0, 2, 4, 7, 9][Math.floor(R() * 5)]) {
    this.tone(N(79 + step), N(79 + step), 0.05, 0.07);
    this.noise(5200, 2600, 0.025, 0.06, this.out, undefined, 'highpass');
  }
  menuMove() {
    this.tone(N(76), N(81), 0.06, 0.08);
  }
  menuHover() {
    this.tone(N(88), N(88), 0.03, 0.022, 'triangle');
  }
  menuPick() {
    this.tone(N(72), N(79), 0.08, 0.1);
    this.noise(1800, 500, 0.05, 0.1);
  }
  menuBack() {
    this.tone(N(74), N(62), 0.13, 0.1);
  }
  menuGo() {
    if (!this.ready) return;
    this.noise(1500, 120, 0.16, 0.24);
    [67, 74, 79].forEach((note, i) =>
      this.tone(N(note), N(note), 0.09, 0.1, 'square', this.out, this.c.currentTime + i * 0.05),
    );
  }
  beep() {
    this.tone(880, 880, 0.07, 0.12);
  }
}
export const sound = new Sound();
