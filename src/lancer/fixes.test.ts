import { describe, expect, it } from "vitest";
import { commonActions, searchActions } from "./actions";
import { applyCarried, carriedOf } from "./carry";
import { findEffect, searchEffects } from "./effects";
import { importCompcon } from "./importer";
import { isMarked, toggleMark } from "./marks";
import { applyPatch, diffUnit } from "./patch";
import * as r from "./rules";
import { usesLeft, traumaChoices } from "./trauma";
import { blankUnit, change, readUnit, undo, Unit } from "./unit";

const mech = (p: Partial<Unit> = {}): Unit => ({
  ...blankUnit(),
  kind: "pc",
  link: "a-1",
  structure: 4,
  structureMax: 4,
  stress: 4,
  stressMax: 4,
  heatMax: 6,
  ...p,
});
const check = (dice: number, remaining: number) =>
  ({ id: "c", type: "structure", dice, remaining }) as const;

describe("destroyed", () => {
  it("a crushing hit destroys a mech that still has structure", () => {
    const u = mech({ structure: 2, checks: [check(2, 2)] });
    expect(r.readCheck(u.checks[0], [1, 1]).next).toBe("destroyed");
    const dead = r.destroy(u);
    expect(r.isDestroyed(dead)).toBe(true);
    expect(dead.structure).toBe(2);
    expect(r.isDestroyed(undo(dead))).toBe(false);
    expect(r.isDestroyed(r.undestroy(dead))).toBe(false);
    expect(r.isDestroyed(r.fullRepair(dead))).toBe(false);
    expect(applyCarried(mech(), { t: 1, ...carriedOf(dead) }).destroyed).toBe(
      true,
    );
  });
  it("a direct hit depends on the structure left", () => {
    expect(r.readCheck(check(1, 3), [1]).status).toBe("Stunned");
    expect(r.readCheck(check(2, 2), [1, 4]).next).toBe("hull");
    expect(r.readCheck(check(3, 1), [1, 4, 5]).next).toBe("destroyed");
  });
  it("bringing back a mech at 0 structure leaves it standing", () => {
    const u = r.undestroy(mech({ structure: 0, hp: 0 }));
    expect([u.structure, u.hp, r.isDestroyed(u)]).toEqual([1, 1, false]);
  });
  it("a stopped meltdown stays stopped until stress runs out again", () => {
    const melting = r.applyDamage(mech({ stress: 1, heat: 6 }), {
      damage: 0,
      heat: 1,
      burn: 0,
    });
    expect(r.isMeltingDown(melting)).toBe(true);
    const safe = r.stopMeltdown(melting);
    expect(r.isMeltingDown(safe)).toBe(false);
    expect(r.isMeltingDown(undo(safe))).toBe(true);
  });
  it("loads units saved before these fields existed", () => {
    const old = JSON.parse(JSON.stringify(change(mech(), "x", { hp: 3 })));
    for (const k of ["destroyed", "meltdown", "picks", "marks", "reveal"]) {
      delete old[k];
      delete old.history[0].state[k];
    }
    const u = readUnit(old)!;
    expect(u).toMatchObject({ destroyed: false, picks: {}, reveal: {} });
    expect(undo(u).hp).toBe(10);
  });
});

