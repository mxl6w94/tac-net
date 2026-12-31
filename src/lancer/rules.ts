import { Effect, findEffect, newId } from "./effects";
import { change, Check, DamageType, GearState, Unit } from "./unit";

export type DamageInput = Partial<Record<DamageType, number>>;
export interface DamageOptions {
  ap?: boolean;
  /** Halve everything, e.g. a successful save or Brace. Does not stack with resistance. */
  half?: boolean;
}
export interface DamageResult {
  /** HP damage after armor and resistance (includes the immediate burn damage). */
  damage: number;
  heat: number;
  /** Burn to add to the marked total. */
  burn: number;
  notes: string[];
}

const PHYSICAL: DamageType[] = ["kinetic", "energy", "explosive"];

/** Core book p.67: Exposed doubles, then armor, then resistance. Halves round up. */
export function calculateDamage(
  unit: Unit,
  input: DamageInput,
  { ap = false, half = false }: DamageOptions = {},
): DamageResult {
  const notes: string[] = [];
  const amounts = Object.fromEntries(
    (["kinetic", "energy", "explosive", "burn", "heat"] as const).map((t) => [
      t,
      Math.max(0, Math.floor(input[t] ?? 0)),
    ]),
  ) as Record<DamageType, number>;

  if (amounts.heat > 0 && unit.heatMax <= 0) {
    amounts.energy += amounts.heat;
    amounts.heat = 0;
    notes.push("No heat cap: heat taken as energy");
  }

  const shredded = hasEffect(unit, "Shredded");
  const resists = (t: DamageType) =>
    half || (!shredded && unit.resist.includes(t));

  if (hasEffect(unit, "Exposed") && PHYSICAL.some((t) => amounts[t] > 0)) {
    for (const t of PHYSICAL) amounts[t] *= 2;
    notes.push("Exposed: doubled");
  }

  if (shredded) notes.push("Shredded: no armor or resistance");
  let armor = ap || shredded ? 0 : unit.armor;
  if (ap && unit.armor > 0) notes.push("AP: ignores armor");
  // Armor applies once per source. Spend it on unresisted damage first.
  const order = [...PHYSICAL].sort(
    (a, b) => Number(resists(a)) - Number(resists(b)),
  );
  let soaked = 0;
  for (const t of order) {
    const used = Math.min(armor, amounts[t]);
    amounts[t] -= used;
    armor -= used;
    soaked += used;
  }
  if (soaked > 0) notes.push(`Armor: -${soaked}`);

  for (const t of Object.keys(amounts) as DamageType[]) {
    if (amounts[t] > 0 && resists(t)) {
      amounts[t] = Math.ceil(amounts[t] / 2);
      notes.push(`${half ? "Halved" : "Resisted"}: ${t}`);
    }
  }

  return {
    damage: amounts.kinetic + amounts.energy + amounts.explosive + amounts.burn,
    heat: amounts.heat,
    burn: amounts.burn,
    notes,
  };
}

export const hasEffect = (u: Pick<Unit, "effects">, name: string) =>
  u.effects.some((e) => e.name === name);

export type AddTimer = Pick<Effect, "turns" | "mode" | "base">;

/** Add an effect. If it is already there, a longer timer renews it. */
function withEffect(
  effects: Effect[],
  name: string,
  unit: Unit,
  timer: AddTimer = { turns: findEffect(name)?.turns },
): Effect[] {
  const timed: AddTimer =
    timer.turns === undefined || timer.mode === "round"
      ? timer
      : { ...timer, base: unit.started };
  const old = effects.find((e) => e.name === name);
  if (!old) return [...effects, { id: newId(), name, ...timed }];
  // Only a plain timer on the unit's own turns can be compared with the new one.
  if (
    old.turns === undefined ||
    timed.turns === undefined ||
    old.mode ||
    timed.mode ||
    old.owner ||
    old.at ||
    old.stopped
  )
    return effects;
  const passed = Math.max(0, unit.ended - (old.base ?? unit.started));
  const renewed = {
    ...old,
    turns: Math.max(old.turns - passed, timed.turns),
    base: unit.started,
  };
  return effects.map((e) => (e === old ? renewed : e));
}

