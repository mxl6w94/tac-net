import { useState } from "react";
import {
  accuracyBonus,
  accuracyDice,
  blankTerms,
  describeTerms,
  readFormula,
  rollTerms,
  signed,
  totalOf,
} from "../lancer/dice";
import { LogEntry } from "../lancer/log";
import { useStore } from "../store";

/** Any dice, for anything the sheet does not cover. */
export function FreeRoller() {
  const store = useStore();
  const [text, setText] = useState("");
  const [net, setNet] = useState(0);
  const [secret, setSecret] = useState(false);
  const formula = readFormula(text);
  const add = (sides: number) => {
    // Pressing d6 twice makes 2d6.
    const last = text.match(/(?:^|\+)(\d*)d(\d+)$/);
    if (last && Number(last[2]) === sides)
      setText(
        text.replace(/(\d*)d\d+$/, `${Number(last[1] || 1) + 1}d${sides}`),
      );
    else setText(text.trim() ? `${text}+1d${sides}` : `1d${sides}`);
  };
  const roll = () => {
    if (!formula) return;
    const terms = rollTerms(blankTerms(formula));
    const [acc] = rollTerms([accuracyDice(net)]);
    const bonus = accuracyBonus(net, acc.rolls);
    store.roll({
      title: text.replace(/\s+/g, ""),
      kind: "dice",
      total: totalOf(terms, formula.plus) + bonus,
      detail: [
        describeTerms(terms, formula.plus),
        net !== 0 &&
          `${net > 0 ? "accuracy" : "difficulty"} ${signed(bonus)} (${acc.rolls.join(", ")})`,
      ]
        .filter(Boolean)
        .join(" · "),
      ...(secret && { secret: true }),
    });
  };
  return (
    <div className="stack">
      <div className="buttons dice">
        {[3, 6, 8, 10, 12, 20].map((s) => (
          <button key={s} onClick={() => add(s)}>
            d{s}
          </button>
        ))}
      </div>
      <form
        className="roll-line"
        onSubmit={(e) => {
          e.preventDefault();
          roll();
        }}
      >
        <input
          aria-label="Dice to roll"
          placeholder="2d6+3"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <button type="button" disabled={!text} onClick={() => setText("")}>
          Clear
        </button>
        <button className="primary" disabled={!formula}>
          Roll
        </button>
      </form>
      {text && !formula && <small>Write dice like 1d20+4 or 2d6+1d3.</small>}
      <div className="buttons">
        <span className="stepper">
          <button aria-label="More difficulty" onClick={() => setNet(net - 1)}>
            −
          </button>
          <span>{net < 0 ? `Difficulty ${-net}` : `Accuracy ${net}`}</span>
          <button aria-label="More accuracy" onClick={() => setNet(net + 1)}>
            +
          </button>
        </span>
        {store.role === "GM" && (
          <label className="check">
            <input
              type="checkbox"
              checked={secret}
              onChange={() => setSecret(!secret)}
            />
            Secret
          </label>
        )}
      </div>
    </div>
  );
}

const time = (t: number) =>
  new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

/** Rules text, cut short until it is clicked. */
function Effect({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const long = text.length > 260;
  return (
    <p className="effect">
      {open || !long ? text : `${text.slice(0, 240).trimEnd()}... `}
      {long && (
        <button className="quiet" onClick={() => setOpen(!open)}>
          {open ? "Less" : "More"}
        </button>
      )}
    </p>
  );
}

export function LogRow({ entry: e }: { entry: LogEntry }) {
  return (
    <div className={`roll ${e.result?.startsWith("Critical") ? "crit" : ""}`}>
      <strong className="total">{e.kind === "use" ? "•" : e.total}</strong>
      <div>
        <span>
          {e.unit ?? e.who}: {e.title}
          {e.secret && <em> secret</em>}
        </span>
        {e.result && <b>{e.result}</b>}
        {e.stats && <small>{e.stats}</small>}
        {e.text && <Effect text={e.text} />}
        {e.detail && <small>{e.detail}</small>}
        <small>
          {e.unit && `${e.who}, `}
          {time(e.t)}
        </small>
      </div>
    </div>
  );
}

export function RollLog({ max = 60 }: { max?: number }) {
  const { log } = useStore();
  if (log.length === 0)
    return <p className="muted">Rolls from everyone show up here.</p>;
  return (
    <div className="log" role="log">
      {log
        .slice(-max)
        .reverse()
        .map((e) => (
          <LogRow key={e.id} entry={e} />
        ))}
    </div>
  );
}
