import type { PhraseAnalysis, TermBreakdown } from "./types";

/**
 * Встроенный мини-словарь разговорного английского.
 * Используется как офлайн-запасной вариант, когда AI-ключ не настроен или сеть недоступна.
 */
interface SlangItem {
  ru: string;
  type: TermBreakdown["type"];
  explanation: string;
  tone: string;
  example?: [string, string];
}

export const SLANG: Record<string, SlangItem> = {
  gonna: { ru: "собираюсь, буду", type: "contraction", explanation: "Сокращение от «going to». В речи звучит почти всегда так; на письме — только неформально.", tone: "разговорное", example: ["I'm gonna grab a coffee, want one?", "Я схожу за кофе, тебе взять?"] },
  wanna: { ru: "хочу", type: "contraction", explanation: "Сокращение от «want to» (или «want a»). Нейтрально в речи, неформально на письме.", tone: "разговорное", example: ["Wanna hang out later?", "Хочешь потусить попозже?"] },
  gotta: { ru: "надо, должен", type: "contraction", explanation: "Сокращение от «(have) got to». «I gotta go» — «мне пора».", tone: "разговорное", example: ["Sorry, I gotta run.", "Прости, мне надо бежать."] },
  "ain't": { ru: "не (am not / is not / have not)", type: "grammar", explanation: "Универсальное отрицание вместо am not, isn't, aren't, haven't, hasn't. Грамматически «неправильно», но очень популярно в песнях, южном и афроамериканском английском.", tone: "очень разговорное, иногда грубоватое", example: ["Ain't nobody got time for that.", "Ни у кого нет на это времени."] },
  kinda: { ru: "вроде, как бы", type: "contraction", explanation: "«kind of» — смягчает высказывание.", tone: "разговорное", example: ["I'm kinda tired.", "Я как-то устал."] },
  sorta: { ru: "типа, в некотором роде", type: "contraction", explanation: "«sort of» — то же, что kinda.", tone: "разговорное" },
  lemme: { ru: "дай мне", type: "contraction", explanation: "«let me».", tone: "разговорное", example: ["Lemme see.", "Дай гляну."] },
  gimme: { ru: "дай мне", type: "contraction", explanation: "«give me».", tone: "разговорное, может звучать требовательно", example: ["Gimme a sec.", "Секунду."] },
  "y'all": { ru: "вы все", type: "slang", explanation: "«you all» — множественное «вы», типично для юга США.", tone: "дружелюбное, южное" },
  "'cause": { ru: "потому что", type: "contraction", explanation: "«because».", tone: "разговорное" },
  cause: { ru: "потому что", type: "contraction", explanation: "В песнях часто = «'cause» = because.", tone: "разговорное" },
  cuz: { ru: "потому что / братан", type: "slang", explanation: "1) because; 2) «cousin» — обращение к другу.", tone: "разговорное" },
  "tryna": { ru: "пытаюсь", type: "contraction", explanation: "«trying to».", tone: "очень разговорное", example: ["I'm tryna sleep!", "Я пытаюсь спать!"] },
  "outta": { ru: "из, вне", type: "contraction", explanation: "«out of». «I'm outta here» — «я пошёл отсюда».", tone: "разговорное" },
  "dunno": { ru: "не знаю", type: "contraction", explanation: "«(I) don't know».", tone: "разговорное" },
  "ya": { ru: "ты, тебя", type: "contraction", explanation: "Произношение «you» в быстрой речи.", tone: "разговорное, дружелюбное" },
  "baby": { ru: "детка, милый/милая", type: "slang", explanation: "В песнях — ласковое обращение к любимому человеку, а не ребёнок.", tone: "романтичное" },
  "lit": { ru: "огонь, круто", type: "slang", explanation: "Очень круто/весело; также «пьяный».", tone: "молодёжный сленг" },
  "vibe": { ru: "атмосфера, настроение", type: "slang", explanation: "Ощущение от места/человека. «Vibing» — кайфовать, быть на одной волне.", tone: "молодёжное, позитивное" },
  "lowkey": { ru: "втихаря, слегка", type: "slang", explanation: "«Немного, скрытно»: «I lowkey love it» — «мне вообще-то нравится».", tone: "молодёжный сленг" },
  "highkey": { ru: "открыто, очень", type: "slang", explanation: "Противоположность lowkey — «откровенно, сильно».", tone: "молодёжный сленг" },
  "dope": { ru: "крутой", type: "slang", explanation: "Изначально «наркотик», в сленге — «классный».", tone: "сленг, слегка олдскульный" },
  "chill": { ru: "расслабиться; спокойный", type: "slang", explanation: "«Chill out» — успокойся; «he's chill» — он спокойный, норм парень.", tone: "дружелюбное" },
  "ghost": { ru: "игнорировать, пропасть", type: "slang", explanation: "«To ghost someone» — резко перестать отвечать человеку.", tone: "сленг, современный" },
  "slay": { ru: "блистать, порвать", type: "slang", explanation: "Сделать что-то эффектно; «you slayed» — ты был(а) великолепен(на).", tone: "молодёжный, восторженный" },
};

