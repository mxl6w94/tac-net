import { useState } from "react";
import {
  allActions,
  Body,
  commonActions,
  FoundAction,
  searchActions,
} from "../lancer/actions";
import {
  Attack,
  attackRequest,
  attacksOf,
  checkRequest,
  commonAttack,
  isTechAction,
  Skill,
  SKILL_NAMES,
} from "../lancer/attacks";
import { signed } from "../lancer/dice";
import { aboutItem } from "../lancer/log";
import { selfEffects } from "../lancer/selfEffects";
import { Item, SheetData } from "../lancer/sheetTypes";
import {
  costOf,
  isUsed,
  spendWeapon,
  takeAction,
  warnings,
} from "../lancer/turn";
import { Unit } from "../lancer/unit";
import { useStore } from "../store";
import { useRoller } from "./Roller";
import { Overcharge, StabilizeForm } from "./Turn";

type Edit = (fn: (u: Unit) => Unit) => void;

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

/** Every action this unit can take, with its rules. */
export function ActionList({
  unit,
  unitId,
  edit,
  canAct,
}: {
  unit: Unit;
  unitId: string;
  edit: Edit;
  /** False for players looking at an NPC whose abilities are secret. */
  canAct: boolean;
}) {
  const [query, setQuery] = useState("");
  const [body, setBody] = useState<Body>("mech");
  const sheet = useSheetOf(unit);
  const all: FoundAction[] = canAct
    ? allActions(unit, sheet, body)
    : commonActions(unit, body);
  const found = searchActions(all, query);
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
                <ActionCard
                  key={a.id}
                  action={a}
                  unit={unit}
                  unitId={unitId}
                  sheet={sheet}
                  edit={edit}
                  canAct={canAct}
                />
              ))}
          </div>
        </section>
      ))}
      {found.length === 0 && <p className="muted">No action like that.</p>}
    </div>
  );
}

/** Actions that are an attack with weapons the unit has. */
const WITH_WEAPON = /^act_(skirmish|barrage|overwatch(_npc)?)$/;

function ActionCard({
  action: a,
  unit,
  unitId,
  sheet,
  edit,
  canAct,
}: {
  action: FoundAction;
  unit: Unit;
  unitId: string;
  sheet: SheetData;
  edit: Edit;
  canAct: boolean;
}) {
  const open = useRoller();
  const store = useStore();
  const { round } = store.combat;
  const used = isUsed(unit, a);
  const warn = canAct ? warnings(unit, a, a.item) : [];
  const roll = (item: Item, attack: Attack) =>
    open({
      ...attackRequest(unit, unitId, sheet, item, attack, round),
      // Using the action has already spent it.
      item: undefined,
      hint: undefined,
    });
  /** Everyone has the common actions, so those need no explanation. */
  const announce = () =>
    store.roll({
      unitId,
      title: a.name,
      kind: "use",
      total: 0,
      ...(a.item ? aboutItem(a.item) : a.from && { text: a.text }),
    });
  const weapons = (
    a.id === "act_fight"
      ? (sheet.pilot?.gear ?? [])
      : WITH_WEAPON.test(a.id)
        ? [
            ...sheet.mounts.flatMap((m) => m.items),
            ...sheet.features.filter((f) => f.kind?.includes("Weapon")),
          ]
        : []
  ).flatMap((item) =>
    attacksOf(item)
      .filter((x) => x.type === "melee" || x.type === "ranged")
      .map((attack) => ({ item, attack })),
  );
  const plain: Item = { id: a.id, name: a.name, text: a.terse ?? "", tags: [] };
  const own = a.item ? attacksOf(a.item) : [];
  const attack =
    commonAttack(a.id, unit) ??
    own.find((x) => x.name === a.name) ??
    (own.length === 1 &&
    (own[0].type === "none" || own[0].type !== "tech" || isTechAction(a.type))
      ? own[0]
      : undefined);
  const label = [
    used ? "Use again" : "Use",
    attack && (attack.type === "none" ? "and roll damage" : "and roll"),
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <details className={`rules item ${used ? "spent" : ""}`}>
      <summary>
        <strong>{a.name}</strong>
        {used && <em> used</em>}
        {(a.from || a.terse) && <small>{a.from ?? a.terse}</small>}
      </summary>
      <p>{a.text}</p>
      {canAct && (
        <div className="stack tight">
          {warn.length > 0 && a.id !== "act_overcharge" && (
            <small className="warn" role="note">
              {warn.join(" ")}
            </small>
          )}
          {a.id === "act_overcharge" ? (
            <Overcharge unit={unit} unitId={unitId} edit={edit} />
          ) : /^act_stabilize/.test(a.id) ? (
            <StabilizeForm
              unit={unit}
              edit={(fn) => {
                edit(fn);
                announce();
              }}
              sheet={sheet}
              action={a}
            />
          ) : (
            <div className="buttons">
              {weapons.map(({ item, attack: x }) => {
                const name = x.name ? `${item.name} (${x.name})` : item.name;
                const gear = unit.gear[item.id];
                return (
                  <button
                    key={name + item.id}
                    className="roll-button"
                    aria-label={`${a.name} with ${name}`}
                    onClick={() => {
                      // The second weapon of one attack is not a second action.
                      edit((u) =>
                        isUsed(u, a)
                          ? spendWeapon(u, item)
                          : takeAction(u, a, item),
                      );
                      roll(item, x);
                    }}
                  >
                    {name}
                    {gear?.destroyed
                      ? " (destroyed)"
                      : gear?.spent
                        ? " (not ready)"
                        : a.id !== "act_barrage" &&
                            item.kind?.includes("Superheavy")
                          ? " (Barrage only)"
                          : ""}
                  </button>
                );
              })}
              <button
                aria-label={`${label}: ${a.name}`}
                onClick={() => {
                  edit((u) =>
                    takeAction(u, a, a.item, {
                      ...selfEffects(u, a.id),
                      ...(a.id === "core" && { coreSpent: true }),
                    }),
                  );
                  if (attack) roll(a.item ?? plain, attack);
                  else announce();
                }}
              >
                {label}
              </button>
              {costOf(a.type) === "free" && !used && (
                <small className="or">Costs no action</small>
              )}
            </div>
          )}
        </div>
      )}
    </details>
  );
}
