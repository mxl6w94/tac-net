import { DamageType, Unit } from "./unit";
import type { RollKind } from "./attacks";

/** One roll, as everyone reads it. Kept small, because it is sent to the whole room. */
export interface LogEntry {
  id: string;
  /** When, in milliseconds. */
  t: number;
  /** The person who rolled. */
  who: string;
  unit?: string;
  title: string;
  kind: RollKind | "structure" | "overheat" | "recharge";
  total: number;
  /** Each die and bonus. Missing when players may not see them. */
  detail?: string;
  /** What it means, such as "Critical hit". */
  result?: string;
  damage?: { type: DamageType; n: number }[];
  ap?: true;
  /** Only the GM who rolled has this entry. */
  secret?: true;
}
/** What the roller makes. The rest is filled in when it is sent. */
export type Rolled = Omit<LogEntry, "id" | "t" | "who" | "unit"> & {
  unitId?: string;
};

export const MAX_LOG = 60;

/**
 * What the others get. Showing the die and the total would give away an NPC's
 * bonus, so for anything not revealed they only get the total.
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
  // That it has something to recharge is a secret too.
  if (entry.kind === "recharge") return undefined;
  const { detail: _detail, ...rest } = entry;
  const name = unit.hidden ? { ...rest, unit: "An enemy" } : rest;
  const plain: Partial<Record<LogEntry["kind"], string>> = {
    attack: "Attack",
    tech: "Tech attack",
    damage: "Damage",
  };
  return { ...name, title: plain[entry.kind] ?? entry.title };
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
