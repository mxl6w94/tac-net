import OBR, { Metadata } from "@owlbear-rodeo/sdk";
import { ReactNode, useEffect, useMemo, useState } from "react";
import { CarriedPilots } from "../lancer/carry";
import { SheetData } from "../lancer/sheetTypes";
import { useLog } from "../logStore";
import { allSheets, benchOf, useRoster } from "../roster";
import { Combat, Store, StoreContext, Token } from "../store";
import { toCarried } from "./carrySync";
import { postRoll } from "./rolls";
import {
  placeUnit,
  reportFailure,
  saveCombat,
  saveToRoster,
  selectToken,
  toCombat,
  toSheets,
  toTokens,
  updateUnits,
} from "./scene";
import { openSheet } from "./sheetWindow";

export function ObrProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [scene, setScene] = useState(false);
  const [role, setRole] = useState<"GM" | "PLAYER">("PLAYER");
  const [dark, setDark] = useState(true);
  const [tokens, setTokens] = useState<Token[]>([]);
  const [selection, setSelection] = useState<string[]>([]);
  const [combat, setCombatState] = useState<Combat>({ round: 1 });
  const [sceneSheets, setSheets] = useState<Record<string, SheetData>>({});
  const [carried, setCarried] = useState<CarriedPilots>({});
  const roster = useRoster();
  const log = useLog(ready ? OBR.room.id : "");

  useEffect(() => {
    if (!OBR.isAvailable) return;
    return OBR.onReady(() => setReady(true));
  }, []);

  useEffect(() => {
    if (!ready) return;
    OBR.player.getRole().then(setRole);
    OBR.player.getSelection().then((s) => setSelection(s ?? []));
    OBR.theme.getTheme().then((t) => setDark(t.mode === "DARK"));
    OBR.scene.isReady().then(setScene);
    OBR.room.getMetadata().then((m) => setCarried(toCarried(m)));
    const stops = [
      OBR.player.onChange((p) => {
        setRole(p.role);
        setSelection(p.selection ?? []);
      }),
      OBR.theme.onChange((t) => setDark(t.mode === "DARK")),
      OBR.scene.onReadyChange(setScene),
      OBR.room.onMetadataChange((m) => setCarried(toCarried(m))),
    ];
    return () => stops.forEach((stop) => stop());
  }, [ready]);

  useEffect(() => {
    if (!scene) {
      setTokens([]);
      setSheets({});
      return;
    }
    const readScene = (m: Metadata) => {
      setCombatState(toCombat(m));
      setSheets(toSheets(m));
    };
    OBR.scene.items.getItems().then((i) => setTokens(toTokens(i)));
    OBR.scene.getMetadata().then(readScene);
    const stops = [
      OBR.scene.items.onChange((i) => setTokens(toTokens(i))),
      OBR.scene.onMetadataChange(readScene),
    ];
    return () => stops.forEach((stop) => stop());
  }, [scene]);

  const bench = useMemo(
    () => benchOf(roster, tokens, carried),
    [roster, tokens, carried],
  );
  const sheets = useMemo(
    () => allSheets(roster, sceneSheets),
    [roster, sceneSheets],
  );

  const store = useMemo<Store>(
    () => ({
      role,
      dark,
      scene,
      bench,
      sheets,
      tokens,
      selection,
      combat,
      log,
      roll: (r) =>
        void postRoll(r, [...tokens, ...bench]).catch((e) =>
          reportFailure(e, "share the roll"),
        ),
      update: updateUnits,
      place: placeUnit,
      saveToRoster: (unit) =>
        saveToRoster(unit, unit.sheet ? sheets[unit.sheet] : undefined),
      setCombat: saveCombat,
      select: selectToken,
      openSheet: (id) =>
        void openSheet(id).catch((e) => reportFailure(e, "open the sheet")),
    }),
    [role, dark, scene, tokens, bench, sheets, selection, combat, log],
  );

  if (!ready) return null;
  return (
    <StoreContext.Provider value={store}>
      <div className={dark ? "app dark" : "app"}>{children}</div>
    </StoreContext.Provider>
  );
}
