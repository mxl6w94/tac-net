import OBR, { Item, Metadata } from "@owlbear-rodeo/sdk";
import { ReactNode, useEffect, useMemo, useState } from "react";
import { readUnit } from "../lancer/unit";
import { useShowNpcs } from "../settings";
import { Combat, Store, StoreContext, Token } from "../store";
import { COMBAT_KEY, UNIT_KEY } from "./keys";

const isToken = (item: Item) =>
  item.type === "IMAGE" &&
  (item.layer === "CHARACTER" || item.layer === "MOUNT");

const toTokens = (items: Item[]): Token[] =>
  items.filter(isToken).map((i) => ({
    id: i.id,
    name: i.name,
    visible: i.visible,
    unit: readUnit(i.metadata[UNIT_KEY]),
  }));

const toCombat = (m: Metadata): Combat => {
  const raw = m[COMBAT_KEY] as Combat | undefined;
  return typeof raw?.round === "number" ? raw : { round: 1 };
};

const fail = (e: unknown) => {
  console.error("Tac-Net", e);
  const message = e instanceof Error ? e.message : JSON.stringify(e);
  OBR.notification.show(`Tac-Net could not save: ${message}`, "ERROR");
};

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
      async update(ids, fn) {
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
                if (next)
                  draft.metadata[UNIT_KEY] = JSON.parse(JSON.stringify(next));
                else delete draft.metadata[UNIT_KEY];
              }
            },
          );
        } catch (e) {
          fail(e);
        }
      },
      async setCombat(next) {
        await OBR.scene.setMetadata({ [COMBAT_KEY]: next }).catch(fail);
      },
      async select(id) {
        await OBR.player.select([id]).catch(fail);
      },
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
