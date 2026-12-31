import { useState } from "react";
import { Action, Body, commonActions, searchActions } from "../lancer/actions";
import { Unit } from "../lancer/unit";

/** Every action anyone can take, with its rules. */
export function ActionList({ unit }: { unit: Unit }) {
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
                <ActionRules key={a.id} action={a} />
              ))}
          </div>
        </section>
      ))}
      {found.length === 0 && <p className="muted">No action like that.</p>}
    </div>
  );
}

export function ActionRules({ action: a }: { action: Action }) {
  return (
    <details className="rules item">
      <summary>
        <strong>{a.name}</strong>
        {a.terse && <small>{a.terse}</small>}
      </summary>
      <p>{a.text}</p>
    </details>
  );
}
