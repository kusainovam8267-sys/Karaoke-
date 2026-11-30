"use client";

/** Общий интерфейс плеера: аудио-движок (Web Audio) и YouTube-плеер */
export interface PlayerLike {
  readonly duration: number;
  readonly playing: boolean;
  readonly canMix: boolean;
  currentTime(): number;
  play(): Promise<void> | void;
  pause(): void;
  seek(t: number): void;
  setMusicVolume(v: number): void;
  setVocalVolume(v: number): void;
  onEnded?: () => void;
  destroy(): void;
}

let sharedCtx: AudioContext | null = null;
export function getAudioContext(): AudioContext {
  if (!sharedCtx) {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    sharedCtx = new Ctx();
  }
  return sharedCtx;
}

export async function decodeBlob(blob: Blob): Promise<AudioBuffer> {
  const ctx = getAudioContext();
  const data = await blob.arrayBuffer();
  return await ctx.decodeAudioData(data);
}

/**
 * Караоке-движок на Web Audio.
 *
 * Режим "stems": два буфера (минус + вокал), каждый со своей громкостью,
 * воспроизводятся сэмпл-в-сэмпл синхронно.
 *
 * Режим "center": один стерео-микс. Вокал в студийных миксах почти всегда
 * стоит по центру, поэтому:
 *   минус  = (L − R) / 2  + низкие частоты из (L + R) / 2  (бас и бочка тоже по центру)
 *   вокал  = (L + R) / 2 через полосовой фильтр голосового диапазона
 * Это не идеальное разделение, но работает мгновенно, офлайн и бесплатно.
 */
export class KaraokeEngine implements PlayerLike {
  private ctx = getAudioContext();
  private sources: AudioBufferSourceNode[] = [];
  private musicGain: GainNode;
  private vocalGain: GainNode;
  private master: GainNode;
  private startedAt = 0;
  private offset = 0;
  private _playing = false;
  readonly duration: number;
  readonly canMix = true;
  readonly isMono: boolean;
  onEnded?: () => void;

  constructor(
    private buffers: { mix?: AudioBuffer; instrumental?: AudioBuffer; vocals?: AudioBuffer },
  ) {
    this.master = this.ctx.createGain();
    this.master.connect(this.ctx.destination);
    this.musicGain = this.ctx.createGain();
    this.vocalGain = this.ctx.createGain();
    this.musicGain.connect(this.master);
    this.vocalGain.connect(this.master);
    const main = buffers.instrumental ?? buffers.mix!;
    this.duration = Math.max(main.duration, buffers.vocals?.duration ?? 0);
    this.isMono = !buffers.instrumental && (buffers.mix?.numberOfChannels ?? 2) < 2;
  }

  get playing() {
    return this._playing;
  }

  currentTime(): number {
    if (!this._playing) return this.offset;
    return Math.min(this.duration, this.offset + (this.ctx.currentTime - this.startedAt));
  }

  private buildGraph(): AudioBufferSourceNode[] {
    const ctx = this.ctx;
    const { mix, instrumental, vocals } = this.buffers;
    const out: AudioBufferSourceNode[] = [];

    if (instrumental) {
      const s = ctx.createBufferSource();
      s.buffer = instrumental;
      s.connect(this.musicGain);
      out.push(s);
      if (vocals) {
        const v = ctx.createBufferSource();
        v.buffer = vocals;
        v.connect(this.vocalGain);
        out.push(v);
      }
      return out;
    }

    const s = ctx.createBufferSource();
    s.buffer = mix!;
    out.push(s);

    if (this.isMono) {
      s.connect(this.musicGain);
      return out;
    }

    const split = ctx.createChannelSplitter(2);
    s.connect(split);

    // side = (L - R) / 2 → в оба канала
    const side = ctx.createGain();
    side.gain.value = 0.5;
    const invR = ctx.createGain();
    invR.gain.value = -1;
    split.connect(side, 0);
    split.connect(invR, 1);
    invR.connect(side);

    // mid = (L + R) / 2
    const mid = ctx.createGain();
    mid.gain.value = 0.5;
    split.connect(mid, 0);
    split.connect(mid, 1);

    // бас из центра возвращаем в минус
    const bass = ctx.createBiquadFilter();
    bass.type = "lowpass";
    bass.frequency.value = 160;
    mid.connect(bass);

    // голосовой диапазон из центра — в дорожку "вокал"
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 160;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 8000;
    mid.connect(hp);
    hp.connect(lp);

    const musicSum = ctx.createGain();
    musicSum.gain.value = 1.4; // компенсируем потерю громкости после вычитания
    side.connect(musicSum);
    bass.connect(musicSum);
    musicSum.connect(this.musicGain);
    lp.connect(this.vocalGain);
    return out;
  }