const pack = {
  id: "p",
  name: "Made-up pack",
  version: "1",
  data: {
    frames: [
      {
        id: "mf_paper_tiger",
        name: "Paper Tiger",
        stats: { hp: 9, heatcap: 5, structure: 4, stress: 4, size: 1 },
        traits: [],
        core_system: { name: "Fold", active_name: "Crease" },
      },
    ],
    systems: [
      {
        id: "ms_spare_parts",
        name: "Spare Parts",
        tags: [{ id: "tg_indestructible" }],
        effect:
          "You may choose to ignore weapon destruction from System Trauma. This can only be used once before each Full Repair.",
      },
    ],
  },
};
const pilot = {
  id: "pilot123456",
  callsign: "ORIGAMI",
  level: 6,
  core_bonuses: ["cb_overpower_caliber", "cb_homemade"],
  talents: [null, { id: "t_homemade", rank: 2 }],
  mechs: [
    {
      id: "mech1234567",
      name: "One",
      frame: "mf_paper_tiger",
      loadouts: [
        {
          systems: [
            null,
            { id: "ms_spare_parts", instanceId: "spare-parts-1" },
            { id: "ms_unheard_of" },
          ],
          mounts: [
            null,
            {
              mount_type: "Main/Aux",
              bonus_effects: ["cb_overpower_caliber"],
              slots: [
                {
                  weapon: {
                    id: "mw_assault_rifle",
                    instanceId: "rifle-1234",
                    mod: { id: "wm_thermal_charge" },
                  },
                },
                {
                  weapon: { id: "mw_tactical_knife", instanceId: "knife-1234" },
                },
              ],
            },
            {
              mount_type: "Heavy",
              bonus_effects: [{ id: "cb_auto_stabilizing_hardpoints" }],
              slots: [{ weapon: { id: "mw_unheard_of", mod: { id: "wm_x" } } }],
            },
          ],
        },
      ],
    },
    { name: "Two", frame: null, loadouts: null },
  ],
};

describe("content packs and homebrew", () => {
  it("imports what it can and lists the rest", () => {
    const { units, warnings, sheets } = importCompcon(pilot);
    expect(units).toHaveLength(2);
    expect(warnings[0]).toContain("mf_paper_tiger");
    for (const name of ["Unheard Of", "Homemade", "X", "Spare Parts"])
      expect(warnings.join()).toContain(name);
    expect(warnings.join()).toContain("Content packs");
    expect(sheets[0].mounts[1].items[0].name).toBe("Unheard Of");
  });
  it("fills gaps from a loaded pack", () => {
    const { units, sheets, warnings } = importCompcon(pilot, [pack]);
    // 9 + grit 3
    expect(units[0]).toMatchObject({ hpMax: 12, detail: "One / Paper Tiger" });
    expect(warnings[0]).not.toContain("Spare Parts");
    expect(sheets[0].systems[0]).toMatchObject({ uses: 1, fixed: true });
  });
  it("puts mods and bonuses on what they change", () => {
    const [sheet] = importCompcon(pilot, [pack]).sheets;
    const [rifle] = sheet.mounts[0].items;
    expect(rifle.mods?.[0]).toMatchObject({ name: "Thermal Charge" });
    const at = (id: string) => sheet.bonuses.find((b) => b.id === id);
    // Two weapons on the mount, so the player still has to choose.
    expect(at("cb_overpower_caliber")).toMatchObject({
      pick: "weapon",
      once: "round",
      at: "m0",
    });
    expect(at("cb_auto_stabilizing_hardpoints")).toMatchObject({
      pick: "mount",
      at: "m1",
    });
    expect(sheet.bonuses).toHaveLength(3);
  });
});

describe("system trauma", () => {
  const { units, sheets } = importCompcon(pilot, [pack]);
  const [u, sheet] = [units[0], sheets[0]];
  it("offers mounts and systems, but not indestructible ones", () => {
    const { weapons, systems, guard } = traumaChoices(u, sheet);
    expect(weapons.map((w) => w.ids.length)).toEqual([2, 1]);
    expect(systems.map((s) => s.label)).toEqual(["Unheard Of"]);
    expect(guard?.name).toBe("Spare Parts");
    expect(usesLeft({ ...u, limited: 2 }, guard!, 2)).toBe(1);
  });
  it("skips what is destroyed and guards already used", () => {
    const hit = r.breakItems(u, "c", "Main", ["rifle-12", "knife-12"]);
    const after = {
      ...hit,
      gear: { ...hit.gear, [sheet.systems[0].id]: { used: 1 } },
    };
    const { weapons, guard } = traumaChoices(after, sheet);
    expect(weapons).toHaveLength(1);
    expect(guard).toBeUndefined();
  });
});

