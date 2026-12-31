import { Action } from "./actions";
import { isMarked } from "./marks";
import { applyDamage, hasEffect, isActive } from "./rules";
import { Item, SheetData } from "./sheetTypes";
import { usesLeft } from "./trauma";
import { change, Turn, Unit } from "./unit";

/** What this unit has done on its current turn. An older turn counts as nothing. */
export const turnOf = (u: Unit): Turn =>
  u.turn?.n === u.started ? u.turn : { n: u.started, quick: 0, used: [] };

export const OVERCHARGE = ["1", "1d3", "1d6", "1d6+4"];
export const overchargeCost = (u: Unit) =>
  OVERCHARGE[Math.min(u.overcharge, OVERCHARGE.length - 1)];

/** Core book p.67. The heat goes through the usual check for overheating. */
export function overcharge(u: Unit, heat: number): Unit {
  const hot = applyDamage(u, { damage: 0, heat, burn: 0 }, "Overcharge");
  return {
    ...hot,
    overcharge: Math.min(u.overcharge + 1, OVERCHARGE.length - 1),
    turn: { ...turnOf(u), over: true },
  };
}

type Cost = "move" | "quick" | "full" | "reaction" | "free";
export function costOf(type: string): Cost {
  if (/^move/i.test(type)) return "move";
  if (/^full/i.test(type)) return "full";
  if (/^(quick|invade)/i.test(type)) return "quick";
  if (/^reaction/i.test(type)) return "reaction";
  return "free";
}

/** Quick actions left, counting a full action as two. */
export const quickLeft = (t: Turn) =>
  2 + (t.over ? 1 : 0) - t.quick - (t.full ? 2 : 0);

export const isUsed = (u: Unit, a: Pick<Action, "id" | "type">) =>
  costOf(a.type) === "reaction"
    ? isMarked(u, a.id, "turn", 0)
    : turnOf(u).used.includes(a.id);

/** Reasons the rules say no. Only ever a warning: the table decides. */
export function warnings(u: Unit, a: Action, item?: Item): string[] {
  const out: string[] = [];
  const turn = turnOf(u);
  const cost = costOf(a.type);
  const has = (name: string) => hasEffect(u, name);
  const basic = /^act_(improvised_attack|grapple|ram)/.test(a.id);

  if (has("Stunned") || (has("Shut Down") && a.id !== "act_boot_up"))
    out.push(`${has("Stunned") ? "Stunned" : "Shut Down"}: no actions at all.`);
  if (cost === "reaction") {
    if (isUsed(u, a))
      out.push("Already used since the start of its last turn.");
    if (has("Braced")) out.push("Braced: no reactions.");
    if (has("Jammed")) out.push("Jammed: no reactions.");
  } else {
    if (!isActive(u)) out.push("It is not this unit's turn.");
    if (cost === "move") {
      if (turn.move) out.push("Already moved this turn.");
      if (has("Immobilized")) out.push("Immobilized: cannot move.");
      if (has("Braced")) out.push("Braced: no normal move.");
    }
    if (a.id === "act_boost" && (has("Slowed") || has("Immobilized")))
      out.push(`${has("Slowed") ? "Slowed" : "Immobilized"}: cannot Boost.`);
    if (has("Braced")) {
      if (cost === "full") out.push("Braced: no full actions.");
      if (cost === "free") out.push("Braced: no free actions.");
      if (cost === "quick" && turn.quick >= 1)
        out.push("Braced: only one quick action.");
    }
    if (cost === "full" && (turn.full || turn.quick - (turn.over ? 1 : 0) > 0))
      out.push("A full action takes the place of both quick actions.");
    if (cost === "quick" && quickLeft(turn) <= 0)
      out.push(
        turn.full
          ? "The full action already took both quick actions."
          : "No quick actions left this turn.",
      );
    if (
      (cost === "quick" || cost === "full") &&
      isUsed(u, a) &&
      // Overcharge may repeat something already done.
      !(cost === "quick" && turn.over)
    )
      out.push("Already used this turn.");
    if (
      /^protocol/i.test(a.type) &&
      (turn.move || turn.full || turn.quick > 0 || turn.over)
    )
      out.push("Protocols only go at the start of the turn.");
    if (
      has("Jammed") &&
      !basic &&
      (/tech|invade/i.test(a.type) ||
        /^act_(skirmish|barrage|fight)/.test(a.id) ||
        item?.attacks?.some((x) => x.type !== "none"))
    )
      out.push(
        "Jammed: no attacks except Improvised Attack, Grapple and Ram, and no tech.",
      );
  }
  if (item) {
    const gear = u.gear[item.id];
    if (gear?.destroyed) out.push(`${item.name} is destroyed.`);
    if (gear?.spent)
      out.push(
        `${item.name} ${item.reload === "loading" ? "is not loaded" : "has not recharged"}.`,
      );
    if (usesLeft(u, item, u.kind === "pc" ? u.limited : 0) === 0)
      out.push(`${item.name} has no uses left.`);
  }
  return out;
}