  async play() {
    if (this._playing) return;
    if (this.ctx.state === "suspended") await this.ctx.resume();
    if (this.offset >= this.duration - 0.05) this.offset = 0;
    this.sources = this.buildGraph();
    const when = this.ctx.currentTime + 0.02;
    const main = this.sources[0];
    main.onended = () => {
      if (this.sources[0] !== main || !this._playing) return;
      this._playing = false;
      this.offset = this.duration;
      this.onEnded?.();
    };
    for (const s of this.sources) s.start(when, this.offset);
    this.startedAt = when;
    this._playing = true;
  }

  pause() {
    if (!this._playing) return;
    this.offset = this.currentTime();
    this._playing = false;
    this.stopSources();
  }

  seek(t: number) {
    const wasPlaying = this._playing;
    if (wasPlaying) {
      this._playing = false;
      this.stopSources();
    }
    this.offset = Math.max(0, Math.min(t, this.duration - 0.01));
    if (wasPlaying) void this.play();
  }

  private stopSources() {
    for (const s of this.sources) {
      s.onended = null;
      try {
        s.stop();
      } catch {
        /* уже остановлен */
      }
      s.disconnect();
    }
    this.sources = [];
  }

  setMusicVolume(v: number) {
    this.musicGain.gain.setTargetAtTime(v, this.ctx.currentTime, 0.02);
  }
  setVocalVolume(v: number) {
    this.vocalGain.gain.setTargetAtTime(v, this.ctx.currentTime, 0.02);
  }

  destroy() {
    this.pause();
    this.musicGain.disconnect();
    this.vocalGain.disconnect();
    this.master.disconnect();
  }
}

/** Вырезает отрывок [start, end] из буфера и кодирует в компактный WAV (моно, 22 кГц) */
export async function extractClip(buffer: AudioBuffer, start: number, end: number): Promise<Blob> {
  const rate = 22050;
  const len = Math.max(0.3, Math.min(end - start, 15));
  const offline = new OfflineAudioContext(1, Math.ceil(len * rate), rate);
  const src = offline.createBufferSource();
  src.buffer = buffer;
  const g = offline.createGain();
  // плавные края, чтобы не щёлкало
  g.gain.setValueAtTime(0, 0);
  g.gain.linearRampToValueAtTime(1, 0.03);
  g.gain.setValueAtTime(1, Math.max(0.04, len - 0.08));
  g.gain.linearRampToValueAtTime(0, len);
  src.connect(g);
  g.connect(offline.destination);
  src.start(0, Math.max(0, start), len);
  const rendered = await offline.startRendering();
  return encodeWav(rendered);
}

export function encodeWav(buffer: AudioBuffer): Blob {
  const ch = buffer.numberOfChannels;
  const len = buffer.length;
  const rate = buffer.sampleRate;
  const bytes = 44 + len * ch * 2;
  const view = new DataView(new ArrayBuffer(bytes));
  const w = (o: number, s: string) => [...s].forEach((c, i) => view.setUint8(o + i, c.charCodeAt(0)));
  w(0, "RIFF");
  view.setUint32(4, bytes - 8, true);
  w(8, "WAVE");
  w(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, ch, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * ch * 2, true);
  view.setUint16(32, ch * 2, true);
  view.setUint16(34, 16, true);
  w(36, "data");
  view.setUint32(40, len * ch * 2, true);
  const chans = Array.from({ length: ch }, (_, i) => buffer.getChannelData(i));
  let o = 44;
  for (let i = 0; i < len; i++) {
    for (let c = 0; c < ch; c++) {
      const s = Math.max(-1, Math.min(1, chans[c][i]));
      view.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      o += 2;
    }
  }
  return new Blob([view], { type: "audio/wav" });
}

/** Воспроизведение короткого клипа из словаря */
let clipAudio: HTMLAudioElement | null = null;
export function playClip(blob: Blob) {
  clipAudio?.pause();
  const url = URL.createObjectURL(blob);
  clipAudio = new Audio(url);
  clipAudio.onended = () => URL.revokeObjectURL(url);
  void clipAudio.play();
}
