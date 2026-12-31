import { useState } from "react";
import {
  addCounter,
  countersOf,
  counterValue,
  removeCounter,
  setCounter,
} from "../lancer/counters";
import { newId } from "../lancer/effects";
import { Counter, SheetData } from "../lancer/sheetTypes";
import { Unit } from "../lancer/unit";
import { NumberInput } from "./NumberInput";

type Edit = (fn: (u: Unit) => Unit) => void;
type Props = { unit: Unit; edit: Edit };

function CounterRow({ unit, edit, counter: c }: Props & { counter: Counter }) {
  const value = counterValue(unit, c);
  // From the newest state, so two quick clicks both count.
  const step = (n: number) =>
    edit((u) => setCounter(u, c, counterValue(u, c) + n));
  return (
    <div className="counter">
      <span>{c.name}</span>
      <button
        aria-label={`${c.name} down`}
        disabled={value <= c.min}
        onClick={() => step(-1)}
      >
        −
      </button>
      <NumberInput
        label={c.name}
        value={value}
        onChange={(n) => edit((u) => setCounter(u, c, n))}
      />
      <span>/ {c.max}</span>
      <button
        aria-label={`${c.name} up`}
        disabled={value >= c.max}
        onClick={() => step(1)}
      >
        +
      </button>
      <button
        className="quiet"
        aria-label={`Reset ${c.name}`}
        title={`Back to ${c.start}`}
        disabled={value === c.start}
        onClick={() => edit((u) => setCounter(u, c, c.start))}
      >
        ↺
      </button>
    </div>
  );
}

/** The counters that belong to one weapon, talent or trait. */
export function CountersFor({
  of,
  sheet,
  unit,
  edit,
}: Props & { of: string; sheet: SheetData }) {
  return (sheet.counters ?? [])
    .filter((c) => c.of === of)
    .map((c) => <CounterRow key={c.id} counter={c} unit={unit} edit={edit} />);
}

/** All of them in one place, and a way to add more. */
export function CounterList({
  unit,
  edit,
  sheet,
}: Props & { sheet?: SheetData }) {
  const [adding, setAdding] = useState(false);
  return (
    <section>
      <h2>Counters</h2>
      <div className="stack tight">
        {countersOf(unit, sheet).map((c) => (
          <div key={c.id} className="counter-line">
            <CounterRow counter={c} unit={unit} edit={edit} />
            {unit.custom.includes(c) && (
              <button
                className="quiet"
                aria-label={`Remove ${c.name}`}
                onClick={() => edit((u) => removeCounter(u, c.id))}
              >
                ×
              </button>
            )}
          </div>
        ))}
        {adding ? (
          <AddCounter
            onAdd={(c) => {
              edit((u) => addCounter(u, c));
              setAdding(false);
            }}
            onCancel={() => setAdding(false)}
          />
        ) : (
          <button onClick={() => setAdding(true)}>Add a counter</button>
        )}
      </div>
    </section>
  );
}

function AddCounter({
  onAdd,
  onCancel,
}: {
  onAdd: (c: Counter) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState("");
  const [n, setN] = useState({ min: 0, max: 6, start: 0 });
  const valid = name.trim() && n.min < n.max;
  return (
    <form
      className="card stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (!valid) return;
        onAdd({
          id: newId(),
          name: name.trim(),
          ...n,
          start: Math.min(n.max, Math.max(n.min, n.start)),
        });
      }}
    >
      <input
        aria-label="Counter name"
        placeholder="Counter name"
        maxLength={40}
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <div className="fields">
        {(["min", "max", "start"] as const).map((k) => (
          <label key={k}>
            {{ min: "Lowest", max: "Highest", start: "Starts at" }[k]}
            <NumberInput
              label={`Counter ${k}`}
              value={n[k]}
              onChange={(v) => setN((old) => ({ ...old, [k]: v }))}
            />
          </label>
        ))}
      </div>
      <div className="buttons">
        <button className="primary" disabled={!valid}>
          Add
        </button>
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
