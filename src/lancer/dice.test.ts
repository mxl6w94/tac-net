import { describe, expect, it } from "vitest";
import { attackRequest, attacksOf, checkRequest } from "./attacks";
import {
  accuracyBonus,
  accuracyDice,
  blankTerms,
  describeTerms,
  readFormula,
  rollTerms,
  totalOf,
} from "./dice";
import { importCompcon } from "./importer";
import { forOthers, LogEntry, readEntry } from "./log";
import { SheetData } from "./sheetTypes";
import { blankUnit, Unit } from "./unit";

/** Dice that land on these numbers, in order. */
const fixed = (sides: number, ...rolls: number[]) => {
  let i = 0;
  return () => (rolls[i++] - 1) / sides + 0.001;
};
const sheet: SheetData = {
  mounts: [],
  systems: [],
  traits: [],
  bonuses: [],
  features: [],
};
const pc: Unit = { ...blankUnit(), kind: "pc", techAttack: 2, hull: 3 };

describe("dice", () => {
  it("reads formulas and refuses anything else", () => {
    expect(readFormula("2d6 + d3 - 1")).toEqual({
      dice: [
        { count: 2, sides: 6 },
        { count: 1, sides: 3 },
      ],
      plus: -1,
    });
    for (const bad of ["", "x", "2d", "d1", "0d6", "99d6", "1d6++2", "N/A"])
      expect(readFormula(bad), bad).toBeUndefined();
  });
  it("only the highest accuracy or difficulty die counts", () => {
    expect(accuracyDice(-3).rolls).toHaveLength(3);
    expect(accuracyBonus(3, [2, 5, 1])).toBe(5);
    expect(accuracyBonus(-2, [2, 4])).toBe(-4);
    expect(accuracyBonus(0, [])).toBe(0);
  });
  it("a critical hit rolls every die twice and keeps the highest", () => {
    const f = readFormula("2d6+3")!;
    const terms = rollTerms(blankTerms(f, true), fixed(6, 1, 6, 4, 4));
    expect(terms[0].rolls).toEqual([1, 6, 4, 4]);
    expect(totalOf(terms, f.plus)).toBe(13);
    expect(describeTerms(terms, 3)).toBe("4d6: (1), 6, 4, (4) +3");
  });
  it("every face comes up", () => {
    const seen = new Set(
      Array.from(
        { length: 2000 },
        () => rollTerms([{ sides: 20, keep: 1, rolls: [0] }])[0].rolls[0],
      ),
    );
    expect(Math.min(...seen)).toBe(1);
    expect(Math.max(...seen)).toBe(20);
    expect(seen.size).toBe(20);
  });
});

