import { useState } from "react";
import {
  addEffect,
  applyDamage,
  calculateDamage,
  DamageInput,
  destroy,
  fullRepair,
  inDangerZone,
  isActive,
  isDestroyed,
  isMeltingDown,
  loseOne,
  resetUnit,
  stopMeltdown,
  undestroy,
} from "../lancer/rules";
import {
  blankUnit,
  change,
  DAMAGE_TYPES,
  DamageType,
  NumberKey,
  undo,
  Unit,
} from "../lancer/unit";
import { isBench, useRoster } from "../roster";
import { canSee, sees, seesAny, Token, useStore } from "../store";
import { checkRequest } from "../lancer/attacks";
import { ActionList, NO_SHEET, SkillButtons, useSheetOf } from "./Actions";
import { CheckCard } from "./Checks";
import {
  EffectList,
  EffectPicker,
  ExpiredEffects,
  LockOnReminder,
} from "./Effects";
import { CounterList } from "./Counters";
import { NumberInput } from "./NumberInput";
import { Overcharge, RestButtons, TurnTracker } from "./Turn";
import { RevealControls } from "./Reveal";
import { RollerProvider, useRoller } from "./Roller";
import { damageText } from "../lancer/log";
import { TurnButton } from "./TurnButton";

export type Edit = (fn: (u: Unit) => Unit) => void;
type Props = { unit: Unit; edit: Edit };

export function UnitMenu() {
  const store = useStore();
  const token = store.tokens.find((t) => t.id === store.selection[0]);
  if (!token) return <p className="muted">Select a token.</p>;
  if (!canSee(store, token)) return <p className="muted">Stats are hidden.</p>;
  if (!token.unit) return <Assign tokenId={token.id} />;
  const edit: Edit = (fn) => {
    store.update([token.id], (u) => u && fn(u));
  };
  return (
    <RollerProvider key={token.id}>
      <UnitEditor
        token={token}
        unit={token.unit}
        edit={edit}
        isGm={store.role === "GM"}
        remove={() => store.update([token.id], () => undefined)}
      />
    </RollerProvider>
  );
}

function Assign({ tokenId }: { tokenId: string }) {
  const store = useStore();
  const roster = useRoster();
  return (
    <div className="stack">
      <strong>Who is this token?</strong>
      {roster.map((e) => (
        <button
          key={e.id}
          className="row-button"
          onClick={() => store.place([tokenId], e)}
        >
          <span>{e.unit.name}</span>
          <small>{e.unit.detail}</small>
        </button>
      ))}
      {roster.length === 0 && (
        <p className="muted">
          Import COMP/CON files in the Tac-Net panel and they will be listed
          here.
        </p>
      )}
      <button onClick={() => store.update([tokenId], () => blankUnit())}>
        Enter stats by hand
      </button>
    </div>
  );
}

