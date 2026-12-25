import { useState } from "react";
import {
  CORE_EFFECTS,
  DANGER_ZONE,
  Effect,
  findEffect,
  searchEffects,
} from "../lancer/effects";
import {
  AddTimer,
  editEffect,
  inDangerZone,
  removeEffect,
} from "../lancer/rules";
import {
  clearTimer,
  isExpired,
  setTimer,
  timeLeft,
  TimerPatch,
} from "../lancer/timers";
import { Unit } from "../lancer/unit";
import { canSee, clockOf, useStore } from "../store";
import { NumberInput } from "./NumberInput";

type Edit = (fn: (u: Unit) => Unit) => void;

/** Search the core effects, or type a name that is not in the list. */
export function EffectPicker({
  active,
  onAdd,
}: {
  active: string[];
  onAdd: (name: string, timer?: AddTimer) => void;
}) {
  const store = useStore();
  const [query, setQuery] = useState("");
  const [timer, setTimerKind] = useState("usual");
  const [length, setLength] = useState(1);
  const found = searchEffects(query);
  const custom = query.trim().slice(0, 40);
  const add = (name: string) => {
    onAdd(
      name,
      timer === "usual"
        ? undefined
        : timer === "none"
          ? { turns: undefined }
          : timer === "round"
            ? { turns: length, mode: "round", base: store.combat.round }
            : { turns: length },
    );
    setQuery("");
  };
  return (
    <div className="stack">
      <input
        type="search"
        aria-label="Search effects"
        placeholder="Search or type your own"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && custom) add(found[0]?.name ?? custom);
        }}
      />
      <div className="timer-choice">
        <select
          aria-label="Timer for new effects"
          value={timer}
          onChange={(e) => setTimerKind(e.target.value)}
        >
          <option value="usual">Usual timer</option>
          <option value="none">No timer</option>
          <option value="turn">Turns</option>
          <option value="round">Rounds</option>
        </select>
        {(timer === "turn" || timer === "round") && (
          <NumberInput
            label="Length for new effects"
            value={length}
            onChange={(n) => setLength(Math.max(1, n))}
          />
        )}
      </div>
      <div className="chips">
        {found.map((e) => (
          <button
            key={e.name}
            title={e.terse}
            disabled={active.includes(e.name)}
            onClick={() => add(e.name)}
          >
            {e.name}
          </button>
        ))}
        {custom && !findEffect(custom) && !active.includes(custom) && (
          <button className="own" onClick={() => add(custom)}>
            Add &ldquo;{custom}&rdquo;
          </button>
        )}
      </div>
    </div>
  );
}

export function EffectList({
  unit,
  edit,
  showZone = true,
}: {
  unit: Unit;
  edit: Edit;
  showZone?: boolean;
}) {
  const zone = CORE_EFFECTS.find((e) => e.name === DANGER_ZONE);
  return (
    <>
      {unit.effects.map((e) => (
        <EffectRow key={e.id} effect={e} unit={unit} edit={edit} />
      ))}
      {showZone && inDangerZone(unit) && (
        <details className="effect">
          <summary>
            <span>{DANGER_ZONE}</span> <small>from heat</small>
          </summary>
          <p>{zone?.text}</p>
        </details>
      )}
    </>
  );
}

