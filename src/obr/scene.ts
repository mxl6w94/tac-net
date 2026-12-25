import OBR, { isImage, Item, Metadata } from "@owlbear-rodeo/sdk";
import { readUnit, Unit } from "../lancer/unit";
import { Combat, Token } from "../store";
import { COMBAT_KEY, UNIT_KEY } from "./keys";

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

export function reportFailure(e: unknown, action = "save") {
  console.error("Tac-Net", e);
  const message = e instanceof Error ? e.message : JSON.stringify(e);
  OBR.notification.show(`Tac-Net could not ${action}: ${message}`, "ERROR");
}

export async function updateUnits(
  ids: string[],
  fn: (unit: Unit | undefined, index: number) => Unit | undefined,
) {
  if (ids.length === 0) return;
  try {
    await OBR.scene.items.updateItems(
      (item) => ids.includes(item.id),
      (drafts) => {
        for (const draft of drafts) {
          const raw = draft.metadata[UNIT_KEY];
          // Copy out of the draft so nothing keeps a reference to it.
          const unit = raw
            ? readUnit(JSON.parse(JSON.stringify(raw)))
            : undefined;
          const next = fn(unit, ids.indexOf(draft.id));
          // JSON drops undefined fields, which saved data should not contain.
          if (next) draft.metadata[UNIT_KEY] = JSON.parse(JSON.stringify(next));
          else delete draft.metadata[UNIT_KEY];
        }
      },
    );
  } catch (e) {
    reportFailure(e);
  }
}

export const saveCombat = (combat: Combat) =>
  OBR.scene
    .setMetadata({ [COMBAT_KEY]: combat })
    .catch((e) => reportFailure(e));
export const selectToken = (id: string) =>
  OBR.player.select([id]).catch((e) => reportFailure(e));