export function UnitEditor({
  token,
  unit,
  edit,
  isGm,
  remove,
  inSheet,
}: Props & {
  token: Token;
  isGm: boolean;
  remove: () => void;
  inSheet?: boolean;
}) {
  const store = useStore();
  const [picked, setTab] = useState<Tab>("Damage");
  const last = unit.history.at(-1);
  const isNpc = unit.kind === "npc";
  const vitals = sees(store, token, "vitals");
  const stats = sees(store, token, "stats");
  const tabs = TABS.filter(
    (t) => (t !== "Damage" || vitals) && (t !== "Stats" || stats),
  );
  const tab = tabs.includes(picked) ? picked : tabs[0];
  /** Players may change what they see of an NPC, but not what it is. */
  const owner = isGm || !isNpc;
  const canAct = owner || sees(store, token, "features");
  const sheet = store.sheets[unit.sheet ?? ""];
  return (
    <div className="stack">
      <header>
        <div className="title">
          <strong>{unit.name}</strong>
          {stats && <small>{unit.detail}</small>}
        </div>
        {isGm && !isBench(token.id) && (
          <button
            aria-pressed={unit.hidden}
            title="Hide this unit's stats from players, even if you revealed them"
            onClick={() => edit((u) => ({ ...u, hidden: !u.hidden }))}
          >
            {unit.hidden ? "Hidden" : "Hide"}
          </button>
        )}
        {vitals && (
          <button
            disabled={!last}
            title={last ? `Undo: ${last.label}` : "Nothing to undo"}
            onClick={() => edit(undo)}
          >
            Undo
          </button>
        )}
      </header>

      {isGm && isNpc && <RevealControls unit={unit} edit={edit} />}
      {isDestroyed(unit) && (
        <div className="alert row">
          Destroyed
          {vitals && (
            <button onClick={() => edit(undestroy)}>Not destroyed</button>
          )}
        </div>
      )}
      {vitals && isMeltingDown(unit) && (
        <div className="card alerting">
          <span className="alert">
            Reactor meltdown at the end of its next turn
          </span>
          <div className="buttons">
            <button
              className="danger"
              onClick={() => edit((u) => destroy(u, "Reactor meltdown"))}
            >
              Mech destroyed
            </button>
            <button onClick={() => edit(stopMeltdown)}>Meltdown stopped</button>
          </div>
        </div>
      )}
      {vitals && unit.checks.length > 0 && !isDestroyed(unit) && (
        <CheckCard
          key={unit.checks[0].id}
          check={unit.checks[0]}
          more={unit.checks.length - 1}
          unit={unit}
          unitId={token.id}
          edit={edit}
        />
      )}

      <ExpiredEffects unit={unit} edit={edit} />
      {vitals && (
        <>
          <Gauge unit={unit} edit={edit} label="HP" value="hp" max="hpMax" />
          <Gauge
            unit={unit}
            edit={edit}
            label={inDangerZone(unit) ? "Heat !" : "Heat"}
            value="heat"
            max="heatMax"
          />
          <Gauge
            unit={unit}
            edit={edit}
            label="Structure"
            value="structure"
            max="structureMax"
          />
          <Gauge
            unit={unit}
            edit={edit}
            label="Stress"
            value="stress"
            max="stressMax"
          />
          {unit.burn > 0 && (
            <BurnRow unit={unit} edit={edit} unitId={token.id} />
          )}
        </>
      )}

      {!isBench(token.id) && <TurnButton token={token} wide />}
      {canAct && (
        <TurnTracker
          unit={unit}
          unitId={token.id}
          edit={edit}
          sheet={sheet ?? NO_SHEET}
        />
      )}
      {!isNpc && isActive(unit) && (
        <Overcharge unit={unit} unitId={token.id} edit={edit} />
      )}
      {!inSheet && store.openSheet && seesAny(store, token) && (
        <button onClick={() => store.openSheet!(token.id)}>
          Open character sheet
        </button>
      )}
      <EffectList unit={unit} edit={edit} showZone={vitals} />

      <nav className="tabs-2">
        {tabs.map((t) => (
          <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>
            {t}
          </button>
        ))}
      </nav>
      {tab === "Damage" && <DamageTab unit={unit} edit={edit} />}
      {tab === "Effects" && <EffectsTab unit={unit} edit={edit} open={stats} />}
      {tab === "Actions" && (
        <ActionList unit={unit} unitId={token.id} edit={edit} canAct={canAct} />
      )}
      {tab === "Stats" && !inSheet && (
        <SkillButtons unit={unit} unitId={token.id} />
      )}
      {tab === "Stats" && (
        <StatsTab
          unit={unit}
          edit={edit}
          owner={owner}
          vitals={vitals}
          remove={isBench(token.id) ? undefined : remove}
        />
      )}
      {tab === "Stats" && !inSheet && canAct && (
        <CounterList unit={unit} edit={edit} sheet={sheet} />
      )}
      {owner && tab === "Stats" && (
        <RestButtons unit={unit} edit={edit} sheet={sheet} />
      )}
      {owner && <ResetButton edit={edit} />}
    </div>
  );
}
const TABS = ["Damage", "Effects", "Actions", "Stats"] as const;
type Tab = (typeof TABS)[number];

function ResetButton({ edit }: { edit: Edit }) {
  const [asking, setAsking] = useState(false);
  if (!asking)
    return (
      <button className="reset" onClick={() => setAsking(true)}>
        Reset to imported stats
      </button>
    );
  return (
    <div className="card reset" role="alertdialog" aria-label="Confirm reset">
      <span>
        Are you sure? This refills HP, structure, stress, repairs, uses and core
        power, clears heat and effects, and undoes stats changed by hand.
      </span>
      <div className="buttons">
        <button
          className="danger"
          onClick={() => {
            edit(resetUnit);
            setAsking(false);
          }}
        >
          Yes, reset
        </button>
        <button onClick={() => setAsking(false)}>Cancel</button>
      </div>
    </div>
  );
}

