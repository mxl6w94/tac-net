import { DamageType, Unit } from "./unit";
import type { RollKind } from "./attacks";
import type { Item } from "./sheetTypes";

/** One roll, as everyone reads it. Kept small, because it is sent to the whole room. */
export interface LogEntry {
  id: string;
  /** When, in milliseconds. */
  t: number;
  /** The person who rolled. */
  who: string;
  unit?: string;
  title: string;
  /** "use" has no dice: something was used, and this is what it does. */
  kind: RollKind | "structure" | "overheat" | "recharge" | "use";
  total: number;
  /** Each die and bonus. Missing when players may not see them. */
  detail?: string;
  /** Range, damage and tags of what was used, in one line. */
  stats?: string;
  /** Its rules text. */
  text?: string;
  /** What it means, such as "Critical hit". */
  result?: string;
  damage?: { type: DamageType; n: number }[];
  ap?: true;
  /** Only the GM who rolled has this entry. */
  secret?: true;
}
/** What the log says about a weapon or ability. */
export const aboutItem = (item: Item): Pick<LogEntry, "stats" | "text"> => {
  const stats = [item.stats, item.tags.join(", ")].filter(Boolean).join(" · ");
  return {
    ...(stats && { stats }),
    ...(item.text && { text: item.text.slice(0, MAX_TEXT) }),
  };
};
const MAX_TEXT = 2000;

/** What the roller makes. The rest is filled in when it is sent. */
export type Rolled = Omit<LogEntry, "id" | "t" | "who" | "unit"> & {
  unitId?: string;
};

export const MAX_LOG = 60;

/**
 * What the others get. They may know which weapon or ability was used, but the
 * die next to the total would give away an NPC's bonus. So for anything not
 * revealed, the numbers behind the total are left out.
 */
export function forOthers(entry: LogEntry, unit?: Unit): LogEntry | undefined {
  if (entry.secret) return undefined;
  if (unit?.kind !== "npc") return entry;
  const check = entry.kind === "structure" || entry.kind === "overheat";
  const part = check
    ? unit.reveal.vitals
    : entry.kind === "check"
      ? unit.reveal.stats
      : unit.reveal.features;
  if (part && !unit.hidden) return entry;
  // That it has something to recharge is a secret, and so is a hidden unit
  // doing something quietly.
  if (entry.kind === "recharge" || (entry.kind === "use" && unit.hidden))
    return undefined;
  const { detail: _detail, stats, ...rest } = entry;
  const shown = stats
    ?.split(" · ")
    .filter((s) => !/^Attack \+|^\+\d+ accuracy/i.test(s))
    .join(" · ");
  return {
    ...rest,
    ...(shown && { stats: shown }),
    ...(unit.hidden && { unit: "An enemy" }),
  };
}

const text = (x: unknown, max: number) =>
  typeof x === "string" ? x.slice(0, max) : undefined;
/** Messages come from other browsers, perhaps on another version. */
export function readEntry(raw: unknown): LogEntry | undefined {
  const e = raw as Partial<LogEntry> | undefined;
  if (!e || typeof e !== "object") return undefined;
  if (typeof e.id !== "string" || typeof e.total !== "number") return undefined;
  return {
    id: e.id,
    t: Number(e.t) || Date.now(),
    who: text(e.who, 60) ?? "",
    title: text(e.title, 120) ?? "",
    kind: e.kind ?? "dice",
    total: e.total,
    ...(e.unit && { unit: text(e.unit, 60) }),
    ...(e.detail && { detail: text(e.detail, 600) }),
    ...(e.stats && { stats: text(e.stats, 300) }),
    ...(e.text && { text: text(e.text, MAX_TEXT) }),
    ...(e.result && { result: text(e.result, 200) }),
    ...(Array.isArray(e.damage) && {
      damage: e.damage
        .slice(0, 8)
        .filter((d) => typeof d?.n === "number" && typeof d.type === "string"),
    }),
    ...(e.ap && { ap: true as const }),
  };
}
export const damageText = (d: LogEntry["damage"]) =>
  (d ?? []).map((x) => `${x.n} ${x.type}`).join(", ");
