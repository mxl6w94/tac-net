import { describe, expect, it } from "vitest";
import {
  addEffect,
  applyDamage,
  cancelTurn,
  editEffect,
  endRound,
  endTurn,
  hasActed,
  isActive,
  reopenRound,
  resetUnit,
  calculateDamage,
  finishCheck,
  isMeltingDown,
  loseOne,
  readCheck,
  startTurn,
  takeBackTurn,
} from "./rules";
import { Clock, isExpired, setTimer, timeLeft } from "./timers";
import { byUrgency, CORE_EFFECTS, searchEffects } from "./effects";
import { blankUnit, MAX_HISTORY, readUnit, undo, Unit, withBase } from "./unit";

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
const clock = (round = 1, units: Record<string, Unit> = {}): Clock => ({
  round,
  counts: (id) => units[id],
});
const turn = (u: Unit) => endTurn(startTurn(u));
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
  it("starts, ends and takes back a turn", () => {
    const going = startTurn(pc());
    expect(isActive(going)).toBe(true);
    expect(startTurn(going)).toEqual(going);
    expect(isActive(cancelTurn(going))).toBe(false);
    const done = endTurn(going);
    expect(done).toMatchObject({ acted: 1, started: 1, ended: 1 });
    expect(hasActed(done)).toBe(true);
    expect(takeBackTurn(done)).toMatchObject({
      acted: 0,
      started: 0,
      ended: 0,
    });
  });
  it("counts multiple activations", () => {
    const once = turn(pc({ activations: 2 }));
    expect(hasActed(once)).toBe(false);
    expect(hasActed(turn(once))).toBe(true);
  });
  it("a destroyed unit does not block everyone else", () => {
    expect(isActive({ ...startTurn(pc()), structure: 0 })).toBe(false);
  });
  it("the next round ends a turn in progress, and can be reversed", () => {
    const going = startTurn(pc());
    const next = endRound(going);
    expect(next).toMatchObject({ acted: 0, started: 1, ended: 1 });
    expect(isActive(reopenRound(next))).toBe(true);
  });
  it("undo changes stats, never whose turn it is", () => {
    const u = endTurn(applyDamage(startTurn(pc()), hit(3)));
    expect(undo(u)).toMatchObject({ hp: 15, acted: 1, ended: 1 });
  });
});

describe("effects", () => {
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
  it("ranks every core effect, with custom ones last", () => {
    const names = byUrgency([fx("Smoke"), fx("Hidden"), fx("Stunned")]);
    expect(names.map((e) => e.name)).toEqual(["Stunned", "Hidden", "Smoke"]);
    for (const e of searchEffects(""))
      expect(byUrgency([fx("Smoke"), fx(e.name)])[0].name).toBe(e.name);
  });
  it("times short effects by default and leaves the rest open", () => {
    const u = addEffect(addEffect(pc(), "Stunned"), "Prone");
    expect(u.effects.map((e) => e.turns)).toEqual([1, undefined]);
    expect(addEffect(u, "Stunned").effects).toHaveLength(2);
  });
  it("reads tokens saved by older versions", () => {
    const { history: _h, started: _s, ended: _e, ...rest } = pc();
    const first = {
      ...rest,
      effects: undefined,
      statuses: ["Prone"],
      history: [{ label: "x", state: { ...rest, statuses: [] } }],
    };
    const u = readUnit(JSON.parse(JSON.stringify(first)))!;
    expect(u.effects).toMatchObject([{ name: "Prone" }]);
    expect(undo(u).effects).toEqual([]);

    const second = {
      ...rest,
      acted: 1,
      ticked: { a: 2 },
      lastRound: { acted: 0, turns: {} },
      effects: [{ id: "a", name: "Slowed", turns: 2 }],
      history: [{ label: "x", state: { ...rest, acted: 0, ticked: {} } }],
    };
    const v = readUnit(JSON.parse(JSON.stringify(second)))!;
    expect(v).toMatchObject({ acted: 1, started: 0, ended: 0 });
    expect(v.lastRound).toBeUndefined();
    expect(undo(v).acted).toBe(1);
    expect(timeLeft(v.effects[0], v, clock())).toBe(2);
  });
});

