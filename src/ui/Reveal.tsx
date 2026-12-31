import { Reveal, REVEALS, Unit } from "../lancer/unit";

const NAMES: Record<(typeof REVEALS)[number], string> = {
  vitals: "HP, heat",
  stats: "Stats",
  features: "Weapons",
};
const ABOUT: Record<(typeof REVEALS)[number], string> = {
  vitals: "HP, heat, structure and stress",
  stats: "Evasion, armor and other stats",
  features: "Weapons and features",
};

/** One line for the GM's list, such as "Players see: HP and heat". */
export function revealed(unit: Unit): string {
  const shown = REVEALS.filter((r) => unit.reveal[r]);
  if (unit.hidden || shown.length === 0) return "Secret";
  if (shown.length === REVEALS.length) return "All shown";
  return `Shown: ${shown.map((r) => NAMES[r].toLowerCase()).join(", ")}`;
}

/** For the GM: what every player sees about this NPC. */
export function RevealControls({
  unit,
  edit,
}: {
  unit: Unit;
  edit: (fn: (u: Unit) => Unit) => void;
}) {
  const all = REVEALS.every((r) => unit.reveal[r]);
  const set = (fn: (r: Reveal) => Reveal) =>
    edit((u) => ({ ...u, reveal: fn(u.reveal) }));
  return (
    <div className="card" role="group" aria-label="What players see">
      <small>
        {unit.hidden
          ? "Hidden, so players see none of this yet:"
          : "Players see:"}
      </small>
      <div className="chips plain">
        {REVEALS.map((r) => (
          <button
            key={r}
            title={ABOUT[r]}
            aria-label={`Reveal ${ABOUT[r]}`}
            aria-pressed={!!unit.reveal[r]}
            onClick={() =>
              set(({ [r]: old, ...rest }) =>
                old ? rest : { ...rest, [r]: true },
              )
            }
          >
            {NAMES[r]}
          </button>
        ))}
        <button
          onClick={() =>
            set(() =>
              all ? {} : { vitals: true, stats: true, features: true },
            )
          }
        >
          {all ? "Reveal none" : "Reveal all"}
        </button>
      </div>
    </div>
  );
}
