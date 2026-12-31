import { afterAll, afterEach, beforeAll, beforeEach, expect } from "vitest";
import { blankUnit, Unit } from "../src/lancer/unit";
import { Person, Room } from "./room";

export let room: Room;
/** Call once in each file: a fresh room for every test, and no page may log an error. */
export function useRoom() {
  beforeAll(async () => {
    room = await Room.start();
  });
  afterAll(() => room?.stop());
  beforeEach(() => room.clear());
  afterEach(() => {
    for (const p of room.people) expect(p.errors, p.name).toEqual([]);
  });
}

export const put = (id: string, unit: Partial<Unit> = {}, more = {}) =>
  room.token(id, {
    metadata: {
      "com.tac-net/unit": { ...blankUnit(), name: id, kind: "pc", ...unit },
    },
    ...more,
  });

export async function openSheet(p: Person) {
  const panel = p.page.frame({ name: "panel" }) ?? (await p.open("panel"));
  await panel.getByText("Character sheets").click();
  return p.sheet();
}
export async function popOut(p: Person) {
  const sheet = await openSheet(p);
  const [pop] = await Promise.all([
    p.context.waitForEvent("page"),
    sheet.getByText("Pop out").click(),
  ]);
  await pop.getByRole("tab").first().waitFor();
  return pop;
}