/** Apply final numbers. Rolls HP and heat over into structure and stress and queues the checks. */
export function applyDamage(
  unit: Unit,
  { damage, heat, burn }: { damage: number; heat: number; burn: number },
  label = "Damage",
): Unit {
  const checks: Check[] = [...unit.checks];
  let { hp, overshield, structure, stress, effects, meltdown } = unit;
  let currentHeat = unit.heat;

  let left = Math.max(0, damage);
  const shielded = Math.min(overshield, left);
  overshield -= shielded;
  left -= shielded;

  while (left > 0 && structure > 0) {
    if (left < hp) {
      hp -= left;
      break;
    }
    left -= Math.max(0, hp);
    structure -= 1;
    if (structure <= 0) {
      hp = 0;
      break;
    }
    checks.push({
      id: newId(),
      type: "structure",
      dice: unit.structureMax - structure,
      remaining: structure,
    });
    if (unit.hpMax <= 0) break;
    hp = unit.hpMax;
  }

  if (heat > 0 && unit.heatMax > 0) {
    currentHeat += heat;
    while (currentHeat > unit.heatMax && stress > 0) {
      if (unit.kind === "npc" && unit.stressMax <= 1) {
        // Core book p.283: these become Exposed instead of making a check.
        effects = withEffect(effects, "Exposed", unit);
        currentHeat = unit.heatMax;
        break;
      }
      currentHeat -= unit.heatMax;
      stress -= 1;
      // At 0 stress the reactor melts down whatever the dice say.
      if (stress <= 0) {
        meltdown = "coming";
        break;
      }
      checks.push({
        id: newId(),
        type: "overheat",
        dice: unit.stressMax - stress,
        remaining: stress,
      });
    }
  }

  return change(unit, label, {
    hp,
    overshield,
    structure,
    stress,
    effects,
    meltdown,
    heat: currentHeat,
    burn: unit.burn + Math.max(0, burn),
    checks,
  });
}

export interface CheckOutcome {
  title: string;
  text: string;
  status?: string;
  /** What has to be settled before the check is done. */
  next?: "destroyed" | "trauma" | "hull" | "engineering" | "meltdown";
}

/** Core book p.80. Also used when System Trauma has nothing left to destroy. */
export function directHit(remaining: number): CheckOutcome {
  if (remaining >= 3)
    return {
      title: "Direct Hit",
      text: "Stunned until the end of your next turn.",
      status: "Stunned",
    };
  if (remaining === 2)
    return {
      title: "Direct Hit",
      text: "Make a Hull check. Success: Stunned until the end of your next turn. Failure: destroyed.",
      next: "hull",
    };
  return {
    title: "Direct Hit",
    text: "The mech is destroyed.",
    next: "destroyed",
  };
}

/** Core book p.80-81. Takes the dice rolled and reads the lowest. */
export function readCheck(check: Check, rolls: number[]): CheckOutcome {
  const low = Math.min(...rolls);
  const ones = rolls.filter((r) => r === 1).length;
  const { remaining } = check;

  if (check.type === "structure") {
    if (ones > 1)
      return {
        title: "Crushing Hit",
        text: "Damaged beyond repair. The mech is destroyed.",
        next: "destroyed",
      };
    if (low >= 5)
      return {
        title: "Glancing Blow",
        text: "Impaired until the end of your next turn.",
        status: "Impaired",
      };
    if (low >= 2)
      return {
        title: "System Trauma",
        text: "Roll 1d6. 1-3: all weapons on one mount are destroyed. 4-6: one system is destroyed.",
        next: "trauma",
      };
    return directHit(remaining);
  }

  if (remaining <= 0)
    return {
      title: "Reactor Meltdown",
      text: "No stress left. Meltdown at the end of your next turn.",
      next: "meltdown",
    };
  if (ones > 1)
    return {
      title: "Irreversible Meltdown",
      text: "Meltdown at the end of your next turn.",
      next: "meltdown",
    };
  if (low >= 5)
    return {
      title: "Emergency Shunt",
      text: "Impaired until the end of your next turn.",
      status: "Impaired",
    };
  if (low >= 2)
    return {
      title: "Destabilized Power Plant",
      text: "Exposed until cleared.",
      status: "Exposed",
    };
  if (remaining >= 3)
    return {
      title: "Meltdown",
      text: "Exposed until cleared.",
      status: "Exposed",
    };
  if (remaining === 2)
    return {
      title: "Meltdown",
      text: "Make an Engineering check. Success: Exposed. Failure: meltdown after 1d6 of your turns.",
      next: "engineering",
    };
  return {
    title: "Meltdown",
    text: "Meltdown at the end of your next turn.",
    next: "meltdown",
  };
}

