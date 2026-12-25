import { useState } from "react";
import {
  CORE_EFFECTS,
  DANGER_ZONE,
  Effect,
  findEffect,
  isExpired,
  searchEffects,
} from "../lancer/effects";
import { editEffect, inDangerZone, removeEffect } from "../lancer/rules";
import { Unit } from "../lancer/unit";
import { NumberInput } from "./NumberInput";

type Edit = (fn: (u: Unit) => Unit) => void;

/** Search the core effects, or type a name that is not in the list. */
export function EffectPicker({
  active,
  onAdd,
}: {
  active: string[];
  onAdd: (name: string) => void;
}) {
  const [query, setQuery] = useState("");
  const found = searchEffects(query);
  const custom = query.trim().slice(0, 40);
  const add = (name: string) => {
    onAdd(name);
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

export function EffectList({ unit, edit }: { unit: Unit; edit: Edit }) {
  const zone = CORE_EFFECTS.find((e) => e.name === DANGER_ZONE);
  return (
    <>
      {unit.effects.map((e) => (
        <EffectRow key={e.id} effect={e} edit={edit} />
      ))}
      {inDangerZone(unit) && (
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

function EffectRow({ effect, edit }: { effect: Effect; edit: Edit }) {
  const [open, setOpen] = useState(false);
  const info = findEffect(effect.name);
  const patch = (p: Partial<Effect>) =>
    edit((u) => editEffect(u, effect.id, p));
  return (
    <div className="effect">
      <div className="effect-row">
        <button
          className="effect-name"
          aria-expanded={open}
          title="Show what it does"
          onClick={() => setOpen(!open)}
        >
          {effect.name}
        </button>
        {effect.turns === undefined ? (
          <button
            title="Count down each time this unit acts"
            onClick={() => patch({ turns: 1, stopped: false })}
          >
            + Timer
          </button>
        ) : (
          <>
            <NumberInput
              label={`${effect.name} turns left`}
              value={effect.turns}
              onChange={(turns) => patch({ turns })}
            />
            <button
              aria-pressed={!!effect.stopped}
              title={
                effect.stopped ? "Start the timer again" : "Stop the timer"
              }
              onClick={() => patch({ stopped: !effect.stopped })}
            >
              {effect.stopped ? "Start" : "Stop"}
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
                if (note !== (effect.note ?? "")) patch({ note });
              }}
            />
          )}
          {effect.turns !== undefined && (
            <button
              onClick={() => patch({ turns: undefined, stopped: undefined })}
            >
              Remove timer
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** Asks what to do with effects whose timer has run out. */
export function ExpiredEffects({ unit, edit }: { unit: Unit; edit: Edit }) {
  return unit.effects.filter(isExpired).map((e) => (
    <div key={e.id} className="card expired">
      <span>{e.name} has run out.</span>
      <div className="buttons">
        <button
          className="primary"
          onClick={() => edit((u) => removeEffect(u, e.id))}
        >
          Remove
        </button>
        <button
          onClick={() => edit((u) => editEffect(u, e.id, { turns: undefined }))}
        >
          Keep
        </button>
      </div>
    </div>
  ));
}
