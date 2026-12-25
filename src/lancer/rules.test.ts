import { describe, expect, it } from "vitest";
import {
  addEffect,
  applyDamage,
  editEffect,
  endRound,
  reopenRound,
  calculateDamage,
  finishCheck,
  isMeltingDown,
  loseOne,
  readCheck,
  toggleActed,
} from "./rules";
import { CORE_EFFECTS, isExpired, searchEffects } from "./effects";
import { blankUnit, MAX_HISTORY, readUnit, undo, Unit } from "./unit";

const pc = (p: Partial<Unit> = {}): Unit => ({
  ...blankUnit(),
  kind: "pc",
  hp: 15,
  hpMax: 15,
  heatMax: 6,
  structure: 4,
  structureMax: 4,
  stress: 4,
  stressMax: 4,
  ...p,
});
const fx = (name: string, turns?: number) => ({ id: name, name, turns });
const hit = (damage: number, heat = 0, burn = 0) => ({ damage, heat, burn });

describe("calculateDamage", () => {
  it("matches the core book armor example", () => {
    expect(calculateDamage(pc({ armor: 2 }), { kinetic: 12 }).damage).toBe(10);
  });
  it("matches the core book Exposed + armor + resistance example", () => {
    const u = pc({ armor: 2, effects: [fx("Exposed")], resist: ["kinetic"] });
    expect(calculateDamage(u, { kinetic: 5 }).damage).toBe(4);
  });
  it("AP ignores armor; resistance rounds up", () => {
    const u = pc({ armor: 2, resist: ["energy"] });
    expect(calculateDamage(u, { energy: 5 }, { ap: true }).damage).toBe(3);
  });
  it("applies armor once across a mixed attack", () => {
    const u = pc({ armor: 3 });
    expect(calculateDamage(u, { kinetic: 2, energy: 4 }).damage).toBe(3);
  });
  it("burn and heat ignore armor and are not doubled by Exposed", () => {
    const u = pc({ armor: 4, effects: [fx("Exposed")] });
    expect(calculateDamage(u, { burn: 2, heat: 3 })).toMatchObject(
      hit(2, 3, 2),
    );
  });
  it("Shredded removes armor and resistance", () => {
    const u = pc({ armor: 2, resist: ["kinetic"], effects: [fx("Shredded")] });
    expect(calculateDamage(u, { kinetic: 8 }).damage).toBe(8);
  });
  it("heat becomes energy damage without a heat cap", () => {
    expect(calculateDamage(pc({ heatMax: 0 }), { heat: 3 })).toMatchObject(
      hit(3, 0),
    );
  });
  it("half does not stack with resistance", () => {
    const u = pc({ resist: ["kinetic"] });
    expect(calculateDamage(u, { kinetic: 8 }, { half: true }).damage).toBe(4);
  });
});