function EffectRow({
  effect,
  unit,
  edit,
}: {
  effect: Effect;
  unit: Unit;
  edit: Edit;
}) {
  const store = useStore();
  const [open, setOpen] = useState(false);
  const info = findEffect(effect.name);
  const clock = clockOf(store);
  const left = timeLeft(effect, unit, clock);
  const timer = (p: TimerPatch) =>
    edit((u) => editEffect(u, effect.id, (e) => setTimer(e, p, u, clock)));
  const rounds = effect.mode === "round";
  const others = store.tokens.filter(
    (t) => t.unit && t.unit !== unit && canSee(store, t),
  );
  const ownerGone = effect.owner && !clock.counts(effect.owner);
  return (
    <div className="effect">
      <div className="effect-row">
        <button
          className="effect-name"
          aria-expanded={open}
          title="Show the rules and timer settings"
          onClick={() => setOpen(!open)}
        >
          {effect.name}
        </button>
        {left === undefined ? (
          <button onClick={() => timer({ turns: 1 })}>+ Timer</button>
        ) : (
          <>
            <NumberInput
              label={`${effect.name} time left`}
              value={left}
              onChange={(turns) => timer({ turns })}
            />
            <button
              className={rounds ? "unit-round" : "unit-turn"}
              aria-label={`${effect.name} counts ${rounds ? "rounds" : "turns"}`}
              title={`Counts ${rounds ? "rounds" : "turns"}. Click to switch.`}
              onClick={() =>
                timer(
                  rounds
                    ? { mode: undefined }
                    : { mode: "round", owner: undefined, at: undefined },
                )
              }
            >
              {rounds ? "R" : "T"}
            </button>
          </>
        )}
        <button
          aria-label={`Remove ${effect.name}`}
          onClick={() => edit((u) => removeEffect(u, effect.id))}
        >
          ×
        </button>
      </div>
      {left !== undefined && (effect.stopped || effect.owner || ownerGone) && (
        <small className="effect-hint">
          {effect.stopped
            ? "Timer stopped"
            : ownerGone
              ? "Whoever this follows has left the map"
              : `Follows ${store.tokens.find((t) => t.id === effect.owner)?.unit?.name ?? "another unit"}`}
        </small>
      )}
      {open && (
        <div className="stack">
          {info ? (
            <p>{info.text || info.terse}</p>
          ) : (
            <input
              aria-label={`Note for ${effect.name}`}
              placeholder="What does it do?"
              defaultValue={effect.note ?? ""}
              onBlur={(e) => {
                const note = e.target.value.trim();
                if (note !== (effect.note ?? ""))
                  edit((u) =>
                    editEffect(u, effect.id, (x) => ({ ...x, note })),
                  );
              }}
            />
          )}
          {left !== undefined && !rounds && (
            <>
              <select
                aria-label={`Whose turns ${effect.name} counts`}
                value={effect.owner ?? ""}
                onChange={(e) => timer({ owner: e.target.value || undefined })}
              >
                <option value="">{unit.name}&rsquo;s turns</option>
                {others.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.unit!.name}&rsquo;s turns
                  </option>
                ))}
              </select>
              <select
                aria-label={`When ${effect.name} counts down`}
                value={effect.at ?? "end"}
                onChange={(e) =>
                  timer({
                    at: e.target.value === "start" ? "start" : undefined,
                  })
                }
              >
                <option value="end">At the end of the turn</option>
                <option value="start">At the start of the turn</option>
              </select>
            </>
          )}
          {left !== undefined && (
            <div className="buttons">
              <button
                aria-pressed={!!effect.stopped}
                onClick={() =>
                  timer({ stopped: effect.stopped ? undefined : true })
                }
              >
                {effect.stopped ? "Start timer" : "Stop timer"}
              </button>
              <button
                onClick={() =>
                  edit((u) => editEffect(u, effect.id, clearTimer))
                }
              >
                Remove timer
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Asks what to do with effects whose timer has run out. */
export function ExpiredEffects({ unit, edit }: { unit: Unit; edit: Edit }) {
  const clock = clockOf(useStore());
  return unit.effects
    .filter((e) => isExpired(e, unit, clock))
    .map((e) => (
      <div key={e.id} className="card expired">
        <span>{e.name} has run out.</span>
        <div className="buttons">
          <button
            className="primary"
            onClick={() => edit((u) => removeEffect(u, e.id))}
          >
            Remove
          </button>
          <button onClick={() => edit((u) => editEffect(u, e.id, clearTimer))}>
            Keep
          </button>
        </div>
      </div>
    ));
}