export const COUNTDOWN = "Meltdown countdown";
export function finishCheck(
  unit: Unit,
  id: string,
  status?: string,
  more: Partial<Unit> = {},
  timer?: AddTimer,
): Unit {
  return change(unit, "Check", {
    ...more,
    checks: unit.checks.filter((c) => c.id !== id),
    effects: status
      ? withEffect(unit.effects, status, unit, timer)
      : unit.effects,
  });
}

export const destroy = (unit: Unit, label = "Destroyed"): Unit =>
  change(unit, label, { destroyed: true, checks: [], meltdown: "" });
/** Brings it back with whatever it has left, and at least 1 of everything it needs. */
export const undestroy = (unit: Unit): Unit =>
  change(unit, "Not destroyed", {
    destroyed: false,
    structure: Math.max(1, unit.structure),
    hp: Math.max(1, unit.hp),
  });
export const stopMeltdown = (unit: Unit): Unit =>
  change(unit, "Meltdown stopped", {
    meltdown: unit.stress <= 0 ? "stopped" : "",
  });

/** Every weapon on a mount, or one system, is destroyed by System Trauma. */
export const breakItems = (
  unit: Unit,
  check: string,
  label: string,
  ids: string[],
): Unit =>
  change(unit, `${label} destroyed`, {
    checks: unit.checks.filter((c) => c.id !== check),
    gear: {
      ...unit.gear,
      ...Object.fromEntries(
        ids.map((id) => [id, { ...unit.gear[id], destroyed: true }]),
      ),
    },
  });

export function addEffect(
  unit: Unit,
  name: string,
  timer?: AddTimer,
  note?: string,
): Unit {
  const effects = withEffect(unit.effects, name, unit, timer);
  return change(unit, name, {
    effects: note
      ? effects.map((e) => (e.name === name && !e.note ? { ...e, note } : e))
      : effects,
  });
}

export function removeEffect(unit: Unit, id: string): Unit {
  const effect = unit.effects.find((e) => e.id === id);
  if (!effect) return unit;
  return change(unit, `Cleared ${effect.name}`, {
    effects: unit.effects.filter((e) => e.id !== id),
  });
}

export function editEffect(
  unit: Unit,
  id: string,
  fn: (e: Effect) => Effect,
): Unit {
  return change(unit, "Effect edited", {
    effects: unit.effects.map((e) => (e.id === id ? fn(e) : e)),
  });
}

const repaired = (u: Unit): Partial<Unit> => ({
  hp: u.hpMax,
  heat: 0,
  structure: u.structureMax,
  stress: u.stressMax,
  repairs: u.repairsMax,
  pilotHp: u.pilotHpMax,
  gear: {},
  coreSpent: false,
  overshield: 0,
  burn: 0,
  effects: [],
  checks: [],
  destroyed: false,
  meltdown: "",
  marks: {},
  counters: {},
  overcharge: 0,
  turn: undefined,
});

export const fullRepair = (unit: Unit): Unit =>
  change(unit, "Full repair", repaired(unit));

/** Back to how it was imported, including numbers changed by hand. */
export const resetUnit = (unit: Unit): Unit =>
  change(unit, "Reset", {
    ...unit.base,
    ...repaired({ ...unit, ...unit.base }),
    resist: [],
    reserves: unit.reserves.map((r) => ({ ...r, used: false })),
  });

