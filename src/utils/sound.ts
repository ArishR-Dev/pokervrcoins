export type SoundType =
  | 'chip'
  | 'chip-stack'
  | 'card-deal'
  | 'check'
  | 'fold'
  | 'raise'
  | 'all-in'
  | 'win'
  | 'error'
  | 'click';

class CasinoSoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private enabled = true;

  public setEnabled(enabled: boolean) {
    this.enabled = enabled;
  }

  private getContext(): AudioContext | null {
    if (!this.enabled || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const length = Math.floor(ctx.sampleRate * 0.15);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  private playClayClack(ctx: AudioContext, startTime: number, pitchHz: number, volume = 0.1) {
    // Ceramic/clay body resonance
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(pitchHz, startTime);
    osc.frequency.exponentialRampToValueAtTime(pitchHz * 0.56, startTime + 0.038);
    oscGain.gain.setValueAtTime(volume, startTime);
    oscGain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.048);
    osc.connect(oscGain);
    oscGain.connect(ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + 0.052);

    // Crisp transient click burst
    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(Math.min(4800, pitchHz * 1.15), startTime);
    filter.Q.setValueAtTime(3.2, startTime);
    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(volume * 0.65, startTime);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.022);
    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(ctx.destination);
    noise.start(startTime);
    noise.stop(startTime + 0.025);
  }

  public play(type: SoundType) {
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime;

    if (type === 'chip') {
      // Crisp clay chip double-clink
      this.playClayClack(ctx, now, 2250, 0.105);
      this.playClayClack(ctx, now + 0.042, 2780, 0.09);
    } else if (type === 'chip-stack') {
      // Cascading stack of heavy clay chips settling onto the felt
      const hits: Array<[number, number, number]> = [
        [0.0, 2450, 0.095],
        [0.028, 2820, 0.088],
        [0.056, 2220, 0.095],
        [0.086, 2640, 0.082],
        [0.118, 2080, 0.09],
        [0.152, 1840, 0.075],
      ];
      hits.forEach(([offset, pitch, vol]) => {
        this.playClayClack(ctx, now + offset, pitch, vol);
      });

      // Soft felt thump underneath the stack settle
      const thud = ctx.createOscillator();
      const thudGain = ctx.createGain();
      thud.type = 'sine';
      thud.frequency.setValueAtTime(145, now + 0.02);
      thud.frequency.exponentialRampToValueAtTime(64, now + 0.14);
      thudGain.gain.setValueAtTime(0.09, now + 0.02);
      thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      thud.connect(thudGain);
      thudGain.connect(ctx.destination);
      thud.start(now + 0.02);
      thud.stop(now + 0.16);
    } else if (type === 'card-deal') {
      // Crisp linen card slide/flick burst
      const slide = ctx.createBufferSource();
      slide.buffer = this.getNoiseBuffer(ctx);
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1900, now);
      filter.frequency.exponentialRampToValueAtTime(3400, now + 0.045);
      filter.Q.setValueAtTime(1.8, now);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.085, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
      slide.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      slide.start(now);
      slide.stop(now + 0.06);
    } else if (type === 'raise') {
      // Decisive chip snap + ascending two-tone chime for bets & raises
      this.playClayClack(ctx, now, 2380, 0.1);
      this.playClayClack(ctx, now + 0.036, 2940, 0.095);

      const chimeNotes: Array<[number, number]> = [
        [0.02, 587.33], // D5
        [0.085, 880.0], // A5
      ];
      chimeNotes.forEach(([offset, freq], idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + offset);
        gain.gain.setValueAtTime(idx === 0 ? 0.07 : 0.085, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.22);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + offset);
        osc.stop(now + offset + 0.24);
      });
    } else if (type === 'all-in') {
      // High-stakes All-In announcement: deep impact + rapid stack shove + golden chord flourish
      const sub = ctx.createOscillator();
      const subGain = ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(125, now);
      sub.frequency.exponentialRampToValueAtTime(46, now + 0.28);
      subGain.gain.setValueAtTime(0.2, now);
      subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
      sub.connect(subGain);
      subGain.connect(ctx.destination);
      sub.start(now);
      sub.stop(now + 0.32);

      // Rapid stack shove cascade
      [0, 0.026, 0.052, 0.08, 0.11, 0.145, 0.185].forEach((offset, i) => {
        this.playClayClack(ctx, now + offset, 2100 + (i % 3) * 360, 0.09);
      });

      // Authoritative golden announcement triad (A4 - C#5 - E5 - A5)
      const chord: Array<[number, number, number]> = [
        [0.04, 440.0, 0.075],
        [0.09, 554.37, 0.075],
        [0.14, 659.25, 0.08],
        [0.2, 880.0, 0.09],
      ];
      chord.forEach(([offset, freq, vol]) => {
        const osc = ctx.createOscillator();
        const overtone = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        overtone.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + offset);
        overtone.frequency.setValueAtTime(freq * 2, now + offset);
        gain.gain.setValueAtTime(vol, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.44);
        osc.connect(gain);
        overtone.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + offset);
        overtone.start(now + offset);
        osc.stop(now + offset + 0.46);
        overtone.stop(now + offset + 0.46);
      });
    } else if (type === 'check') {
      // Soft table tap
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(180, now);
      osc.frequency.exponentialRampToValueAtTime(75, now + 0.06);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.07);
    } else if (type === 'fold') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(320, now);
      osc.frequency.exponentialRampToValueAtTime(140, now + 0.11);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.13);
    } else if (type === 'win') {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        const t = now + i * 0.075;
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.1, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.36);
      });
    } else if (type === 'error') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(170, now);
      osc.frequency.setValueAtTime(140, now + 0.08);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.19);
    } else {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(620, now);
      gain.gain.setValueAtTime(0.04, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.03);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.035);
    }
  }
}

export const soundEngine = new CasinoSoundEngine();
