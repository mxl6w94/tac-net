import { createContext, useContext } from "react";
import type { SheetData } from "./lancer/sheetTypes";
import type { LogEntry, Rolled } from "./lancer/log";
import type { Entry } from "./roster";
import { endRound, isActive, reopenRound } from "./lancer/rules";
import { Clock } from "./lancer/timers";
import { Reveal, Unit } from "./lancer/unit";

export interface Token {
  id: string;
  name: string;
  /** False when the GM has hidden the token itself in Owlbear. */
  visible: boolean;
  /** Link to the token's own picture. */
  image?: string;
  unit?: Unit;
}
export interface Combat {
  round: number;
}
export interface Store {
  role: "GM" | "PLAYER";
  dark: boolean;
  /** A scene is open. */
  scene: boolean;
  tokens: Token[];
  /** Roster pilots with no token here. They can be updated like tokens. */
  bench: Token[];
  /** By Unit.sheet. */
  sheets: Record<string, SheetData>;
  selection: string[];
  combat: Combat;
  /** Everyone's rolls, newest last. */
  log: LogEntry[];
  /** Put a roll in everyone's log. */
  roll(rolled: Rolled): void;
  /** Change a unit using its latest saved state. Return undefined to remove it. */
  update(
    ids: string[],
    fn: (unit: Unit | undefined, index: number) => Unit | undefined,
  ): Promise<void>;
  place(ids: string[], entry: Entry): Promise<void>;
  saveToRoster(unit: Unit): void;
  setCombat(combat: Combat): Promise<void>;
  select(id: string): Promise<void>;
  /** Missing where a sheet cannot be opened, such as in the sheet itself. */
  openSheet?(id?: string): void;
}

export const StoreContext = createContext<Store | null>(null);
export function useStore(): Store {
  const store = useContext(StoreContext);
  if (!store) throw new Error("StoreContext is missing");
  return store;
}

/** Whether this person may know the unit is there at all. */
export const canSee = (store: Store, t: Token) =>
  store.role === "GM" || (t.visible && !t.unit?.hidden);

/** Whether a player may see one part of a unit. The GM decides that for NPCs. */
export const isOpen = (unit: Unit, part: keyof Reveal) =>
  !unit.hidden && (unit.kind === "pc" || !!unit.reveal[part]);
export const sees = (store: Store, t: Token, part: keyof Reveal) =>
  store.role === "GM" || (canSee(store, t) && !!t.unit && isOpen(t.unit, part));
export const seesAny = (store: Store, t: Token) =>
  sees(store, t, "vitals") ||
  sees(store, t, "stats") ||
  sees(store, t, "features");

export const activeToken = (store: Store) =>
  store.tokens.find((t) => t.unit && isActive(t.unit));

export const makeClock = (
  tokens: { id: string; unit?: Unit }[],
  round: number,
): Clock => ({
  round,
  counts: (id) => tokens.find((t) => t.id === id)?.unit,
});
export const clockOf = (store: Store) =>
  makeClock(store.tokens, store.combat.round);

const unitIds = (store: Store) =>
  store.tokens.filter((t) => t.unit).map((t) => t.id);

export async function nextRound(store: Store) {
  await store.update(unitIds(store), (u) => u && endRound(u));
  await store.setCombat({ round: store.combat.round + 1 });
}

export async function previousRound(store: Store) {
  await store.update(unitIds(store), (u) => u && reopenRound(u));
  await store.setCombat({ round: Math.max(1, store.combat.round - 1) });
}

/** Typing a lower round (a new fight, usually) keeps round timers where they are. */
export async function setRound(store: Store, round: number) {
  const shift = round - store.combat.round;
  if (shift < 0) {
    const timed = store.tokens.filter(
      (t) =>
        t.unit &&
        (t.unit.effects.some((e) => e.mode === "round") ||
          Object.keys(t.unit.marks).length > 0),
    );
    await store.update(
      timed.map((t) => t.id),
      (u) =>
        u && {
          ...u,
          // Used in a round that is now still to come.
          marks: Object.fromEntries(
            Object.entries(u.marks).filter(([, v]) => !v.startsWith("r")),
          ),
          effects: u.effects.map((e) =>
            e.mode === "round" && e.base !== undefined
              ? { ...e, base: e.base + shift }
              : e,
          ),
        },
    );
  }
  await store.setCombat({ round });
}
