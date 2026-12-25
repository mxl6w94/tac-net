import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { importCompcon } from "./importer";

const v2Pilot = {
  id: "p",
  level: 3,
  callsign: "TEST",
  mechSkills: [2, 1, 0, 1],
  core_bonuses: [],
  mechs: [
    {
      name: "Everest",
      frame: "mf_standard_pattern_i_everest",
      current_hp: 5,
      current_structure: 3,
      loadouts: [{ systems: [{ id: "ms_personalizations" }] }],
    },
  ],
};

describe("importCompcon", () => {
  it("calculates v2 pilot maximums and keeps current values", () => {
    const { units, warnings } = importCompcon(v2Pilot);
    // Everest 10 + grit 2 + hull 4 + personalizations 2
    expect(units[0]).toMatchObject({
      name: "TEST",
      hpMax: 18,
      hp: 5,
      heatMax: 7,
      structure: 3,
      structureMax: 4,
      evasion: 9,
    });
    expect(warnings).toEqual([]);
  });
  it("warns instead of guessing at an unknown frame", () => {
    const p = structuredClone(v2Pilot);
    p.mechs[0].frame = "mf_homebrew";
    expect(importCompcon(p).warnings[0]).toContain("mf_homebrew");
  });
  const npc = (structure: number) => ({
    name: "Vet",
    class: { id: "c", data: { name: "Rainmaker" } },
    tier: 1,
    combat_data: { stats: { max: { hp: 10, structure, stress: 1 } } },
    features: [
      {
        data: {
          bonuses: [
            { id: "structure", val: 1 },
            { id: "stress", val: 1 },
          ],
        },
      },
    ],
  });
  it("adds template structure and stress missing from the totals", () => {
    expect(importCompcon(npc(1)).units[0]).toMatchObject({
      structure: 2,
      structureMax: 2,
      stress: 2,
      stressMax: 2,
      activations: 1,
    });
  });
  it("does not add the bonus twice when the total has it", () => {
    expect(importCompcon(npc(2)).units[0].structureMax).toBe(2);
  });
  it("rejects other JSON", () => {
    expect(() => importCompcon({ hello: 1 })).toThrow("Not a COMP/CON");
    expect(() => importCompcon(null)).toThrow("Not a COMP/CON");
  });
});

// Real campaign exports. Kept out of the repo; skipped when TACNET_SAMPLES is not set.
const root = process.env.TACNET_SAMPLES;
describe.skipIf(!root)("real exports", () => {
  const files = (root ?? "")
    .split(";")
    .filter((d) => d && existsSync(d))
    .flatMap((d) =>
      readdirSync(d)
        .filter((f) => f.endsWith(".json"))
        .map((f) => join(d, f)),
    );
  it.each(files)("%s", (file) => {
    const { units, warnings } = importCompcon(
      JSON.parse(readFileSync(file, "utf8")),
    );
    for (const u of units) {
      console.log(
        `${u.name} | ${u.detail} | HP ${u.hp}/${u.hpMax} heat ${u.heat}/${u.heatMax} str ${u.structure}/${u.structureMax} stress ${u.stress}/${u.stressMax} armor ${u.armor} ev ${u.evasion} ed ${u.edef} spd ${u.speed} act ${u.activations}`,
      );
      expect(u.hpMax).toBeGreaterThan(0);
      expect(u.hp).toBeLessThanOrEqual(u.hpMax);
    }
    expect(units.length).toBeGreaterThan(0);
    // v2 files do not describe expansion systems, so those may ask for a manual check.
    if (!file.includes("_v2")) expect(warnings).toEqual([]);
    expect(warnings.join()).not.toContain("unknown frame");
  });
});