/** Spends a charge, or the loaded or recharged state. */
export function spendItem(u: Unit, item: Item): Unit["gear"] {
  const old = u.gear[item.id] ?? {};
  const left = usesLeft(u, item, u.kind === "pc" ? u.limited : 0);
  return {
    ...u.gear,
    [item.id]: {
      ...old,
      ...(item.reload && { spent: true }),
      ...(left !== undefined && left > 0 && { used: (old.used ?? 0) + 1 }),
    },
  };
}
export const spends = (item?: Item): item is Item =>
  !!item && (!!item.reload || item.uses !== undefined);

/** Marks an action as used, with the charge it costs. One step for Undo. */
export function takeAction(
  u: Unit,
  a: Action,
  item?: Item,
  more: Partial<Unit> = {},
): Unit {
  const turn = turnOf(u);
  const cost = costOf(a.type);
  return change(u, a.name, {
    ...(spends(item) && { gear: spendItem(u, item) }),
    ...(cost === "reaction"
      ? { marks: { ...u.marks, [a.id]: `t${u.started}` } }
      : {
          turn: {
            ...turn,
            ...(cost === "move" && { move: true as const }),
            ...(cost === "full" && { full: true as const }),
            quick: turn.quick + (cost === "quick" ? 1 : 0),
            used: [...new Set([...turn.used, a.id])],
          },
        }),
    ...more,
  });
}
/** One more weapon in the same Skirmish or Barrage. */
export const spendWeapon = (u: Unit, item: Item): Unit =>
  spends(item)
    ? change(u, `Used ${item.name}`, { gear: spendItem(u, item) })
    : u;

/** Correct what has been counted by hand. */
export const setTurn = (u: Unit, label: string, patch: Partial<Turn>): Unit =>
  change(u, label, { turn: { ...turnOf(u), ...patch } });

export const CONDITIONS = [
  "Blinded",
  "Immobilized",
  "Impaired",
  "Jammed",
  "Lock On",
  "Shredded",
  "Slowed",
  "Stunned",
];
export interface StabilizeChoice {
  first: "cool" | "repair";
  second: "reload" | "burn" | "condition" | "ally" | "none";
  /** Effect ID, for "condition". */
  effect?: string;
}
const allItems = (sheet?: SheetData): Item[] =>
  sheet
    ? [
        ...sheet.mounts.flatMap((m) => m.items),
        ...sheet.systems,
        ...sheet.features,
        ...(sheet.pilot?.gear ?? []),
      ]
    : [];
/** Core book p.72, and p.281 for NPCs. */
export function stabilize(
  u: Unit,
  a: Action,
  sheet: SheetData | undefined,
  { first, second, effect }: StabilizeChoice,
): Unit {
  const npc = u.kind === "npc";
  const reload = npc || second === "reload";
  const loading = allItems(sheet)
    .filter((i) => i.reload === "loading")
    .map((i) => i.id);
  return takeAction(u, a, undefined, {
    ...(first === "cool"
      ? { heat: 0 }
      : { hp: u.hpMax, repairs: Math.max(0, u.repairs - 1) }),
    effects: u.effects.filter(
      (e) =>
        !(first === "cool" && e.name === "Exposed") &&
        !(second === "condition" && e.id === effect),
    ),
    ...(second === "burn" && { burn: 0 }),
    ...(reload && {
      gear: Object.fromEntries(
        Object.entries(u.gear).map(([id, g]) => [
          id,
          loading.includes(id) ? { ...g, spent: false } : g,
        ]),
      ),
    }),
  });
}
