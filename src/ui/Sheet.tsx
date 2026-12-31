import { ReactNode, useState } from "react";
import { NumberKey, change, Unit } from "../lancer/unit";
import { isBench } from "../roster";
import { sees, seesAny, Token, useStore } from "../store";
import { SkillButtons } from "./Actions";
import { CounterList } from "./Counters";
import { FreeRoller, RollLog } from "./Dice";
import { MechGear, NpcFeatures, PilotPage } from "./Gear";
import { NumberInput } from "./NumberInput";
import { RollerProvider } from "./Roller";
import { UnitEditor } from "./UnitMenu";

type View = "Combat" | "Mech gear" | "Features" | "Pilot" | "Dice";

/** Every unit this person may see, one tab each. */
export function Sheet({
  unitId,
  onPick,
  controls,
}: {
  unitId?: string;
  onPick: (id: string) => void;
  controls?: ReactNode;
}) {
  const store = useStore();
  const [picked, setView] = useState<View>("Combat");
  const placed = store.tokens
    .filter((t) => t.unit && seesAny(store, t))
    .sort(
      (a, b) => Number(b.unit!.kind === "pc") - Number(a.unit!.kind === "pc"),
    );
  const units = [...placed, ...store.bench];
  /** Two mechs of one pilot share a callsign, so add the mech's name. */
  const label = ({ unit }: Token) => {
    const twins = units.filter((t) => t.unit!.name === unit!.name);
    const mech = unit!.detail.split(" / ")[0];
    return mech && twins.some((t) => t.unit!.detail !== unit!.detail)
      ? `${unit!.name} (${mech})`
      : unit!.name;
  };
  const token = units.find((t) => t.id === unitId) ?? units[0];
  return (
    <div className="stack">
      {controls}
      {!token && (
        <p className="muted">
          No sheets yet. Import a pilot in the Tac-Net panel.
        </p>
      )}
      {token && (
        <>
          <div className="tabs" role="tablist" aria-label="Units">
            {units.map((t) => (
              <button
                key={t.id}
                role="tab"
                aria-selected={t.id === token.id}
                className={`${t.id === token.id ? "on" : ""} ${isBench(t.id) ? "off-map" : ""}`}
                title={isBench(t.id) ? "Not on this map" : undefined}
                onClick={() => onPick(t.id)}
              >
                {label(t)}
              </button>
            ))}
          </div>
          <Pages
            key={token.id}
            token={token}
            unit={token.unit!}
            picked={picked}
            setView={setView}
          />
        </>
      )}
    </div>
  );
}

