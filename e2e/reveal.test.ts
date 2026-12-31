import { expect, it } from "vitest";
import { eventually } from "./room";
import { openSheet, put, room, useRoom } from "./setup";

useRoom();

const sheet = {
  mounts: [],
  systems: [],
  traits: [],
  bonuses: [],
  features: [
    {
      id: "f1",
      name: "Hush Hush",
      kind: "Tech",
      act: "Quick Tech",
      tags: [],
      text: "Secret rules.",
      reload: "recharge",
      on: 6,
    },
  ],
  effects: [{ name: "Leashed", text: "Cannot leave." }],
};
const npc = { kind: "npc", heatMax: 8, evasion: 17, sheet: "s1" } as const;

it("players see only what the GM revealed, on that NPC only", async () => {
  room.scene = { "com.tac-net/sheet/s1": sheet };
  await put("Witch A", npc);
  await put("Witch B", npc);
  await put("Kestrel");
  const gm = await room.join("gm", "GM");
  const ana = await room.join("ana", "PLAYER");
  await eventually(() => gm.labels("Witch A").includes("10/10"));
  expect(ana.labels("Witch A")).toEqual([]);

  const menu = await ana.menu("Witch A");
  await menu.getByText("Witch A").waitFor();
  const text = () => menu.locator("body").innerText();
  expect(await text()).toContain("Witch A");
  expect(await text()).not.toMatch(
    /HP|are hidden|secret|sheet|Stats|Damage|Leashed/,
  );
  const panel = await ana.open("panel");
  expect(await panel.locator("body").innerText()).not.toMatch(
    /NPC stats|secret|10\/10.*\n.*Witch/i,
  );

  const gmMenu = await gm.menu("Witch A");
  await gmMenu.getByRole("button", { name: /Reveal HP/ }).click();
  await eventually(() => ana.labels("Witch A").includes("10/10"));
  await menu.getByLabel("HP down").waitFor();
  expect(ana.labels("Witch B")).toEqual([]);
  expect(await text()).not.toMatch(/17|Stats/);
  const sheetFrame = await openSheet(ana);
  await sheetFrame.getByRole("tab", { name: "Witch A" }).click();
  const sheetText = await sheetFrame.locator("body").innerText();
  expect(sheetText).not.toMatch(/Features|Evasion|Witch B|missing/);

  await gmMenu.getByRole("button", { name: "Reveal all" }).click();
  await sheetFrame.getByRole("button", { name: "Features" }).click();
  await sheetFrame.getByText("Hush Hush").waitFor();
  expect(await sheetFrame.locator("body").innerText()).toContain("Available");
  const gmPanel = await gm.open("panel");
  await eventually(async () =>
    /All shown[\s\S]*Secret/.test(await gmPanel.locator("body").innerText()),
  );

  await gmMenu.getByRole("button", { name: "Hide", exact: true }).click();
  await eventually(() => ana.labels("Witch A").length === 0);
  await gmMenu.getByRole("button", { name: "Hidden" }).click();
  await gmMenu.getByRole("button", { name: "Reveal none" }).click();
  await eventually(() => ana.labels("Witch A").length === 0);
  await eventually(
    async () =>
      (await sheetFrame.getByRole("tab", { name: "Witch A" }).count()) === 0,
  );
});

it("players still see effects on an unrevealed NPC, and can add them", async () => {
  room.scene = { "com.tac-net/sheet/s1": sheet };
  await put("Witch", npc);
  const ana = await room.join("ana", "PLAYER");
  const menu = await ana.menu("Witch");
  await menu.getByLabel("Search effects").fill("impared");
  await menu.getByRole("button", { name: /^Impaired/ }).click();
  await eventually(() => ana.labels("Witch").includes("Impaired"));
  expect(await menu.getByRole("button", { name: "Leashed" }).count()).toBe(0);
  const gm = await room.join("gm", "GM");
  const gmMenu = await gm.menu("Witch");
  await gmMenu.getByRole("button", { name: "Effects" }).click();
  await gmMenu.getByRole("button", { name: "Leashed" }).click();
  await eventually(
    () => room.unit("Witch").effects[1]?.note === "Cannot leave.",
  );
});