export function Gauge({
  unit,
  edit,
  label,
  value,
  max,
}: Props & { label: string; value: NumberKey; max: NumberKey }) {
  const set = (key: NumberKey, n: number) =>
    edit((u) => change(u, `${label} ${u[key]} to ${n}`, { [key]: n }));
  return (
    <div className={`gauge ${value}`}>
      <span>{label}</span>
      <button
        aria-label={`${label} down`}
        disabled={unit[value] <= 0}
        onClick={() =>
          value === "structure" || value === "stress"
            ? edit((u) => loseOne(u, value))
            : set(value, unit[value] - 1)
        }
      >
        −
      </button>
      <NumberInput
        label={label}
        value={unit[value]}
        onChange={(n) => set(value, n)}
      />
      <span>/</span>
      <NumberInput
        label={`${label} maximum`}
        value={unit[max]}
        onChange={(n) => set(max, n)}
      />
      <button
        aria-label={`${label} up`}
        disabled={unit[value] >= unit[max]}
        onClick={() => set(value, unit[value] + 1)}
      >
        +
      </button>
    </div>
  );
}

function BurnRow({ unit, edit, unitId }: Props & { unitId: string }) {
  const open = useRoller();
  const sheet = useSheetOf(unit);
  return (
    <div className="card">
      <span>Burn {unit.burn}: Engineering check at end of turn</span>
      <div className="buttons">
        <button
          onClick={() =>
            open({ ...checkRequest(unit, unitId, sheet, "eng"), title: "Burn" })
          }
        >
          Roll
        </button>
        <button
          onClick={() => edit((u) => change(u, "Burn cleared", { burn: 0 }))}
        >
          Passed
        </button>
        <button
          onClick={() =>
            edit((u) =>
              applyDamage(
                u,
                {
                  damage: calculateDamage(u, { burn: u.burn }).damage,
                  heat: 0,
                  burn: 0,
                },
                "Burn",
              ),
            )
          }
        >
          Failed: take {calculateDamage(unit, { burn: unit.burn }).damage}
        </button>
      </div>
    </div>
  );
}

const SHORT: Record<DamageType, string> = {
  kinetic: "Kin",
  energy: "Enrg",
  explosive: "Expl",
  burn: "Burn",
  heat: "Heat",
};

function DamageTab({ unit, edit }: Props) {
  const [input, setInput] = useState<DamageInput>({});
  const [ap, setAp] = useState(false);
  const [half, setHalf] = useState(false);
  /** Final numbers the user typed over the calculated ones. */
  const [override, setOverride] = useState<{
    damage?: number;
    heat?: number;
    burn?: number;
  }>({});
  const { log } = useStore();
  const recent = log
    .filter((e) => e.damage?.length)
    .slice(-3)
    .reverse();
  const calc = calculateDamage(unit, input, { ap, half });
  const final = { ...calc, ...override };
  const any = final.damage > 0 || final.heat > 0 || final.burn > 0;
  const reset = () => {
    setInput({});
    setAp(false);
    setHalf(false);
    setOverride({});
  };
  return (
    <div className="stack">
      {recent.length > 0 && (
        <div className="stack tight">
          <small>Fill in from a recent roll:</small>
          {recent.map((e) => (
            <button
              key={e.id}
              className="row-button"
              aria-label={`Use ${damageText(e.damage)} from ${e.unit ?? e.who}`}
              onClick={() => {
                setOverride({});
                setHalf(false);
                setAp(!!e.ap);
                setInput(
                  Object.fromEntries(e.damage!.map((d) => [d.type, d.n])),
                );
              }}
            >
              <span>
                {damageText(e.damage)}
                {e.ap && ", AP"}
              </span>
              <small>
                {e.unit ?? e.who}: {e.title}
              </small>
            </button>
          ))}
        </div>
      )}
      <div className="fields five">
        {DAMAGE_TYPES.map((t) => (
          <label key={t}>
            {SHORT[t]}
            <input
              className="num"
              inputMode="numeric"
              placeholder="0"
              value={input[t] || ""}
              onChange={(e) => {
                setOverride({});
                setInput({
                  ...input,
                  [t]: Number(e.target.value.replace(/\D/g, "")),
                });
              }}
            />
          </label>
        ))}
      </div>
      <div className="buttons">
        <button aria-pressed={ap} onClick={() => setAp(!ap)}>
          AP
        </button>
        <button
          aria-pressed={half}
          title="Half damage from a save, Brace, and so on"
          onClick={() => setHalf(!half)}
        >
          Half
        </button>
      </div>
      <div className="card">
        <small>
          {calc.notes.join(". ") || `Armor ${unit.armor}`}. Edit the result if
          needed:
        </small>
        <div className="fields">
          {(["damage", "heat", "burn"] as const).map((k) => (
            <label key={k}>
              {k === "damage" ? "To HP" : k === "heat" ? "Heat" : "Mark burn"}
              <NumberInput
                label={k}
                value={final[k]}
                onChange={(n) => setOverride({ ...override, [k]: n })}
              />
            </label>
          ))}
        </div>
      </div>
      <LockOnReminder unit={unit} edit={edit} />
      <button
        className="primary wide"
        disabled={!any}
        onClick={() => {
          edit((u) => applyDamage(u, final));
          reset();
        }}
      >
        Apply
      </button>
    </div>
  );
}

