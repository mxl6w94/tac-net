import { describe, expect, it } from "vitest";
import { applyCarried, Carried, carriedOf, recordChanges } from "./carry";
import { editGear, reloadAll, resetUnit, rollRecharge } from "./rules";
import { blankUnit, undo, Unit } from "./unit";

const pilot = (p: Partial<Unit> = {}): Unit => ({
  ...blankUnit(),
  kind: "pc",
  link: "a-1",
  hp: 14,
  hpMax: 14,
  heatMax: 6,
  repairs: 5,
  repairsMax: 5,
  pilotHp: 6,
  pilotHpMax: 6,
  structure: 4,
  structureMax: 4,
  stress: 4,
  stressMax: 4,
  ...p,
});
const record = (u: Unit): Carried => ({ t: 1, ...carriedOf(u) });

describe("carrying over", () => {
  const reserve = { id: "r", name: "Ammo", note: "", used: true };
  const hurt = pilot({
    hp: 5,
    heat: 3,
    structure: 2,
    pilotHp: 2,
    coreSpent: true,
    gear: { x: { used: 2 }, y: { destroyed: true }, z: {} },
    reserves: [reserve],
  });

  it("brings damage, charges and reserves to a fresh token, and undoes", () => {
    const fresh = applyCarried(pilot(), record(hurt));
    expect(carriedOf(fresh)).toEqual(carriedOf(hurt));
    expect(undo(fresh).hp).toBe(14);
  });
  it("leaves a unit alone when nothing is different", () => {
    expect(applyCarried(hurt, record(hurt))).toBe(hurt);
    expect(applyCarried(hurt, undefined)).toBe(hurt);
  });
  it("does not go over a lower maximum", () => {
    expect(applyCarried(pilot({ hpMax: 3 }), record(hurt)).hp).toBe(3);
  });
  it("keeps newly imported reserves only when asked", () => {
    const fresh = pilot({ reserves: [{ ...reserve, id: "n", name: "Drone" }] });
    expect(applyCarried(fresh, record(hurt), true).reserves).toHaveLength(2);
    expect(applyCarried(fresh, record(hurt)).reserves).toEqual([reserve]);
  });
  it("writes only what changed", () => {
    expect(recordChanges({ "a-1": record(hurt) }, [hurt], 9)).toEqual({});
    expect(recordChanges({}, [hurt], 9)["a-1"]?.t).toBe(9);
    expect(recordChanges({}, [pilot({ link: undefined })], 9)).toEqual({});
  });
  it("drops the oldest pilots when the room is full, never the new one", () => {
    const saved = Object.fromEntries(
      Array.from({ length: 80 }, (_, i) => [
        `p${i}`,
        { ...record(pilot()), t: 100 + i },
      ]),
    );
    const changes = recordChanges(saved, [hurt], 999);
    expect(changes["a-1"]).toBeDefined();
    expect("p0" in changes && changes.p0 === undefined).toBe(true);
    expect("p79" in changes).toBe(false);
    const after = { ...saved, ...changes };
    expect(JSON.stringify(after).length).toBeLessThanOrEqual(7000);
  });
});

describe("gear", () => {
  it("marks, reloads and resets", () => {
    let u = editGear(pilot(), "gun", "Fired", { spent: true });
    u = editGear(u, "gun", "Destroyed", { destroyed: true });
    u = editGear(u, "nade", "Used", { used: 1 });
    expect(reloadAll(u, ["gun"]).gear).toEqual({
      gun: { spent: false, destroyed: true },
      nade: { used: 1 },
    });
    expect(resetUnit(u).gear).toEqual({});
    expect(undo(u).gear.nade).toBeUndefined();
  });
  it("recharges everything the one roll reaches", () => {
    const u = pilot({ gear: { a: { spent: true }, b: { spent: true } } });
    const next = rollRecharge(
      u,
      [
        { id: "a", on: 4 },
        { id: "b", on: 6 },
      ],
      5,
    );
    expect(next.gear.a.spent).toBe(false);
    expect(next.gear.b.spent).toBe(true);
  });
});
