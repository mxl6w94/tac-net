import { expect, it } from "vitest";
import { eventually } from "./room";
import { openSheet, popOut, put, room, useRoom } from "./setup";

useRoom();

const sheet = {
  pilot: {
    name: "Kes",
    player: "",
    background: "",
    level: 4,
    grit: 2,
    hp: 8,
    armor: 0,
    evasion: 10,
    edef: 10,
    speed: 4,
    gear: [],
    skills: [],
    talents: [
      { name: "Shooter", rank: 3, ranks: [{ name: "I", text: "Rules." }] },
    ],
  },
  mounts: [
    {
      name: "Main",
      items: [
        {
          id: "w1",
          name: "Test Cannon",
          tags: [],
          text: "",
          reload: "loading",
          stats: "Range 10 · 1d6 Kinetic",
        },
      ],
    },
  ],
  systems: [
    { id: "s1", name: "Smoke", tags: [], text: "Smoke rules.", uses: 2 },
  ],
  traits: [],
  bonuses: [],
  features: [],
  counters: [
    {
      id: "die",
      name: "Shooter Die",
      min: 1,
      max: 6,
      start: 6,
      of: "Shooter",
      rest: true,
    },
  ],
  actions: [{ name: "Throw Smoke", type: "Quick", of: "s1" }],
};
const pc = {
  kind: "pc",
  sheet: "p",
  heatMax: 6,
  stress: 4,
  stressMax: 4,
  structure: 4,
  structureMax: 4,
  repairs: 3,
  repairsMax: 3,
} as const;

it("a whole turn from the token menu", async () => {
  room.scene = { "com.tac-net/sheet/p": sheet };
  await put("Kestrel", pc);
  const ana = await room.join("ana", "PLAYER");
  const gm = await room.join("gm", "GM");
  const panel = await gm.open("panel");
  const menu = await ana.menu("Kestrel");
  const unit = () => room.unit("Kestrel");
  await menu.getByRole("button", { name: "Start turn" }).click();
  await menu.getByRole("button", { name: "Overcharge: 1 heat" }).click();
  await eventually(() => unit().heat === 1);
  await panel.getByText("Kestrel: Overcharge").waitFor();
  await menu.getByText("Already overcharged this turn.").waitFor();

  await menu.getByRole("button", { name: "Actions" }).click();
  await menu.locator("summary", { hasText: "Skirmish" }).click();
  await menu.getByRole("button", { name: "Skirmish with Test Cannon" }).click();
  await menu.getByRole("button", { name: "Roll d20" }).click();
  await panel.getByText("Kestrel: Test Cannon").waitFor();
  await menu.getByRole("button", { name: "Close roller" }).click();
  await eventually(() => unit().gear.w1?.spent === true);
  await menu.getByRole("button", { name: "Quick 1: used" }).waitFor();

  await menu.locator("summary", { hasText: "Throw Smoke" }).click();
  await menu.getByRole("button", { name: "Use: Throw Smoke" }).click();
  await eventually(() => unit().gear.s1?.used === 1);
  // A full action now breaks the rules: it warns but still works.
  await menu.locator("summary", { hasText: "Stabilize" }).click();
  await menu.getByLabel(/Clear all heat/).check();
  await menu.getByLabel(/Reload all/).check();
  await menu.getByRole("button", { name: "Stabilize", exact: true }).click();
  await eventually(() => unit().heat === 0 && unit().gear.w1.spent === false);
  await menu.getByText("more actions than allowed").waitFor();
  await menu.getByRole("button", { name: "Undo" }).click();
  await eventually(() => unit().heat === 1);

  await menu.getByRole("button", { name: "End turn" }).click();
  await menu.getByRole("button", { name: "Acted" }).waitFor();
  expect(await menu.locator(".pips").count()).toBe(0);
  await panel.getByRole("button", { name: "Next round" }).click();
  await menu.getByRole("button", { name: "Start turn" }).click();
  await menu.getByRole("button", { name: "Quick 1: available" }).waitFor();
  await menu.getByRole("button", { name: "Overcharge: 1d3 heat" }).waitFor();
});