function EffectsTab({ unit, edit, open }: Props & { open: boolean }) {
  return (
    <div className="stack">
      <EffectPicker
        active={unit.effects.map((e) => e.name)}
        onAdd={(name, timer, note) =>
          edit((u) => addEffect(u, name, timer, note))
        }
      />
      {open && <Resistances unit={unit} edit={edit} />}
    </div>
  );
}

function Resistances({ unit, edit }: Props) {
  return (
    <div className="stack">
      <small>Resistance</small>
      <div className="chips">
        {DAMAGE_TYPES.map((t) => (
          <button
            key={t}
            aria-pressed={unit.resist.includes(t)}
            onClick={() =>
              edit((u) =>
                change(u, `Resist ${t}`, {
                  resist: u.resist.includes(t)
                    ? u.resist.filter((r) => r !== t)
                    : [...u.resist, t],
                }),
              )
            }
          >
            {t}
          </button>
        ))}
      </div>
    </div>
  );
}

const STATS: [NumberKey, string][] = [
  ["overshield", "Overshield"],
  ["burn", "Burn"],
  ["armor", "Armor"],
  ["evasion", "Evasion"],
  ["edef", "E-Def"],
  ["speed", "Speed"],
  ["save", "Save"],
  ["sensors", "Sensors"],
  ["activations", "Turns"],
];

const VITALS: NumberKey[] = ["overshield", "burn"];

function StatsTab({
  unit,
  edit,
  remove,
  owner,
  vitals,
}: Props & { remove?: () => void; owner: boolean; vitals: boolean }) {
  const store = useStore();
  const [saved, setSaved] = useState(false);
  const [confirming, setConfirming] = useState(false);
  return (
    <div className="stack">
      {owner && (
        <label className="name">
          Name
          <input
            key={unit.name}
            defaultValue={unit.name}
            onBlur={(e) => {
              const name = e.target.value.trim();
              if (name && name !== unit.name) edit((u) => ({ ...u, name }));
            }}
          />
        </label>
      )}
      <div className="fields">
        {STATS.filter(([key]) => vitals || !VITALS.includes(key)).map(
          ([key, label]) => (
            <label key={key}>
              {label}
              <NumberInput
                label={label}
                value={unit[key]}
                onChange={(n) =>
                  edit((u) => change(u, `${label} to ${n}`, { [key]: n }))
                }
              />
            </label>
          ),
        )}
      </div>
      {owner && (
        <div className="buttons">
          <button
            onClick={() =>
              edit((u) => ({ ...u, kind: u.kind === "pc" ? "npc" : "pc" }))
            }
          >
            {unit.kind === "pc" ? "Player" : "NPC"}
          </button>
          <button onClick={() => edit(fullRepair)}>Full repair</button>
          {!isDestroyed(unit) && (
            <button onClick={() => edit((u) => destroy(u))}>
              Mark destroyed
            </button>
          )}
          <button
            title="Keep these numbers for the next scene"
            onClick={() => {
              store.saveToRoster(unit);
              setSaved(true);
            }}
          >
            {saved ? "Saved" : "Save to roster"}
          </button>
          {remove && confirming && (
            <button className="danger" onClick={remove}>
              Really remove?
            </button>
          )}
          {remove && !confirming && (
            <button onClick={() => setConfirming(true)}>Remove stats</button>
          )}
        </div>
      )}
    </div>
  );
}
