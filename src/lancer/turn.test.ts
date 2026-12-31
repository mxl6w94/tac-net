import { describe, expect, it } from "vitest";
import { Action, allActions, commonActions } from "./actions";
import { applyCarried, Carried, carriedOf } from "./carry";
import { addCounter, counterValue, readCounters, setCounter } from "./counters";
import { importCompcon } from "./importer";
import { applyPatch, diffUnit } from "./patch";
import { endScene, NO_REPAIRS, preview, repairCost, rest } from "./rest";
import { addEffect, cancelTurn, endTurn, fullRepair, startTurn } from "./rules";
import { selfEffects } from "./selfEffects";
import { Counter, SheetData } from "./sheetTypes";
import {
  isUsed,
  overcharge,
  overchargeCost,
  stabilize,
  takeAction,
  turnOf,
  warnings,
} from "./turn";
import { blankUnit, readUnit, undo, Unit } from "./unit";

const base: Unit = {
  ...blankUnit(),
  kind: "pc",
  hp: 4,
  hpMax: 10,
  heat: 0,
  heatMax: 6,
  structure: 4,
  structureMax: 4,
  stress: 4,
  stressMax: 4,
  repairs: 5,
  repairsMax: 5,
};
const pc = startTurn(base);
const act = (name: string, kind: "pc" | "npc" = "pc"): Action =>
  commonActions({ kind }).find((a) => a.name === name)!;
const next = (u: Unit) => startTurn(endTurn(u));

describe("turns", () => {
  it("allows two quick actions, warns about a third, and never blocks it", () => {
    let u = takeAction(pc, act("Boost"));
    expect(warnings(u, act("Hide"))).toEqual([]);
    expect(warnings(u, act("Boost")).join()).toMatch(/Already used/);
    expect(warnings(u, act("Barrage")).join()).toMatch(/both quick/);
    u = takeAction(u, act("Hide"));
    expect(warnings(u, act("Ram")).join()).toMatch(/No quick actions/);
    u = takeAction(u, act("Ram"));
    expect(turnOf(u).quick).toBe(3);
    expect(turnOf(undo(u)).quick).toBe(2);
  });
  it("overcharging gives one more quick action, even a repeat", () => {
    const u = overcharge(
      takeAction(takeAction(pc, act("Boost")), act("Hide")),
      1,
    );
    expect(warnings(u, act("Boost"))).toEqual([]);
    expect(warnings(takeAction(u, act("Boost")), act("Ram"))).not.toEqual([]);
    const full = overcharge(takeAction(pc, act("Barrage")), 1);
    expect(warnings(full, act("Boost"))).toEqual([]);
    const before = takeAction(overcharge(pc, 1), act("Boost"));
    expect(warnings(before, act("Barrage"))).toEqual([]);
  });
  it("starts fresh every turn, also for a second activation", () => {
    const boss = startTurn({ ...blankUnit(), activations: 2 });
    const used = takeAction(boss, act("Boost", "npc"));
    expect(turnOf(next(used))).toMatchObject({ quick: 0, used: [] });
    expect(turnOf(startTurn(cancelTurn(used))).quick).toBe(0);
  });
  it("a reaction comes back at the start of its next turn", () => {
    const brace = act("Brace");
    const waiting = endTurn(pc);
    const used = takeAction(waiting, brace);
    expect(isUsed(used, brace)).toBe(true);
    expect(warnings(used, brace).join()).toMatch(/Already used/);
    expect(isUsed(startTurn(used), brace)).toBe(false);
  });
  it("bracing limits the next turn", () => {
    const u = startTurn(
      takeAction(
        endTurn(pc),
        act("Brace"),
        undefined,
        selfEffects(endTurn(pc), "act_brace"),
      ),
    );
    expect(warnings(u, act("Barrage")).join()).toMatch(/Braced/);
    expect(warnings(u, act("Boost"))).toEqual([]);
    expect(warnings(takeAction(u, act("Boost")), act("Hide")).join()).toMatch(
      /only one/,
    );
  });
  it("conditions warn", () => {
    const with_ = (e: string) => addEffect(pc, e);
    expect(warnings(with_("Stunned"), act("Boost")).join()).toMatch(/Stunned/);
    expect(warnings(with_("Slowed"), act("Boost")).join()).toMatch(/Slowed/);
    expect(warnings(with_("Jammed"), act("Skirmish")).join()).toMatch(/Jammed/);
    expect(warnings(with_("Jammed"), act("Ram"))).toEqual([]);
    expect(warnings(with_("Shut Down"), act("Boot Up"))).toEqual([]);
  });
  it("using an item spends its charge or loaded state in the same step", () => {
    const item = {
      id: "g",
      name: "G",
      text: "",
      tags: [],
      uses: 2,
      reload: "loading" as const,
    };
    const u = takeAction(pc, act("Skirmish"), item);
    expect(u.gear.g).toEqual({ spent: true, used: 1 });
    expect(warnings(u, act("Ram"), item).join()).toMatch(/not loaded/);
    expect(undo(u).gear).toEqual({});
  });
});

