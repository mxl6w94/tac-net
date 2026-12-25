import OBR from "@owlbear-rodeo/sdk";
import { ReactNode, useEffect, useMemo, useState } from "react";
import { saveShowNpcs, useShowNpcs } from "../settings";
import { Combat, Store, StoreContext, Token } from "../store";
import {
  reportFailure,
  saveCombat,
  selectToken,
  toCombat,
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

  const showNpcs = useShowNpcs();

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
    const stops = [
      OBR.player.onChange((p) => {
        setRole(p.role);
        setSelection(p.selection ?? []);
      }),
      OBR.theme.onChange((t) => setDark(t.mode === "DARK")),
      OBR.scene.onReadyChange(setScene),
    ];
    return () => stops.forEach((stop) => stop());
  }, [ready]);

  useEffect(() => {
    if (!scene) return;
    OBR.scene.items.getItems().then((i) => setTokens(toTokens(i)));
    OBR.scene.getMetadata().then((m) => setCombatState(toCombat(m)));
    const stops = [
      OBR.scene.items.onChange((i) => setTokens(toTokens(i))),
      OBR.scene.onMetadataChange((m) => setCombatState(toCombat(m))),
    ];
    return () => stops.forEach((stop) => stop());
  }, [scene]);

  const store = useMemo<Store>(
    () => ({
      role,
      dark,
      tokens,
      selection,
      combat,
      showNpcs,
      update: updateUnits,
      setCombat: saveCombat,
      select: selectToken,
      setShowNpcs: saveShowNpcs,
      openSheet: (id) =>
        void openSheet(id).catch((e) => reportFailure(e, "open the sheet")),
    }),
    [role, dark, tokens, selection, combat, showNpcs],
  );

  if (!ready) return null;
  if (!scene)
    return (
      <div className={dark ? "app dark" : "app"}>
        <p className="muted">Open a scene to use Tac-Net.</p>
      </div>
    );
  return (
    <StoreContext.Provider value={store}>
      <div className={dark ? "app dark" : "app"}>{children}</div>
    </StoreContext.Provider>
  );
}
