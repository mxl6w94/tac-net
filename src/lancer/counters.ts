import type { Counter, SheetData } from "./sheetTypes";
import { change, Unit } from "./unit";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Any = any;

/** Rules that COMP/CON's data leaves out. */
const LEADER = "ctr_leader";
const LEADERSHIP_DICE = [3, 5, 6];
const UNTIL_SCENE_ENDS = new Set([
  "ctr_duelist",
  "aegis_shield_die",
  "ctr_black_ice_module",
]);

export function readCounters(
  raw: Any,
  of: string,
  text: string,
  rank = 3,
): Counter[] {
  return (Array.isArray(raw) ? raw : []).flatMap((c) => {
    if (!c?.id || Number(c.level ?? 1) > rank) return [];
    const min = Number(c.min) || 0;
    const max = Number(c.max ?? 6);
    const dice = c.id === LEADER ? LEADERSHIP_DICE[rank - 1] : undefined;
    return [
      {
        id: String(c.id),
        name: String(c.name ?? "Counter"),
        min,
        max: dice ?? max,
        start: dice ?? Number(c.default_value ?? min),
        of,
        ...(UNTIL_SCENE_ENDS.has(c.id) && { scene: true as const }),
        ...(c.id !== LEADER &&
          /\bwhen you rest\b|\bif you rest\b/i.test(text) && {
            rest: true as const,
          }),
      },
    ];
  });
}

/** Its own counters first, then ones the player added. */
export const countersOf = (unit: Unit, sheet?: SheetData): Counter[] => [
  ...(sheet?.counters ?? []),
  ...unit.custom,
];
export const counterValue = (unit: Unit, c: Counter) =>
  unit.counters[c.id] ?? c.start;

/** At its starting value there is nothing to remember. */
const withValue = (all: Unit["counters"], c: Counter, n: number) => {
  const { [c.id]: _old, ...rest } = all;
  return n === c.start ? rest : { ...rest, [c.id]: n };
};
export const setCounter = (unit: Unit, c: Counter, n: number): Unit =>
  change(unit, `${c.name}: ${n}`, {
    counters: withValue(unit.counters, c, Math.min(c.max, Math.max(c.min, n))),
  });
export const addCounter = (unit: Unit, c: Counter): Unit =>
  change(unit, `Added ${c.name}`, { custom: [...unit.custom, c] });
export const removeCounter = (unit: Unit, id: string): Unit => {
  const { [id]: _old, ...counters } = unit.counters;
  return change(unit, "Removed a counter", {
    custom: unit.custom.filter((c) => c.id !== id),
    counters,
  });
};

/** Counter values after a rest or the end of a scene. */
export function resetCounters(
  unit: Unit,
  sheet: SheetData | undefined,
  when: "rest" | "scene",
): Unit["counters"] {
  let out = unit.counters;
  for (const c of sheet?.counters ?? []) {
    if (c[when]) out = withValue(out, c, c.start);
    // Leader p.99: with none left, resting gives one back.
    if (when === "rest" && c.id === LEADER && counterValue(unit, c) === 0)
      out = withValue(out, c, 1);
  }
  return out;
}
