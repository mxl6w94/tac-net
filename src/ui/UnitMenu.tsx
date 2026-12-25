import { useState } from "react";
import {
  addEffect,
  applyDamage,
  calculateDamage,
  DamageInput,
  finishCheck,
  hasEffect,
  removeEffect,
  fullRepair,
  inDangerZone,
  isDestroyed,
  isMeltingDown,
  loseOne,
  resetUnit,
  readCheck,
} from "../lancer/rules";
import {
  blankUnit,
  change,
  Check,
  DAMAGE_TYPES,
  DamageType,
  NumberKey,
  undo,
  Unit,
} from "../lancer/unit";
import { isBench, useRoster } from "../roster";
import { canSee, canSeeStats, Token, useStore } from "../store";
import { EffectList, EffectPicker, ExpiredEffects } from "./Effects";
import { NumberInput } from "./NumberInput";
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
  if (!canSeeStats(store, token))
    return (
      <NpcBasics key={token.id} token={token} unit={token.unit} edit={edit} />
    );
  return (
    <UnitEditor
      key={token.id}
      token={token}
      unit={token.unit}
      edit={edit}
      isGm={store.role === "GM"}
      remove={() => store.update([token.id], () => undefined)}
    />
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

/** What a player gets for an NPC: effects and turns, but no stats. */
function NpcBasics({ token, unit, edit }: Props & { token: Token }) {
  const store = useStore();
  return (
    <div className="stack">
      <header>
        <div className="title">
          <strong>{unit.name}</strong>
          <small>NPC stats are hidden</small>
        </div>
        <button onClick={() => store.setShowNpcs(true)}>Show stats</button>
      </header>
      {isDestroyed(unit) && <div className="alert">Destroyed</div>}
      <ExpiredEffects unit={unit} edit={edit} />
      <TurnButton token={token} wide />
      <EffectList unit={unit} edit={edit} showZone={false} />
      <EffectPicker
        active={unit.effects.map((e) => e.name)}
        onAdd={(name, timer) => edit((u) => addEffect(u, name, timer))}
      />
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
  const [tab, setTab] = useState<"Damage" | "Effects" | "Stats">("Damage");
  const last = unit.history.at(-1);
  return (
    <div className="stack">
      <header>
        <div className="title">
          <strong>{unit.name}</strong>
          <small>{unit.detail}</small>
        </div>
        {isGm && !isBench(token.id) && (
          <button
            aria-pressed={unit.hidden}
            title="Hide this unit's stats from players, even if they show NPC stats"
            onClick={() => edit((u) => ({ ...u, hidden: !u.hidden }))}
          >
            {unit.hidden ? "Hidden" : "Hide"}
          </button>
        )}
        <button
          disabled={!last}
          title={last ? `Undo: ${last.label}` : "Nothing to undo"}
          onClick={() => edit(undo)}
        >
          Undo
        </button>
      </header>

      {isDestroyed(unit) && <div className="alert">Destroyed</div>}
      {isMeltingDown(unit) && (
        <div className="alert">
          Reactor meltdown at the end of its next turn
        </div>
      )}
      {unit.checks.length > 0 && !isDestroyed(unit) && (
        <CheckCard
          key={unit.checks[0].id}
          check={unit.checks[0]}
          more={unit.checks.length - 1}
          edit={edit}
        />
      )}

      <ExpiredEffects unit={unit} edit={edit} />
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
      {unit.burn > 0 && <BurnRow unit={unit} edit={edit} />}

      {!isBench(token.id) && <TurnButton token={token} wide />}
      {!inSheet && store.openSheet && (
        <button onClick={() => store.openSheet!(token.id)}>
          Open character sheet
        </button>
      )}

      <nav>
        {(["Damage", "Effects", "Stats"] as const).map((t) => (
          <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>
            {t}
          </button>
        ))}
      </nav>
      {tab === "Damage" && <DamageTab unit={unit} edit={edit} />}
      {tab === "Effects" && <EffectsTab unit={unit} edit={edit} />}
      {tab === "Stats" && (
        <StatsTab
          unit={unit}
          edit={edit}
          remove={isBench(token.id) ? undefined : remove}
        />
      )}
      <ResetButton edit={edit} />
    </div>
  );
}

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

function BurnRow({ unit, edit }: Props) {
  return (
    <div className="card">
      <span>Burn {unit.burn}: Engineering check at end of turn</span>
      <div className="buttons">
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

function CheckCard({
  check,
  more,
  edit,
}: {
  check: Check;
  more: number;
  edit: Edit;
}) {
  const [rolls, setRolls] = useState<number[]>(() => Array(check.dice).fill(0));
  const done = rolls.every((r) => r >= 1 && r <= 6);
  const outcome = done ? readCheck(check, rolls) : undefined;
  return (
    <div className="card alerting">
      <strong>
        {check.type === "structure" ? "Structure check" : "Overheating check"}
        {more > 0 && ` (+${more} more)`}
      </strong>
      <small>
        {check.dice}d6, lowest counts. {check.remaining}{" "}
        {check.type === "structure" ? "structure" : "stress"} left.
      </small>
      <div className="buttons">
        <button
          onClick={() =>
            setRolls(rolls.map(() => 1 + Math.floor(Math.random() * 6)))
          }
        >
          Roll
        </button>
        {rolls.map((r, i) => (
          <input
            key={i}
            className="num"
            aria-label={`Die ${i + 1}`}
            placeholder="d6"
            value={r || ""}
            onChange={(e) =>
              setRolls(
                rolls.map((old, j) =>
                  j === i ? Number(e.target.value.replace(/\D/g, "")) : old,
                ),
              )
            }
          />
        ))}
      </div>
      {outcome && (
        <p>
          <strong>{outcome.title}.</strong> {outcome.text}
        </p>
      )}
      <div className="buttons">
        {outcome?.status && (
          <button
            className="primary"
            onClick={() =>
              edit((u) => finishCheck(u, check.id, outcome.status))
            }
          >
            Apply {outcome.status}
          </button>
        )}
        <button onClick={() => edit((u) => finishCheck(u, check.id))}>
          {outcome && !outcome.status ? "Done" : "Dismiss"}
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
      {hasEffect(unit, "Lock On") && (
        <div className="card">
          <small>
            Lock On can be used up for +1 accuracy on the attack roll.
          </small>
          <button
            onClick={() =>
              edit((u) => {
                const lock = u.effects.find((e) => e.name === "Lock On");
                return lock ? removeEffect(u, lock.id) : u;
              })
            }
          >
            Use Lock On
          </button>
        </div>
      )}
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

function EffectsTab({ unit, edit }: Props) {
  return (
    <div className="stack">
      <EffectList unit={unit} edit={edit} />
      <EffectPicker
        active={unit.effects.map((e) => e.name)}
        onAdd={(name, timer) => edit((u) => addEffect(u, name, timer))}
      />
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

function StatsTab({ unit, edit, remove }: Props & { remove?: () => void }) {
  const store = useStore();
  const [saved, setSaved] = useState(false);
  const [confirming, setConfirming] = useState(false);
  return (
    <div className="stack">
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
      <div className="fields">
        {STATS.map(([key, label]) => (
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
        ))}
      </div>
      <div className="buttons">
        <button
          onClick={() =>
            edit((u) => ({ ...u, kind: u.kind === "pc" ? "npc" : "pc" }))
          }
        >
          {unit.kind === "pc" ? "Player" : "NPC"}
        </button>
        <button onClick={() => edit(fullRepair)}>Full repair</button>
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
    </div>
  );
}
