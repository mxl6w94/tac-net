import { Item, SheetData } from "./sheetTypes";
import { Unit } from "./unit";

/** Uses when full: what it comes with, the mech's bonus, or what was typed in. */
export const usesMax = (unit: Unit, item: Item, bonus = 0) =>
  item.uses === undefined
    ? undefined
    : (unit.gear[item.id]?.max ?? item.uses + (item.fixed ? 0 : bonus));
/** Undefined for things that are not Limited. */
export function usesLeft(unit: Unit, item: Item, bonus = 0) {
  const max = usesMax(unit, item, bonus);
  return max === undefined
    ? undefined
    : Math.max(0, max - (unit.gear[item.id]?.used ?? 0));
}

export interface Choice {
  label: string;
  ids: string[];
}

/** What System Trauma may destroy. Core book p.80: nothing already destroyed or out of charges. */
export function traumaChoices(unit: Unit, sheet: SheetData) {
  const bonus = unit.kind === "pc" ? unit.limited : 0;
  const standing = (i: Item) => !unit.gear[i.id]?.destroyed;
  const valid = (i: Item) => standing(i) && usesLeft(unit, i, bonus) !== 0;
  // Sheets from before 0.5 do not say what can be destroyed.
  const isTarget = (i: Item, type: "weapon" | "system", old: boolean) =>
    i.target ? i.target === type : old && !i.tags.includes("Indestructible");
  const old = ![
    ...sheet.mounts.flatMap((m) => m.items),
    ...sheet.systems,
    ...sheet.features,
  ].some((i) => i.target);

  const single = (i: Item): Choice => ({ label: i.name, ids: [i.id] });
  const weapons: Choice[] = [
    ...sheet.mounts.flatMap((m) => {
      const targets = m.items.filter((i) => isTarget(i, "weapon", old));
      if (!targets.some(valid)) return [];
      const left = targets.filter(standing);
      return [
        {
          label: `${m.name}: ${left.map((i) => i.name).join(" and ")}`,
          ids: left.map((i) => i.id),
        },
      ];
    }),
    ...sheet.features
      .filter((i) => isTarget(i, "weapon", old && !!i.kind?.includes("Weapon")))
      .filter(valid)
      .map(single),
  ];
  const systems = [
    ...sheet.systems.filter((i) => isTarget(i, "system", old)),
    ...sheet.features.filter((i) =>
      isTarget(i, "system", old && !!i.kind?.includes("System")),
    ),
  ]
    .filter(valid)
    .map(single);
  /** Something like Armament Redundancy, if it is still available. */
  const guard = sheet.systems.find(
    (i) =>
      /ignore weapon destruction/i.test(i.text) &&
      standing(i) &&
      usesLeft(unit, i) !== 0,
  );
  return { weapons, systems, guard };
}
