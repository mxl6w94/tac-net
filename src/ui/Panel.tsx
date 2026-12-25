import OBR from "@owlbear-rodeo/sdk";
import { ChangeEvent, Fragment, useState } from "react";
import { importCompcon } from "../lancer/importer";
import {
  addEffect,
  hasActed,
  isActive,
  isDestroyed,
  isMeltingDown,
} from "../lancer/rules";
import { Unit } from "../lancer/unit";
import { addToRoster, removeFromRoster, useRoster } from "../roster";
import { saveShowNpcs } from "../settings";
import {
  activeToken,
  canSee,
  canSeeStats,
  nextRound,
  previousRound,
  setRound,
  Token,
  useStore,
} from "../store";
import { EffectPicker, ExpiredEffects } from "./Effects";
import { NumberInput } from "./NumberInput";
import { TurnButton } from "./TurnButton";

export function Panel() {
  const store = useStore();
  const isGm = store.role === "GM";
  const units = store.tokens.filter((t) => t.unit && canSee(store, t));
  const waiting = units.filter(
    (t) => !hasActed(t.unit!) && !isDestroyed(t.unit!),
  ).length;
  const going = activeToken(store);
  return (
    <div className="stack">
      <header>
        <div className="title">
          <strong className="round">
            Round{" "}
            {isGm ? (
              <NumberInput
                label="Round"
                value={store.combat.round}
                onChange={(round) => setRound(store, round)}
              />
            ) : (
              store.combat.round
            )}
          </strong>
          <small>{waiting} still to act</small>
        </div>
        {isGm && (
          <>
            <button
              title="Go back a round and restore who had acted"
              disabled={store.combat.round <= 1}
              onClick={() => previousRound(store)}
            >
              Back
            </button>
            <button className="primary" onClick={() => nextRound(store)}>
              Next round
            </button>
          </>
        )}
      </header>
      {going && (
        <div className="going-now">
          <strong>
            {canSee(store, going) ? going.unit!.name : "Someone"} is going
          </strong>
          {canSee(store, going) && <TurnButton token={going} />}
        </div>
      )}
      <Side
        title="Players"
        tokens={units.filter((t) => t.unit!.kind === "pc")}
      />
      <Side title="NPCs" tokens={units.filter((t) => t.unit!.kind === "npc")} />
      {units.length === 0 && (
        <p className="muted">
          No units on the map yet. Import files below, select a token, then
          press Place.
        </p>
      )}
      {!isGm && (
        <button
          aria-pressed={store.showNpcs}
          onClick={() => saveShowNpcs(!store.showNpcs)}
        >
          {store.showNpcs ? "NPC stats shown" : "Show NPC stats"}
        </button>
      )}
      <GroupEffects units={units} />
      <Roster />
      {isGm && (
        <button
          onClick={() => {
            OBR.popover.open({
              id: "com.tac-net/lab",
              url: `${import.meta.env.BASE_URL}lab.html`,
              width: 380,
              height: 460,
              anchorReference: "POSITION",
              anchorPosition: { left: 480, top: 90 },
              disableClickAway: true,
            });
          }}
        >
          Window and storage test
        </button>
      )}
    </div>
  );
}

function Side({ title, tokens }: { title: string; tokens: Token[] }) {
  const store = useStore();
  if (tokens.length === 0) return null;
  return (
    <section>
      <h2>{title}</h2>
      {tokens.map((token) => {
        const { id } = token;
        const u = token.unit!;
        const stats = canSeeStats(store, token);
        const done = hasActed(u);
        return (
          <Fragment key={id}>
            <div
              className={`unit ${done || isDestroyed(u) ? "done" : ""} ${store.selection.includes(id) ? "selected" : ""} ${isActive(u) ? "now" : ""}`}
            >
              <button
                className="unit-name"
                title="Select on the map"
                onClick={() => store.select(id)}
              >
                <span>
                  {u.name}
                  {u.hidden && <em> hidden</em>}
                </span>
                <small>
                  {isDestroyed(u)
                    ? "Destroyed"
                    : !stats
                      ? "NPC"
                      : `HP ${u.hp}/${u.hpMax}${u.heatMax > 0 ? `  Heat ${u.heat}/${u.heatMax}` : ""}`}
                  {stats && isMeltingDown(u) && <b> Meltdown</b>}
                  {stats && u.checks.length > 0 && !isDestroyed(u) && (
                    <b> Check needed</b>
                  )}
                </small>
              </button>
              <TurnButton token={token} />
            </div>
            <ExpiredEffects
              unit={u}
              edit={(fn) => store.update([id], (x) => x && fn(x))}
            />
          </Fragment>
        );
      })}
    </section>
  );
}

function Roster() {
  const store = useStore();
  const roster = useRoster();
  const [messages, setMessages] = useState<string[]>([]);

  const load = async (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const found: Unit[] = [];
    const notes: string[] = [];
    for (const file of input.files ?? []) {
      try {
        const { units, warnings } = importCompcon(
          JSON.parse(await file.text()),
        );
        found.push(...units);
        notes.push(...warnings);
      } catch (error) {
        const reason =
          error instanceof SyntaxError
            ? "not a JSON file."
            : error instanceof Error
              ? error.message
              : String(error);
        notes.push(`${file.name}: ${reason}`);
      }
    }
    if (found.length > 0) addToRoster(found);
    setMessages([`Imported ${found.length}.`, ...notes]);
    input.value = "";
  };

  const place = (unit: Unit) =>
    store.update(store.selection, (_, i) =>
      store.selection.length > 1
        ? { ...unit, name: `${unit.name} ${i + 1}` }
        : unit,
    );

  return (
    <section>
      <h2>Roster</h2>
      <label className="file">
        Import COMP/CON files
        <input type="file" accept=".json" multiple onChange={load} />
      </label>
      {messages.map((m, i) => (
        <p key={i} className={i === 0 ? "muted" : "warn"}>
          {m}
        </p>
      ))}
      {roster.map(({ id, unit }) => (
        <div key={id} className="unit">
          <div className="unit-name">
            <span>{unit.name}</span>
            <small>
              {unit.detail} · HP {unit.hp}/{unit.hpMax}
            </small>
          </div>
          <button
            disabled={store.selection.length === 0}
            title={
              store.selection.length === 0
                ? "Select a token first"
                : "Put these stats on the selected token"
            }
            onClick={() => place(unit)}
          >
            Place
          </button>
          <button
            aria-label={`Remove ${unit.name} from roster`}
            onClick={() => removeFromRoster(id)}
          >
            ×
          </button>
        </div>
      ))}
    </section>
  );
}

/** Tag everyone caught in a blast at once. */
function GroupEffects({ units }: { units: Token[] }) {
  const store = useStore();
  const chosen = units.filter((t) => store.selection.includes(t.id));
  if (chosen.length < 2) return null;
  const everyone = chosen[0]
    .unit!.effects.map((e) => e.name)
    .filter((name) =>
      chosen.every((t) => t.unit!.effects.some((e) => e.name === name)),
    );
  return (
    <section>
      <h2>Add an effect to {chosen.length} selected units</h2>
      <EffectPicker
        active={everyone}
        onAdd={(name, timer) =>
          store.update(
            chosen.map((t) => t.id),
            (u) => u && addEffect(u, name, timer),
          )
        }
      />
    </section>
  );
}
