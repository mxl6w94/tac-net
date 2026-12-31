import statusData from "@massif/lancer-data/lib/statuses.json";

export interface Effect {
  id: string;
  name: string;
  /** How long it lasts, counted from `base`. Missing means no timer. See timers.ts. */
  turns?: number;
  /** Counts turns unless this says rounds. */
  mode?: "round";
  /** Token whose turns are counted. Missing means whoever has the effect. */
  owner?: string;
  /** Counts at the end of the turn unless this says start. */
  at?: "start";
  /** The owner's started turns, or the round, when the timer was set. */
  base?: number;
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
/** Most urgent first, because the map only has room for a few names. */
const URGENT = [
  "Stunned",
  "Shut Down",
  "Down and Out",
  "Jammed",
  "Exposed",
  "Blinded",
  "Immobilized",
  "Impaired",
  "Shredded",
  "Slowed",
  "Prone",
  "Lock On",
  "Engaged",
  "Invisible",
  "Hidden",
];
export function byUrgency(effects: Effect[]): Effect[] {
  const rank = (e: Effect) => {
    const i = URGENT.indexOf(e.name);
    return i < 0 ? URGENT.length : i;
  };
  return [...effects].sort((a, b) => rank(a) - rank(b));
}

/**
 * Not in the core list, but common enough at the table to offer by name.
 * Described in our own words.
 */
const EXTRA: EffectInfo[] = [
  {
    name: "Blinded",
    terse: "Can only see adjacent spaces.",
    text: "Only has line of sight to adjacent spaces until the end of its next turn. Comes from abilities such as the Witch's Blind.",
    helpful: false,
    turns: 1,
  },
];
const CONDITIONS = [
  "Blinded",
  "Immobilized",
  "Impaired",
  "Jammed",
  "Lock On",
  "Shredded",
  "Slowed",
  "Stunned",
];
export const isCondition = (e: EffectInfo) => CONDITIONS.includes(e.name);

/** Worked out from heat, so it is never added by hand. */
export const DANGER_ZONE = "Danger Zone";

export const plain = (html: string) =>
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

const KNOWN = [...CORE_EFFECTS, ...EXTRA].sort((a, b) =>
  a.name.localeCompare(b.name),
);

export const findEffect = (name: string) =>
  KNOWN.find((e) => e.name.toLowerCase() === name.trim().toLowerCase());

/** How many letters have to change to turn one word into the other. */
function typos(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++)
      next[j] = Math.min(
        row[j] + 1,
        next[j - 1] + 1,
        row[j - 1] + Number(a[i - 1] !== b[j - 1]),
      );
    row = next;
  }
  return row[b.length];
}

/** Effects that can be added, best matches first. */
export function searchEffects(query: string): EffectInfo[] {
  const q = query.trim().toLowerCase();
  const all = KNOWN.filter((e) => e.name !== DANGER_ZONE);
  if (!q) return all;
  const rank = (e: EffectInfo) => {
    const name = e.name.toLowerCase();
    if (name.startsWith(q)) return 0;
    if (name.includes(q)) return 1;
    return `${e.terse} ${e.text}`.toLowerCase().includes(q) ? 2 : 3;
  };
  const found = all
    .filter((e) => rank(e) < 3)
    .sort((a, b) => rank(a) - rank(b));
  if (found.length > 0 || q.length < 4) return found;
  return all.filter((e) => typos(q, e.name.toLowerCase()) <= 2);
}

export const newId = () => Math.random().toString(36).slice(2, 9);
