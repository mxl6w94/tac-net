import { MAX_HISTORY, snapshot, undo, Unit } from "./unit";

/**
 * What one edit changed. A pop-out window may be a moment behind the map, so it
 * sends this instead of the whole unit, and nobody's change is overwritten.
 */
export interface UnitPatch {
  /** Plain values that changed. */
  set: Partial<Unit>;
  /** Fields that were removed. */
  unset: string[];
  /** Entries added, changed or removed (null) in lists and tables. */
  parts: Record<string, Record<string, unknown>>;
  /** Name of the step to remember for Undo. */
  label?: string;
  undo?: true;
}

/** Lists whose entries have an "id", and tables of entries by key. */
const LISTS = ["effects", "checks", "reserves", "custom"] as const;
const TABLES = ["gear", "picks", "marks", "counters"] as const;

const same = (a: unknown, b: unknown) =>
  a === b || JSON.stringify(a) === JSON.stringify(b);
type Table = Record<string, unknown>;
const byId = (list: unknown): Table =>
  Object.fromEntries(((list ?? []) as { id: string }[]).map((x) => [x.id, x]));
const isList = (key: string) => (LISTS as readonly string[]).includes(key);
const isTable = (key: string) => (TABLES as readonly string[]).includes(key);

export function diffUnit(before: Unit, after: Unit): UnitPatch {
  const patch: UnitPatch = { set: {}, unset: [], parts: {} };
  if (after.history.length < before.history.length)
    return { ...patch, undo: true };
  const last = after.history.at(-1);
  if (last && last !== before.history.at(-1)) patch.label = last.label;

  const a = before as unknown as Table;
  const b = after as unknown as Table;
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (key === "history" || same(a[key], b[key])) continue;
    if (isList(key) || isTable(key)) {
      const old = isList(key) ? byId(a[key]) : ((a[key] ?? {}) as Table);
      const now = isList(key) ? byId(b[key]) : ((b[key] ?? {}) as Table);
      const part: Table = {};
      for (const k of new Set([...Object.keys(old), ...Object.keys(now)]))
        if (!same(old[k], now[k])) part[k] = now[k] ?? null;
      patch.parts[key] = part;
    } else if (b[key] === undefined) patch.unset.push(key);
    else (patch.set as Table)[key] = b[key];
  }
  return patch;
}

export function applyPatch(unit: Unit, patch: UnitPatch): Unit {
  if (patch.undo) return undo(unit);
  const next = { ...unit, ...patch.set } as unknown as Table;
  for (const key of patch.unset) delete next[key];
  for (const [key, part] of Object.entries(patch.parts)) {
    const now = isList(key) ? byId(next[key]) : { ...(next[key] as Table) };
    for (const [k, v] of Object.entries(part)) {
      if (v === null) delete now[k];
      else now[k] = v;
    }
    next[key] = isList(key) ? Object.values(now) : now;
  }
  const history =
    patch.label === undefined
      ? unit.history
      : [...unit.history, { label: patch.label, state: snapshot(unit) }];
  return { ...(next as unknown as Unit), history: history.slice(-MAX_HISTORY) };
}
