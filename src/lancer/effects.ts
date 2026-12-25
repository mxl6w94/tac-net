import statusData from "@massif/lancer-data/lib/statuses.json";

export interface Effect {
  id: string;
  name: string;
  /** Turns left. Missing means no timer. */
  turns?: number;
  /** A stopped timer keeps its number but does not count down. */
  stopped?: boolean;
  note?: string;
}

export interface EffectInfo {
  name: string;
  terse: string;
  text: string;
  helpful: boolean;
  /** Turns suggested when it is added. Undefined lasts until cleared. */
  turns?: number;
}

const HELPFUL = ["Hidden", "Invisible"];
/** These usually last until the end of the target's next turn. */
const TIMED = [
  "Immobilized",
  "Impaired",
  "Jammed",
  "Shredded",
  "Slowed",
  "Stunned",
];
/** Worked out from heat, so it is never added by hand. */
export const DANGER_ZONE = "Danger Zone";

const plain = (html: string) =>
  html
    .replace(/<li>/gi, "\n• ")
    .replace(/<br\s*\/?>|<\/p>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/\n{2,}/g, "\n")
    .trim();

type RawStatus = { name: string; terse?: string; effects?: string | string[] };

export const CORE_EFFECTS: EffectInfo[] = (statusData as RawStatus[])
  .map((s) => ({
    name: s.name,
    terse: plain(s.terse ?? ""),
    text: plain([s.effects ?? []].flat().join("\n")),
    helpful: HELPFUL.includes(s.name),
    turns: TIMED.includes(s.name) ? 1 : undefined,
  }))
  .sort((a, b) => a.name.localeCompare(b.name));

export const findEffect = (name: string) =>
  CORE_EFFECTS.find((e) => e.name.toLowerCase() === name.trim().toLowerCase());

/** Core effects that can be added, best matches first. */
export function searchEffects(query: string): EffectInfo[] {
  const q = query.trim().toLowerCase();
  const all = CORE_EFFECTS.filter((e) => e.name !== DANGER_ZONE);
  if (!q) return all;
  const rank = (e: EffectInfo) => {
    const name = e.name.toLowerCase();
    if (name.startsWith(q)) return 0;
    if (name.includes(q)) return 1;
    return `${e.terse} ${e.text}`.toLowerCase().includes(q) ? 2 : 3;
  };
  return all.filter((e) => rank(e) < 3).sort((a, b) => rank(a) - rank(b));
}

export const newId = () => Math.random().toString(36).slice(2, 9);
export const isExpired = (e: Effect) => e.turns === 0 && !e.stopped;
export const effectLabel = (e: Effect) =>
  e.turns === undefined ? e.name : `${e.name} ${e.turns}`;
