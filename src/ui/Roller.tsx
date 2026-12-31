import {
  createContext,
  ReactNode,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { BonusDamage, Modifier, RollRequest } from "../lancer/attacks";
import {
  accuracyBonus,
  accuracyDice,
  blankTerms,
  describeTerms,
  isFilled,
  readFormula,
  rollTerms,
  signed,
  Term,
  totalOf,
} from "../lancer/dice";
import { damageText, LogEntry, Rolled } from "../lancer/log";
import { isMarked, toggleMark } from "../lancer/marks";
import { spends, spendWeapon } from "../lancer/turn";
import { usesLeft } from "../lancer/trauma";
import { DamageType } from "../lancer/unit";
import { useStore } from "../store";

const RollerContext = createContext<(r: RollRequest) => void>(() => {});
/** Opens the roller. */
export const useRoller = () => useContext(RollerContext);

export function RollerProvider({ children }: { children: ReactNode }) {
  const [request, setRequest] = useState<{ r: RollRequest; n: number }>();
  return (
    <RollerContext.Provider
      value={(r) => setRequest((old) => ({ r, n: (old?.n ?? 0) + 1 }))}
    >
      {children}
      {request && (
        <div
          className="roller"
          role="dialog"
          aria-label="Roll"
          onKeyDown={(e) => e.key === "Escape" && setRequest(undefined)}
        >
          <Roller
            key={request.n}
            request={request.r}
            close={() => setRequest(undefined)}
          />
        </div>
      )}
    </RollerContext.Provider>
  );
}

/** Dice as boxes, so results from real dice can be typed in. */
export function DiceBoxes({
  label,
  term,
  onChange,
}: {
  label: string;
  term: Term;
  onChange: (t: Term) => void;
}) {
  return term.rolls.map((r, i) => (
    <input
      key={i}
      className="num"
      inputMode="numeric"
      aria-label={`${label} ${i + 1}`}
      placeholder={`d${term.sides}`}
      value={r || ""}
      onFocus={(e) => e.target.select()}
      onChange={(e) => {
        const n = Number(e.target.value.replace(/\D/g, ""));
        onChange({
          ...term,
          rolls: term.rolls.map((old, j) => (j === i ? n : old)),
        });
      }}
    />
  ));
}

/** Remembered while Tac-Net is open, so the GM does not have to set it each time. */
let lastSecret = false;

function Roller({
  request: r,
  close,
}: {
  request: RollRequest;
  close: () => void;
}) {
  const store = useStore();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => box.current?.focus(), []);
  const token = [...store.tokens, ...store.bench].find(
    (t) => t.id === r.unitId,
  );
  const unit = token?.unit;
  const [mods, setMods] = useState<Modifier[]>(r.mods);
  const [extraAcc, setExtraAcc] = useState(0);
  const [plus, setPlus] = useState(0);
  const [secret, setSecret] = useState(
    // Rolling for something players do not know about would give it away.
    lastSecret || (!!unit && (unit.hidden || !token!.visible)),
  );
  const net =
    extraAcc + mods.filter((m) => m.on).reduce((n, m) => n + m.acc, 0);
  const [d20, setD20] = useState<Term>({ sides: 20, keep: 1, rolls: [0] });
  const [acc, setAcc] = useState<Term>(accuracyDice(net));
  /** The dice for the accuracy chosen now, keeping what was already typed. */
  const accNow = acc.rolls.length === Math.abs(net) ? acc : accuracyDice(net);
  const item = r.item;
  const left =
    unit && item
      ? usesLeft(unit, item, unit.kind === "pc" ? unit.limited : 0)
      : undefined;
  const [spend, setSpend] = useState(true);
  /** The first roll says what was used, and uses it. */
  const begun = useRef(false);
  const [posted, setPosted] = useState(r.kind === "damage");
  const [step, setStep] = useState<"test" | "damage">(
    r.kind === "damage" ? "damage" : "test",
  );
  const bonus = r.bonus + plus;
  const total = d20.rolls[0] + bonus + accuracyBonus(net, accNow.rolls);
  const crit = r.kind === "attack" && total >= 20;
  const send = (e: Rolled) => {
    const first = !begun.current;
    begun.current = true;
    store.roll({
      ...(first && r.about),
      ...e,
      unitId: r.unitId,
      ...(secret && { secret: true }),
    });
    if (first && spend && r.unitId && spends(item))
      store.update([r.unitId], (u) => u && spendWeapon(u, item));
  };
  const spendSwitch = spends(item) && !begun.current && (
    <label className="check">
      <input
        type="checkbox"
        checked={spend}
        onChange={() => setSpend(!spend)}
      />
      {left === undefined
        ? "Mark as used when rolled"
        : `Spend 1 use when rolled (${left} left)`}
    </label>
  );

  const post = (die: Term, a: Term) => {
    const sum = die.rolls[0] + bonus + accuracyBonus(net, a.rolls);
    const hit = r.kind === "attack" && sum >= 20 && !r.noCrit;
    const on = mods.filter((m) => m.on).map((m) => m.label);
    send({
      title: r.title,
      kind: r.kind,
      total: sum,
      detail: [
        `d20: ${die.rolls[0]} ${signed(bonus)}`,
        net !== 0 &&
          `${net > 0 ? "accuracy" : "difficulty"} ${signed(accuracyBonus(net, a.rolls))} (${a.rolls.join(", ")})`,
        on.length > 0 && on.join(", "),
      ]
        .filter(Boolean)
        .join(" · "),
      ...(hit && { result: "Critical hit" }),
    });
    setPosted(true);
  };

  if (step === "damage")
    return (
      <div ref={box} tabIndex={-1} className="stack">
        <Head title={r.title} close={close} />
        {spendSwitch}
        <DamageStep
          request={r}
          crit={crit && !r.noCrit}
          send={send}
          onUsed={(extra) => {
            const marks = extra.flatMap((e) => (e.on && e.mark) || []);
            if (marks.length === 0 || !r.unitId) return;
            const { round } = store.combat;
            store.update([r.unitId], (u) =>
              marks.reduce(
                (x, m) =>
                  x && !isMarked(x, m.key, m.once, round)
                    ? toggleMark(x, m.key, "Bonus damage", m.once, round)
                    : x,
                u,
              ),
            );
          }}
        />
        {store.role === "GM" && (
          <Secret
            on={secret}
            set={(on) => {
              lastSecret = on;
              setSecret(on);
            }}
          />
        )}
      </div>
    );

  return (
    <div ref={box} tabIndex={-1} className="stack">
      <Head title={unit ? `${unit.name}: ${r.title}` : r.title} close={close} />
      {mods.length > 0 && (
        <div className="switches">
          {mods.map((m, i) => (
            <label key={`${m.label}${i}`}>
              <input
                type="checkbox"
                checked={m.on}
                disabled={posted}
                onChange={() =>
                  setMods(
                    mods.map((x, j) => (j === i ? { ...x, on: !x.on } : x)),
                  )
                }
              />
              <span>
                {m.label} ({signed(m.acc)}){m.hint && <small>{m.hint}</small>}
              </span>
            </label>
          ))}
        </div>
      )}
      <div className="buttons">
        <Stepper
          label={
            net === 0
              ? "Accuracy 0"
              : net > 0
                ? `Accuracy ${net}`
                : `Difficulty ${-net}`
          }
          less="More difficulty"
          more="More accuracy"
          disabled={posted}
          onStep={(n) => setExtraAcc(extraAcc + n)}
        />
        <Stepper
          label={`Bonus ${signed(bonus)}`}
          less="Lower bonus"
          more="Higher bonus"
          disabled={posted}
          onStep={(n) => setPlus(plus + n)}
        />
      </div>
      {spendSwitch}
      <div className="buttons">
        <button
          className="primary"
          disabled={posted}
          onClick={() => {
            const [d] = rollTerms([d20]);
            const [a] = rollTerms([accuracyDice(net)]);
            setD20(d);
            setAcc(a);
            post(d, a);
          }}
        >
          Roll d20
        </button>
        {!posted && <small className="or">or type:</small>}
        <fieldset disabled={posted}>
          <DiceBoxes label="d20" term={d20} onChange={setD20} />
          <DiceBoxes
            label={net >= 0 ? "Accuracy die" : "Difficulty die"}
            term={accNow}
            onChange={setAcc}
          />
        </fieldset>
        {!posted && isFilled([d20, accNow]) && (
          <button onClick={() => post(d20, accNow)}>Send {total}</button>
        )}
      </div>
      {r.hint && !posted && <small>{r.hint}</small>}
      {posted && (
        <p className="result" role="status">
          <strong>{total}</strong>{" "}
          {crit &&
            (r.noCrit
              ? "20 or more, but this NPC does not score critical hits unless its rules say so."
              : "Critical hit!")}
        </p>
      )}
      {posted && r.damage && (
        <button className="primary" onClick={() => setStep("damage")}>
          Roll damage
        </button>
      )}
      {store.role === "GM" && !posted && (
        <Secret
          on={secret}
          set={(on) => {
            lastSecret = on;
            setSecret(on);
          }}
        />
      )}
    </div>
  );
}

