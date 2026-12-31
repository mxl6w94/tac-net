import { useState } from "react";
import { Action, Body, commonActions, searchActions } from "../lancer/actions";
import {
  attackRequest,
  checkRequest,
  commonAttack,
  Skill,
  SKILL_NAMES,
} from "../lancer/attacks";
import { signed } from "../lancer/dice";
import { SheetData } from "../lancer/sheetTypes";
import { Unit } from "../lancer/unit";
import { useStore } from "../store";
import { useRoller } from "./Roller";

export const NO_SHEET: SheetData = {
  mounts: [],
  systems: [],
  traits: [],
  bonuses: [],
  features: [],
};
export const useSheetOf = (unit: Unit) =>
  useStore().sheets[unit.sheet ?? ""] ?? NO_SHEET;

/** Hull, Agility, Systems and Engineering. Click one to roll it. */
export function SkillButtons({ unit, unitId }: { unit: Unit; unitId: string }) {
  const open = useRoller();
  const sheet = useSheetOf(unit);
  return (
    <div className="skills">
      {(Object.keys(SKILL_NAMES) as Skill[]).map((s) => (
        <button
          key={s}
          aria-label={`Roll ${SKILL_NAMES[s]}`}
          title={`Roll a ${SKILL_NAMES[s]} check or save`}
          onClick={() => open(checkRequest(unit, unitId, sheet, s))}
        >
          <small>{s === "hull" ? "Hull" : SKILL_NAMES[s].slice(0, 3)}</small>
          {signed(unit[s])}
        </button>
      ))}
    </div>
  );
}

/** Every action anyone can take, with its rules. */
export function ActionList({ unit, unitId }: { unit: Unit; unitId: string }) {
  const [query, setQuery] = useState("");
  const [body, setBody] = useState<Body>("mech");
  const found = searchActions(commonActions(unit, body), query);
  const groups = [...new Set(found.map((a) => a.type))];
  return (
    <div className="stack">
      <input
        type="search"
        aria-label="Search actions"
        placeholder="Search actions"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      {unit.kind === "pc" && (
        <div className="buttons" role="group" aria-label="Acting as">
          <button
            aria-pressed={body === "mech"}
            onClick={() => setBody("mech")}
          >
            In the mech
          </button>
          <button
            aria-pressed={body === "pilot"}
            onClick={() => setBody("pilot")}
          >
            Pilot on foot
          </button>
        </div>
      )}
      {groups.map((type) => (
        <section key={type}>
          <h2>{type}</h2>
          <div className="stack tight">
            {found
              .filter((a) => a.type === type)
              .map((a) => (
                <ActionRules
                  key={a.id}
                  action={a}
                  unit={unit}
                  unitId={unitId}
                />
              ))}
          </div>
        </section>
      ))}
      {found.length === 0 && <p className="muted">No action like that.</p>}
    </div>
  );
}

export function ActionRules({
  action: a,
  unit,
  unitId,
}: {
  action: Action;
  unit: Unit;
  unitId: string;
}) {
  const open = useRoller();
  const sheet = useSheetOf(unit);
  const { round } = useStore().combat;
  const attack = commonAttack(a.id, unit);
  return (
    <details className="rules item">
      <summary>
        <strong>{a.name}</strong>
        {a.terse && <small>{a.terse}</small>}
      </summary>
      <p>{a.text}</p>
      {attack && (
        <button
          className="roll-button"
          onClick={() =>
            open(
              attackRequest(
                unit,
                unitId,
                sheet,
                { id: a.id, name: a.name, text: "", tags: [] },
                attack,
                round,
              ),
            )
          }
        >
          {attack.type === "tech" ? "Tech attack" : "Attack"}
        </button>
      )}
    </details>
  );
}
