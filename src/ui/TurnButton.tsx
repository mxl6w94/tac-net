import {
  cancelTurn,
  endTurn,
  hasActed,
  isActive,
  isDestroyed,
  startTurn,
  takeBackTurn,
} from "../lancer/rules";
import { Unit } from "../lancer/unit";
import { activeToken, canSee, Token, useStore } from "../store";

/** Start turn, then End turn, then Acted. Locked while someone else is going. */
export function TurnButton({ token, wide }: { token: Token; wide?: boolean }) {
  const store = useStore();
  const unit = token.unit;
  if (!unit || isDestroyed(unit)) return null;
  const run = (fn: (u: Unit) => Unit) =>
    store.update([token.id], (u) => u && fn(u));
  const size = wide ? "wide" : "";
  const count =
    unit.activations > 1 ? ` ${unit.acted + 1}/${unit.activations}` : "";

  if (isActive(unit))
    return (
      <div className={`turn ${size}`}>
        <button className="going" onClick={() => run(endTurn)}>
          End turn{count}
        </button>
        <button
          aria-label={`Cancel ${unit.name}'s turn`}
          title="Started by mistake: cancel this turn"
          onClick={() => run(cancelTurn)}
        >
          ×
        </button>
      </div>
    );
  if (hasActed(unit))
    return (
      <button
        className={`on ${size}`}
        title="Click to take this turn back"
        onClick={() => run(takeBackTurn)}
      >
        Acted
      </button>
    );
  const other = activeToken(store);
  return (
    <button
      className={size}
      disabled={!!other}
      title={
        other
          ? `Wait: ${canSee(store, other) ? other.unit!.name : "someone"} is going`
          : undefined
      }
      onClick={() => run(startTurn)}
    >
      Start turn{count}
    </button>
  );
}
