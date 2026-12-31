import { useEffect, useState } from "react";
import { applyCarried, CarriedPilots } from "./lancer/carry";
import { SheetData } from "./lancer/sheetTypes";
import { clearTimer } from "./lancer/timers";
import { readUnit, Unit } from "./lancer/unit";
import type { Token } from "./store";

/** Imported units waiting to be placed. Kept in this browser only. */
const KEY = "tac-net/roster";
export interface Entry {
  id: string;
  unit: Unit;
  /** Weapons, talents and so on. Missing for units imported before 0.4. */
  sheet?: SheetData;
}

export function loadRoster(): Entry[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "[]") as Entry[];
    return raw.flatMap((e) => {
      const unit = readUnit(e.unit);
      return unit ? [{ id: e.id, unit, sheet: e.sheet }] : [];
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
export function addToRoster(added: Omit<Entry, "id">[]) {
  const same = (a: Unit, b: Unit) =>
    (a.name === b.name && a.detail === b.detail) ||
    (!!a.link && a.link === b.link);
  const old = loadRoster();
  save([
    ...old.filter((e) => !added.some((a) => same(a.unit, e.unit))),
    ...added.map(({ unit, sheet }) => ({
      id: Math.random().toString(36).slice(2),
      sheet: sheet ?? old.find((e) => same(unit, e.unit))?.sheet,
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
        reveal: {},
      },
    })),
  ]);
}

export const updateRosterUnit = (id: string, unit: Unit) =>
  save(loadRoster().map((e) => (e.id === id ? { ...e, unit } : e)));

export const removeFromRoster = (id: string) =>
  save(loadRoster().filter((e) => e.id !== id));

export function onRosterChange(fn: () => void) {
  window.addEventListener("storage", fn);
  window.addEventListener("tac-net-roster", fn);
  return () => {
    window.removeEventListener("storage", fn);
    window.removeEventListener("tac-net-roster", fn);
  };
}

export function useRoster() {
  const [entries, setEntries] = useState(loadRoster);
  useEffect(() => onRosterChange(() => setEntries(loadRoster())), []);
  return entries;
}

/** Roster pilots without a token here act like tokens with this kind of ID. */
const BENCH = "bench:";
export const isBench = (id: string) => id.startsWith(BENCH);
export const benchEntry = (id: string) =>
  loadRoster().find((e) => BENCH + e.id === id);

export const benchOf = (
  roster: Entry[],
  tokens: Token[],
  carried: CarriedPilots,
): Token[] =>
  roster
    .filter(
      ({ unit }) =>
        unit.kind === "pc" &&
        unit.link &&
        !tokens.some((t) => t.unit?.link === unit.link),
    )
    .map((e) => ({
      id: BENCH + e.id,
      name: e.unit.name,
      visible: true,
      unit: applyCarried(e.unit, carried[e.unit.link!], true),
    }));

/** Every sheet this browser knows, preferring the ones saved in the scene. */
export const allSheets = (
  roster: Entry[],
  scene: Record<string, SheetData>,
): Record<string, SheetData> => ({
  ...Object.fromEntries(
    roster.flatMap((e) =>
      e.unit.sheet && e.sheet ? [[e.unit.sheet, e.sheet]] : [],
    ),
  ),
  ...scene,
});
