export interface BingoPlayResult {
  usedFallback: boolean;
  aborted: boolean;
}

class AudioEngine {
  private ctx: AudioContext | null = null;
  private bingoBuffers = new Map<number, AudioBuffer>();
  private loadingNumbers = new Map<number, Promise<AudioBuffer | null>>();
  private activeBingoSource: AudioBufferSourceNode | null = null;
  private activeBingoTimeout: number | null = null;
  private activeBingoResolver: ((result: BingoPlayResult) => void) | null = null;
  private playEpoch = 0;
  private lastPlayedNumber: number | null = null;

  // Melodía M1-B (Concurso Clásico con aceleración progresiva en los últimos 5 s)
  private relayMelodyTimer: number | null = null;
  private relayMelodyEpoch = 0;
  private relayMelodyGain: GainNode | null = null;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  unlock(): void {
    this.ensureContext();
  }

  getEpoch(): number {
    return this.playEpoch;
  }

  private playTone(
    freq: number,
    durationSec: number,
    type: OscillatorType = 'sine',
    gainPeak = 0.22,
    delaySec = 0,
    freqEnd?: number,
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (freqEnd !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(freqEnd, now + durationSec);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainPeak, now + Math.min(0.015, durationSec * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  private playBellHit(startTime: number, baseFreq: number, gainScale = 0.28, decay = 1.1): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const partials = [
      { ratio: 1.0, amp: 1.0, d: decay },
      { ratio: 2.0, amp: 0.45, d: decay * 0.75 },
      { ratio: 2.76, amp: 0.35, d: decay * 0.55 },
      { ratio: 4.07, amp: 0.2, d: decay * 0.4 },
    ];

    for (const p of partials) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(baseFreq * p.ratio, startTime);

      gain.gain.setValueAtTime(0.0001, startTime);
      gain.gain.exponentialRampToValueAtTime(gainScale * p.amp, startTime + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, startTime + p.d);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(startTime);
      osc.stop(startTime + p.d + 0.03);
    }
  }

  /** C2 −15%: micro-destello dorado discreto para clics y selecciones de UI */
  playClick(): void {
    this.playTone(1480 * 0.85, 0.055, 'sine', 0.075, 0);
    this.playTone(2220 * 0.85, 0.045, 'sine', 0.042, 0.006);
  }

  playTick(urgent = false): void {
    this.playTone(urgent ? 880 : 620, 0.09, 'triangle', urgent ? 0.22 : 0.14);
  }

  playStart(): void {
    this.playTone(523.25, 0.12, 'triangle', 0.2, 0);
    this.playTone(659.25, 0.12, 'triangle', 0.22, 0.11);
    this.playTone(783.99, 0.22, 'triangle', 0.25, 0.22);
  }

  playCorrect(): void {
    this.playTone(660, 0.09, 'sine', 0.2, 0);
    this.playTone(990, 0.14, 'sine', 0.22, 0.07);
  }

  /** E3: deslizamiento sinusoidal suave descendente para Pasar / No adivinó */
  playSkip(): void {
    this.playTone(420, 0.19, 'sine', 0.24, 0, 175);
  }

  /** Opción A: Campana de concurso / ring (doble golpe metálico) */
  playTimeUp(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    this.playBellHit(t, 820, 0.28, 0.9);
    this.playBellHit(t + 0.28, 820, 0.32, 1.25);
  }

  playTestSound(): void {
    this.playTone(523.25, 0.15, 'triangle', 0.24, 0);
    this.playTone(659.25, 0.15, 'triangle', 0.24, 0.16);
    this.playTone(783.99, 0.15, 'triangle', 0.24, 0.32);
    this.playTone(1046.5, 0.35, 'triangle', 0.28, 0.48);
  }

  // ==================== MELODÍA M1-B PROGRESIVA (ADIVINA LA PELÍCULA) ====================

  private playRelayNote(
    ctx: AudioContext,
    dest: AudioNode,
    freq: number,
    start: number,
    dur: number,
    type: OscillatorType,
    peak: number,
    cutoff: number,
  ): void {
    const osc = ctx.createOscillator();
    const filt = ctx.createBiquadFilter();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(cutoff, start);
    g.gain.setValueAtTime(0.0001, start);
    g.gain.linearRampToValueAtTime(peak, start + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    osc.connect(filt);
    filt.connect(g);
    g.connect(dest);
    osc.start(start);
    osc.stop(start + dur + 0.025);
  }

  private playRelayTick(ctx: AudioContext, dest: AudioNode, start: number, accent: boolean, urgent: boolean): void {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(accent ? (urgent ? 1560 : 1320) : urgent ? 1040 : 880, start);
    osc.frequency.exponentialRampToValueAtTime(accent ? 640 : 440, start + 0.032);
    g.gain.setValueAtTime(0.0001, start);
    g.gain.linearRampToValueAtTime(accent ? (urgent ? 0.22 : 0.16) : 0.1, start + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, start + 0.042);
    osc.connect(g);
    g.connect(dest);
    osc.start(start);
    osc.stop(start + 0.05);
  }

  /**
   * Inicia la melodía M1-B (Concurso Clásico) con aceleración progresiva en los últimos 5 s:
   * - > 5 s: 118 BPM
   * - <= 5 s: acelera gradualmente de 126 BPM hasta 170 BPM (+2/+3 semitonos)
   */
  startRelayMelody(getRemainingMs: () => number): void {
    this.stopRelayMelody();
    const ctx = this.ensureContext();
    if (!ctx) return;

    const myEpoch = this.relayMelodyEpoch;
    const bus = ctx.createGain();
    bus.gain.setValueAtTime(0.3, ctx.currentTime);
    bus.connect(ctx.destination);
    this.relayMelodyGain = bus;

    const mel = [64, 67, 71, 67, 69, 72, 71, 67, 64, 67, 74, 71, 69, 67, 66, 67];
    const bass = [48, null, 55, null, 50, null, 55, null, 48, null, 55, null, 50, null, 55, null];
    const midiToFreq = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

    let stepIdx = 0;

    const scheduleStep = () => {
      if (myEpoch !== this.relayMelodyEpoch) return;
      const remainingMs = Math.max(0, getRemainingMs());
      if (remainingMs <= 0) {
        this.stopRelayMelody();
        return;
      }

      const urgent = remainingMs <= 5000;
      let bpm = 118;
      let shift = 0;
      if (urgent) {
        const progress = 1 - remainingMs / 5000;
        bpm = 126 + progress * 44; // 126 -> 170 BPM
        shift = progress > 0.5 ? 3 : 2;
      }

      const now = ctx.currentTime + 0.015;
      const s = stepIdx;
      stepIdx += 1;

      const n = mel[s % mel.length];
      const b = bass[s % bass.length];
      const dur = urgent ? 0.13 : 0.17;

      if (s % 2 === 0) {
        this.playRelayTick(ctx, bus, now, s % 4 === 0, urgent);
      }
      if (n !== null) {
        this.playRelayNote(ctx, bus, midiToFreq(n + shift), now, dur, 'sine', urgent ? 0.27 : 0.23, urgent ? 3400 : 2800);
      }
      if (b !== null) {
        this.playRelayNote(ctx, bus, midiToFreq(b + shift), now, dur + 0.06, 'triangle', 0.22, 950);
      }

      const stepMs = Math.round((60 / bpm / 2) * 1000);
      this.relayMelodyTimer = window.setTimeout(scheduleStep, stepMs);
    };

    scheduleStep();
  }

  /** Detiene inmediatamente la melodía M1-B con fade-out ultrarrápido de 25 ms */
  stopRelayMelody(): void {
    this.relayMelodyEpoch += 1;
    if (this.relayMelodyTimer !== null) {
      window.clearTimeout(this.relayMelodyTimer);
      this.relayMelodyTimer = null;
    }
    if (this.relayMelodyGain && this.ctx) {
      const bus = this.relayMelodyGain;
      this.relayMelodyGain = null;
      try {
        const t = this.ctx.currentTime;
        bus.gain.cancelScheduledValues(t);
        bus.gain.setTargetAtTime(0.0001, t, 0.01);
        window.setTimeout(() => {
          try {
            bus.disconnect();
          } catch {
            // ignore
          }
        }, 60);
      } catch {
        // ignore
      }
    }
  }

  // ==================== FASE 3: BINGO (Tubería única AudioContext + 5 AudioBuffer) ====================

  /** Campanilla suave breve (~260 ms) antes del número para despertar canal HDMI y avisar a la sala */
  private playBingoChime(): void {
    this.playTone(880, 0.16, 'sine', 0.13, 0);
    this.playTone(1318.5, 0.24, 'sine', 0.11, 0.07);
  }

  /** Doble campana de respaldo si un MP3 individual fallara al cargar o decodificar */
  private playBingoFallbackChime(): void {
    this.playTone(660, 0.16, 'triangle', 0.22, 0);
    this.playTone(880, 0.22, 'triangle', 0.24, 0.18);
  }

  private async loadBingoBuffer(n: number): Promise<AudioBuffer | null> {
    const cached = this.bingoBuffers.get(n);
    if (cached) return cached;

    const inFlight = this.loadingNumbers.get(n);
    if (inFlight) return inFlight;

    const ctx = this.ensureContext();
    if (!ctx) return null;

    const task = (async (): Promise<AudioBuffer | null> => {
      try {
        const padded = String(n).padStart(3, '0');
        const res = await fetch(`/audio/bingo/${padded}.mp3`);
        if (!res.ok) return null;
        const arrBuf = await res.arrayBuffer();
        const decoded = await ctx.decodeAudioData(arrBuf.slice(0));
        this.bingoBuffers.set(n, decoded);
        return decoded;
      } catch {
        return null;
      } finally {
        this.loadingNumbers.delete(n);
      }
    })();

    this.loadingNumbers.set(n, task);
    return task;
  }

  /** Precarga únicamente los próximos 5 números + mantiene el último reproducido para Repetir audio */
  preloadNextFive(nextNumbers: number[]): void {
    const keep = new Set<number>(nextNumbers);
    if (this.lastPlayedNumber !== null) {
      keep.add(this.lastPlayedNumber);
    }
    for (const existingKey of Array.from(this.bingoBuffers.keys())) {
      if (!keep.has(existingKey)) {
        this.bingoBuffers.delete(existingKey);
      }
    }
    for (const num of nextNumbers) {
      void this.loadBingoBuffer(num);
    }
  }

  /** Detiene inmediatamente cualquier reproducción de Bingo e invalida callbacks pendientes */
  stopBingoImmediate(): void {
    this.playEpoch += 1;
    if (this.activeBingoTimeout !== null) {
      window.clearTimeout(this.activeBingoTimeout);
      this.activeBingoTimeout = null;
    }
    if (this.activeBingoSource) {
      try {
        this.activeBingoSource.onended = null;
        this.activeBingoSource.stop();
        this.activeBingoSource.disconnect();
      } catch {
        // already stopped
      }
      this.activeBingoSource = null;
    }
    if (this.activeBingoResolver) {
      const resolve = this.activeBingoResolver;
      this.activeBingoResolver = null;
      resolve({ usedFallback: false, aborted: true });
    }
  }

  /** Reproduce campanilla HDMI + MP3 de es-MX-DaliaNeural sobre AudioContext; resuelve al terminar */
  async playBingoNumber(n: number, withChime = true): Promise<BingoPlayResult> {
    this.stopBingoImmediate();
    const myEpoch = this.playEpoch;
    this.lastPlayedNumber = n;

    const ctx = this.ensureContext();
    if (!ctx) {
      return { usedFallback: true, aborted: false };
    }

    const buffer = await this.loadBingoBuffer(n);
    if (myEpoch !== this.playEpoch) {
      return { usedFallback: false, aborted: true };
    }

    if (!buffer) {
      this.playBingoFallbackChime();
      return { usedFallback: true, aborted: false };
    }

    const chimeDelaySec = withChime ? 0.26 : 0;
    if (withChime) {
      this.playBingoChime();
    }

    return new Promise<BingoPlayResult>((resolve) => {
      if (myEpoch !== this.playEpoch) {
        resolve({ usedFallback: false, aborted: true });
        return;
      }

      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);

      let settled = false;
      const finish = (res: BingoPlayResult) => {
        if (settled) return;
        settled = true;
        if (this.activeBingoTimeout !== null) {
          window.clearTimeout(this.activeBingoTimeout);
          this.activeBingoTimeout = null;
        }
        if (this.activeBingoSource === source) {
          this.activeBingoSource = null;
        }
        if (this.activeBingoResolver === finish) {
          this.activeBingoResolver = null;
        }
        resolve(res);
      };

      this.activeBingoSource = source;
      this.activeBingoResolver = finish;

      source.onended = () => {
        finish({ usedFallback: false, aborted: myEpoch !== this.playEpoch });
      };

      const startAt = ctx.currentTime + chimeDelaySec;
      source.start(startAt);

      // Watchdog exacto basado en duración decodificada + margen
      const watchdogMs = Math.ceil((buffer.duration + chimeDelaySec) * 1000) + 600;
      this.activeBingoTimeout = window.setTimeout(() => {
        try {
          source.stop();
        } catch {
          // ignore
        }
        finish({ usedFallback: false, aborted: myEpoch !== this.playEpoch });
      }, watchdogMs);
    });
  }
}

export const audioEngine = new AudioEngine();