/** Многословные идиомы */
export const IDIOMS: Record<string, SlangItem> = {
  "hit me up": { ru: "напиши/позвони мне", type: "phrasal-verb", explanation: "Связаться с кем-то, обычно сообщением.", tone: "дружелюбное", example: ["Hit me up when you're free.", "Напиши, когда освободишься."] },
  "spill the tea": { ru: "выкладывай сплетни", type: "idiom", explanation: "Рассказать сплетни/правду. «Tea» = сплетни (из драг-культуры).", tone: "игривое, молодёжное" },
  "break a leg": { ru: "ни пуха ни пера", type: "idiom", explanation: "Пожелание удачи перед выступлением.", tone: "дружелюбное" },
  "under the weather": { ru: "неважно себя чувствовать", type: "idiom", explanation: "Немного болеть.", tone: "нейтральное" },
  "on my mind": { ru: "в мыслях", type: "idiom", explanation: "«You're on my mind» — я думаю о тебе.", tone: "романтичное" },
  "let it go": { ru: "отпусти", type: "phrasal-verb", explanation: "Перестать держаться за что-то, отпустить обиду/ситуацию.", tone: "нейтральное" },
  "fall for": { ru: "влюбиться; повестись", type: "phrasal-verb", explanation: "«I'm falling for you» — я в тебя влюбляюсь; «fall for a trick» — попасться на уловку.", tone: "романтичное / нейтральное" },
  "no cap": { ru: "без вранья, отвечаю", type: "slang", explanation: "«Cap» = ложь, «no cap» — честно.", tone: "молодёжный сленг" },
  "all night long": { ru: "всю ночь напролёт", type: "idiom", explanation: "Устойчивое выражение в песнях о вечеринках.", tone: "весёлое" },
  "over the moon": { ru: "на седьмом небе", type: "idiom", explanation: "Очень счастлив.", tone: "радостное" },
};

export function offlineAnalysis(phrase: string, line: string): PhraseAnalysis {
  const lower = ` ${line.toLowerCase().replace(/[’]/g, "'")} `;
  const phraseLower = phrase.toLowerCase().replace(/[’]/g, "'").trim();
  const breakdown: TermBreakdown[] = [];
  const examples: PhraseAnalysis["examples"] = [];
  const tones = new Set<string>();
  const add = (term: string, it: SlangItem) => {
    if (breakdown.some((b) => b.term === term)) return;
    breakdown.push({ term, type: it.type, explanation: `${it.ru}. ${it.explanation}` });
    tones.add(it.tone);
    if (it.example) examples.push({ text: it.example[0], translation: it.example[1], source: "разговорная речь" });
  };

  for (const [idiom, it] of Object.entries(IDIOMS)) {
    if (phraseLower.includes(idiom) || (phraseLower.split(/\s+/).length <= 2 && lower.includes(idiom) && idiom.includes(phraseLower))) add(idiom, it);
  }
  const words = phraseLower.match(/[a-z']+/g) ?? [];
  for (const w of words) {
    const item = SLANG[w] ?? SLANG[w.replace(/^'|'$/g, "")];
    if (item) add(w, item);
  }
  const direct = SLANG[phraseLower] ?? IDIOMS[phraseLower];
  return {
    phrase,
    translation: direct?.ru ?? (breakdown.length ? breakdown.map((b) => b.explanation.split(".")[0]).join("; ") : "—"),
    contextMeaning: breakdown.length
      ? `В строке «${line.trim()}» это разговорная форма — так говорят носители в неформальной речи.`
      : "Офлайн-режим: этой фразы нет во встроенном словаре. Подключите AI (ключ OpenRouter) для полного разбора.",
    breakdown,
    examples: examples.slice(0, 3),
    tone: { label: tones.size ? [...tones][0] : "нейтральное", explanation: tones.size ? [...tones].join("; ") : "" },
    offline: true,
  };
}
