import { useState } from "react";
import { Action } from "../lancer/actions";
import {
  blankTerms,
  describeTerms,
  readFormula,
  rollTerms,
  totalOf,
} from "../lancer/dice";
import { hasEffect, isActive } from "../lancer/rules";
import {
  endScene,
  NO_REPAIRS,
  preview,
  repairCost,
  rest,
  RestPlan,
} from "../lancer/rest";
import { SheetData } from "../lancer/sheetTypes";
import {
  CONDITIONS,
  overcharge,
  overchargeCost,
  setTurn,
  stabilize,
  StabilizeChoice,
  turnOf,
} from "../lancer/turn";
import { Unit } from "../lancer/unit";
import { useStore } from "../store";
import { Recharge } from "./Recharge";

type Edit = (fn: (u: Unit) => Unit) => void;
type Props = { unit: Unit; unitId: string; edit: Edit };

/** What is left of the turn. Every part can be corrected with a click. */
export function TurnTracker({
  unit,
  unitId,
  edit,
  sheet,
}: Props & { sheet: SheetData }) {
  if (!isActive(unit)) return null;
  const t = turnOf(unit);
  const slots = 2 + (t.over ? 1 : 0);
  const taken = t.quick + (t.full ? 2 : 0);
  const pip = (label: string, used: boolean, flip: () => void, key = label) => (
    <button
      key={key}
      className="pip"
      aria-pressed={used}
      aria-label={`${key}: ${used ? "used" : "available"}`}
      title={used ? "Used. Click if it was not." : "Click to mark it used"}
      onClick={flip}
    >
      {label}
    </button>
  );
  return (
    <div className="card turn-card">
      <small>
        This turn
        {taken > slots && <b> · more actions than allowed</b>}
      </small>
      <div className="pips">
        {pip("Move", !!t.move, () =>
          edit((u) => setTurn(u, "Move", { move: !turnOf(u).move })),
        )}
        {Array.from({ length: slots }, (_, i) =>
          pip(
            "Quick",
            i < taken,
            () =>
              edit((u) => {
                const now = turnOf(u);
                if (i < 2 && now.full)
                  return setTurn(u, "Full action", { full: false });
                return setTurn(u, "Quick action", {
                  quick: Math.max(0, now.quick + (i < taken ? -1 : 1)),
                });
              }),
            `Quick ${i + 1}`,
          ),
        )}
        {pip("Full", !!t.full, () =>
          edit((u) => setTurn(u, "Full action", { full: !turnOf(u).full })),
        )}
      </div>
      {unit.kind === "npc" &&
        sheet.features.some((f) => unit.gear[f.id]?.spent && f.on) && (
          <Recharge unit={unit} unitId={unitId} sheet={sheet} edit={edit} />
        )}
    </div>
  );
}

/** Heat for one more quick action. */
export function Overcharge({ unit, unitId, edit }: Props) {
  const store = useStore();
  const [typed, setTyped] = useState("");
  const cost = overchargeCost(unit);
  const take = (heat: number, detail?: string) => {
    store.roll({
      unitId,
      title: "Overcharge",
      kind: "dice",
      total: heat,
      detail,
      result: `${heat} heat`,
    });
    edit((u) => overcharge(u, heat));
    setTyped("");
  };
  const why = [
    turnOf(unit).over && "Already overcharged this turn.",
    !isActive(unit) && "It is not this unit's turn.",
    hasEffect(unit, "Braced") && "Braced: cannot overcharge.",
    (hasEffect(unit, "Stunned") || hasEffect(unit, "Shut Down")) &&
      "Stunned or Shut Down: cannot overcharge.",
  ].filter(Boolean);
  return (
    <div className="stack tight">
      <div className="buttons">
        <button
          onClick={() => {
            const f = readFormula(cost)!;
            const terms = rollTerms(blankTerms(f));
            take(totalOf(terms, f.plus), describeTerms(terms, f.plus));
          }}
        >
          Overcharge: {cost} heat
        </button>
        {cost !== "1" && (
          <>
            <input
              className="num"
              inputMode="numeric"
              aria-label="Overcharge heat rolled"
              placeholder="typed"
              value={typed}
              onChange={(e) => setTyped(e.target.value.replace(/\D/g, ""))}
            />
            {typed && (
              <button onClick={() => take(Number(typed))}>
                Take {typed} heat
              </button>
            )}
          </>
        )}
      </div>
      {why.length > 0 && <small className="warn">{why.join(" ")}</small>}
    </div>
  );
}