describe("applyDamage", () => {
  it("matches the core book rollover example", () => {
    const u = applyDamage(pc({ structure: 3 }), hit(20));
    expect(u).toMatchObject({ hp: 10, structure: 2 });
    expect(u.checks).toMatchObject([
      { type: "structure", dice: 2, remaining: 2 },
    ]);
  });
  it("exactly lethal damage costs a structure and refills HP", () => {
    expect(applyDamage(pc(), hit(15))).toMatchObject({ hp: 15, structure: 3 });
  });
  it("queues several checks from one huge hit", () => {
    const u = applyDamage(pc(), hit(35));
    expect(u).toMatchObject({ hp: 10, structure: 2 });
    expect(u.checks.map((c) => c.dice)).toEqual([1, 2]);
  });
  it("overshield absorbs first", () => {
    expect(applyDamage(pc({ overshield: 4 }), hit(6))).toMatchObject({
      hp: 13,
      overshield: 0,
    });
  });
  it("a 1-structure NPC is destroyed without a check", () => {
    const u = applyDamage(blankUnit(), hit(12));
    expect(u).toMatchObject({ hp: 0, structure: 0, checks: [] });
  });
  it("heat at the cap is safe, over it overheats and carries the excess", () => {
    expect(applyDamage(pc({ heat: 4 }), hit(0, 2))).toMatchObject({
      heat: 6,
      stress: 4,
    });
    const u = applyDamage(pc({ heat: 4 }), hit(0, 4));
    expect(u).toMatchObject({ heat: 2, stress: 3 });
    expect(u.checks).toMatchObject([
      { type: "overheat", dice: 1, remaining: 3 },
    ]);
  });
  it("a 1-stress NPC becomes Exposed instead of checking", () => {
    const u = applyDamage({ ...blankUnit(), heatMax: 8, heat: 7 }, hit(0, 3));
    expect(u).toMatchObject({
      effects: [{ name: "Exposed" }],
      stress: 1,
      checks: [],
    });
  });
  it("running out of stress means meltdown, not another check", () => {
    const u = applyDamage(pc({ stress: 1, heat: 6 }), hit(0, 3));
    expect(u).toMatchObject({ stress: 0, checks: [] });
    expect(isMeltingDown(u)).toBe(true);
    expect(isMeltingDown({ ...u, structure: 0 })).toBe(false);
  });
  it("lowering structure or stress by hand queues its check, undone together", () => {
    const u = loseOne(pc({ structure: 3 }), "structure");
    expect(u).toMatchObject({ structure: 2, hp: 15 });
    expect(u.checks).toMatchObject([
      { type: "structure", dice: 2, remaining: 2 },
    ]);
    expect(undo(u)).toMatchObject({ structure: 3, checks: [] });
    expect(loseOne(pc(), "stress").checks).toMatchObject([
      { type: "overheat", dice: 1, remaining: 3 },
    ]);
    expect(loseOne(pc({ structure: 1 }), "structure").checks).toEqual([]);
    expect(loseOne(pc({ stress: 1 }), "stress").checks).toEqual([]);
  });
  it("burn adds to the marked total", () => {
    expect(applyDamage(pc({ burn: 2 }), hit(2, 0, 2))).toMatchObject({
      hp: 13,
      burn: 4,
    });
  });
  it("undo restores everything, and history is capped", () => {
    const u = pc({ overshield: 3 });
    const { history: _, ...before } = u;
    expect(undo(applyDamage(u, hit(40, 9, 1)))).toMatchObject(before);
    let many = u;
    for (let i = 0; i < 12; i++) many = applyDamage(many, hit(1));
    expect(many.history).toHaveLength(MAX_HISTORY);
  });
});

describe("checks", () => {
  const structure = (remaining: number) =>
    ({ id: "a", type: "structure", dice: 4 - remaining, remaining }) as const;
  const overheat = (remaining: number) =>
    ({ id: "a", type: "overheat", dice: 4 - remaining, remaining }) as const;
  it("reads the structure table by lowest die", () => {
    expect(readCheck(structure(3), [6]).title).toBe("Glancing Blow");
    expect(readCheck(structure(2), [6, 3]).title).toBe("System Trauma");
    expect(readCheck(structure(3), [1]).status).toBe("Stunned");
    expect(readCheck(structure(2), [1, 5]).text).toContain("Hull check");
    expect(readCheck(structure(1), [1, 5, 6]).text).toContain("destroyed");
    expect(readCheck(structure(2), [1, 1]).title).toBe("Crushing Hit");
  });
  it("reads the overheating table", () => {
    expect(readCheck(overheat(3), [5]).status).toBe("Impaired");
    expect(readCheck(overheat(3), [2]).status).toBe("Exposed");
    expect(readCheck(overheat(2), [1, 4]).text).toContain("Engineering");
    expect(readCheck(overheat(0), [6, 6, 6, 6]).title).toBe("Reactor Meltdown");
  });
  it("finishing a check removes it and adds its status once", () => {
    const u = applyDamage(pc({ effects: [fx("Impaired")] }), hit(15));
    const done = finishCheck(u, u.checks[0].id, "Impaired");
    expect(done).toMatchObject({
      checks: [],
      effects: [{ name: "Impaired", turns: undefined }],
    });
  });
});

