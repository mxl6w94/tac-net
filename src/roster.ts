import { useEffect, useState } from "react";
import { clearTimer } from "./lancer/timers";
import { readUnit, Unit } from "./lancer/unit";

/** Imported units waiting to be placed. Kept in this browser only. */
const KEY = "tac-net/roster";
export interface Entry {
  id: string;
  unit: Unit;
}

export function loadRoster(): Entry[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "[]") as Entry[];
    return raw.flatMap((e) => {
      const unit = readUnit(e.unit);
      return unit ? [{ id: e.id, unit }] : [];
    });
  } catch {
    return [];
  }
}

function save(entries: Entry[]) {
  localStorage.setItem(KEY, JSON.stringify(entries));
  // "storage" only fires in other frames, so tell this one too.
  window.dispatchEvent(new Event("tac-net-roster"));
}

/** Add units, replacing any with the same name and mech. */
export function addToRoster(units: Unit[]) {
  const same = (a: Unit, b: Unit) => a.name === b.name && a.detail === b.detail;
  const kept = loadRoster().filter((e) => !units.some((u) => same(u, e.unit)));
  save([
    ...kept,
    ...units.map((unit) => ({
      id: Math.random().toString(36).slice(2),
      unit: {
        ...unit,
        // Rounds and other units' turns mean nothing outside this scene.
        effects: unit.effects.map((e) =>
          e.mode === "round" || e.owner ? clearTimer(e) : e,
        ),
        history: [],
        checks: [],
        acted: 0,
        started: unit.ended,
        lastRound: undefined,
        hidden: false,
      },
    })),
  ]);
}

export const removeFromRoster = (id: string) =>
  save(loadRoster().filter((e) => e.id !== id));

export function useRoster() {
  const [entries, setEntries] = useState(loadRoster);
  useEffect(() => {
    const refresh = () => setEntries(loadRoster());
    window.addEventListener("storage", refresh);
    window.addEventListener("tac-net-roster", refresh);
    return () => {
      window.removeEventListener("storage", refresh);
      window.removeEventListener("tac-net-roster", refresh);
    };
  }, []);
  return entries;
}
