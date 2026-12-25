import { ReactNode, useState } from "react";
import { NumberKey, change, Unit } from "../lancer/unit";
import { canSeeStats, useStore } from "../store";
import { NumberInput } from "./NumberInput";
import { UnitEditor } from "./UnitMenu";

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
  const units = store.tokens
    .filter((t) => t.unit && canSeeStats(store, t))
    .sort(
      (a, b) => Number(b.unit!.kind === "pc") - Number(a.unit!.kind === "pc"),
    );
  const token = units.find((t) => t.id === unitId) ?? units[0];
  return (
    <div className="stack">
      {controls}
      {!token && (
        <p className="muted">
          No sheets yet. Import a pilot in the Tac-Net panel and place it on a
          token.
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
                className={t.id === token.id ? "on" : ""}
                onClick={() => onPick(t.id)}
              >
                {t.unit!.name}
              </button>
            ))}
          </div>
          <div className="sheet" key={token.id}>
            <div className="stack">
              <Portraits unit={token.unit!} fallback={token.image} />
              <SheetStats
                unit={token.unit!}
                edit={(fn) => store.update([token.id], (u) => u && fn(u))}
              />
              <button onClick={() => store.select(token.id)}>
                Select on the map
              </button>
            </div>
            <UnitEditor
              token={token}
              unit={token.unit!}
              inSheet
              isGm={store.role === "GM"}
              edit={(fn) => store.update([token.id], (u) => u && fn(u))}
              remove={() => store.update([token.id], () => undefined)}
            />
          </div>
        </>
      )}
    </div>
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
}: {
  unit: Unit;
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
      <dl className="stat-grid four">
        {(
          [
            ["Hull", unit.hull],
            ["Agi", unit.agi],
            ["Sys", unit.sys],
            ["Eng", unit.eng],
          ] as const
        ).map(([label, n]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{signed(n)}</dd>
          </div>
        ))}
      </dl>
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