function Pages({
  token,
  unit,
  picked,
  setView,
}: {
  token: Token;
  unit: Unit;
  picked: View;
  setView: (v: View) => void;
}) {
  const store = useStore();
  const sheet = unit.sheet ? store.sheets[unit.sheet] : undefined;
  const views: View[] = sheet?.pilot
    ? ["Combat", "Mech gear", "Pilot", "Dice"]
    : sheet && sheet.features.length > 0 && sees(store, token, "features")
      ? ["Combat", "Features", "Dice"]
      : ["Combat", "Dice"];
  const view = views.includes(picked) ? picked : "Combat";
  const edit = (fn: (u: Unit) => Unit) => {
    store.update([token.id], (u) => u && fn(u));
  };
  return (
    <RollerProvider>
      <nav
        aria-label="Sheet pages"
        style={{ gridTemplateColumns: `repeat(${views.length}, 1fr)` }}
      >
        {views.map((v) => (
          <button key={v} aria-pressed={v === view} onClick={() => setView(v)}>
            {v}
          </button>
        ))}
      </nav>
      {!sheet && (store.role === "GM" || unit.kind === "pc") && (
        <p className="muted">
          Weapons, talents and features are missing. To add them, import this
          unit's COMP/CON file again and press Place.
        </p>
      )}
      {isBench(token.id) && (
        <p className="muted">
          Not on this map. Changes are kept and follow the pilot when placed.
        </p>
      )}
      {view === "Combat" && (
        <div className="sheet">
          <div className="stack">
            <Portraits unit={unit} fallback={token.image} />
            {sees(store, token, "stats") && (
              <SheetStats unit={unit} edit={edit} unitId={token.id} />
            )}
            {(store.role === "GM" ||
              unit.kind === "pc" ||
              sees(store, token, "features")) && (
              <CounterList unit={unit} edit={edit} sheet={sheet} />
            )}
            {!isBench(token.id) && (
              <button onClick={() => store.select(token.id)}>
                Select on the map
              </button>
            )}
          </div>
          <UnitEditor
            token={token}
            unit={unit}
            inSheet
            isGm={store.role === "GM"}
            edit={edit}
            remove={() => store.update([token.id], () => undefined)}
          />
        </div>
      )}
      {view === "Mech gear" && sheet && (
        <MechGear sheet={sheet} unit={unit} edit={edit} unitId={token.id} />
      )}
      {view === "Features" && sheet && (
        <NpcFeatures sheet={sheet} unit={unit} edit={edit} unitId={token.id} />
      )}
      {view === "Pilot" && sheet?.pilot && (
        <PilotPage
          pilot={sheet.pilot}
          sheet={sheet}
          unit={unit}
          edit={edit}
          unitId={token.id}
        />
      )}
      {view === "Dice" && (
        <div className="sheet">
          <FreeRoller />
          <RollLog />
        </div>
      )}
    </RollerProvider>
  );
}

function Picture({ src, label }: { src: string; label: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    <figure>
      <img
        src={src}
        alt={label}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
      />
      <figcaption>{label}</figcaption>
    </figure>
  );
}

function Portraits({ unit, fallback }: { unit: Unit; fallback?: string }) {
  const mech = unit.portrait || fallback;
  return (
    <div className="portraits">
      {mech && (
        <Picture
          key={mech}
          src={mech}
          label={unit.kind === "pc" ? "Mech" : "NPC"}
        />
      )}
      {unit.pilotPortrait && (
        <Picture
          key={unit.pilotPortrait}
          src={unit.pilotPortrait}
          label="Pilot"
        />
      )}
    </div>
  );
}

const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);
const EDITABLE: [NumberKey, string][] = [
  ["speed", "Speed"],
  ["evasion", "Evasion"],
  ["edef", "E-Def"],
  ["armor", "Armor"],
  ["sensors", "Sensors"],
  ["save", "Save"],
];

function SheetStats({
  unit,
  edit,
  unitId,
}: {
  unit: Unit;
  unitId: string;
  edit: (fn: (u: Unit) => Unit) => void;
}) {
  const number = (key: NumberKey, label: string) => (
    <NumberInput
      label={label}
      value={unit[key]}
      onChange={(n) => edit((u) => change(u, `${label} to ${n}`, { [key]: n }))}
    />
  );
  return (
    <div className="card">
      <SkillButtons unit={unit} unitId={unitId} />
      <dl className="stat-grid three">
        {EDITABLE.map(([key, label]) => (
          <div key={key}>
            <dt>{label}</dt>
            <dd>{number(key, label)}</dd>
          </div>
        ))}
        <div>
          <dt>Tech atk</dt>
          <dd>{signed(unit.techAttack)}</dd>
        </div>
        <div>
          <dt>Limited</dt>
          <dd>{signed(unit.limited)}</dd>
        </div>
        <div>
          <dt>Size</dt>
          <dd>{unit.size === 0.5 ? "½" : unit.size}</dd>
        </div>
      </dl>
      {unit.repairsMax > 0 && (
        <div className="repairs">
          <span>Repairs</span>
          {number("repairs", "Repairs left")}
          <span>/</span>
          {number("repairsMax", "Repairs maximum")}
        </div>
      )}
    </div>
  );
}