export function StabilizeForm({
  unit,
  edit,
  sheet,
  action,
}: Omit<Props, "unitId"> & { sheet: SheetData; action: Action }) {
  const npc = unit.kind === "npc";
  const conditions = unit.effects.filter((e) => CONDITIONS.includes(e.name));
  const [choice, setChoice] = useState<StabilizeChoice>({
    first: "cool",
    second: "none",
  });
  if (npc)
    return (
      <button
        className="primary"
        onClick={() =>
          edit((u) =>
            stabilize(u, action, sheet, { first: "cool", second: "none" }),
          )
        }
      >
        Stabilize: clear heat and Exposed, reload
      </button>
    );
  const radio = (
    group: "first" | "second",
    value: string,
    label: string,
    effect?: string,
  ) => (
    <label key={`${value}${effect ?? ""}`} className="check">
      <input
        type="radio"
        name={`stabilize-${group}`}
        checked={choice[group] === value && choice.effect === effect}
        onChange={() =>
          setChoice((c) => ({
            ...c,
            [group]: value,
            ...(group === "second" && { effect }),
          }))
        }
      />
      {label}
    </label>
  );
  const first = (value: StabilizeChoice["first"], label: string) => (
    <label className="check">
      <input
        type="radio"
        name="stabilize-first"
        checked={choice.first === value}
        onChange={() => setChoice((c) => ({ ...c, first: value }))}
      />
      {label}
    </label>
  );
  return (
    <div className="stack tight">
      <small>Choose one:</small>
      {first("cool", `Clear all heat (${unit.heat}) and Exposed`)}
      {first("repair", `Spend 1 repair (${unit.repairs} left) for full HP`)}
      <small>And one more:</small>
      {radio("second", "reload", "Reload all Loading weapons")}
      {radio("second", "burn", `Clear all burn (${unit.burn})`)}
      {conditions.map((e) =>
        radio("second", "condition", `Clear ${e.name}`, e.id),
      )}
      {radio("second", "ally", "Clear a condition on an adjacent ally")}
      {choice.second === "ally" && (
        <small>Remove it from the ally&rsquo;s own menu.</small>
      )}
      {choice.first === "repair" && unit.repairs <= 0 && (
        <small className="warn">No repairs left.</small>
      )}
      <button
        className="primary"
        onClick={() => edit((u) => stabilize(u, action, sheet, choice))}
      >
        Stabilize
      </button>
    </div>
  );
}

/** Rest and End scene. Both list what changes before anything does. */
export function RestButtons({
  unit,
  edit,
  sheet,
}: Omit<Props, "unitId"> & { sheet?: SheetData }) {
  const [open, setOpen] = useState<"rest" | "scene">();
  const [plan, setPlan] = useState<RestPlan>(NO_REPAIRS);
  if (!open)
    return (
      <div className="buttons">
        {unit.kind === "pc" && (
          <button
            onClick={() => {
              setPlan(NO_REPAIRS);
              setOpen("rest");
            }}
          >
            Rest (Beta)
          </button>
        )}
        <button onClick={() => setOpen("scene")}>End scene (Beta)</button>
      </div>
    );
  const items = [
    ...(sheet?.mounts.flatMap((m) => m.items) ?? []),
    ...(sheet?.systems ?? []),
  ].filter((i) => unit.gear[i.id]?.destroyed);
  const cost = repairCost(plan);
  const changes = preview(unit, sheet, open, plan);
  const dead = unit.destroyed || unit.structure <= 0;
  const tick = (label: string, on: boolean, next: Partial<RestPlan>) => (
    <label key={label} className="check">
      <input
        type="checkbox"
        checked={on}
        onChange={() => setPlan({ ...plan, ...next })}
      />
      {label}
    </label>
  );
  const add = (key: "structure" | "stress", max: number) =>
    max > 0 && (
      <span className="stepper">
        <button
          aria-label={`Repair less ${key}`}
          disabled={plan[key] <= 0}
          onClick={() => setPlan({ ...plan, [key]: plan[key] - 1 })}
        >
          −
        </button>
        <span>
          {plan[key]} {key} (2 each)
        </span>
        <button
          aria-label={`Repair more ${key}`}
          disabled={plan[key] >= max}
          onClick={() => setPlan({ ...plan, [key]: plan[key] + 1 })}
        >
          +
        </button>
      </span>
    );
  return (
    <div className="card stack" role="alertdialog" aria-label="Confirm">
      <strong>{open === "rest" ? "Rest" : "End scene"}</strong>
      {open === "rest" && (
        <>
          <small>
            Spend repairs: {cost} of {unit.repairs}
          </small>
          {dead &&
            tick("Rebuild the destroyed mech (4)", plan.rebuild, {
              rebuild: !plan.rebuild,
            })}
          {unit.hp < unit.hpMax &&
            !plan.rebuild &&
            tick("Full HP (1)", plan.hp, { hp: !plan.hp })}
          {items.map((i) =>
            tick(`Fix ${i.name} (1)`, plan.items.includes(i.id), {
              items: plan.items.includes(i.id)
                ? plan.items.filter((x) => x !== i.id)
                : [...plan.items, i.id],
            }),
          )}
          {add(
            "structure",
            unit.structureMax - (plan.rebuild ? 1 : unit.structure),
          )}
          {add("stress", unit.stressMax - (plan.rebuild ? 1 : unit.stress))}
          {cost > unit.repairs && (
            <small className="warn">
              That is more repairs than are left. Others may only help with
              rebuilding a destroyed mech.
            </small>
          )}
        </>
      )}
      <small>This will change:</small>
      <ul>
        {changes.map((c) => (
          <li key={c}>{c}</li>
        ))}
        {changes.length === 0 && <li>Nothing</li>}
      </ul>
      <div className="buttons">
        <button
          className="primary"
          onClick={() => {
            edit((u) =>
              open === "rest" ? rest(u, sheet, plan) : endScene(u, sheet),
            );
            setOpen(undefined);
          }}
        >
          {open === "rest" ? "Rest" : "End scene"}
        </button>
        <button onClick={() => setOpen(undefined)}>Cancel</button>
      </div>
    </div>
  );
}
