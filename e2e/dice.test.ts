import { expect, it } from "vitest";
import { eventually } from "./room";
import { openSheet, popOut, put, room, useRoom } from "./setup";

useRoom();

const gun = {
  id: "w1",
  name: "Test Rifle",
  tags: ["Reliable 2"],
  text: "",
  stats: "Range 10 · 1d6+2 Kinetic",
};
const base = { mounts: [], systems: [], traits: [], bonuses: [], features: [] };
const sheets = {
  "com.tac-net/sheet/p": {
    ...base,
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
      talents: [],
      gear: [],
      skills: [{ name: "Stay Calm", bonus: 4, text: "" }],
    },
    mounts: [{ name: "Main", items: [gun] }],
  },
  "com.tac-net/sheet/n": {
    ...base,
    features: [
      {
        id: "f",
        name: "Tear Apart",
        kind: "Weapon",
        tags: [],
        text: "",
        stats: "Range 5 · 4 Energy · Attack +3",
      },
    ],
  },
};

it("attack, critical hit, damage, then the target's damage tab", async () => {
  room.scene = sheets;
  await put("Kestrel", { kind: "pc", sheet: "p" });
  await put("Witch", { kind: "npc", sheet: "n", hp: 12, hpMax: 12, armor: 1 });
  const ana = await room.join("ana", "PLAYER");
  const gm = await room.join("gm", "GM");
  const panel = await gm.open("panel");
  const s = await openSheet(ana);
  await s.getByRole("tab", { name: "Kestrel" }).click();
  await s.getByRole("button", { name: "Mech gear" }).click();
  await s.getByRole("button", { name: "Attack: Test Rifle" }).click();
  await s.getByLabel(/Target has Lock On/).check();
  // Real dice, typed in.
  await s.getByLabel("d20 1").fill("15");
  await s.getByLabel("Accuracy die 1").fill("4");
  await s.getByRole("button", { name: "Send 21" }).click();
  await s.getByText("Critical hit!").waitFor();
  await s.getByRole("button", { name: "Roll damage" }).click();
  const dice = s.getByLabel(/1d6\+2 kinetic die/);
  expect(await dice.count()).toBe(2);
  await dice.nth(0).fill("2");
  await dice.nth(1).fill("5");
  await s.getByRole("button", { name: "Send typed dice" }).click();

  // Everyone has it, with every die.
  await panel.getByText("Critical hit: 7 kinetic").waitFor();
  const log = await panel.getByRole("log").innerText();
  expect(log).toContain("d20: 15 +2");
  expect(log).toContain("Target has Lock On");
  expect(log).toContain("2d6: (2), 5 +2 kinetic");
  await eventually(() =>
    gm.notices.some((n) => /Kestrel: Test Rifle, 21/.test(JSON.stringify(n))),
  );

  const menu = await gm.menu("Witch");
  await menu
    .getByRole("button", { name: "Use 7 kinetic from Kestrel" })
    .click();
  expect(room.unit("Witch").hp).toBe(12);
  await menu.getByRole("button", { name: "Apply" }).click();
  await eventually(() => room.unit("Witch").hp === 6);
});

it("players see what an unrevealed NPC used but not its bonus, and nothing of a secret roll", async () => {
  room.scene = sheets;
  await put("Witch", { kind: "npc", sheet: "n" });
  const gm = await room.join("gm", "GM");
  const ana = await room.join("ana", "PLAYER");
  const panel = await ana.open("panel");
  const s = await openSheet(gm);
  await s.getByRole("button", { name: "Features", exact: true }).click();
  const attack = async (secret: boolean) => {
    await s.getByRole("button", { name: "Attack: Tear Apart" }).click();
    await s.getByLabel(/^Secret/).setChecked(secret);
    await s.getByRole("button", { name: "Roll d20" }).click();
    await s.getByText("Roll damage").waitFor();
    await s.getByRole("button", { name: "Close roller" }).click();
  };
  await attack(true);
  await attack(false);
  await panel.getByText("Witch: Tear Apart").waitFor();
  await eventually(async () => (await panel.locator(".roll").count()) === 1);
  expect(JSON.stringify(room.sent)).not.toMatch(/d20|secret|\+3/);
  // The GM's own log has both.
  await s.getByRole("button", { name: "Dice" }).click();
  await eventually(async () => (await s.locator(".roll").count()) === 2);
  expect(await s.locator(".log").innerText()).toContain("d20:");
});

