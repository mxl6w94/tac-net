import OBR from "@owlbear-rodeo/sdk";
import { SheetData } from "../lancer/sheetTypes";
import { Unit } from "../lancer/unit";
import { allSheets, benchOf, loadRoster, onRosterChange } from "../roster";
import { loadShowNpcs, onSettingsChange, saveShowNpcs } from "../settings";
import { Combat, Token } from "../store";
import { toCarried } from "./carrySync";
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
  showNpcs: boolean;
}
export type ToHub =
  | { tacnet: "hello" }
  | { tacnet: "units"; units: [string, Unit | null][] }
  | { tacnet: "roster"; unit: Unit }
  | { tacnet: "combat"; combat: Combat }
  | { tacnet: "select"; id: string }
  | { tacnet: "showNpcs"; show: boolean };
export type FromHub = { tacnet: "state"; state: SharedState };

/** How often a pop-out says it is still there. */
export const HELLO_MS = 1500;

async function readState(): Promise<SharedState> {
  const [role, theme, scene, selection, room] = await Promise.all([
    OBR.player.getRole(),
    OBR.theme.getTheme(),
    OBR.scene.isReady(),
    OBR.player.getSelection(),
    OBR.room.getMetadata(),
  ]);
  const [items, metadata] = scene
    ? await Promise.all([OBR.scene.items.getItems(), OBR.scene.getMetadata()])
    : [[], {}];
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
    showNpcs: loadShowNpcs(),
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
    for (const [w, at] of seen)
      if (w.closed || Date.now() - at > HELLO_MS * 10) seen.delete(w);
    send([...seen.keys()]).catch(console.error);
  };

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
          (_, i) => m.units[i][1] ?? undefined,
        );
        break;
      case "roster":
        readState()
          .then((s) => saveToRoster(m.unit, s.sheets[m.unit.sheet ?? ""]))
          .catch(console.error);
        break;
      case "combat":
        saveCombat(m.combat);
        break;
      case "select":
        selectToken(m.id);
        break;
      case "showNpcs":
        saveShowNpcs(m.show);
        break;
    }
  });
  OBR.scene.items.onChange(sendAll);
  OBR.scene.onMetadataChange(sendAll);
  OBR.scene.onReadyChange(sendAll);
  OBR.player.onChange(sendAll);
  OBR.room.onMetadataChange(sendAll);
  onRosterChange(sendAll);
  onSettingsChange(sendAll);
}
