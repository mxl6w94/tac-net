import { change, Unit } from "./unit";

/** How often something can be used. */
export type Once = "round" | "turn" | "scene";

/** Reads "1/round" and the like out of rules text. */
export function readOnce(text: string): Once | undefined {
  const m = text.match(/\b1\s*\/\s*(round|turn|scene)\b/i);
  return m ? (m[1].toLowerCase() as Once) : undefined;
}

/**
 * A mark says when something was used instead of being cleared later, so taking
 * back a turn or a round also takes back the mark.
 */
const stamp = (u: Unit, once: Once, round: number) =>
  once === "round" ? `r${round}` : once === "turn" ? `t${u.started}` : "s";

export const isMarked = (u: Unit, key: string, once: Once, round: number) =>
  u.marks[key] === stamp(u, once, round);

export function toggleMark(
  u: Unit,
  key: string,
  name: string,
  once: Once,
  round: number,
): Unit {
  const marks = { ...u.marks };
  const used = isMarked(u, key, once, round);
  if (used) delete marks[key];
  else marks[key] = stamp(u, once, round);
  return change(u, `${name} ${used ? "not used" : "used"}`, { marks });
}
