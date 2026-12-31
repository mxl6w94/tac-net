import OBR, { Image, isImage, Item } from "@owlbear-rodeo/sdk";
import { readUnit, Unit } from "../lancer/unit";
import { timeLeft } from "../lancer/timers";
import { COMBAT_KEY, UNIT_KEY } from "../obr/keys";
import { serveCarry } from "../obr/carrySync";
import { servePopouts } from "../obr/popout";
import { receiveRolls } from "../obr/rolls";
import { reportFailure, updateUnits } from "../obr/scene";
import { Combat, isOpen, makeClock } from "../store";
import { getImageCenter } from "./mathHelpers";
import { buildOverlay } from "./overlay";

const BATCH = 100;
/** What is currently drawn for each token. */
const drawn = new Map<string, { key: string; ids: string[] }>();
let role: "GM" | "PLAYER" = "PLAYER";
let queue: Promise<void> = Promise.resolve();
let latest: Item[] = [];
let pending = false;

/** Redraw once with the newest items, however many changes arrive meanwhile. */
function requestDraw(items: Item[]) {
  latest = items;
  if (pending) return;
  pending = true;
  queue = queue.then(async () => {
    pending = false;
    try {
      await draw(latest);
    } catch (e) {
      console.error("Tac-Net: drawing failed", e);
    }
  });
}

async function draw(items: Item[]) {
  const [dpi, scene] = await Promise.all([
    OBR.scene.grid.getDpi(),
    OBR.scene.getMetadata(),
  ]);
  const combat = scene[COMBAT_KEY] as Combat | undefined;
  const clock = makeClock(
    items.map((i) => ({ id: i.id, unit: readUnit(i.metadata[UNIT_KEY]) })),
    combat?.round ?? 1,
  );
  const remove: string[] = [];
  const add: Item[] = [];
  const seen = new Set<string>();

  for (const item of items) {
    if (!isImage(item)) continue;
    const unit = readUnit(item.metadata[UNIT_KEY]);
    if (!unit) continue;
    const effectsOnly = role === "PLAYER" && !isOpen(unit, "vitals");
    const times = unit.effects.map((e) => timeLeft(e, unit, clock));
    seen.add(item.id);
    const key = `${effectsOnly} ${times} ${drawKey(item, unit, dpi)}`;
    const old = drawn.get(item.id);
    if (old?.key === key) continue;
    if (old) remove.push(...old.ids);
    const scale = dpi / item.grid.dpi;
    const overlay = buildOverlay(
      {
        id: item.id,
        visible: item.visible,
        center: getImageCenter(item, dpi),
        width: Math.max(
          Math.abs(item.image.width * scale * item.scale.x),
          dpi * 0.75,
        ),
        height: Math.max(
          Math.abs(item.image.height * scale * item.scale.y),
          dpi * 0.75,
        ),
      },
      unit,
      dpi,
      clock,
      effectsOnly,
    );
    drawn.set(item.id, { key, ids: overlay.map((o) => o.id) });
    add.push(...overlay);
  }
  for (const [id, old] of drawn) {
    if (seen.has(id)) continue;
    remove.push(...old.ids);
    drawn.delete(id);
  }

  if (remove.length > 0) await OBR.scene.local.deleteItems(remove);
  for (let i = 0; i < add.length; i += BATCH)
    await OBR.scene.local.addItems(add.slice(i, i + BATCH));
}

/** Position is left out: attachments follow their token. */
function drawKey(item: Image, unit: Unit, dpi: number) {
  // Only what the map shows, so using a grenade does not redraw the bars.
  const {
    history: _history,
    lastRound: _lastRound,
    gear: _gear,
    reserves: _reserves,
    picks: _picks,
    marks: _marks,
    counters: _counters,
    custom: _custom,
    overcharge: _overcharge,
    turn: _turn,
    ...shown
  } = unit;
  return JSON.stringify([
    shown,
    item.scale,
    item.rotation,
    item.visible,
    item.grid,
    item.image.width,
    item.image.height,
    dpi,
  ]);
}

async function redrawAll() {
  if (!(await OBR.scene.isReady())) return;
  requestDraw(await OBR.scene.items.getItems());
}

OBR.onReady(async () => {
  servePopouts();
  receiveRolls();
  serveCarry(updateUnits, reportFailure);
  const every = [
    { key: "layer", value: "CHARACTER", coordinator: "||" as const },
    { key: "layer", value: "MOUNT" },
    { key: "type", value: "IMAGE" },
  ];
  const base = import.meta.env.BASE_URL;
  const icon = `${base}icon.svg`;
  const embed = { url: `${base}menu.html`, height: 420 };
  await OBR.contextMenu.create({
    id: "com.tac-net/gm-menu",
    icons: [
      { icon, label: "Tac-Net", filter: { every, roles: ["GM"], max: 1 } },
    ],
    embed,
  });
  await OBR.contextMenu.create({
    id: "com.tac-net/player-menu",
    icons: [
      {
        icon,
        label: "Tac-Net",
        filter: {
          every: [
            ...every,
            {
              key: ["metadata", UNIT_KEY, "hidden"],
              value: true,
              operator: "!=" as const,
            },
          ],
          roles: ["PLAYER"],
          permissions: ["UPDATE"],
          max: 1,
        },
      },
    ],
    embed,
  });

  role = await OBR.player.getRole();
  OBR.player.onChange((p) => {
    if (p.role === role) return;
    role = p.role;
    redrawAll();
  });
  OBR.scene.items.onChange(requestDraw);
  OBR.scene.grid.onChange(redrawAll);
  OBR.scene.onMetadataChange(redrawAll);
  OBR.scene.onReadyChange((ready) => {
    // Local items belong to the scene, so a new scene starts empty.
    drawn.clear();
    if (ready) redrawAll();
  });
  redrawAll();
});