describe("turns", () => {
  it("counts multiple activations, then clears", () => {
    let u: Unit = { ...blankUnit(), activations: 2 };
    u = toggleActed(u);
    expect(u.acted).toBe(1);
    u = toggleActed(u);
    expect(u.acted).toBe(2);
    expect(toggleActed(u).acted).toBe(0);
  });
});

describe("effects", () => {
  const turns = (u: Unit) => u.effects.map((e) => e.turns);
  it("has the 15 core effects, each with a description", () => {
    expect(CORE_EFFECTS).toHaveLength(15);
    for (const e of CORE_EFFECTS) {
      expect(e.text.length).toBeGreaterThan(20);
      expect(e.text).not.toMatch(/[<>]/);
    }
  });
  it("searches names first, then descriptions", () => {
    expect(searchEffects("lock")[0].name).toBe("Lock On");
    expect(searchEffects("resistance").map((e) => e.name)).toContain(
      "Shredded",
    );
    expect(searchEffects("zzz")).toEqual([]);
    expect(searchEffects("").map((e) => e.name)).not.toContain("Danger Zone");
  });
  it("times short effects by default and leaves the rest open", () => {
    const u = addEffect(addEffect(pc(), "Stunned"), "Prone");
    expect(turns(u)).toEqual([1, undefined]);
    expect(addEffect(u, "Stunned").effects).toHaveLength(2);
  });
  it("counts down when the unit acts, and back up if that is reversed", () => {
    let u = pc({ effects: [fx("Impaired", 1), fx("Slowed", 3), fx("Prone")] });
    u = toggleActed(u);
    expect(turns(u)).toEqual([0, 2, undefined]);
    expect(u.effects.map(isExpired)).toEqual([true, false, false]);
    expect(turns(undo(u))).toEqual([1, 3, undefined]);
    expect(turns(toggleActed(u))).toEqual([1, 3, undefined]);
  });
  it("a stopped timer holds its number", () => {
    const u = editEffect(pc({ effects: [fx("Slowed", 2)] }), "Slowed", {
      stopped: true,
    });
    expect(turns(toggleActed(u))).toEqual([2]);
  });
  it("counts each round once, whether or not the turn was marked", () => {
    const u = pc({ effects: [fx("Slowed", 3)] });
    expect(turns(endRound(toggleActed(u)))).toEqual([2]);
    expect(turns(endRound(u))).toEqual([2]);
    expect(turns(reopenRound(endRound(u)))).toEqual([3]);
    const back = reopenRound(endRound(toggleActed(u)));
    expect(back).toMatchObject({ acted: 1 });
    expect(turns(back)).toEqual([2]);
  });
  it("undoing an old change does not bring back last round's marker", () => {
    const u = endRound(applyDamage(toggleActed(pc()), hit(3)));
    expect(undo(u)).toMatchObject({ hp: 15, acted: 0 });
  });
  it("undoing an old change does not give a timer its turn back", () => {
    const u = applyDamage(pc({ effects: [fx("Slowed", 3)] }), hit(3));
    expect(turns(undo(endRound(u)))).toEqual([2]);
    expect(turns(undo(undo(endRound(toggleActed(u)))))).toEqual([2]);
  });
  it("reads tokens saved by version 0.1", () => {
    const { effects: _e, ticked: _t, ...rest } = pc();
    const { history: _h, ...state } = rest;
    const old = {
      ...rest,
      statuses: ["Prone"],
      history: [{ label: "x", state: { ...state, statuses: [] } }],
    };
    const u = readUnit(JSON.parse(JSON.stringify(old)))!;
    expect(u.effects).toMatchObject([{ name: "Prone" }]);
    expect(undo(u).effects).toEqual([]);
    expect(toggleActed(u).acted).toBe(1);
  });
});