describe("overcharge", () => {
  it("costs more each time, lasts between scenes, and clears on Full repair", () => {
    let u = pc;
    const costs = [];
    for (let i = 0; i < 5; i++) {
      costs.push(overchargeCost(u));
      u = next(overcharge(u, 1));
    }
    expect(costs).toEqual(["1", "1d3", "1d6", "1d6+4", "1d6+4"]);
    const saved: Carried = { t: 1, ...carriedOf(u) };
    expect(overchargeCost(applyCarried(base, saved))).toBe("1d6+4");
    expect(overchargeCost(fullRepair(u))).toBe("1");
  });
  it("can overheat the mech, and undoes in one step", () => {
    const u = overcharge({ ...pc, heat: 5, overcharge: 3 }, 10);
    expect(u.stress).toBe(2);
    expect(u.checks).toHaveLength(2);
    expect(undo(u)).toMatchObject({
      heat: 5,
      stress: 4,
      checks: [],
      overcharge: 3,
    });
  });
});

describe("Stabilize", () => {
  const sheet: SheetData = {
    mounts: [
      {
        name: "M",
        items: [{ id: "g", name: "G", text: "", tags: [], reload: "loading" }],
      },
    ],
    systems: [],
    traits: [],
    bonuses: [],
    features: [],
  };
  const hurt: Unit = {
    ...addEffect(addEffect(pc, "Exposed"), "Jammed"),
    heat: 4,
    burn: 3,
    gear: { g: { spent: true } },
  };
  it("applies one choice of each kind", () => {
    const a = act("Stabilize");
    const cool = stabilize(hurt, a, sheet, { first: "cool", second: "reload" });
    expect(cool).toMatchObject({
      heat: 0,
      hp: 4,
      burn: 3,
      gear: { g: { spent: false } },
    });
    expect(cool.effects.map((e) => e.name)).toEqual(["Jammed"]);
    expect(turnOf(cool).full).toBe(true);
    const fix = stabilize(hurt, a, sheet, {
      first: "repair",
      second: "condition",
      effect: hurt.effects[1].id,
    });
    expect(fix).toMatchObject({ heat: 4, hp: 10, repairs: 4 });
    expect(fix.effects.map((e) => e.name)).toEqual(["Exposed"]);
  });
  it("NPCs clear heat and reload, and nothing else", () => {
    const u = stabilize(
      { ...hurt, kind: "npc" },
      act("Stabilize", "npc"),
      sheet,
      { first: "cool", second: "none" },
    );
    expect(u).toMatchObject({
      heat: 0,
      hp: 4,
      burn: 3,
      gear: { g: { spent: false } },
    });
  });
});

describe("counters", () => {
  const talent = (id: string, rank: number) => ({
    id: "p",
    callsign: "T",
    level: 6,
    talents: [{ id, rank }],
    mechs: [
      {
        id: "m",
        name: "M",
        frame: "mf_standard_pattern_i_everest",
        loadouts: [{ systems: [], mounts: [] }],
      },
    ],
  });
  const of = (id: string, rank: number) =>
    (importCompcon(talent(id, rank)).sheets[0] as SheetData).counters!;
  it("appear at the right rank, with the rules the data leaves out", () => {
    expect(of("t_gunslinger", 2)).toEqual([]);
    expect(of("t_gunslinger", 3)).toMatchObject([
      { name: "Gunslinger Die", min: 1, max: 6, start: 6, rest: true },
    ]);
    expect([1, 2, 3].map((r) => of("t_leader", r)[0].start)).toEqual([3, 5, 6]);
    expect(of("t_duelist", 3)[0].scene).toBe(true);
  });
  it("respect a level in the data", () => {
    const raw = [{ id: "x", name: "X", level: 3, min: 1, max: 6 }];
    expect(readCounters(raw, "a", "", 2)).toEqual([]);
    expect(readCounters(raw, "a", "", 3)).toHaveLength(1);
  });
  const mine: Counter = { id: "c", name: "Kills", min: 0, max: 5, start: 1 };
  it("stay within their limits, last between scenes and reset on Full repair", () => {
    let u = setCounter(addCounter(pc, mine), mine, 9);
    expect(counterValue(u, mine)).toBe(5);
    const placed = applyCarried(base, { t: 1, ...carriedOf(u) });
    expect(counterValue(placed, mine)).toBe(5);
    expect(placed.custom).toEqual([mine]);
    u = fullRepair(u);
    expect(counterValue(u, mine)).toBe(1);
    expect(u.custom).toHaveLength(1);
  });
  it("two people can change two counters at once", () => {
    const a = { ...mine, id: "a" };
    const b = { ...mine, id: "b" };
    const mineNow = setCounter(pc, a, 3);
    const both = applyPatch(setCounter(pc, b, 4), diffUnit(pc, mineNow));
    expect(both.counters).toEqual({ a: 3, b: 4 });
  });
});

