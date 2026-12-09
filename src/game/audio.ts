// Procedural Web Audio engine for Marina Nights (SFX, Monsoon Rain, and 1987 FM Radio Synth)

export class MarinaAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private rainSource: AudioBufferSourceNode | null = null;
  private muted = false;
  private radioEnabled = true;
  private stationId = 'radio_marina';
  private stepTimer: number | null = null;
  private stepIdx = 0;

  public unlock(): void {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.48;
      this.masterGain.connect(this.ctx.destination);

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = this.radioEnabled && this.stationId !== 'off' ? 0.22 : 0;
      this.musicGain.connect(this.masterGain);

      this.startRainBed();
      this.startRadioSequencer();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.48, this.ctx.currentTime, 0.04);
    }
  }

  public setRadioEnabled(enabled: boolean): void {
    this.radioEnabled = enabled;
    this.updateRadioVolume();
  }

  public setStation(stationId: string): void {
    this.stationId = stationId;
    this.stepIdx = 0;
    this.updateRadioVolume();
    this.playRadioClick();
  }

  private updateRadioVolume(): void {
    if (!this.musicGain || !this.ctx) return;
    const target = this.radioEnabled && this.stationId !== 'off' ? 0.22 : 0;
    this.musicGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.08);
  }

  private startRainBed(): void {
    if (!this.ctx || !this.masterGain) return;
    const bufferSize = this.ctx.sampleRate * 2;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      data[i] = (lastOut + 0.04 * white) / 1.04;
      lastOut = data[i];
      data[i] *= 1.8;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1150;
    filter.Q.value = 0.6;

    this.rainGain = this.ctx.createGain();
    this.rainGain.gain.value = 0.07;

    src.connect(filter);
    filter.connect(this.rainGain);
    this.rainGain.connect(this.masterGain);
    src.start();
    this.rainSource = src;
  }

  private startRadioSequencer(): void {
    if (this.stepTimer !== null) window.clearInterval(this.stepTimer);
    this.stepTimer = window.setInterval(() => {
      if (!this.ctx || !this.musicGain || this.muted || !this.radioEnabled || this.stationId === 'off') {
        return;
      }
      if (this.ctx.state !== 'running') return;
      this.playRadioStep(this.stepIdx++);
    }, 220);
  }

  private playRadioStep(step: number): void {
    if (!this.ctx || !this.musicGain) return;
    const now = this.ctx.currentTime;

    if (this.stationId === 'radio_marina') {
      // Coastal 1987 synthwave + mellow Indian pentatonic motif (C minor / Bhimpalasi flavour)
      const bassNotes = [130.81, 130.81, 155.56, 174.61, 196.0, 174.61, 155.56, 116.54];
      const leadNotes = [523.25, 0, 622.25, 587.33, 523.25, 466.16, 392.0, 0, 523.25, 622.25, 698.46, 0, 622.25, 523.25, 466.16, 392.0];
      const bFreq = bassNotes[Math.floor(step / 2) % bassNotes.length];
      if (step % 2 === 0) {
        this.synthNote(bFreq, 'triangle', 0.24, 0.25, now, 520);
      }
      const lFreq = leadNotes[step % leadNotes.length];
      if (lFreq > 0) {
        this.synthNote(lFreq, 'sine', 0.16, 0.18, now, 1800);
      }
    } else if (this.stationId === 'film_street') {
      // Upbeat 1987 Film Street disco-synth
      const bass = [146.83, 293.66, 146.83, 293.66, 174.61, 349.23, 196.0, 392.0];
      const lead = [587.33, 659.25, 783.99, 659.25, 880.0, 0, 783.99, 659.25];
      this.synthNote(bass[step % bass.length], 'sawtooth', 0.15, 0.16, now, 700);
      if (step % 2 === 1) {
        const lf = lead[Math.floor(step / 2) % lead.length];
        if (lf > 0) this.synthNote(lf, 'square', 0.09, 0.13, now, 1900);
      }
    } else if (this.stationId === 'harbour_bass') {
      // Moody Harbour Noir bassline
      const bass = [98.0, 0, 98.0, 116.54, 130.81, 0, 116.54, 87.31];
      const bf = bass[step % bass.length];
      if (bf > 0) {
        this.synthNote(bf, 'sawtooth', 0.22, 0.22, now, 360);
      }
      if (step % 4 === 0) {
        this.synthNote(55, 'sine', 0.25, 0.28, now, 200);
      }
    }
  }

  private synthNote(
    freq: number,
    type: OscillatorType,
    vol: number,
    dur: number,
    startTime: number,
    cutoff: number
  ): void {
    if (!this.ctx || !this.musicGain) return;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff, startTime);
    gain.gain.setValueAtTime(0.001, startTime);
    gain.gain.exponentialRampToValueAtTime(vol, startTime + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.0008, startTime + dur);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicGain);
    osc.start(startTime);
    osc.stop(startTime + dur + 0.02);
  }

  private playRadioClick(): void {
    this.tone(920, 440, 'square', 0.06, 0.08);
  }

  public playMelee(heavy: boolean): void {
    this.tone(heavy ? 180 : 220, 62, 'triangle', heavy ? 0.16 : 0.11, 0.24);
  }

  public playGunshot(isSmg: boolean): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const dur = isSmg ? 0.08 : 0.14;
    const buf = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * dur), this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (data.length * 0.25));
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = isSmg ? 1500 : 950;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(isSmg ? 0.28 : 0.36, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);

    this.tone(isSmg ? 240 : 185, 55, 'sawtooth', 0.08, 0.2);
  }

  public playHit(): void {
    this.tone(160, 48, 'sawtooth', 0.11, 0.26);
  }

  public playCrash(intensity = 1): void {
    const v = Math.min(0.45, 0.18 + intensity * 0.2);
    this.tone(115, 32, 'sawtooth', 0.22, v);
  }

  public playHorn(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    // Classic coastal dual-tone auto/sedan horn
    this.toneAt(420, 420, 'sawtooth', 0.14, 0.15, now);
    this.toneAt(530, 530, 'sawtooth', 0.14, 0.12, now);
    this.toneAt(420, 420, 'sawtooth', 0.16, 0.15, now + 0.18);
    this.toneAt(530, 530, 'sawtooth', 0.16, 0.12, now + 0.18);
  }

  public playSirenChirp(): void {
    this.tone(620, 1080, 'sine', 0.22, 0.11);
  }

  public playPickup(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    this.toneAt(587.33, 587.33, 'triangle', 0.09, 0.2, now);
    this.toneAt(880, 880, 'triangle', 0.14, 0.22, now + 0.08);
  }

  public playStuntWhoosh(): void {
    this.tone(240, 720, 'sine', 0.45, 0.18);
  }

  public playTypeTick(): void {
    this.tone(720 + Math.random() * 120, 680, 'square', 0.025, 0.04);
  }

  public playMissionPassed(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = [392.0, 493.88, 587.33, 783.99];
    notes.forEach((n, idx) => {
      this.toneAt(n, n, 'triangle', 0.28, 0.22, now + idx * 0.11);
    });
  }

  public playWastedSting(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    this.toneAt(220, 110, 'sawtooth', 0.7, 0.24, now);
    this.toneAt(164.81, 82.41, 'triangle', 0.85, 0.26, now + 0.05);
  }

  public playExplosion(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const dur = 0.55;
    const buf = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * dur), this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (data.length * 0.35));
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 340;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.55, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    this.tone(95, 24, 'sine', 0.45, 0.4);
  }

  private tone(
    startFreq: number,
    endFreq: number,
    type: OscillatorType,
    dur: number,
    vol: number
  ): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    this.toneAt(startFreq, endFreq, type, dur, vol, this.ctx.currentTime);
  }

  private toneAt(
    startFreq: number,
    endFreq: number,
    type: OscillatorType,
    dur: number,
    vol: number,
    startTime: number
  ): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, startTime);
    if (endFreq !== startFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), startTime + dur);
    }
    gain.gain.setValueAtTime(vol, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + dur);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(startTime);
    osc.stop(startTime + dur + 0.02);
  }

  public dispose(): void {
    if (this.stepTimer !== null) window.clearInterval(this.stepTimer);
    if (this.rainSource) {
      try {
        this.rainSource.stop();
      } catch {
        // ignore
      }
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
