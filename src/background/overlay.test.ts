import OBR, { isText, Item } from "@owlbear-rodeo/sdk";
import { expect, it, vi } from "vitest";
import { startTurn } from "../lancer/rules";
import { blankUnit } from "../lancer/unit";
import { buildOverlay } from "./overlay";

// Owlbear's library reads the page address as it loads.
vi.hoisted(() => {
  Object.assign(globalThis, {
    window: {
      location: { search: "", origin: "" },
      addEventListener: () => {},
    },
  });
});
// Item builders need a player ID, which only exists inside Owlbear.
Object.defineProperty(OBR.player, "id", { value: "test" });

const tagTop = (width: number, height: number) => {
  const items: Item[] = buildOverlay(
    { id: "a", visible: true, center: { x: 0, y: 0 }, width, height },
    startTurn(blankUnit()),
    150,
    { round: 1, counts: () => undefined },
  );
  expect(items.every((i) => i.attachedTo === "a")).toBe(true);
  return items.find((i) => isText(i) && i.text.plainText === "TURN")!.position
    .y;
};

it("puts the turn tag at the top of a square token", () => {
  expect(tagTop(150, 150)).toBe(-73);
});
it("skips the empty top of a tall image, like an 800x1200 size 2 mech", () => {
  // The image runs from -225 to 225 and its art starts a third of the way down.
  expect(tagTop(300, 450)).toBe(-73);
});
