import { Effect } from "./effects";

/**
 * Timers are never counted down in place. Each unit counts the turns it has
 * started and ended, and time left is worked out from that. So a turn only
 * changes the unit taking it, and going back a turn or round restores timers.
 */
export interface Counts {
  started: number;
  ended: number;
}
export interface Clock {
  round: number;
  /** Undefined if that unit is no longer on the map. */
  counts(id: string): Counts | undefined;
}

const ownerCounts = (e: Effect, bearer: Counts, clock: Clock) =>
  e.owner ? clock.counts(e.owner) : bearer;

/** Undefined means the effect has no timer. */
export function timeLeft(
  e: Effect,
  bearer: Counts,
  clock: Clock,
): number | undefined {
  if (e.turns === undefined || e.stopped) return e.turns;
  let passed = 0;
  if (e.mode === "round") passed = clock.round - (e.base ?? clock.round);
  else {
    const c = ownerCounts(e, bearer, clock);
    // "base" is the owner's started turns, so a turn already under way when the
    // effect was added does not count.
    if (c)
      passed = (e.at === "start" ? c.started : c.ended) - (e.base ?? c.started);
  }
  return Math.max(0, e.turns - Math.max(0, passed));
}

export const isExpired = (e: Effect, bearer: Counts, clock: Clock) =>
  !e.stopped && timeLeft(e, bearer, clock) === 0;

export type TimerPatch = Partial<
  Pick<Effect, "turns" | "mode" | "owner" | "at" | "stopped">
>;

/** Change a timer while keeping the time it has left, unless that is what changed. */
export function setTimer(
  e: Effect,
  patch: TimerPatch,
  bearer: Counts,
  clock: Clock,
): Effect {
  const left = timeLeft(e, bearer, clock);
  // Only the number: keep counting from the same turn.
  if (
    Object.keys(patch).join() === "turns" &&
    e.turns !== undefined &&
    left !== undefined &&
    patch.turns !== undefined
  )
    return { ...e, turns: e.turns + patch.turns - left };
  const next: Effect = { ...e, ...patch, turns: patch.turns ?? left ?? 1 };
  next.base =
    next.mode === "round"
      ? clock.round
      : ownerCounts(next, bearer, clock)?.started;
  return next;
}

export function clearTimer(e: Effect): Effect {
  return { id: e.id, name: e.name, note: e.note };
}

export const timerLabel = (e: Effect, left: number) =>
  `${left}${e.mode === "round" ? "R" : "T"}`;