describe("rest and end of scene", () => {
  const sheet: SheetData = {
    mounts: [],
    systems: [],
    traits: [],
    bonuses: [],
    features: [],
    counters: [
      { id: "ctr_leader", name: "Leadership Dice", min: 0, max: 3, start: 3 },
      { id: "die", name: "Die", min: 1, max: 6, start: 6, rest: true },
      { id: "blade", name: "Blade", min: 0, max: 3, start: 0, scene: true },
    ],
  };
  const tired: Unit = {
    ...addEffect(pc, "Prone"),
    heat: 5,
    structure: 2,
    pilotHp: 1,
    pilotHpMax: 7,
    overshield: 4,
    counters: { ctr_leader: 0, die: 2, blade: 2 },
    marks: { a: "s", b: "r1" },
    gear: { w: { destroyed: true } },
  };
  it("rest clears heat and effects and spends repairs", () => {
    const plan = { ...NO_REPAIRS, hp: true, items: ["w"], structure: 1 };
    expect(repairCost(plan)).toBe(4);
    const u = rest(tired, sheet, plan);
    expect(u).toMatchObject({
      heat: 0,
      effects: [],
      hp: 10,
      structure: 3,
      repairs: 1,
      pilotHp: 5,
      counters: { ctr_leader: 1, blade: 2 },
      gear: { w: { destroyed: false } },
    });
    expect(undo(u)).toMatchObject({ heat: 5, repairs: 5, structure: 2 });
  });
  it("a destroyed mech comes back with 1 structure and 1 stress", () => {
    const u = rest({ ...tired, destroyed: true, structure: 0 }, sheet, {
      ...NO_REPAIRS,
      rebuild: true,
    });
    expect(u).toMatchObject({
      destroyed: false,
      structure: 1,
      stress: 1,
      hp: 10,
      repairs: 1,
    });
  });
  it("the end of a scene keeps damage and heat", () => {
    const u = endScene(tired, sheet);
    expect(u).toMatchObject({
      heat: 5,
      hp: 4,
      overshield: 0,
      marks: { b: "r1" },
      counters: { ctr_leader: 0, die: 2 },
    });
    expect(preview(tired, sheet, "scene")).toEqual([
      "Overshield 4 to 0",
      "Blade 2 to 0",
      "1/scene abilities are ready again",
    ]);
  });
});

it("lists what the sheet gives next to the common actions", () => {
  const sheet: SheetData = {
    mounts: [],
    traits: [],
    bonuses: [],
    features: [],
    systems: [{ id: "s", name: "Smoke", text: "Rules.", tags: [], uses: 3 }],
    actions: [{ name: "Throw smoke", type: "Quick", of: "s" }],
    core: {
      name: "Core",
      passive: "",
      activeName: "Go",
      activation: "Protocol",
      active: "Zoom.",
    },
  };
  const all = allActions(pc, sheet);
  expect(all.find((a) => a.name === "Throw smoke")).toMatchObject({
    from: "Smoke",
    text: "Rules.",
    item: { id: "s" },
  });
  expect(all.find((a) => a.id === "core")?.type).toBe("Protocol");
  expect(new Set(all.map((a) => a.id)).size).toBe(all.length);
});

it("units saved before any of this still load", () => {
  const { counters: _c, custom: _u, overcharge: _o, ...old } = base;
  const u = readUnit({ ...old, history: [{ label: "x", state: { hp: 3 } }] })!;
  expect(takeAction(startTurn(u), act("Boost")).turn?.quick).toBe(1);
  expect(overchargeCost(u)).toBe("1");
  expect(readUnit(undo(u))).toBeDefined();
});