it("counters, in the pop-out too, follow the pilot to the next scene", async () => {
  room.scene = { "com.tac-net/sheet/p": sheet };
  await put("Kestrel", { ...pc, link: "p-m" });
  const ana = await room.join("ana", "PLAYER");
  await room.join("gm", "GM");
  const s = await openSheet(ana);
  await s.getByRole("button", { name: "Pilot", exact: true }).click();
  await s.getByLabel("Shooter Die down").click();
  await eventually(() => room.unit("Kestrel").counters.die === 5);
  // This removes the window the button is in, so do not wait for the click.
  await s
    .getByRole("button", { name: "Close sheet" })
    .evaluate((b: HTMLElement) => void setTimeout(() => b.click()));
  await eventually(
    () => !ana.page.frame({ name: "popover:com.tac-net/sheet" }),
  );
  const pop = await popOut(ana);
  await pop.getByRole("button", { name: "Combat" }).click();
  await pop.getByRole("button", { name: "Add a counter" }).click();
  await pop.getByLabel("Counter name").fill("Kills");
  await pop.getByRole("button", { name: "Add", exact: true }).click();
  await pop.getByLabel("Kills up").click();
  await pop.getByLabel("Kills up").click();
  await eventually(
    () => Object.values(room.unit("Kestrel").counters).sort().join() === "2,5",
  );
  await eventually(() => JSON.stringify(room.meta).includes("Kills"));
  await room.newScene();
  await put("Kestrel", { ...pc, link: "p-m" });
  await eventually(() => room.unit("Kestrel").custom?.[0]?.name === "Kills");
  expect(Object.values(room.unit("Kestrel").counters).sort()).toEqual([2, 5]);
});

it("rest shows what it will do first, and can be undone", async () => {
  room.scene = { "com.tac-net/sheet/p": sheet };
  await put("Kestrel", { ...pc, hp: 3, heat: 4, counters: { die: 2 } });
  const ana = await room.join("ana", "PLAYER");
  const menu = await ana.menu("Kestrel");
  await menu.getByRole("button", { name: "Stats", exact: true }).click();
  await menu.getByRole("button", { name: "Rest (Beta)" }).click();
  await menu.getByLabel("Full HP (1)").check();
  const text = await menu.getByRole("alertdialog").innerText();
  for (const line of [
    "HP 3 to 10",
    "Heat 4 to 0",
    "Repairs 3 to 2",
    "Shooter Die 2 to 6",
  ])
    expect(text).toContain(line);
  expect(room.unit("Kestrel").hp).toBe(3);
  await menu.getByRole("button", { name: "Rest", exact: true }).click();
  await eventually(() => room.unit("Kestrel").hp === 10);
  await menu.getByRole("button", { name: "Undo" }).click();
  await eventually(() => room.unit("Kestrel").heat === 4);
});

it("players cannot see or use an unrevealed NPC's own actions", async () => {
  room.scene = {
    "com.tac-net/sheet/n": {
      mounts: [],
      systems: [],
      traits: [],
      bonuses: [],
      features: [
        {
          id: "f",
          name: "Tear Apart",
          kind: "Tech",
          tags: [],
          text: "Secret.",
        },
      ],
      actions: [{ name: "Tear Apart", type: "Quick Tech", of: "f" }],
    },
  };
  await put("Witch", { kind: "npc", sheet: "n", started: 1 });
  const ana = await room.join("ana", "PLAYER");
  const menu = await ana.menu("Witch");
  await menu.getByRole("button", { name: "Actions" }).click();
  await menu.locator("summary", { hasText: "Skirmish" }).click();
  expect(await menu.locator("body").innerText()).not.toMatch(
    /Tear|Secret|This turn/,
  );
  expect(await menu.getByRole("button", { name: /^Use/ }).count()).toBe(0);
});
