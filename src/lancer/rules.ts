import { Effect, findEffect, newId } from "./effects";
import { change, Check, DamageType, Unit } from "./unit";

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

/** Add an effect, or renew the timer of one that is already there. */
function withEffect(
  effects: Effect[],
  name: string,
  turns = findEffect(name)?.turns,
): Effect[] {
  if (!effects.some((e) => e.name === name))
    return [...effects, { id: newId(), name, turns }];
  return effects.map((e) =>
    e.name === name && e.turns !== undefined && turns !== undefined
      ? { ...e, turns: Math.max(e.turns, turns) }
      : e,
  );
}

/** Apply final numbers. Rolls HP and heat over into structure and stress and queues the checks. */
export function applyDamage(
  unit: Unit,
  { damage, heat, burn }: { damage: number; heat: number; burn: number },
  label = "Damage",
): Unit {
  const checks: Check[] = [...unit.checks];
  let { hp, overshield, structure, stress, effects } = unit;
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
        effects = withEffect(effects, "Exposed");
        currentHeat = unit.heatMax;
        break;
      }
      currentHeat -= unit.heatMax;
      stress -= 1;
      // At 0 stress the reactor melts down whatever the dice say.
      if (stress <= 0) break;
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
    heat: currentHeat,
    burn: unit.burn + Math.max(0, burn),
    checks,
  });
}

export interface CheckOutcome {
  title: string;
  text: string;
  status?: string;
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
        text: "Roll 1d6. 1-3: all weapons on one mount are destroyed. 4-6: one system is destroyed. If nothing valid is left, treat as a Direct Hit.",
      };
    if (remaining >= 3)
      return {
        title: "Direct Hit",
        text: "Stunned until the end of your next turn.",
        status: "Stunned",
      };
    if (remaining === 2)
      return {
        title: "Direct Hit",
        text: "Hull check. Success: Stunned until the end of your next turn. Failure: destroyed.",
      };
    return { title: "Direct Hit", text: "The mech is destroyed." };
  }

  if (remaining <= 0)
    return {
      title: "Reactor Meltdown",
      text: "No stress left. Meltdown at the end of your next turn.",
    };
  if (ones > 1)
    return {
      title: "Irreversible Meltdown",
      text: "Meltdown at the end of your next turn.",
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
      text: "Engineering check. Success: Exposed. Failure: meltdown after 1d6 of your turns.",
    };
  return { title: "Meltdown", text: "Meltdown at the end of your next turn." };
}

export function finishCheck(unit: Unit, id: string, status?: string): Unit {
  return change(unit, "Check", {
    checks: unit.checks.filter((c) => c.id !== id),
    effects: status ? withEffect(unit.effects, status) : unit.effects,
  });
}

export function addEffect(unit: Unit, name: string): Unit {
  return change(unit, name, { effects: withEffect(unit.effects, name) });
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
  patch: Partial<Effect>,
): Unit {
  return change(unit, "Effect edited", {
    effects: unit.effects.map((e) => (e.id === id ? { ...e, ...patch } : e)),
  });
}

const timers = (effects: Effect[]): Record<string, number> =>
  Object.fromEntries(
    effects.flatMap((e) => (e.turns === undefined ? [] : [[e.id, e.turns]])),
  );
const restoreTimers = (effects: Effect[], saved: Record<string, number>) =>
  effects.map((e) => (e.id in saved ? { ...e, turns: saved[e.id] } : e));
/** One of the unit's turns has ended. */
const tick = (effects: Effect[]) =>
  effects.map((e) =>
    e.turns !== undefined && e.turns > 0 && !e.stopped
      ? { ...e, turns: e.turns - 1 }
      : e,
  );

export function fullRepair(unit: Unit): Unit {
  return change(unit, "Full repair", {
    hp: unit.hpMax,
    heat: 0,
    structure: unit.structureMax,
    stress: unit.stressMax,
    overshield: 0,
    burn: 0,
    effects: [],
    checks: [],
  });
}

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
  return change(unit, `Lost 1 ${key}`, { [key]: remaining, checks });
}

export const isDestroyed = (u: Unit) => u.structure <= 0;
export const isMeltingDown = (u: Unit) =>
  !isDestroyed(u) && u.stressMax > 0 && u.stress <= 0;
export const inDangerZone = (u: Unit) =>
  u.heatMax > 0 && u.heat * 2 >= u.heatMax;
export const hasActed = (u: Unit) => u.acted >= Math.max(1, u.activations);

/**
 * Click to end a turn, which counts down the timers. Clicking again after the
 * last activation takes the turns back and restores the timers.
 */
export function toggleActed(u: Unit): Unit {
  if (hasActed(u))
    return change(u, "Turn taken back", {
      acted: 0,
      effects: restoreTimers(u.effects, u.ticked),
      ticked: {},
    });
  return change(u, "Acted", {
    acted: u.acted + 1,
    effects: tick(u.effects),
    ticked: u.acted === 0 ? timers(u.effects) : u.ticked,
  });
}

/** Start a new round. A unit nobody marked as acted still used up its turn. */
export function endRound(u: Unit): Unit {
  const missed = u.acted === 0 && !isDestroyed(u);
  return {
    ...u,
    acted: 0,
    ticked: {},
    effects: missed ? tick(u.effects) : u.effects,
    lastRound: { acted: u.acted, turns: timers(u.effects) },
    // Undoing an older change must not bring back last round's marker or timers.
    history: u.history.map((h) => ({
      ...h,
      state: {
        ...h.state,
        acted: 0,
        ticked: {},
        effects: h.state.acted === 0 ? tick(h.state.effects) : h.state.effects,
      },
    })),
  };
}

/** Reverse endRound. */
export function reopenRound(u: Unit): Unit {
  const { lastRound, ...rest } = u;
  if (!lastRound) return u;
  return {
    ...rest,
    acted: lastRound.acted,
    effects: restoreTimers(u.effects, lastRound.turns),
  };
}
