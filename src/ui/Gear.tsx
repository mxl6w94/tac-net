import { useState } from "react";
import { aboutItem } from "../lancer/log";
import { attackRequest, attacksOf, placeOf } from "../lancer/attacks";
import { newId } from "../lancer/effects";
import { MAX_NOTE, RESERVES } from "../lancer/reserves";
import { editGear, reloadAll } from "../lancer/rules";
import {
  Bonus,
  Entry,
  Item,
  PilotSheet,
  SheetData,
} from "../lancer/sheetTypes";
import { isMarked, Once, toggleMark } from "../lancer/marks";
import { usesMax } from "../lancer/trauma";
import { useStore } from "../store";
import { change, Reserve, Unit } from "../lancer/unit";
import { NumberInput } from "./NumberInput";
import { CountersFor } from "./Counters";
import { Recharge } from "./Recharge";
import { useRoller } from "./Roller";
import { Edit, Gauge } from "./UnitMenu";

type Props = { unit: Unit; edit: Edit };
type SheetProps = Props & { sheet: SheetData; unitId: string };

/** A name that opens to show its rules text. */
function Rules({ name, note, text }: Entry & { note?: string }) {
  return (
    <details className="rules">
      <summary>
        <strong>{name}</strong>
        {note && <small>{note}</small>}
      </summary>
      <p>{text || "No rules text."}</p>
    </details>
  );
}

/** Shows whether a 1/round or 1/turn ability has been used. It clears itself. */
function OnceButton({
  unit,
  edit,
  id,
  name,
  once,
}: Props & { id: string; name: string; once: Once }) {
  const { round } = useStore().combat;
  const used = isMarked(unit, id, once, round);
  return (
    <button
      aria-pressed={used}
      aria-label={`${name}: ${used ? "used" : "not used"} this ${once}`}
      title={
        once === "scene"
          ? "Clears on Full repair"
          : `Clears by itself on the next ${once}`
      }
      onClick={() => edit((u) => toggleMark(u, id, name, once, round))}
    >
      {used ? `Used this ${once}` : `Use (1/${once})`}
    </button>
  );
}

/** A mod or bonus, shown on the weapon or mount it changes. */
function Badge({ bonus, unit, edit }: Props & { bonus: Bonus }) {
  return (
    <details className="badge">
      <summary>{bonus.name}</summary>
      <p>{bonus.text}</p>
      {bonus.once && (
        <OnceButton
          unit={unit}
          edit={edit}
          id={bonus.id ?? bonus.name}
          name={bonus.name}
          once={bonus.once}
        />
      )}
    </details>
  );
}
function Badges({ bonuses, unit, edit }: Props & { bonuses: Bonus[] }) {
  if (bonuses.length === 0) return null;
  return (
    <div className="badges">
      {bonuses.map((b) => (
        <Badge key={b.id ?? b.name} bonus={b} unit={unit} edit={edit} />
      ))}
    </div>
  );
}

/** Opens the roller for everything one item can do. */
function RollButtons({
  item,
  unit,
  unitId,
  sheet,
}: {
  item: Item;
  unit: Unit;
  unitId: string;
  sheet: SheetData;
}) {
  const open = useRoller();
  const { round } = useStore().combat;
  const attacks = attacksOf(item);
  return attacks.map((a, i) => {
    const verb =
      a.type === "tech"
        ? "Tech attack"
        : a.type === "none"
          ? "Roll damage"
          : "Attack";
    return (
      <button
        key={i}
        className="roll-button"
        aria-label={`${verb}: ${item.name}${a.name ? ` ${a.name}` : ""}`}
        onClick={() => open(attackRequest(unit, unitId, sheet, item, a, round))}
      >
        {a.name ? `${verb}: ${a.name}` : verb}
      </button>
    );
  });
}

