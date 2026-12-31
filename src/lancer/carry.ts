import type { Counter } from "./sheetTypes";
import { change, GearState, Reserve, Unit } from "./unit";

/**
 * What a pilot brings from one scene to the next. Owlbear only keeps a few KB
 * per room, so this holds numbers and charges, never rules text.
 */
export interface Carried {
  /** When it was saved. */
  t: number;
  hp: number;
  heat: number;
  structure: number;
  stress: number;
  overshield: number;
  burn: number;
  repairs: number;
  pilotHp: number;
  core?: true;
  destroyed?: true;
  picks?: Record<string, string>;
  gear?: Record<string, GearState>;
  counters?: Record<string, number>;
  custom?: Counter[];
  /** Overcharges since the last Full repair. */
  over?: number;
  reserves?: Reserve[];
}
/** By Unit.link. */
export type CarriedPilots = Record<string, Carried>;

export function carriedOf(u: Unit): Omit<Carried, "t"> {
  // Always in the same order, so two records can be compared as text.
  const gear = Object.fromEntries(
    Object.keys(u.gear)
      .sort()
      .flatMap((id) => {
        const { used, max, spent, destroyed } = u.gear[id];
        const state: GearState = {
          ...(used && { used }),
          ...(max !== undefined && { max }),
          ...(spent && { spent }),
          ...(destroyed && { destroyed }),
        };
        return Object.keys(state).length > 0 ? [[id, state]] : [];
      }),
  );
  return {
    hp: u.hp,
    heat: u.heat,
    structure: u.structure,
    stress: u.stress,
    overshield: u.overshield,
    burn: u.burn,
    repairs: u.repairs,
    pilotHp: u.pilotHp,
    ...(u.coreSpent && { core: true as const }),
    ...(u.destroyed && { destroyed: true as const }),
    ...(Object.keys(u.picks).length > 0 && { picks: u.picks }),
    ...(Object.keys(gear).length > 0 && { gear }),
    ...(Object.keys(u.counters).length > 0 && {
      counters: Object.fromEntries(Object.entries(u.counters).sort()),
    }),
    ...(u.custom.length > 0 && {
      custom: u.custom.map(({ id, name, min, max, start }) => ({
        id,
        name,
        min,
        max,
        start,
      })),
    }),
    ...(u.overcharge > 0 && { over: u.overcharge }),
    ...(u.reserves.length > 0 && {
      reserves: u.reserves.map(({ id, name, note, used }) => ({
        id,
        name,
        note,
        used,
      })),
    }),
  };
}

const sameState = (a: Unit, b: Unit) =>
  JSON.stringify(carriedOf(a)) === JSON.stringify(carriedOf(b));

/**
 * Put saved damage and charges on a unit. Returns the same unit if nothing is
 * different. `keepNew` keeps reserves the saved record has never heard of.
 */
export function applyCarried(
  u: Unit,
  c: Carried | undefined,
  keepNew = false,
): Unit {
  if (!c) return u;
  const saved = c.reserves ?? [];
  const extra = keepNew
    ? u.reserves.filter((r) => !saved.some((s) => s.name === r.name))
    : [];
  const patch: Partial<Unit> = {
    hp: Math.min(c.hp, u.hpMax),
    heat: c.heat,
    structure: Math.min(c.structure, u.structureMax),
    stress: Math.min(c.stress, u.stressMax),
    overshield: c.overshield,
    burn: c.burn,
    repairs: Math.min(c.repairs, u.repairsMax),
    pilotHp: Math.min(c.pilotHp, u.pilotHpMax),
    coreSpent: !!c.core,
    destroyed: !!c.destroyed,
    picks: c.picks ?? {},
    gear: c.gear ?? {},
    counters: c.counters ?? {},
    custom: c.custom ?? [],
    overcharge: c.over ?? 0,
    reserves: [...saved, ...extra],
  };
  if (sameState(u, { ...u, ...patch })) return u;
  return change(u, "Carried over", patch);
}

/** Room storage limit seen in testing: 8 KB worked and 15 KB did not. */
const MAX_LENGTH = 7000;

/**
 * What to write so these units are remembered: only records that changed, and
 * `undefined` for the oldest pilots if the room would get too full.
 */
export function recordChanges(
  saved: CarriedPilots,
  units: Unit[],
  now: number,
): Record<string, Carried | undefined> {
  const changes: Record<string, Carried | undefined> = {};
  for (const u of units) {
    if (!u.link) continue;
    const next = { t: now, ...carriedOf(u) };
    const old = saved[u.link];
    if (JSON.stringify({ ...old, t: 0 }) !== JSON.stringify({ ...next, t: 0 }))
      changes[u.link] = next;
  }
  const all = { ...saved, ...changes } as CarriedPilots;
  const oldest = Object.keys(all)
    .filter((k) => !(k in changes))
    .sort((a, b) => all[a].t - all[b].t);
  while (
    Object.keys(changes).length > 0 &&
    JSON.stringify(all).length > MAX_LENGTH &&
    oldest.length > 0
  ) {
    const drop = oldest.shift()!;
    delete all[drop];
    changes[drop] = undefined;
  }
  return changes;
}
