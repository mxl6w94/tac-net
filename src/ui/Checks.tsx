import { useRef, useState } from "react";
import { checkRequest } from "../lancer/attacks";
import {
  breakItems,
  COUNTDOWN,
  destroy,
  directHit,
  finishCheck,
  readCheck,
} from "../lancer/rules";
import { SheetData } from "../lancer/sheetTypes";
import { Choice, traumaChoices } from "../lancer/trauma";
import { Check, Unit } from "../lancer/unit";
import { useStore } from "../store";
import { NO_SHEET } from "./Actions";
import { useRoller } from "./Roller";

type Edit = (fn: (u: Unit) => Unit) => void;
const d6 = () => 1 + Math.floor(Math.random() * 6);

/** A structure or overheating check, from the dice to what it does. */
export function CheckCard({
  check,
  more,
  unit,
  unitId,
  edit: save,
}: {
  check: Check;
  more: number;
  unit: Unit;
  unitId: string;
  edit: Edit;
}) {
  const open = useRoller();
  const store = useStore();
  const sheet = unit.sheet ? store.sheets[unit.sheet] : undefined;
  const [rolls, setRolls] = useState<number[]>(() => Array(check.dice).fill(0));
  /** System Trauma had nothing to destroy. */
  const [direct, setDirect] = useState(false);
  const done = rolls.every((r) => r >= 1 && r <= 6);
  /** Dice already in the log, so typed ones are added once they are acted on. */
  const logged = useRef("");
  const log = (dice: number[]) => {
    if (dice.some((r) => r < 1 || r > 6) || logged.current === dice.join())
      return;
    logged.current = dice.join();
    store.roll({
      unitId,
      title:
        check.type === "structure" ? "Structure check" : "Overheating check",
      kind: check.type,
      total: Math.min(...dice),
      detail: `${dice.length}d6, lowest: ${dice.join(", ")}`,
      result: readCheck(check, dice).title,
    });
  };
  const edit: Edit = (fn) => {
    log(rolls);
    save(fn);
  };
  const outcome = !done
    ? undefined
    : direct
      ? directHit(check.remaining)
      : readCheck(check, rolls);
  const finish = (...args: [string?, Partial<Unit>?, { turns: number }?]) =>
    edit((u) => finishCheck(u, check.id, ...args));
  const next = outcome?.next;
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
          onClick={() => {
            setDirect(false);
            const dice = rolls.map(d6);
            setRolls(dice);
            logged.current = "";
            log(dice);
          }}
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
            onChange={(e) => {
              setDirect(false);
              const n = Number(e.target.value.replace(/\D/g, ""));
              setRolls(rolls.map((old, j) => (j === i ? n : old)));
            }}
          />
        ))}
      </div>
      {outcome && (
        <p>
          <strong>{outcome.title}.</strong> {outcome.text}
        </p>
      )}
      {next === "trauma" && (
        <Trauma
          key={rolls.join()}
          check={check}
          unit={unit}
          sheet={sheet}
          edit={edit}
          onNothing={() => setDirect(true)}
          onRoll={(n) =>
            store.roll({
              unitId,
              title: "System Trauma",
              kind: "structure",
              total: n,
              result: n <= 3 ? "Weapons on one mount" : "One system",
            })
          }
        />
      )}
      <div className="buttons">
        {next === "destroyed" && (
          <button className="danger" onClick={() => edit((u) => destroy(u))}>
            Mark destroyed
          </button>
        )}
        {(next === "hull" || next === "engineering") && (
          <button
            onClick={() =>
              open(
                checkRequest(
                  unit,
                  unitId,
                  sheet ?? NO_SHEET,
                  next === "hull" ? "hull" : "eng",
                ),
              )
            }
          >
            Roll {next === "hull" ? "Hull" : "Engineering"}
          </button>
        )}
        {next === "hull" && (
          <>
            <button onClick={() => finish("Stunned")}>Passed: Stunned</button>
            <button className="danger" onClick={() => edit((u) => destroy(u))}>
              Failed: destroyed
            </button>
          </>
        )}
        {next === "engineering" && (
          <>
            <button onClick={() => finish("Exposed")}>Passed: Exposed</button>
            <button
              className="danger"
              onClick={() => finish(COUNTDOWN, {}, { turns: d6() })}
            >
              Failed: roll 1d6 turns
            </button>
          </>
        )}
        {next === "meltdown" && (
          <button
            className="danger"
            onClick={() => finish(undefined, { meltdown: "coming" })}
          >
            Start meltdown
          </button>
        )}
        {outcome?.status && (
          <button className="primary" onClick={() => finish(outcome.status)}>
            Apply {outcome.status}
          </button>
        )}
        <button onClick={() => finish()}>
          {next === "trauma" && !sheet ? "Done" : "Dismiss"}
        </button>
      </div>
    </div>
  );
}

function Trauma({
  check,
  unit,
  sheet,
  edit,
  onNothing,
  onRoll,
}: {
  check: Check;
  unit: Unit;
  sheet?: SheetData;
  edit: Edit;
  onNothing: () => void;
  onRoll: (n: number) => void;
}) {
  const [roll, setRoll] = useState(0);
  if (!sheet)
    return <small>No sheet, so mark what was destroyed by hand.</small>;
  const { weapons, systems, guard } = traumaChoices(unit, sheet);
  if (weapons.length + systems.length === 0)
    return (
      <button className="primary" onClick={onNothing}>
        Nothing left to destroy: Direct Hit
      </button>
    );
  const rolledWeapon = roll <= 3;
  const isWeapon = rolledWeapon ? weapons.length > 0 : systems.length === 0;
  const choices: Choice[] = isWeapon ? weapons : systems;
  return (
    <div className="stack">
      <div className="buttons">
        <button
          onClick={() => {
            const n = d6();
            setRoll(n);
            onRoll(n);
          }}
        >
          Roll 1d6
        </button>
        <input
          className="num"
          aria-label="System Trauma die"
          placeholder="d6"
          value={roll || ""}
          onChange={(e) =>
            setRoll(Math.min(6, Number(e.target.value.replace(/\D/g, ""))))
          }
        />
      </div>
      {roll > 0 && (
        <>
          <small>
            {rolledWeapon !== isWeapon &&
              `No ${rolledWeapon ? "weapons" : "systems"} left to destroy, so it is the other result. `}
            {isWeapon
              ? "Pick one mount. All its weapons are destroyed."
              : "Pick one system to destroy."}
          </small>
          {isWeapon && guard && (
            <button
              className="primary"
              onClick={() =>
                edit((u) =>
                  finishCheck(u, check.id, undefined, {
                    gear: {
                      ...u.gear,
                      [guard.id]: {
                        ...u.gear[guard.id],
                        used: (u.gear[guard.id]?.used ?? 0) + 1,
                      },
                    },
                  }),
                )
              }
            >
              Use {guard.name}: destroy nothing
            </button>
          )}
          {choices.map((c) => (
            <button
              key={c.ids.join()}
              className="row-button"
              onClick={() =>
                edit((u) => breakItems(u, check.id, c.label, c.ids))
              }
            >
              {c.label}
            </button>
          ))}
        </>
      )}
    </div>
  );
}
