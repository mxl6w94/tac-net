import OBR from "@owlbear-rodeo/sdk";
import { SheetData } from "../lancer/sheetTypes";
import { applyPatch, UnitPatch } from "../lancer/patch";
import { Unit } from "../lancer/unit";
import { LogEntry, Rolled } from "../lancer/log";
import { loadLog, onLogChange } from "../logStore";
import { allSheets, benchOf, loadRoster, onRosterChange } from "../roster";
import { Combat, Token } from "../store";
import { toCarried } from "./carrySync";
import { postRoll } from "./rolls";
import {
  saveCombat,
  saveToRoster,
  selectToken,
  toCombat,
  toSheets,
  toTokens,
  updateUnits,
} from "./scene";

/**
 * A pop-out browser window cannot use Owlbear's library, so the background
 * page does the reading and writing for it.
 */
export interface SharedState {
  role: "GM" | "PLAYER";
  dark: boolean;
  scene: boolean;
  tokens: Token[];
  bench: Token[];
  sheets: Record<string, SheetData>;
  selection: string[];
  combat: Combat;
  log: LogEntry[];
}
export type ToHub =
  | { tacnet: "hello" }
  | { tacnet: "units"; units: [string, UnitPatch | null][] }
  | { tacnet: "roster"; unit: Unit }
  | { tacnet: "combat"; combat: Combat }
  | { tacnet: "roll"; roll: Rolled }
  | { tacnet: "select"; id: string };
export type FromHub = { tacnet: "state"; state: SharedState };

/** How often a pop-out says it is still there. */
export const HELLO_MS = 1500;

async function readState(): Promise<SharedState> {
  const [role, theme, ready, selection, room] = await Promise.all([
    OBR.player.getRole(),
    OBR.theme.getTheme(),
    OBR.scene.isReady(),
    OBR.player.getSelection(),
    OBR.room.getMetadata(),
  ]);
  // The scene may close while it is being read. A new state follows when the
  // next one opens.
  const read = ready
    ? await Promise.all([
        OBR.scene.items.getItems(),
        OBR.scene.getMetadata(),
      ]).catch(() => undefined)
    : undefined;
  const scene = !!read;
  const [items, metadata] = read ?? [[], {}];
  const tokens = toTokens(items);
  const roster = loadRoster();
  return {
    role,
    dark: theme.mode === "DARK",
    scene,
    selection: selection ?? [],
    tokens,
    bench: benchOf(roster, tokens, toCarried(room)),
    sheets: allSheets(roster, toSheets(metadata)),
    combat: toCombat(metadata),
    log: loadLog(OBR.room.id),
  };
}

/** Run in the background page, once Owlbear is ready. */
export function servePopouts() {
  const seen = new Map<Window, number>();
  const send = async (to: Window[]) => {
    if (to.length === 0) return;
    const message: FromHub = { tacnet: "state", state: await readState() };
    for (const w of to) w.postMessage(message, location.origin);
  };
  const sendAll = () => {
    for (const w of seen.keys()) if (w.closed) seen.delete(w);
    send([...seen.keys()]).catch(console.error);
  };
  // A refreshed pop-out has forgotten where Owlbear is, but this page still
  // knows the window, so it speaks first.
  setInterval(() => {
    const quiet = [...seen]
      .filter(([w, at]) => !w.closed && Date.now() - at > HELLO_MS * 2)
      .map(([w]) => w);
    send(quiet).catch(console.error);
  }, HELLO_MS);

  window.addEventListener("message", (e) => {
    if (e.origin !== location.origin || !e.source) return;
    const m = e.data as ToHub;
    const from = e.source as Window;
    switch (m?.tacnet) {
      case "hello":
        seen.set(from, Date.now());
        send([from]).catch(console.error);
        break;
      case "units":
        updateUnits(
          m.units.map(([id]) => id),
          (u, i) => {
            const patch = m.units[i][1];
            return u && patch ? applyPatch(u, patch) : undefined;
          },
        );
        break;
      case "roster":
        readState()
          .then((s) => saveToRoster(m.unit, s.sheets[m.unit.sheet ?? ""]))
          .catch(console.error);
        break;
      case "roll":
        readState()
          .then((s) => postRoll(m.roll, [...s.tokens, ...s.bench]))
          .catch(console.error);
        break;
      case "combat":
        saveCombat(m.combat);
        break;
      case "select":
        selectToken(m.id);
        break;
    }
  });
  OBR.scene.items.onChange(sendAll);
  OBR.scene.onMetadataChange(sendAll);
  OBR.scene.onReadyChange(sendAll);
  OBR.player.onChange(sendAll);
  OBR.room.onMetadataChange(sendAll);
  onRosterChange(sendAll);
  onLogChange(sendAll);
}
