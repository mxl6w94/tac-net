import { DamageType } from "./unit";

export type Random = () => number;
export const die = (sides: number, random: Random = Math.random) =>
  1 + Math.floor(random() * sides);

export interface Term {
  sides: number;
  /** How many dice count. More are rolled on a critical hit. */
  keep: number;
  rolls: number[];
}
export interface Formula {
  dice: { count: number; sides: number }[];
  plus: number;
}

/** Reads "2d6+3", "d20 + 1d6 - 1" or "4". Undefined if it is anything else. */
export function readFormula(text: string): Formula | undefined {
  const t = text.toLowerCase().replace(/\s+/g, "");
  if (!/^[+-]?(\d*d\d+|\d+)([+-](\d*d\d+|\d+))*$/.test(t)) return undefined;
  const out: Formula = { dice: [], plus: 0 };
  for (const part of t.match(/[+-]?[^+-]+/g)!) {
    const minus = part.startsWith("-");
    const body = part.replace(/^[+-]/, "");
    if (!body.includes("d")) {
      out.plus += minus ? -Number(body) : Number(body);
      continue;
    }
    const [count, sides] = body.split("d").map((n) => Number(n || 1));
    if (minus || count < 1 || count > 50 || sides < 2 || sides > 1000)
      return undefined;
    out.dice.push({ count, sides });
  }
  return out;
}

/** On a critical hit every die is rolled twice and the highest half counts (core book p.64). */
export const blankTerms = (f: Formula, crit = false): Term[] =>
  f.dice.map(({ count, sides }) => ({
    sides,
    keep: count,
    rolls: Array(crit ? count * 2 : count).fill(0),
  }));
export const rollTerms = (terms: Term[], random?: Random): Term[] =>
  terms.map((t) => ({ ...t, rolls: t.rolls.map(() => die(t.sides, random)) }));

export const kept = (t: Term) =>
  [...t.rolls].sort((a, b) => b - a).slice(0, t.keep);
const sum = (n: number[]) => n.reduce((a, b) => a + b, 0);
export const totalOf = (terms: Term[], plus: number) =>
  sum(terms.map((t) => sum(kept(t)))) + plus;
/** Every die has a possible result, rolled or typed in. */
export const isFilled = (terms: Term[]) =>
  terms.every((t) => t.rolls.every((r) => r >= 1 && r <= t.sides));

/** Accuracy is above 0 and difficulty below. They have already cancelled out. */
export const accuracyDice = (net: number): Term => ({
  sides: 6,
  keep: 1,
  rolls: Array(Math.abs(net)).fill(0),
});
/** Only the highest die counts. */
export const accuracyBonus = (net: number, rolls: number[]) =>
  net === 0 || rolls.length === 0 ? 0 : Math.sign(net) * Math.max(...rolls);

export const signed = (n: number) => (n < 0 ? `−${-n}` : `+${n}`);

/** "2d6: 3, 5 +2" with dice that do not count in brackets. */
export function describeTerms(terms: Term[], plus: number): string {
  const parts = terms.map((t) => {
    const left = kept(t);
    const shown = t.rolls.map((r) => {
      const i = left.indexOf(r);
      if (i < 0) return `(${r})`;
      left.splice(i, 1);
      return String(r);
    });
    return `${t.rolls.length}d${t.sides}: ${shown.join(", ")}`;
  });
  if (plus !== 0 || parts.length === 0) parts.push(signed(plus));
  return parts.join(" ");
}

export interface DamagePart {
  dice: string;
  type: DamageType;
}
/** COMP/CON writes "Kinetic", "Energy" and so on. "Variable" is the attacker's choice. */
export function damageType(raw: string): DamageType {
  const t = raw.toLowerCase();
  return ["energy", "explosive", "burn", "heat"].includes(t)
    ? (t as DamageType)
    : "kinetic";
}
