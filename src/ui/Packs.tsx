import { ChangeEvent, useState } from "react";
import { readPack, removePack, savePack, usePacks } from "../packs";

/** Content packs (.lcp) this browser uses to fill in what an export leaves out. */
export function PackList() {
  const packs = usePacks();
  const [notes, setNotes] = useState<string[]>([]);
  const load = async (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const problems: string[] = [];
    let loaded = 0;
    for (const file of input.files ?? [])
      try {
        await savePack(await readPack(await file.arrayBuffer()));
        loaded++;
      } catch (error) {
        problems.push(
          `${file.name}: ${error instanceof Error ? error.message : error}`,
        );
      }
    input.value = "";
    setNotes([
      ...(loaded > 0
        ? [`Loaded ${loaded}. Now import your COMP/CON files again.`]
        : []),
      ...problems,
    ]);
  };
  return (
    <details className="rules">
      <summary>Content packs ({packs.length})</summary>
      <div className="stack tight">
        <small>
          Load the .lcp files your group uses in COMP/CON. They stay in this
          browser, and only what a pilot uses is shared.
        </small>
        <label className="file">
          Load content packs
          <input type="file" accept=".lcp,.zip" multiple onChange={load} />
        </label>
        {notes.map((n) => (
          <p key={n} className="muted">
            {n}
          </p>
        ))}
        {packs.map((p) => (
          <div key={p.id} className="unit">
            <div className="unit-name">
              <span>{p.name}</span>
              <small>{p.version}</small>
            </div>
            <button
              aria-label={`Remove ${p.name}`}
              onClick={() => removePack(p.id)}
            >
              ×
            </button>
          </div>
        ))}
      </div>
    </details>
  );
}
