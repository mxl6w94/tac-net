import OBR, { Metadata } from "@owlbear-rodeo/sdk";
import { applyCarried, CarriedPilots, recordChanges } from "../lancer/carry";
import { readUnit, Unit } from "../lancer/unit";
import { loadRoster, onRosterChange } from "../roster";
import { PILOT_PREFIX, SHEET_PREFIX, UNIT_KEY } from "./keys";

const CHANNEL = "tac-net-carry";
interface Announcement {
  room: string;
  units: Unit[];
}
const channel = new BroadcastChannel(CHANNEL);

/** Everything saved under a prefix, without the prefix. */
export const readPrefixed = <T>(m: Metadata, prefix: string) =>
  Object.fromEntries(
    Object.entries(m)
      .filter(([k, v]) => k.startsWith(prefix) && v)
      .map(([k, v]) => [k.slice(prefix.length), v]),
  ) as Record<string, T>;

export const toCarried = (m: Metadata): CarriedPilots =>
  readPrefixed(m, PILOT_PREFIX);

export async function saveCarried(units: Unit[]) {
  const saved = toCarried(await OBR.room.getMetadata());
  const changes = Object.entries(recordChanges(saved, units, Date.now()));
  if (changes.length === 0) return;
  await OBR.room.setMetadata(
    Object.fromEntries(changes.map(([k, v]) => [PILOT_PREFIX + k, v])),
  );
}

/** Tell the background page that pilots changed. It does the saving, because a menu may close at any moment. */
export function announce(units: Unit[]) {
  const pilots = units.filter((u) => u.link && u.kind === "pc");
  if (pilots.length > 0)
    channel.postMessage({
      room: OBR.room.id,
      units: pilots,
    } satisfies Announcement);
}

/** Run in the background page, once Owlbear is ready. */
export function serveCarry(
  updateUnits: (
    ids: string[],
    fn: (u: Unit | undefined) => Unit | undefined,
  ) => Promise<void>,
  reportFailure: (e: unknown, action?: string) => void,
) {
  const waiting = new Map<string, Unit>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let queue: Promise<void> = Promise.resolve();
  const run = (job: () => Promise<void>) =>
    (queue = queue
      .then(job)
      .catch((e) => reportFailure(e, "carry pilots between scenes")));

  const flush = () => {
    clearTimeout(timer);
    const units = [...waiting.values()];
    waiting.clear();
    return run(async () => {
      if (units.length > 0) await saveCarried(units);
    });
  };
  // A separate object: a channel does not hear its own messages.
  const listener = new BroadcastChannel(CHANNEL);
  listener.onmessage = (e: MessageEvent<Announcement>) => {
    if (e.data.room !== OBR.room.id) return;
    for (const u of e.data.units) waiting.set(u.link!, u);
    clearTimeout(timer);
    timer = setTimeout(flush, 300);
  };

  /** Tokens copied from another scene arrive without their sheet. */
  const addMissingSheets = () =>
    run(async () => {
      if (!(await OBR.scene.isReady())) return;
      const known = loadRoster().filter((e) => e.sheet && e.unit.sheet);
      if (known.length === 0) return;
      const [items, scene] = await Promise.all([
        OBR.scene.items.getItems(),
        OBR.scene.getMetadata(),
      ]);
      const used = new Set(
        items.map((i) => readUnit(i.metadata[UNIT_KEY])?.sheet),
      );
      for (const { unit, sheet } of known) {
        const key = SHEET_PREFIX + unit.sheet;
        if (used.has(unit.sheet) && !scene[key])
          await OBR.scene.setMetadata({ [key]: sheet });
      }
    });

  /** Bring every pilot in a newly opened scene up to date. One GM does it for all. */
  const catchUp = async () => {
    await flush();
    await run(async () => {
      if (!(await OBR.scene.isReady())) return;
      if ((await OBR.player.getRole()) !== "GM") return;
      const [items, room] = await Promise.all([
        OBR.scene.items.getItems(),
        OBR.room.getMetadata(),
      ]);
      const carried = toCarried(room);
      const record = (u: Unit | undefined) =>
        u?.kind === "pc" && u.link ? carried[u.link] : undefined;
      const behind = items.filter((i) => {
        const u = readUnit(i.metadata[UNIT_KEY]);
        return u && applyCarried(u, record(u)) !== u;
      });
      await updateUnits(
        behind.map((i) => i.id),
        (u) => u && applyCarried(u, record(u)),
      );
    });
    await addMissingSheets();
  };

  OBR.scene.onReadyChange((ready) => {
    if (ready) catchUp();
  });
  onRosterChange(addMissingSheets);
  catchUp();
}