function ItemCard({
  item,
  unit,
  edit,
  unitId,
  sheet,
  bonus = 0,
  breakable = true,
  extra = [],
}: SheetProps & {
  item: Item;
  /** Extra uses the mech gives to Limited gear. */
  bonus?: number;
  breakable?: boolean;
  /** Bonuses the player put on this weapon. */
  extra?: Bonus[];
}) {
  const { id, name } = item;
  const store = useStore();
  const open = useRoller();
  /** After its charge is spent: roll for it, or tell everyone what it does. */
  const announce = () => {
    const attacks = attacksOf(item);
    if (attacks.length === 1)
      open({
        ...attackRequest(
          unit,
          unitId,
          sheet,
          item,
          attacks[0],
          store.combat.round,
        ),
        item: undefined,
        hint: undefined,
      });
    else
      store.roll({
        unitId,
        title: name,
        kind: "use",
        total: 0,
        ...aboutItem(item),
      });
  };
  const state = unit.gear[id] ?? {};
  const full = usesMax(unit, item, bonus);
  const left = Math.max(0, (full ?? 0) - (state.used ?? 0));
  const setLeft = (n: number) =>
    edit((u) =>
      editGear(u, id, `${name}: ${n} left`, { used: Math.max(0, full! - n) }),
    );
  const setSpent = (spent: boolean, label: string) =>
    edit((u) => editGear(u, id, `${name}: ${label}`, { spent }));
  const canBreak =
    breakable &&
    item.kind !== "Trait" &&
    // Still offered if already marked, so it can be undone.
    (!item.tags.includes("Indestructible") || !!state.destroyed);
  const controls =
    full !== undefined ||
    item.reload ||
    item.once ||
    canBreak ||
    attacksOf(item).length > 0;
  // "Gear" and "Shield" are both a kind and a tag.
  const tags = item.tags.filter((t) => t !== item.kind);
  const kind = item.act && item.act !== item.kind ? item.act : undefined;
  return (
    <div className={`item ${state.destroyed ? "broken" : ""}`}>
      <Rules
        name={name}
        note={[kind, item.kind, item.stats, tags.join(", ")]
          .filter(Boolean)
          .join(" · ")}
        text={item.text}
      />
      <CountersFor of={id} sheet={sheet} unit={unit} edit={edit} />
      <Badges
        bonuses={[...(item.mods ?? []), ...extra]}
        unit={unit}
        edit={edit}
      />
      {controls && (
        <div className="buttons">
          <RollButtons item={item} unit={unit} unitId={unitId} sheet={sheet} />
          {full !== undefined && (
            <span className="uses">
              <button
                aria-label={`Use ${name}`}
                disabled={left <= 0}
                onClick={() => {
                  setLeft(left - 1);
                  announce();
                }}
              >
                Use
              </button>
              <NumberInput
                label={`${name} uses left`}
                value={left}
                onChange={setLeft}
              />
              /
              <NumberInput
                label={`${name} uses maximum`}
                value={full}
                onChange={(max) =>
                  edit((u) =>
                    editGear(u, id, `${name}: maximum ${max}`, {
                      max,
                      used: Math.max(0, max - Math.min(left, max)),
                    }),
                  )
                }
              />
            </span>
          )}
          {item.reload === "loading" && (
            <button
              aria-pressed={!!state.spent}
              onClick={() =>
                setSpent(!state.spent, state.spent ? "Loaded" : "Unloaded")
              }
            >
              {state.spent ? "Unloaded" : "Loaded"}
            </button>
          )}
          {item.reload === "recharge" && (
            <>
              <span className="state">
                {state.spent ? `Used (recharges on ${item.on}+)` : "Available"}
              </span>
              <button
                aria-label={`${state.spent ? "Make available" : "Use"} ${name}`}
                onClick={() => {
                  setSpent(!state.spent, state.spent ? "available" : "used");
                  if (!state.spent) announce();
                }}
              >
                {state.spent ? "Make available" : "Use"}
              </button>
            </>
          )}
          {item.once && (
            <OnceButton
              unit={unit}
              edit={edit}
              id={id}
              name={name}
              once={item.once}
            />
          )}
          {canBreak && (
            <button
              className={state.destroyed ? "danger" : "quiet"}
              aria-pressed={!!state.destroyed}
              onClick={() =>
                edit((u) =>
                  editGear(
                    u,
                    id,
                    `${name}: ${state.destroyed ? "repaired" : "destroyed"}`,
                    { destroyed: !state.destroyed },
                  ),
                )
              }
            >
              {state.destroyed ? "Destroyed" : "Destroy"}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** A bonus in the list, with a choice of what it goes on if it needs one. */
function BonusCard({
  bonus: b,
  sheet,
  unit,
  edit,
}: Props & { bonus: Bonus; sheet: SheetData }) {
  const id = b.id ?? b.name;
  const spots =
    b.pick === "weapon"
      ? sheet.mounts.flatMap((m) =>
          m.items.map((i) => ({ key: i.id, name: `${i.name} (${m.name})` })),
        )
      : sheet.mounts.map((m, i) => ({
          key: `m${i}`,
          name: `${m.name}: ${m.items.map((x) => x.name).join(", ")}`,
        }));
  const place = placeOf(unit, b);
  return (
    <div className="item">
      <Rules {...b} />
      <CountersFor of={b.name} sheet={sheet} unit={unit} edit={edit} />
      {b.pick && (
        <label>
          {b.pick === "weapon" ? "On weapon" : "On mount"}
          <select
            aria-label={`${b.name} goes on`}
            value={spots.some((s) => s.key === place) ? place : ""}
            onChange={(e) => {
              // Read it now: the box has gone back by the time this is saved.
              const { value } = e.target;
              edit((u) =>
                change(u, `${b.name} moved`, {
                  picks: { ...u.picks, [id]: value },
                }),
              );
            }}
          >
            <option value="">Choose a {b.pick}</option>
            {spots.map((s) => (
              <option key={s.key} value={s.key}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {b.once && (
        <div className="buttons">
          <OnceButton
            unit={unit}
            edit={edit}
            id={id}
            name={b.name}
            once={b.once}
          />
        </div>
      )}
    </div>
  );
}

const Section = ({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) => (
  <section>
    <h2>{title}</h2>
    <div className="stack">{children}</div>
  </section>
);

export function MechGear({ sheet, unit, edit, unitId }: SheetProps) {
  const store = useStore();
  const weapons = sheet.mounts.flatMap((m) => m.items);
  const loading = weapons
    .filter((w) => w.reload === "loading")
    .map((w) => w.id);
  const placed = (at: string) =>
    sheet.bonuses.filter((b) => placeOf(unit, b) === at);
  const card = (item: Item) => (
    <ItemCard
      key={item.id}
      item={item}
      unit={unit}
      edit={edit}
      unitId={unitId}
      sheet={sheet}
      bonus={unit.limited}
      extra={placed(item.id)}
    />
  );
  const { core } = sheet;
  return (
    <div className="sheet">
      <div className="stack">
        <Section title="Weapons">
          {loading.length > 0 && (
            <button
              disabled={!loading.some((id) => unit.gear[id]?.spent)}
              onClick={() => edit((u) => reloadAll(u, loading))}
            >
              Reload all
            </button>
          )}
          {sheet.mounts.map((m, i) => (
            <div key={i} className="stack">
              <small>{m.name}</small>
              <Badges bonuses={placed(`m${i}`)} unit={unit} edit={edit} />
              {m.items.map(card)}
            </div>
          ))}
          {weapons.length === 0 && <p className="muted">No weapons.</p>}
        </Section>
      </div>
      <div className="stack">
        <Section title="Systems">
          {sheet.systems.map(card)}
          {sheet.systems.length === 0 && <p className="muted">No systems.</p>}
        </Section>
        {core && (
          <Section title="Core power">
            <div className="item">
              <Rules
                name={core.activeName || core.name}
                note={core.activation}
                text={core.active}
              />
              <CountersFor
                of={core.name}
                sheet={sheet}
                unit={unit}
                edit={edit}
              />
              <div className="buttons">
                <button
                  aria-pressed={unit.coreSpent}
                  onClick={() => {
                    edit((u) =>
                      change(
                        u,
                        u.coreSpent ? "Core power restored" : "Core power used",
                        { coreSpent: !u.coreSpent },
                      ),
                    );
                    if (!unit.coreSpent)
                      store.roll({
                        unitId,
                        title: core.activeName || core.name,
                        kind: "use",
                        total: 0,
                        text: core.active,
                      });
                  }}
                >
                  {unit.coreSpent ? "Core power used" : "Core power ready"}
                </button>
              </div>
            </div>
            {core.passive && (
              <div className="item">
                <Rules name={core.name} note="Passive" text={core.passive} />
              </div>
            )}
          </Section>
        )}
        {[...sheet.traits, ...sheet.bonuses].length > 0 && (
          <Section title="Frame traits and core bonuses">
            {[...sheet.traits, ...sheet.bonuses].map((b, i) => (
              <BonusCard
                key={i}
                bonus={b}
                sheet={sheet}
                unit={unit}
                edit={edit}
              />
            ))}
          </Section>
        )}
      </div>
    </div>
  );
}

export function NpcFeatures({ sheet, unit, edit, unitId }: SheetProps) {
  return (
    <div className="stack">
      <Recharge unit={unit} unitId={unitId} sheet={sheet} edit={edit} />
      <div className="sheet">
        {sheet.features.map((f) => (
          <ItemCard
            key={f.id}
            item={f}
            unit={unit}
            edit={edit}
            unitId={unitId}
            sheet={sheet}
          />
        ))}
      </div>
    </div>
  );
}

const PILOT_STATS: [keyof PilotSheet, string][] = [
  ["armor", "Armor"],
  ["evasion", "Evasion"],
  ["edef", "E-Def"],
  ["speed", "Speed"],
  ["grit", "Grit"],
  ["level", "License"],
];

export function PilotPage({
  pilot,
  unit,
  edit,
  unitId,
  sheet,
}: SheetProps & { pilot: PilotSheet }) {
  const open = useRoller();
  return (
    <div className="sheet">
      <div className="stack">
        <div className="title">
          <strong>{pilot.name || unit.name}</strong>
          <small>
            {[pilot.background, pilot.player && `Player: ${pilot.player}`]
              .filter(Boolean)
              .join(" · ")}
          </small>
        </div>
        <Gauge
          unit={unit}
          edit={edit}
          label="Pilot HP"
          value="pilotHp"
          max="pilotHpMax"
        />
        <dl className="card stat-grid three">
          {PILOT_STATS.map(([key, label]) => (
            <div key={key}>
              <dt>{label}</dt>
              <dd>{String(pilot[key])}</dd>
            </div>
          ))}
        </dl>
        <Section title="Skill triggers">
          {pilot.skills.map((s) => (
            <div key={s.name} className="item">
              <Rules name={`+${s.bonus} ${s.name}`} text={s.text} />
              <div className="buttons">
                <button
                  className="roll-button"
                  aria-label={`Roll ${s.name}`}
                  onClick={() =>
                    open({
                      title: s.name,
                      kind: "check",
                      unitId,
                      bonus: s.bonus,
                      mods: [],
                      hint: "10 or more succeeds. Risky and heroic rolls may need more.",
                    })
                  }
                >
                  Roll
                </button>
              </div>
            </div>
          ))}
        </Section>
        <ReserveList unit={unit} edit={edit} />
      </div>
      <div className="stack">
        <Section title="Talents">
          {pilot.talents.map((t) => (
            <div key={t.name} className="item">
              <Rules
                name={`${t.name} ${"I".repeat(t.rank)}`}
                note={t.ranks.map((r) => r.name).join(", ")}
                text={t.ranks
                  .map((r) => (r.name ? `${r.name}: ${r.text}` : r.text))
                  .join("\n")}
              />
              <CountersFor of={t.name} sheet={sheet} unit={unit} edit={edit} />
            </div>
          ))}
        </Section>
        <Section title="Pilot gear">
          {pilot.gear.map((g) => (
            <ItemCard
              key={g.id}
              item={g}
              unit={unit}
              edit={edit}
              unitId={unitId}
              sheet={sheet}
              breakable={false}
            />
          ))}
        </Section>
      </div>
    </div>
  );
}

function ReserveList({ unit, edit }: Props) {
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const set = (label: string, fn: (all: Reserve[]) => Reserve[]) =>
    edit((u) => change(u, label, { reserves: fn(u.reserves) }));
  return (
    <Section title="Reserves">
      {unit.reserves.map((r) => (
        <div key={r.id} className={`item ${r.used ? "broken" : ""}`}>
          <Rules name={r.name} text={r.note} />
          <div className="buttons">
            <button
              aria-pressed={r.used}
              onClick={() =>
                set(`${r.name} ${r.used ? "back" : "used"}`, (all) =>
                  all.map((x) => (x.id === r.id ? { ...x, used: !x.used } : x)),
                )
              }
            >
              {r.used ? "Used" : "Use"}
            </button>
            <button
              className="quiet"
              aria-label={`Remove ${r.name}`}
              onClick={() =>
                set(`Removed ${r.name}`, (all) =>
                  all.filter((x) => x.id !== r.id),
                )
              }
            >
              ×
            </button>
          </div>
        </div>
      ))}
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          const known = RESERVES.find(
            (r) => r.name.toLowerCase() === name.trim().toLowerCase(),
          );
          set(`Added ${name}`, (all) => [
            ...all,
            {
              id: newId(),
              name: known?.name ?? name.trim(),
              note: note.trim() || known?.note || "",
              used: false,
            },
          ]);
          setName("");
          setNote("");
        }}
      >
        <input
          aria-label="Reserve name"
          placeholder="Add a reserve: pick or type"
          list="reserves"
          maxLength={60}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <datalist id="reserves">
          {RESERVES.map((r) => (
            <option key={r.id} value={r.name} />
          ))}
        </datalist>
        {name.trim() && (
          <>
            <input
              aria-label="Reserve note"
              placeholder="Note (optional)"
              maxLength={MAX_NOTE}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
            <button className="primary">Add reserve</button>
          </>
        )}
      </form>
    </Section>
  );
}