it("the pop-out rolls into the same log, and pop-ups can be turned off", async () => {
  room.scene = sheets;
  await put("Kestrel", { kind: "pc", sheet: "p" });
  const ana = await room.join("ana", "PLAYER");
  const gm = await room.join("gm", "GM");
  const panel = await gm.open("panel");
  await panel.getByLabel(/Pop up other/).uncheck();
  const pop = await popOut(ana);
  await pop.getByRole("button", { name: "Pilot", exact: true }).click();
  await pop.getByRole("button", { name: "Roll Stay Calm" }).click();
  await pop.getByRole("button", { name: "Roll d20" }).click();
  await panel.getByText("Kestrel: Stay Calm").waitFor();
  await pop.getByRole("button", { name: "Close roller" }).click();
  await pop.getByRole("button", { name: "Dice" }).click();
  await pop.getByLabel("Dice to roll").fill("2d6+1");
  await pop.getByRole("button", { name: "Roll", exact: true }).click();
  await panel.getByText("ana: 2d6+1").waitFor();
  await eventually(async () => (await pop.locator(".roll").count()) === 2);
  expect(gm.notices).toEqual([]);
});

it("structure checks and System Trauma are logged once", async () => {
  await put("Kestrel", {
    kind: "pc",
    structure: 3,
    structureMax: 4,
    checks: [{ id: "c", type: "structure", dice: 1, remaining: 3 }],
  });
  const gm = await room.join("gm", "GM");
  const ana = await room.join("ana", "PLAYER");
  const panel = await gm.open("panel");
  const menu = await ana.menu("Kestrel");
  await menu.getByLabel("Die 1").fill("6");
  await menu.getByRole("button", { name: "Apply Impaired" }).click();
  await panel.getByText("Glancing Blow").waitFor();
  await eventually(async () => (await panel.locator(".roll").count()) === 1);
});

it("rolling with something spends it and shows everyone what it does", async () => {
  const long = "Sticky foam. " + "It keeps going. ".repeat(30);
  room.scene = {
    "com.tac-net/sheet/n": {
      ...base,
      features: [
        {
          id: "a",
          name: "Big Gun",
          kind: "Weapon",
          tags: ["Smart"],
          text: "On hit: target is Slowed.",
          stats: "Range 5 · 4 Energy · Attack +3",
          reload: "recharge",
          on: 5,
        },
        {
          id: "b",
          name: "Foam",
          kind: "System",
          tags: [],
          text: long,
          uses: 2,
        },
      ],
    },
  };
  await put("Witch", { kind: "npc", sheet: "n", started: 1 });
  const gm = await room.join("gm", "GM");
  const ana = await room.join("ana", "PLAYER");
  const panel = await ana.open("panel");
  const s = await openSheet(gm);
  await s.getByRole("button", { name: "Features", exact: true }).click();
  await s.getByRole("button", { name: "Attack: Big Gun" }).click();
  // Opening the roller is not using it yet.
  expect(room.unit("Witch").gear.a?.spent).toBeFalsy();
  await s.getByRole("button", { name: "Roll d20" }).click();
  await eventually(() => room.unit("Witch").gear.a?.spent === true);
  await panel.getByText("Witch: Big Gun").waitFor();
  await panel.getByText("On hit: target is Slowed.").waitFor();
  await s.getByRole("button", { name: "Roll damage" }).click();
  await s.getByRole("button", { name: "Send damage" }).click();
  await panel.getByText("4 energy").first().waitFor();
  // The description comes once, not again with the damage.
  expect(await panel.getByText("On hit: target is Slowed.").count()).toBe(1);
  await s.getByRole("button", { name: "Close roller" }).click();
  await s.getByText("Used (recharges on 5+)").waitFor();

  await s.getByRole("button", { name: "Use Foam" }).click();
  await panel.getByText("Witch: Foam").waitFor();
  await eventually(() => room.unit("Witch").gear.b?.used === 1);
  await panel.getByRole("button", { name: "More", exact: true }).click();
  await panel.getByRole("button", { name: "Less" }).waitFor();
  await eventually(() =>
    ana.notices.some((n) => /Witch: Foam/.test(JSON.stringify(n))),
  );

  // The Full button takes both quick actions.
  await s.getByRole("button", { name: "Combat" }).click();
  await s.getByRole("button", { name: "Full: available" }).click();
  await s.getByRole("button", { name: "Quick 2: used" }).waitFor();
  await s.getByRole("button", { name: "Full: used" }).click();
  await s.getByRole("button", { name: "Quick 1: available" }).waitFor();
});