describe("marks", () => {
  it("clear on the next round and return with Back", () => {
    const u = toggleMark(mech(), "cb", "Caliber", "round", 2);
    expect(isMarked(u, "cb", "round", 2)).toBe(true);
    expect(isMarked(u, "cb", "round", 3)).toBe(false);
    expect(
      isMarked(toggleMark(u, "cb", "x", "round", 2), "cb", "round", 2),
    ).toBe(false);
  });
  it("per-turn marks clear when the next turn starts", () => {
    const u = toggleMark(r.startTurn(mech()), "x", "X", "turn", 1);
    expect(isMarked(r.endTurn(u), "x", "turn", 1)).toBe(true);
    expect(isMarked(r.startTurn(r.endTurn(u)), "x", "turn", 1)).toBe(false);
  });
});

describe("patches", () => {
  const base = mech({
    gear: { a: { used: 1 } },
    effects: [{ id: "e", name: "Prone" }],
  });
  const both = (mine: (u: Unit) => Unit, theirs: (u: Unit) => Unit) =>
    applyPatch(theirs(base), diffUnit(base, mine(base)));
  it("keeps both people's changes", () => {
    const u = both(
      (x) => r.addEffect(r.editGear(x, "b", "B", { spent: true }), "Stunned"),
      (x) => r.editGear(change(x, "HP", { hp: 4 }), "a", "A", { used: 2 }),
    );
    expect(u.hp).toBe(4);
    expect(u.gear).toEqual({ a: { used: 2 }, b: { spent: true } });
    expect(u.effects.map((e) => e.name)).toEqual(["Prone", "Stunned"]);
    expect(undo(u).hp).toBe(4);
  });
  it("removes, undoes and matches a plain edit", () => {
    expect(
      both(
        (x) => r.removeEffect(x, "e"),
        (x) => x,
      ).effects,
    ).toEqual([]);
    const hurt = change(base, "HP", { hp: 1 });
    expect(applyPatch(hurt, diffUnit(hurt, undo(hurt))).hp).toBe(10);
    const round = r.reopenRound(r.endRound(base));
    expect(
      applyPatch(r.endRound(base), diffUnit(r.endRound(base), round)),
    ).toEqual(round);
  });
});

describe("effects and actions", () => {
  it("finds effects despite typos, and knows Blinded", () => {
    expect(searchEffects("impared")[0].name).toBe("Impaired");
    expect(findEffect("blinded")).toMatchObject({ turns: 1 });
  });
  it("offers an NPC's special effects by name", () => {
    const { sheets } = importCompcon({
      name: "W",
      class: { data: { name: "Hexer" } },
      tier: 2,
      combat_data: { stats: { max: { hp: 5 } } },
      features: [
        null,
        {
          id: "npcf_x",
          data: {
            id: "npcf_x",
            name: "Leash",
            type: "Tech",
            tags: [{ id: "tg_recharge", val: 6 }, { id: "tg_npc_system" }],
            actions: [
              {
                name: "Leash",
                activation: "Quick Tech",
                add_special: [
                  { attribute: "Leashed", detail: "Take {2/3/4}." },
                ],
              },
            ],
          },
        },
      ],
    });
    expect(sheets[0].effects).toEqual([{ name: "Leashed", text: "Take 3." }]);
    expect(sheets[0].features[0]).toMatchObject({
      act: "Quick Tech",
      target: "system",
      on: 6,
    });
  });
  it("lists one version of each action, fitting the unit", () => {
    for (const kind of ["pc", "npc"] as const) {
      const names = commonActions({ kind }).map((a) => a.name);
      expect(new Set(names).size).toBe(names.length);
      expect(names).toEqual(expect.arrayContaining(["Ram", "Stabilize"]));
    }
    const npc = commonActions({ kind: "npc" });
    expect(npc.map((a) => a.name)).not.toContain("Overcharge");
    expect(npc.map((a) => a.name)).not.toContain("Brace");
    expect(npc.find((a) => a.name === "Stabilize")?.text).toContain("NPC");
    const mechs = commonActions({ kind: "pc" }).map((a) => a.name);
    expect(mechs).not.toContain("Jockey");
    expect(commonActions({ kind: "pc" }, "pilot").map((a) => a.name)).toContain(
      "Jockey",
    );
    expect(searchActions(npc, "gra")[0].name).toBe("Grapple");
  });
});
