import { useState } from "react";
import { newId } from "../lancer/effects";
import { MAX_NOTE, RESERVES } from "../lancer/reserves";
import { editGear, reloadAll, rollRecharge } from "../lancer/rules";
import { Entry, Item, PilotSheet, SheetData } from "../lancer/sheetTypes";
import { change, Reserve, Unit } from "../lancer/unit";
import { NumberInput } from "./NumberInput";
import { Edit, Gauge } from "./UnitMenu";

type Props = { unit: Unit; edit: Edit };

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

function ItemCard({
  item,
  unit,
  edit,
  bonus = 0,
  breakable = true,
}: Props & {
  item: Item;
  /** Extra uses the mech gives to Limited gear. */
  bonus?: number;
  breakable?: boolean;
}) {
  const { id, name } = item;
  const state = unit.gear[id] ?? {};
  const full =
    item.uses === undefined ? undefined : (state.max ?? item.uses + bonus);
  const left = Math.max(0, (full ?? 0) - (state.used ?? 0));
  const setLeft = (n: number) =>
    edit((u) =>
      editGear(u, id, `${name}: ${n} left`, { used: Math.max(0, full! - n) }),
    );
  const spentWord = item.reload === "recharge" ? "Used" : "Unloaded";
  const readyWord = item.reload === "recharge" ? "Ready" : "Loaded";
  const canBreak =
    breakable &&
    item.kind !== "Trait" &&
    // Still offered if already marked, so it can be undone.
    (!item.tags.includes("Indestructible") || !!state.destroyed);
  const controls = full !== undefined || item.reload || canBreak;
  // "Gear" and "Shield" are both a kind and a tag.
  const tags = item.tags.filter((t) => t !== item.kind);
  return (
    <div className={`item ${state.destroyed ? "broken" : ""}`}>
      <Rules
        name={name}
        note={[item.kind, item.stats, tags.join(", ")]
          .filter(Boolean)
          .join(" · ")}
        text={item.text}
      />
      {controls && (
        <div className="buttons">
          {full !== undefined && (
            <span className="uses">
              <button
                aria-label={`Use ${name}`}
                disabled={left <= 0}
                onClick={() => setLeft(left - 1)}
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
          {item.reload && (
            <button
              aria-pressed={!!state.spent}
              onClick={() =>
                edit((u) =>
                  editGear(
                    u,
                    id,
                    `${name}: ${state.spent ? readyWord : spentWord}`,
                    { spent: !state.spent },
                  ),
                )
              }
            >
              {state.spent ? spentWord : readyWord}
            </button>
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

export function MechGear({ sheet, unit, edit }: Props & { sheet: SheetData }) {
  const weapons = sheet.mounts.flatMap((m) => m.items);
  const loading = weapons
    .filter((w) => w.reload === "loading")
    .map((w) => w.id);
  const card = (item: Item) => (
    <ItemCard
      key={item.id}
      item={item}
      unit={unit}
      edit={edit}
      bonus={unit.limited}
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
              <div className="buttons">
                <button
                  aria-pressed={unit.coreSpent}
                  onClick={() =>
                    edit((u) =>
                      change(
                        u,
                        u.coreSpent ? "Core power restored" : "Core power used",
                        { coreSpent: !u.coreSpent },
                      ),
                    )
                  }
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
            {[...sheet.traits, ...sheet.bonuses].map((t, i) => (
              <div key={i} className="item">
                <Rules {...t} />
              </div>
            ))}
          </Section>
        )}
      </div>
    </div>
  );
}

export function NpcFeatures({
  sheet,
  unit,
  edit,
}: Props & { sheet: SheetData }) {
  const [rolled, setRolled] = useState("");
  const recharging = sheet.features.flatMap(({ id, name, on }) =>
    on ? [{ id, name, on }] : [],
  );
  const spent = recharging.filter((r) => unit.gear[r.id]?.spent);
  return (
    <div className="stack">
      {recharging.length > 0 && (
        <div className="buttons">
          <button
            disabled={spent.length === 0}
            title="At the start of its turn: one d6 for everything"
            onClick={() => {
              const roll = 1 + Math.floor(Math.random() * 6);
              const back = spent.filter((r) => roll >= r.on);
              edit((u) => rollRecharge(u, recharging, roll));
              setRolled(
                `Rolled ${roll}. ${back.length > 0 ? `Ready again: ${back.map((r) => r.name).join(", ")}.` : "Nothing recharged."}`,
              );
            }}
          >
            Roll recharge
          </button>
          <span role="status">{rolled}</span>
        </div>
      )}
      <div className="sheet">
        {sheet.features.map((f) => (
          <ItemCard key={f.id} item={f} unit={unit} edit={edit} />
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
}: Props & { pilot: PilotSheet }) {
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
