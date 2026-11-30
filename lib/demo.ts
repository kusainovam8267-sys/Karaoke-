"use client";
import { encodeWav } from "./audioEngine";
import { withEnds } from "./lrc";
import type { Track } from "./types";

/**
 * Демо-трек, сгенерированный прямо в браузере (без авторских прав):
 * аккорды разведены влево/вправо, бас и «вокальная» мелодия — по центру,
 * поэтому на нём сразу слышно, как работает микшер «Музыка / Вокал».
 * Текст оригинальный и специально набит сленгом и идиомами.
 */
const LYRICS: [string, string][] = [
  ["I'm gonna call you when the night gets late", "Я позвоню тебе, когда наступит поздняя ночь"],
  ["You ain't gotta wait, just hit me up", "Тебе не нужно ждать — просто напиши мне"],
  ["Lowkey I've been falling for your vibe", "Если честно, я потихоньку влюбляюсь в твою энергетику"],
  ["No cap, you're always on my mind", "Без шуток, ты всё время у меня в мыслях"],
  ["Let it go, baby, we can take it slow", "Отпусти, малыш, нам некуда спешить"],
  ["Spill the tea, tell me what you know", "Выкладывай всё, расскажи, что знаешь"],
  ["We'll be dancing all night long", "Мы будем танцевать всю ночь напролёт"],
  ["Over the moon, singing our song", "На седьмом небе, поём нашу песню"],
];

const LINE_LEN = 4;
const INTRO = 4;

export async function buildDemo(): Promise<{ track: Track; audio: Blob }> {
  const rate = 44100;
  const duration = INTRO + LYRICS.length * LINE_LEN + 4;
  const ctx = new OfflineAudioContext(2, Math.ceil(duration * rate), rate);
  const master = ctx.createGain();
  master.gain.value = 0.5;
  master.connect(ctx.destination);

  const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);
  const note = (freq: number, start: number, len: number, type: OscillatorType, vol: number, pan: number, vibrato = false) => {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    if (vibrato) {
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 5.5;
      const depth = ctx.createGain();
      depth.gain.value = freq * 0.012;
      lfo.connect(depth);
      depth.connect(o.frequency);
      lfo.start(start);
      lfo.stop(start + len);
    }
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, start);
    g.gain.linearRampToValueAtTime(vol, start + 0.02);
    g.gain.setTargetAtTime(vol * 0.6, start + 0.05, 0.2);
    g.gain.setTargetAtTime(0, start + len - 0.05, 0.03);
    const p = ctx.createStereoPanner();
    p.pan.value = pan;
    o.connect(g);
    g.connect(p);
    p.connect(master);
    o.start(start);
    o.stop(start + len + 0.2);
  };

  // C – G – Am – F, каждый аккорд 2 секунды
  const chords = [
    [60, 64, 67],
    [55, 59, 62],
    [57, 60, 64],
    [53, 57, 60],
  ];
  const bassNotes = [36, 43, 45, 41];
  for (let t = 0, i = 0; t < duration - 2; t += 2, i++) {
    const c = chords[i % 4];
    // аккорды: восьмые, широко по панораме → остаются в «минусе»
    for (let k = 0; k < 4; k++) {
      c.forEach((n, j) => note(midi(n), t + k * 0.5, 0.45, "triangle", 0.07, j === 1 ? 0.9 : -0.9));
    }
    // бас по центру → возвращается в минус фильтром низких частот
    note(midi(bassNotes[i % 4]), t, 1.9, "sine", 0.35, 0);
    // хай-хэт (шум) по бокам
    for (let k = 0; k < 4; k++) {
      const buf = ctx.createBuffer(1, rate * 0.05, rate);
      const d = buf.getChannelData(0);
      for (let s = 0; s < d.length; s++) d[s] = (Math.random() * 2 - 1) * (1 - s / d.length);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const hp = ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = 7000;
      const g = ctx.createGain();
      g.gain.value = 0.15;
      const p = ctx.createStereoPanner();
      p.pan.value = k % 2 ? 0.7 : -0.7;
      src.connect(hp);
      hp.connect(g);
      g.connect(p);
      p.connect(master);
      src.start(t + k * 0.5 + 0.25);
    }
  }

  // «Вокал»: мелодия по центру с вибрато → уходит при выкручивании вокала в ноль
  const melody = [
    [72, 72, 74, 76, 74, 72, 71, 72],
    [71, 71, 72, 74, 72, 71, 69, 67],
    [69, 72, 72, 74, 76, 74, 72, 69],
    [69, 69, 72, 71, 69, 67, 65, 67],
  ];
  LYRICS.forEach((_, li) => {
    const start = INTRO + li * LINE_LEN;
    melody[li % 4].forEach((n, k) => note(midi(n), start + k * 0.45, 0.42, "sawtooth", 0.06, 0, true));
  });

  const rendered = await ctx.startRendering();
  const audio = encodeWav(rendered);
  const lines = withEnds(
    LYRICS.map(([text, translation], i) => ({ time: INTRO + i * LINE_LEN, text, translation })),
    duration,
  );
  const track: Track = {
    id: "demo",
    title: "Hit Me Up (демо)",
    artist: "LyriLingo",
    language: "en",
    duration,
    mode: "center",
    lines,
    lyricsSource: "demo",
    translatedTo: "ru",
    createdAt: Date.now(),
  };
  return { track, audio };
}
