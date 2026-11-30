/**
 * Freemium — заложено в архитектуру, но в MVP не применяется (ENFORCE_LIMITS = false).
 * На этапе 2 план будет приходить из Supabase (таблица profiles.plan) после оплаты.
 */
export type PlanId = "free" | "pro";
export type Feature = "song_analysis" | "phrase_analysis" | "stem_separation" | "pitch_scoring";

export const ENFORCE_LIMITS = false;

export const PLANS: Record<PlanId, { id: PlanId; name: string; limits: Partial<Record<Feature, number>>; features: string[] }> = {
  free: {
    id: "free",
    name: "Free",
    limits: { song_analysis: 3, phrase_analysis: 30, stem_separation: 0, pitch_scoring: 0 },
    features: ["3 разбора песен в месяц", "Базовый словарь и тренажёр", "Подавление вокала в браузере"],
  },
  pro: {
    id: "pro",
    name: "Pro",
    limits: {},
    features: ["Безлимитный AI-разбор фраз", "Вырезание вокала нейросетью", "Оценка попадания в ноты и ритм (скоро)"],
  },
};

export function canUse(plan: PlanId, feature: Feature, usedThisMonth: number): boolean {
  if (!ENFORCE_LIMITS) return true;
  const limit = PLANS[plan].limits[feature];
  return limit === undefined || usedThisMonth < limit;
}