describe("rolls from the sheet", () => {
  const weapon = { id: "w", name: "Test Gun", tags: [], text: "" };
  it("suggests modifiers as switches", () => {
    const unit: Unit = {
      ...pc,
      effects: [
        { id: "1", name: "Impaired" },
        { id: "2", name: "Engaged" },
      ],
    };
    const on = (type: "melee" | "ranged") =>
      attackRequest(unit, "u", sheet, weapon, { type, acc: 1 }, 1)
        .mods.filter((m) => m.on)
        .map((m) => `${m.label} ${m.acc}`);
    expect(on("ranged")).toEqual(["Accurate 1", "Impaired -1", "Engaged -1"]);
    expect(on("melee")).toEqual(["Accurate 1", "Impaired -1"]);
    expect(checkRequest(unit, "u", sheet, "hull")).toMatchObject({
      bonus: 3,
      mods: [{ label: "Impaired", acc: -1, on: true }],
    });
  });
  it("offers bonus damage from a core bonus on this weapon, once a round", () => {
    const withBonus: SheetData = {
      ...sheet,
      mounts: [{ name: "Main", items: [weapon] }],
      bonuses: [
        {
          id: "cb",
          name: "Big Shot",
          pick: "weapon",
          once: "round",
          text: "Choose one weapon. 1/round it deals +1d6 bonus damage on hit.",
        },
      ],
    };
    const attack = {
      type: "ranged" as const,
      damage: [{ dice: "1d6", type: "energy" as const }],
    };
    const ask = (u: Unit) =>
      attackRequest(u, "u", withBonus, weapon, attack, 2).extra!;
    expect(ask(pc)).toEqual([]);
    const placed = { ...pc, picks: { cb: "w" } };
    expect(ask(placed)[0]).toMatchObject({ dice: "1d6", type: "energy" });
    expect(ask({ ...placed, marks: { cb: "r2" } })[0].label).toContain("used");
  });
  it("NPCs and tech attacks do not crit", () => {
    const go = (u: Unit, type: "ranged" | "tech") =>
      attackRequest(u, "u", sheet, weapon, { type }, 1);
    expect(go(pc, "ranged").noCrit).toBe(false);
    expect(go(pc, "tech")).toMatchObject({ noCrit: true, bonus: 2 });
    expect(go(blankUnit(), "ranged").noCrit).toBe(true);
  });
  it("still finds the attack on a sheet from before 0.6", () => {
    expect(
      attacksOf({
        ...weapon,
        stats:
          "Range 10, Blast 1 · 6 Explosive, 2 Burn · Attack +2 · +1 accuracy",
        tags: ["Armor-Piercing (AP)"],
      }),
    ).toEqual([
      {
        type: "ranged",
        bonus: 2,
        acc: 1,
        ap: true,
        damage: [
          { dice: "6", type: "explosive" },
          { dice: "2", type: "burn" },
        ],
      },
    ]);
    expect(attacksOf({ ...weapon, stats: "Threat 1" })[0].type).toBe("melee");
    expect(attacksOf(weapon)).toEqual([]);
  });
  it("reads every attack of an imported pilot", () => {
    const { sheets } = importCompcon({
      id: "p1",
      callsign: "TEST",
      level: 2,
      mechs: [
        {
          id: "m1",
          name: "One",
          frame: "mf_standard_pattern_i_everest",
          loadouts: [
            {
              systems: [
                { id: "ms_pattern_a_smoke_charges" },
                { id: "ms_pattern_b_hex_charges" },
              ],
              mounts: [
                {
                  mount_type: "Main",
                  slots: [{ weapon: { id: "mw_assault_rifle" } }],
                },
              ],
            },
          ],
        },
      ],
    });
    const [s] = sheets as SheetData[];
    expect(s.mounts[0].items[0].attacks).toMatchObject([
      { type: "ranged", damage: [{ dice: "1d6", type: "kinetic" }] },
    ]);
    // The data says 3d6 for the mine, but the book and the rules text say 2d6.
    expect(s.systems[1].attacks!.map((a) => a.damage?.[0].dice)).toEqual([
      "1d6",
      "2d6",
    ]);
  });
});

describe("what others see of a roll", () => {
  const entry: LogEntry = {
    id: "1",
    t: 1,
    who: "GM",
    unit: "Witch",
    title: "Tear Down",
    kind: "tech",
    total: 17,
    detail: "d20: 13 +4",
  };
  const npc = blankUnit();
  it("what an unrevealed NPC used, but not the numbers behind the total", () => {
    const used = {
      ...entry,
      stats: "Range 5 · Attack +4 · Smart",
      text: "Hurts.",
    };
    const seen = forOthers(used, npc)!;
    expect(seen).toMatchObject({
      total: 17,
      title: "Tear Down",
      stats: "Range 5 · Smart",
      text: "Hurts.",
    });
    expect(JSON.stringify(seen)).not.toMatch(/d20|\+4/);
    const quiet = { ...used, kind: "use" as const };
    expect(forOthers(quiet, npc)?.title).toBe("Tear Down");
    expect(forOthers(quiet, { ...npc, hidden: true })).toBeUndefined();
    expect(forOthers({ ...entry, kind: "recharge" }, npc)).toBeUndefined();
    expect(forOthers(entry, { ...npc, hidden: true })!.unit).toBe("An enemy");
    expect(forOthers(entry, { ...npc, reveal: { features: true } })).toBe(
      entry,
    );
    expect(forOthers(entry, pc)).toBe(entry);
    expect(forOthers({ ...entry, secret: true }, pc)).toBeUndefined();
  });
  it("ignores messages that make no sense", () => {
    for (const bad of [undefined, null, 4, "x", {}, { id: 1, total: 2 }])
      expect(readEntry(bad)).toBeUndefined();
    expect(
      readEntry({ ...entry, detail: "x".repeat(9999) })!.detail,
    ).toHaveLength(600);
  });
});