const Head = ({ title, close }: { title: string; close: () => void }) => (
  <header>
    <div className="title">
      <strong>{title}</strong>
    </div>
    <button aria-label="Close roller" onClick={close}>
      ×
    </button>
  </header>
);
const Secret = ({ on, set }: { on: boolean; set: (on: boolean) => void }) => (
  <label className="check">
    <input type="checkbox" checked={on} onChange={() => set(!on)} />
    Secret: only you see this roll
  </label>
);
function Stepper({
  label,
  less,
  more,
  disabled,
  onStep,
}: {
  label: string;
  less: string;
  more: string;
  disabled: boolean;
  onStep: (n: number) => void;
}) {
  return (
    <span className="stepper">
      <button aria-label={less} disabled={disabled} onClick={() => onStep(-1)}>
        −
      </button>
      <span>{label}</span>
      <button aria-label={more} disabled={disabled} onClick={() => onStep(1)}>
        +
      </button>
    </span>
  );
}

function DamageStep({
  request: r,
  crit: startCrit,
  send,
  onUsed,
}: {
  request: RollRequest;
  crit: boolean;
  send: (e: Rolled) => void;
  onUsed: (extra: BonusDamage[]) => void;
}) {
  const [crit, setCrit] = useState(startCrit);
  const [area, setArea] = useState(false);
  const [extra, setExtra] = useState(r.extra ?? []);
  const [typed, setTyped] = useState<Record<string, Term[]>>({});
  const [done, setDone] = useState<LogEntry["damage"]>();
  const parts = [
    ...(r.damage ?? []).map((d, i) => ({ ...d, key: `d${i}`, bonus: false })),
    ...extra
      .filter((e) => e.on)
      .map((e) => ({ ...e, key: `x${e.label}`, bonus: true })),
  ].flatMap((p) => {
    const f = readFormula(p.dice);
    return f ? [{ ...p, f, id: `${p.key}${crit}` }] : [];
  });
  const termsOf = (p: (typeof parts)[number]) =>
    typed[p.id] ?? blankTerms(p.f, crit);
  const amount = (p: (typeof parts)[number], terms: Term[]) => {
    const n = totalOf(terms, p.f.plus);
    // Bonus damage is halved when the attack has more than one target (p.67).
    return p.bonus && area ? Math.ceil(n / 2) : n;
  };
  const post = (rolled: Record<string, Term[]>) => {
    const sums = new Map<DamageType, number>();
    for (const p of parts)
      sums.set(p.type, (sums.get(p.type) ?? 0) + amount(p, rolled[p.id]));
    const damage = [...sums].map(([type, n]) => ({ type, n }));
    send({
      title: `${r.title} damage`,
      kind: "damage",
      total: damage.reduce((n, d) => n + d.n, 0),
      damage,
      detail: parts
        .map(
          (p) =>
            `${describeTerms(rolled[p.id], p.f.plus)} ${p.type}${p.bonus && area ? " (halved)" : ""}`,
        )
        .join(" · "),
      result: `${crit ? "Critical hit: " : ""}${damageText(damage)}${r.ap ? ", AP" : ""}`,
      ...(r.ap && { ap: true }),
    });
    onUsed(extra);
    setTyped(rolled);
    setDone(damage);
  };
  const all = Object.fromEntries(parts.map((p) => [p.id, termsOf(p)]));
  const hasDice = parts.some((p) => p.f.dice.length > 0);
  return (
    <>
      <fieldset disabled={!!done} className="stack">
        <div className="switches">
          <label>
            <input
              type="checkbox"
              checked={crit}
              onChange={() => setCrit(!crit)}
            />
            <span>
              Critical hit
              {r.noCrit && <small>Most NPCs do not get these.</small>}
            </span>
          </label>
          {extra.map((e, i) => (
            <label key={e.label}>
              <input
                type="checkbox"
                checked={e.on}
                onChange={() =>
                  setExtra(
                    extra.map((x, j) => (j === i ? { ...x, on: !x.on } : x)),
                  )
                }
              />
              <span>
                {e.label} (+{e.dice} {e.type})
              </span>
            </label>
          ))}
          {extra.some((e) => e.on) && (
            <label>
              <input
                type="checkbox"
                checked={area}
                onChange={() => setArea(!area)}
              />
              <span>More than one target: half bonus damage</span>
            </label>
          )}
        </div>
        {parts.map((p) => (
          <div key={p.id} className="buttons">
            <small className="or">
              {p.dice} {p.type}
            </small>
            {termsOf(p).map((t, i) => (
              <DiceBoxes
                key={i}
                label={`${p.dice} ${p.type} die`}
                term={t}
                onChange={(next) =>
                  setTyped({
                    ...typed,
                    [p.id]: termsOf(p).map((x, j) => (j === i ? next : x)),
                  })
                }
              />
            ))}
          </div>
        ))}
        {!done && (
          <div className="buttons">
            <button
              className="primary"
              disabled={parts.length === 0}
              onClick={() =>
                post(
                  Object.fromEntries(
                    parts.map((p) => [p.id, rollTerms(blankTerms(p.f, crit))]),
                  ),
                )
              }
            >
              {hasDice ? "Roll damage" : "Send damage"}
            </button>
            {hasDice && parts.every((p) => isFilled(termsOf(p))) && (
              <button onClick={() => post(all)}>Send typed dice</button>
            )}
          </div>
        )}
      </fieldset>
      {r.remind && r.remind.length > 0 && (
        <small>Remember: {r.remind.join(", ")}</small>
      )}
      {done && (
        <p className="result" role="status">
          <strong>
            {damageText(done)}
            {r.ap && ", AP"}
          </strong>
          <small>
            To apply it, open the target&rsquo;s Damage tab. The roll is listed
            there.
          </small>
        </p>
      )}
    </>
  );
}
