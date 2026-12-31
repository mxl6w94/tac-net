import { expect, it } from "vitest";
import { eventually } from "./room";
import { popOut, put, room, useRoom } from "./setup";

useRoom();

it("shows one person's change on everyone's map", async () => {
  await put("Kestrel", { heatMax: 6 });
  const gm = await room.join("gm", "GM");
  const player = await room.join("ana", "PLAYER");
  await eventually(() => player.labels("Kestrel").includes("10/10"));
  const menu = await gm.menu("Kestrel");
  await menu.getByLabel("HP down").click();
  await eventually(() => player.labels("Kestrel").includes("9/10"));
});

it("keeps both changes when a pop-out and the map edit at once", async () => {
  await put("Kestrel", { heatMax: 6 });
  const gm = await room.join("gm", "GM");
  const player = await room.join("ana", "PLAYER");
  const pop = await popOut(player);
  // Hold back news from the GM, so the pop-out is out of date when it saves.
  const emit = player.emit.bind(player);
  player.emit = async () => {};
  const menu = await gm.menu("Kestrel");
  await menu.getByLabel("HP down").click();
  await eventually(() => room.unit("Kestrel").hp === 9);
  await pop.getByLabel("Heat up").click();
  await eventually(() => room.unit("Kestrel").heat === 1);
  player.emit = emit;
  expect(room.unit("Kestrel").hp).toBe(9);
});

it("a refreshed pop-out finds Owlbear again", async () => {
  await put("Kestrel");
  await put("Lodestar");
  const gm = await room.join("gm", "GM");
  const pop = await popOut(gm);
  await pop.getByRole("tab", { name: "Lodestar" }).click();
  await eventually(
    async () => !gm.page.frame({ name: "popover:com.tac-net/sheet" }),
  );
  await pop.reload();
  await pop
    .getByRole("tab", { name: "Lodestar", selected: true })
    .waitFor({ timeout: 8000 });
});
