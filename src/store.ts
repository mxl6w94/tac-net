import { createContext, useContext } from "react";
import { endRound, reopenRound } from "./lancer/rules";
import { Unit } from "./lancer/unit";

export interface Token {
  id: string;
  name: string;
  unit?: Unit;
}
export interface Combat {
  round: number;
}
export interface Store {
  role: "GM" | "PLAYER";
  dark: boolean;
  tokens: Token[];
  selection: string[];
  combat: Combat;
  /** Change a unit using its latest saved state. Return undefined to remove it. */
  update(
    ids: string[],
    fn: (unit: Unit | undefined, index: number) => Unit | undefined,
  ): Promise<void>;
  setCombat(combat: Combat): Promise<void>;
  select(id: string): Promise<void>;
}

export const StoreContext = createContext<Store | null>(null);
export function useStore(): Store {
  const store = useContext(StoreContext);
  if (!store) throw new Error("StoreContext is missing");
  return store;
}

/** Players do not see hidden units. */
export const canSee = (store: Store, t: Token) =>
  store.role === "GM" || !t.unit?.hidden;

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
