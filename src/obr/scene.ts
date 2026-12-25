import OBR, { isImage, Item, Metadata } from "@owlbear-rodeo/sdk";
import { readUnit, Unit } from "../lancer/unit";
import { applyCarried } from "../lancer/carry";
import { SheetData } from "../lancer/sheetTypes";
import {
  addToRoster,
  benchEntry,
  Entry,
  isBench,
  updateRosterUnit,
} from "../roster";
import { Combat, Token } from "../store";
import { announce, readPrefixed, saveCarried, toCarried } from "./carrySync";
import { COMBAT_KEY, SHEET_PREFIX, UNIT_KEY } from "./keys";

const isToken = (item: Item) =>
  item.type === "IMAGE" &&
  (item.layer === "CHARACTER" || item.layer === "MOUNT");

export const toTokens = (items: Item[]): Token[] =>
  items.filter(isToken).map((i) => ({
    id: i.id,
    name: i.name,
    visible: i.visible,
    image: isImage(i) ? i.image.url : undefined,
    unit: readUnit(i.metadata[UNIT_KEY]),
  }));

export const toCombat = (m: Metadata): Combat => {
  const raw = m[COMBAT_KEY] as Combat | undefined;
  return typeof raw?.round === "number" ? raw : { round: 1 };
};

export const toSheets = (m: Metadata): Record<string, SheetData> =>
  readPrefixed(m, SHEET_PREFIX);

export function reportFailure(e: unknown, action = "save") {
  console.error("Tac-Net", e);
  const message = e instanceof Error ? e.message : JSON.stringify(e);
  OBR.notification.show(`Tac-Net could not ${action}: ${message}`, "ERROR");
}

export async function updateUnits(
  ids: string[],
  fn: (unit: Unit | undefined, index: number) => Unit | undefined,
) {
  const bench = ids.filter(isBench);
  if (bench.length > 0) await updateBench(ids, bench, fn);
  if (ids.length === bench.length) return;
  try {
    let changed: Unit[] = [];
    await OBR.scene.items.updateItems(
      (item) => ids.includes(item.id),
      (drafts) => {
        changed = [];
        for (const draft of drafts) {
          const raw = draft.metadata[UNIT_KEY];
          // Copy out of the draft so nothing keeps a reference to it.
          const unit = raw
            ? readUnit(JSON.parse(JSON.stringify(raw)))
            : undefined;
          const next = fn(unit, ids.indexOf(draft.id));
          // JSON drops undefined fields, which saved data should not contain.
          if (next) {
            draft.metadata[UNIT_KEY] = JSON.parse(JSON.stringify(next));
            changed.push({ ...next, history: [] });
          } else delete draft.metadata[UNIT_KEY];
        }
      },
    );
    announce(changed);
  } catch (e) {
    reportFailure(e);
  }
}

let benchQueue: Promise<void> = Promise.resolve();
/** Change pilots that have no token in this scene, one edit at a time. */
function updateBench(
  ids: string[],
  bench: string[],
  fn: (unit: Unit | undefined, index: number) => Unit | undefined,
) {
  benchQueue = benchQueue
    .then(async () => {
      const carried = toCarried(await OBR.room.getMetadata());
      const changed: Unit[] = [];
      for (const id of bench) {
        const entry = benchEntry(id);
        if (!entry) continue;
        const now = applyCarried(entry.unit, carried[entry.unit.link!], true);
        const next = fn(now, ids.indexOf(id));
        if (!next) continue;
        updateRosterUnit(entry.id, next);
        changed.push(next);
      }
      await saveCarried(changed);
    })
    .catch((e) => reportFailure(e));
  return benchQueue;
}

/** Put a roster unit on tokens. Pilots keep the damage they already had. */
export async function placeUnit(ids: string[], { unit, sheet }: Entry) {
  try {
    if (sheet && unit.sheet)
      await OBR.scene.setMetadata({
        [SHEET_PREFIX + unit.sheet]: JSON.parse(JSON.stringify(sheet)),
      });
    const carried = toCarried(await OBR.room.getMetadata());
    const ready = unit.link
      ? applyCarried(unit, carried[unit.link], true)
      : unit;
    await updateUnits(ids, (_, i) =>
      ids.length > 1 ? { ...ready, name: `${unit.name} ${i + 1}` } : ready,
    );
  } catch (e) {
    reportFailure(e, "place this unit");
  }
}

export const saveToRoster = (unit: Unit, sheet?: SheetData) =>
  addToRoster([{ unit, sheet }]);

export const saveCombat = (combat: Combat) =>
  OBR.scene
    .setMetadata({ [COMBAT_KEY]: combat })
    .catch((e) => reportFailure(e));
export const selectToken = (id: string) =>
  OBR.player.select([id]).catch((e) => reportFailure(e));
