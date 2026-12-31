import { addEffect } from "./rules";
import { Unit } from "./unit";

/** What some common actions do to the one taking them. */
export function selfEffects(u: Unit, action: string): Partial<Unit> {
  const without = (...names: string[]) => ({
    ...u,
    effects: u.effects.filter((e) => !names.includes(e.name)),
  });
  switch (action) {
    case "act_hide":
      return { effects: addEffect(u, "Hidden").effects };
    case "act_brace":
      return {
        effects: addEffect(
          u,
          "Braced",
          { turns: 1 },
          "Attacks against it have +1 difficulty. No reactions. On its next turn: one quick action and nothing else.",
        ).effects,
      };
    case "act_shut_down":
      return {
        heat: 0,
        effects: addEffect(without("Exposed", "Lock On"), "Shut Down").effects,
      };
    case "act_boot_up":
      return { effects: without("Shut Down").effects };
    default:
      return {};
  }
}