export const editGear = (
  unit: Unit,
  id: string,
  label: string,
  patch: GearState,
): Unit =>
  change(unit, label, {
    gear: { ...unit.gear, [id]: { ...unit.gear[id], ...patch } },
  });

/** Stabilize can reload every weapon with the Loading tag. */
export const reloadAll = (unit: Unit, ids: string[]): Unit =>
  change(unit, "Reloaded", {
    gear: Object.fromEntries(
      Object.entries(unit.gear).map(([id, g]) => [
        id,
        ids.includes(id) ? { ...g, spent: false } : g,
      ]),
    ),
  });

/** One d6 for the whole NPC: everything with that number or lower is ready again. */
export const rollRecharge = (
  unit: Unit,
  items: { id: string; on: number }[],
  roll: number,
): Unit =>
  change(unit, `Recharge roll ${roll}`, {
    gear: Object.fromEntries(
      Object.entries(unit.gear).map(([id, g]) => [
        id,
        items.some((i) => i.id === id && roll >= i.on)
          ? { ...g, spent: false }
          : g,
      ]),
    ),
  });

/** Lower structure or stress by one by hand, and queue the check that goes with it. */
export function loseOne(unit: Unit, key: "structure" | "stress"): Unit {
  const remaining = Math.max(0, unit[key] - 1);
  const max = key === "structure" ? unit.structureMax : unit.stressMax;
  const checks: Check[] = [...unit.checks];
  if (remaining > 0 && remaining < max)
    checks.push({
      id: newId(),
      type: key === "structure" ? "structure" : "overheat",
      dice: max - remaining,
      remaining,
    });
  return change(unit, `Lost 1 ${key}`, {
    [key]: remaining,
    checks,
    ...(key === "stress" &&
      remaining === 0 &&
      unit.stress > 0 && { meltdown: "coming" as const }),
  });
}

export const isDestroyed = (u: Unit) => u.destroyed || u.structure <= 0;
export const isMeltingDown = (u: Unit) =>
  !isDestroyed(u) &&
  (u.meltdown === "coming" ||
    (u.stressMax > 0 && u.stress <= 0 && u.meltdown !== "stopped"));
export const inDangerZone = (u: Unit) =>
  u.heatMax > 0 && u.heat * 2 >= u.heatMax;
export const hasActed = (u: Unit) => u.acted >= Math.max(1, u.activations);

/** It is this unit's turn right now. */
export const isActive = (u: Unit) => u.started > u.ended && !isDestroyed(u);

export const startTurn = (u: Unit): Unit =>
  u.started > u.ended ? u : { ...u, started: u.ended + 1 };
export const endTurn = (u: Unit): Unit =>
  u.started > u.ended ? { ...u, ended: u.started, acted: u.acted + 1 } : u;
/** The turn was started by mistake. */
export const cancelTurn = (u: Unit): Unit => ({
  ...u,
  started: u.ended,
  turn: undefined,
  // The next turn gets this one's number, so forget what was used on it.
  marks: Object.fromEntries(
    Object.entries(u.marks).filter(([, v]) => v !== `t${u.started}`),
  ),
});
export const takeBackTurn = (u: Unit): Unit =>
  u.acted > 0 && u.started === u.ended
    ? { ...u, acted: u.acted - 1, started: u.started - 1, ended: u.ended - 1 }
    : u;

/** A unit that never took its turn still used it up, so its timers move on. */
export function endRound(u: Unit): Unit {
  const done = endTurn(u);
  const missed = done.acted === 0 ? 1 : 0;
  return {
    ...done,
    acted: 0,
    started: done.started + missed,
    ended: done.ended + missed,
    lastRound: { acted: u.acted, started: u.started, ended: u.ended },
  };
}

/** Reverse endRound. */
export function reopenRound(u: Unit): Unit {
  const { lastRound, ...rest } = u;
  return lastRound ? { ...rest, ...lastRound } : u;
}
