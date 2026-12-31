import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { eventually } from "./room";
import { openSheet, popOut, put, room, useRoom } from "./setup";

useRoom();

it("a crushing hit can be marked destroyed, seen by all, and taken back", async () => {
  await put("Kestrel", {
    structure: 2,
    structureMax: 4,
    checks: [{ id: "c", type: "structure", dice: 2, remaining: 2 }],
  });
  const gm = await room.join("gm", "GM");
  const ana = await room.join("ana", "PLAYER");
  const menu = await ana.menu("Kestrel");
  await menu.getByLabel("Die 1").fill("1");
  await menu.getByLabel("Die 2").fill("1");
  await menu.getByRole("button", { name: "Mark destroyed" }).click();
  await eventually(() => gm.labels("Kestrel").includes("DESTROYED"));
  const panel = await gm.open("panel");
  await panel.getByText("Destroyed").waitFor();
  expect(room.unit("Kestrel").structure).toBe(2);
  await menu.getByRole("button", { name: "Not destroyed" }).click();
  await eventually(() => !gm.labels("Kestrel").includes("DESTROYED"));
});

it("a meltdown can be stopped", async () => {
  await put("Kestrel", { stress: 0, stressMax: 4, meltdown: "coming" });
  const gm = await room.join("gm", "GM");
  await eventually(() => gm.labels("Kestrel").includes("MELTDOWN"));
  const menu = await gm.menu("Kestrel");
  await menu.getByRole("button", { name: "Meltdown stopped" }).click();
  await eventually(() => !gm.labels("Kestrel").includes("MELTDOWN"));
});

it("a bonus on a weapon can be moved and used once a round", async () => {
  const pilot = {
    id: "p1234567",
    callsign: "ORIGAMI",
    level: 3,
    core_bonuses: ["cb_overpower_caliber"],
    mechs: [
      {
        id: "m1234567",
        name: "One",
        frame: "mf_standard_pattern_i_everest",
        loadouts: [
          {
            systems: [],
            mounts: ["mw_assault_rifle", "mw_tactical_knife"].map((id) => ({
              mount_type: "Main",
              slots: [{ weapon: { id, instanceId: `${id.slice(3, 9)}-x` } }],
            })),
          },
        ],
      },
    ],
  };
  await room.token("t");
  const gm = await room.join("gm", "GM");
  await gm.select("t");
  const panel = await gm.open("panel");
  await panel.getByLabel("Import COMP/CON files").setInputFiles({
    name: "a.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(pilot)),
  });
  await panel.getByRole("button", { name: "Place" }).click();
  await eventually(() => room.unit("t")?.name === "ORIGAMI");
  const sheet = await openSheet(gm);
  await sheet.getByRole("button", { name: "Mech gear" }).click();
  await sheet.getByLabel("Overpower Caliber goes on").selectOption({
    label: "Tactical Knife (Main)",
  });
  const knife = sheet.locator(".item", { hasText: "Tactical Knife" }).first();
  await knife.locator(".badge summary").click();
  await knife
    .getByRole("button", { name: /Overpower Caliber: not used/ })
    .click();
  await knife.getByText("Used this round").waitFor();
  await panel.getByRole("button", { name: "Next round" }).click();
  await knife.getByText("Use (1/round)").waitFor();
  // It follows the pilot to the next scene.
  await eventually(() => JSON.stringify(room.meta).includes("tactic"));
});

it("the pop-out reloads onto the same character", async () => {
  await put("Kestrel");
  await put("Lodestar");
  const ana = await room.join("ana", "PLAYER");
  const pop = await popOut(ana);
  await pop.getByRole("tab", { name: "Lodestar" }).click();
  await pop.getByRole("button", { name: "Reload" }).click();
  await pop.waitForLoadState();
  await pop
    .getByRole("tab", { name: "Lodestar", selected: true })
    .waitFor({ timeout: 9000 });
  await pop.getByLabel("HP down").click();
  await eventually(() => room.unit("Lodestar").hp === 9);
});

it("actions can be looked up from the token menu", async () => {
  await put("Kestrel");
  const ana = await room.join("ana", "PLAYER");
  const menu = await ana.menu("Kestrel");
  await menu.getByRole("button", { name: "Actions" }).click();
  await menu.getByLabel("Search actions").fill("grapple");
  expect(await menu.locator("details.item").count()).toBe(1);
});

// A real content pack, if this computer has one. Never part of the repo.
const lcp = process.env.TACNET_LCP;
it.skipIf(!lcp)("loads a real content pack", async () => {
  const gm = await room.join("gm", "GM");
  const panel = await gm.open("panel");
  await panel.getByText("Content packs (0)").click();
  await panel.getByLabel("Load content packs").setInputFiles({
    name: "x.lcp",
    mimeType: "application/zip",
    buffer: readFileSync(lcp!),
  });
  await panel.getByText("Content packs (1)").waitFor();
});
