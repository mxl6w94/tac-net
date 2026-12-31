import { expect, it } from "vitest";
import { eventually } from "./room";
import { openSheet, room, useRoom } from "./setup";

useRoom();

/** What version 0.4.1 saved: none of the fields added since. */
const saved = {
  name: "Oldtimer",
  detail: "Rust / Everest",
  kind: "pc",
  link: "p-m",
  sheet: "p-m",
  hp: 7,
  hpMax: 14,
  heat: 2,
  heatMax: 6,
  structure: 3,
  structureMax: 4,
  stress: 4,
  stressMax: 4,
  armor: 0,
  overshield: 0,
  burn: 0,
  repairs: 4,
  repairsMax: 5,
  pilotHp: 6,
  pilotHpMax: 6,
  gear: { w1: { spent: true } },
  coreSpent: false,
  reserves: [],
  effects: [],
  resist: [],
  checks: [],
  activations: 1,
  acted: 0,
  started: 2,
  ended: 2,
  evasion: 8,
  edef: 8,
  speed: 4,
  save: 10,
  sensors: 10,
  hull: 0,
  agi: 0,
  sys: 0,
  eng: 0,
  techAttack: 0,
  limited: 0,
  size: 1,
  hidden: false,
  history: [
    {
      label: "HP 9 to 7",
      state: {
        hp: 9,
        hpMax: 14,
        heat: 2,
        heatMax: 6,
        structure: 3,
        structureMax: 4,
        stress: 4,
        stressMax: 4,
        armor: 0,
        overshield: 0,
        burn: 0,
        repairs: 4,
        repairsMax: 5,
        pilotHp: 6,
        pilotHpMax: 6,
        gear: {},
        coreSpent: false,
        reserves: [],
        effects: [],
        resist: [],
        checks: [],
      },
    },
  ],
};
const item = (id: string, name: string, more = {}) => ({
  id,
  name,
  tags: [],
  text: "Rules.",
  ...more,
});
const sheet = {
  pilot: {
    name: "Old",
    player: "",
    background: "",
    level: 1,
    grit: 1,
    hp: 6,
    armor: 0,
    evasion: 10,
    edef: 10,
    speed: 4,
    skills: [{ name: "Survive", bonus: 2, text: "" }],
    talents: [
      { name: "Gunslinger", rank: 3, ranks: [{ name: "I", text: "x" }] },
    ],
    gear: [],
  },
  mounts: [
    {
      name: "Main",
      items: [
        item("w1", "Rifle", {
          reload: "loading",
          stats: "Range 10 · 1d6 Kinetic",
        }),
      ],
    },
  ],
  systems: [item("s1", "Smoke", { uses: 2 })],
  traits: [{ name: "Tough", text: "Is tough." }],
  bonuses: [{ name: "Big Gun", text: "Choose one weapon." }],
  features: [],
};

it("tokens, sheets and carried pilots from 0.4.1 still load", async () => {
  room.scene = { "com.tac-net/sheet/p-m": sheet };
  room.meta = {
    "com.tac-net/pilot/p-m": {
      t: 1,
      hp: 5,
      heat: 2,
      structure: 3,
      stress: 4,
      overshield: 0,
      burn: 0,
      repairs: 4,
      pilotHp: 6,
      gear: { w1: { spent: true } },
    },
  };
  await room.token("t", { metadata: { "com.tac-net/unit": saved } });
  const gm = await room.join("gm", "GM");
  // The room remembers the pilot as more hurt than the token.
  await eventually(() => gm.labels("t").includes("5/14"));
  const s = await openSheet(gm);
  await s.getByRole("button", { name: "Mech gear" }).click();
  await s.getByText("Unloaded").waitFor();
  await s.getByText("Big Gun").waitFor();
  await s.getByRole("button", { name: "Pilot", exact: true }).click();
  await s.getByText("Gunslinger").first().waitFor();
  await s.getByRole("button", { name: "Combat" }).click();
  await s.getByRole("button", { name: "Undo" }).click();
  await s.getByRole("button", { name: "Undo" }).click();
  await eventually(() => room.unit("t").hp === 9);
  await s.getByLabel("Structure down").click();
  await s.getByLabel("Die 1").fill("3");
  await s.getByLabel("Die 2").fill("4");
  await s.getByLabel("System Trauma die").fill("5");
  await s.getByRole("button", { name: "Smoke" }).click();
  await eventually(() => room.unit("t").gear.s1?.destroyed === true);
});

it("the demo page works", async () => {
  const gm = await room.join("gm", "GM");
  const page = await gm.context.newPage();
  await page.goto(room.url + "demo.html");
  await page.getByLabel("HP down").click();
  await page.getByRole("button", { name: "View: GM" }).click();
  await page.locator("svg g").nth(2).click();
  expect(await page.locator("body").innerText()).not.toContain("15/15");
});
