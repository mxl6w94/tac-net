import { counterValue, resetCounters } from "./counters";
import { SheetData } from "./sheetTypes";
import { change, Unit } from "./unit";

/** What the pilot spends repairs on while resting. Core book p.82. */
export interface RestPlan {
  hp: boolean;
  /** Destroyed weapons and systems to fix. */
  items: string[];
  structure: number;
  stress: number;
  /** Rebuild a destroyed mech. */
  rebuild: boolean;
}
export const NO_REPAIRS: RestPlan = {
  hp: false,
  items: [],
  structure: 0,
  stress: 0,
  rebuild: false,
};
export const repairCost = (p: RestPlan) =>
  (p.rebuild ? 4 : 0) +
  (p.hp && !p.rebuild ? 1 : 0) +
  p.items.length +
  2 * (p.structure + p.stress);

const gone = (marks: Unit["marks"], stamp: RegExp) =>
  Object.fromEntries(Object.entries(marks).filter(([, v]) => !stamp.test(v)));

function restPatch(u: Unit, sheet: SheetData | undefined, p: RestPlan) {
  return {
    heat: 0,
    effects: [],
    pilotHp: Math.min(u.pilotHpMax, u.pilotHp + Math.ceil(u.pilotHpMax / 2)),
    counters: resetCounters(u, sheet, "rest"),
    hp: p.hp || p.rebuild ? u.hpMax : u.hp,
    structure: Math.min(
      u.structureMax,
      (p.rebuild ? 1 : u.structure) + p.structure,
    ),
    stress: Math.min(u.stressMax, (p.rebuild ? 1 : u.stress) + p.stress),
    ...(p.rebuild && { destroyed: false, checks: [], meltdown: "" as const }),
    repairs: Math.max(0, u.repairs - repairCost(p)),
    gear: Object.fromEntries(
      Object.entries(u.gear).map(([id, g]) => [
        id,
        p.items.includes(id) ? { ...g, destroyed: false } : g,
      ]),
    ),
  } satisfies Partial<Unit>;
}
export const rest = (u: Unit, sheet: SheetData | undefined, p: RestPlan) =>
  change(u, "Rest", restPatch(u, sheet, p));

const scenePatch = (u: Unit, sheet: SheetData | undefined) =>
  ({
    overshield: 0,
    counters: resetCounters(u, sheet, "scene"),
    marks: gone(u.marks, /^s$/),
    // Effects on a turn timer have run out. The rest stay until cleared.
    effects: u.effects.filter((e) => e.turns === undefined),
  }) satisfies Partial<Unit>;
export const endScene = (u: Unit, sheet: SheetData | undefined) =>
  change(u, "End scene", scenePatch(u, sheet));

/** What will be different, in words, so nothing changes unseen. */
export function preview(
  u: Unit,
  sheet: SheetData | undefined,
  what: "rest" | "scene",
  plan: RestPlan = NO_REPAIRS,
): string[] {
  const after: Unit = {
    ...u,
    ...(what === "rest" ? restPatch(u, sheet, plan) : scenePatch(u, sheet)),
  };
  const out: string[] = [];
  const NAMES = {
    hp: "HP",
    heat: "Heat",
    structure: "Structure",
    stress: "Stress",
    overshield: "Overshield",
    pilotHp: "Pilot HP",
    repairs: "Repairs",
  } as const;
  for (const key of Object.keys(NAMES) as (keyof typeof NAMES)[])
    if (u[key] !== after[key])
      out.push(`${NAMES[key]} ${u[key]} to ${after[key]}`);
  const cleared = u.effects.filter((e) => !after.effects.includes(e));
  if (cleared.length > 0)
    out.push(`Clears ${cleared.map((e) => e.name).join(", ")}`);
  for (const c of sheet?.counters ?? []) {
    const [a, b] = [counterValue(u, c), counterValue(after, c)];
    if (a !== b) out.push(`${c.name} ${a} to ${b}`);
  }
  if (Object.keys(after.marks).length < Object.keys(u.marks).length)
    out.push("1/scene abilities are ready again");
  return out;
}