describe("timers", () => {
  const left = (u: Unit, c = clock()) =>
    u.effects.map((e) => timeLeft(e, u, c));
  it("added between turns, lasts to the end of the next turn", () => {
    let u = addEffect(pc(), "Stunned");
    u = startTurn(u);
    expect(left(u)).toEqual([1]);
    expect(left(endTurn(u))).toEqual([0]);
    expect(left(takeBackTurn(endTurn(u)))).toEqual([1]);
  });
  it("added during its own turn, that turn does not count", () => {
    const u = endTurn(addEffect(startTurn(pc()), "Stunned"));
    expect(left(u)).toEqual([1]);
    expect(isExpired(u.effects[0], u, clock())).toBe(false);
    expect(left(turn(u))).toEqual([0]);
    expect(isExpired(turn(u).effects[0], turn(u), clock())).toBe(true);
  });
  it("counts each round once, whether or not the turn was taken", () => {
    const u = addEffect(pc(), "Slowed", { turns: 3 });
    expect(left(endRound(turn(u)))).toEqual([2]);
    expect(left(endRound(u))).toEqual([2]);
    expect(left(reopenRound(endRound(u)))).toEqual([3]);
  });
  it("can follow another unit, at the start of its turn", () => {
    const base = addEffect(pc(), "Impaired");
    let witch = startTurn(pc());
    const c = () => clock(1, { witch });
    const u = editEffect(base, base.effects[0].id, (e) =>
      setTimer(e, { owner: "witch", at: "start" }, base, c()),
    );
    expect(left(turn(u), c())).toEqual([1]);
    witch = endTurn(witch);
    expect(left(u, c())).toEqual([1]);
    witch = startTurn(witch);
    expect(left(u, c())).toEqual([0]);
    expect(left(u, clock())).toEqual([1]);
  });
  it("rounds follow the round counter, not turns", () => {
    const u = addEffect(pc(), "Smoke", { turns: 2, mode: "round", base: 3 });
    expect(left(turn(turn(u)), clock(3))).toEqual([2]);
    expect(left(u, clock(4))).toEqual([1]);
    expect(left(u, clock(3))).toEqual([2]);
    expect(left(u, clock(9))).toEqual([0]);
    expect(left(u, clock(1))).toEqual([2]);
  });
  it("switches between turns and rounds keeping the time left", () => {
    const u = turn(addEffect(pc(), "Slowed", { turns: 3 }));
    const r = setTimer(u.effects[0], { mode: "round" }, u, clock(5));
    expect(timeLeft(r, u, clock(5))).toBe(2);
    expect(timeLeft(r, u, clock(6))).toBe(1);
    const t = setTimer(r, { mode: undefined }, u, clock(6));
    expect(timeLeft(t, turn(u), clock(6))).toBe(0);
  });
  it("editing the number keeps counting the turn in progress", () => {
    const u = startTurn(addEffect(pc(), "Slowed"));
    const e = setTimer(u.effects[0], { turns: 2 }, u, clock());
    expect(timeLeft(e, u, clock())).toBe(2);
    expect(timeLeft(e, endTurn(u), clock())).toBe(1);
  });
  it("stops and starts again", () => {
    let u = turn(addEffect(pc(), "Slowed", { turns: 3 }));
    const set = (stopped?: boolean) =>
      (u = editEffect(u, u.effects[0].id, (e) =>
        setTimer(e, { stopped }, u, clock()),
      ));
    set(true);
    u = turn(turn(u));
    expect(left(u)).toEqual([2]);
    set(undefined);
    expect(left(u)).toEqual([2]);
    expect(left(turn(u))).toEqual([1]);
  });
  it("adding the same effect again renews it", () => {
    const u = addEffect(turn(addEffect(pc(), "Stunned")), "Stunned");
    expect(left(u)).toEqual([1]);
    const long = addEffect(addEffect(pc(), "Stunned", { turns: 3 }), "Stunned");
    expect(left(long)).toEqual([3]);
  });
  it("undoing an older change does not give time back", () => {
    const u = applyDamage(addEffect(pc(), "Slowed", { turns: 3 }), hit(3));
    expect(left(undo(turn(u)))).toEqual([2]);
  });
});

describe("reset", () => {
  it("restores imported stats and refills everything, and can be undone", () => {
    const fresh = withBase(pc({ repairsMax: 5, repairs: 5 }));
    let u = applyDamage(fresh, hit(20));
    u = { ...u, hpMax: 99, armor: 4, repairs: 1 };
    u = addEffect(u, "Prone");
    const done = resetUnit(u);
    expect(done).toMatchObject({
      hp: fresh.hpMax,
      hpMax: fresh.hpMax,
      armor: fresh.armor,
      structure: fresh.structureMax,
      repairs: 5,
      effects: [],
      checks: [],
    });
    expect(undo(done)).toMatchObject({ hpMax: 99, armor: 4, repairs: 1 });
  });
});
