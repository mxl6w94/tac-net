import { damageType, DamagePart, readFormula } from "./dice";
import { aboutItem, LogEntry } from "./log";
import { isMarked, Once } from "./marks";
import { hasEffect } from "./rules";
import { Bonus, Item, SheetData } from "./sheetTypes";
import { Unit } from "./unit";

/** One way to use a weapon or feature that needs dice. */
export interface Attack {
  /** The weapon's profile or the action's name, if there is more than one. */
  name?: string;
  type: "melee" | "ranged" | "tech" | "none";
  /** NPC features have their own bonus. Missing means Grit or Tech Attack. */
  bonus?: number;
  /** Accuracy it always has. Below 0 is difficulty. */
  acc?: number;
  damage?: DamagePart[];
  ap?: true;
  /** Tags to remember when rolling damage, such as "Reliable 2". */
  remind?: string[];
}

/** A switch in the roller. Nothing is applied without showing it here. */
export interface Modifier {
  label: string;
  acc: number;
  on: boolean;
  /** Why it is suggested, if it depends on the situation. */
  hint?: string;
}
export interface BonusDamage extends DamagePart {
  label: string;
  on: boolean;
  /** What to mark as used once it is rolled. */
  mark?: { key: string; once: Once };
}
export type RollKind = "attack" | "tech" | "check" | "damage" | "dice";
export interface RollRequest {
  title: string;
  kind: RollKind;
  unitId?: string;
  bonus: number;
  mods: Modifier[];
  damage?: DamagePart[];
  extra?: BonusDamage[];
  ap?: boolean;
  remind?: string[];
  /** Most NPCs cannot score critical hits. */
  noCrit?: boolean;
  /** Shown in the log with the first roll. */
  about?: Pick<LogEntry, "stats" | "text">;
  /** What the roll uses up. */
  item?: Item;
  hint?: string;
}

/** Sheets from before 0.6 only have the line of text, which holds the same facts. */
export function attacksOf(item: Item): Attack[] {
  if (item.attacks) return item.attacks;
  if (!item.stats) return [];
  const damage: DamagePart[] = [];
  let type: Attack["type"] = "none";
  let bonus: number | undefined;
  let acc = 0;
  for (const part of item.stats.split(/ · |, /)) {
    const dmg = part.match(
      /^([\dd+]+) (kinetic|energy|explosive|burn|heat|damage)$/i,
    );
    if (dmg) damage.push({ dice: dmg[1], type: damageType(dmg[2]) });
    else if (/^threat/i.test(part) && type === "none") type = "melee";
    else if (/^(range|line|cone|blast|burst)/i.test(part)) type = "ranged";
    const hit = part.match(/^Attack \+(-?\d+)/);
    if (hit) bonus = Number(hit[1]);
    const a = part.match(/^\+(\d+) accuracy/i);
    if (a) acc = Number(a[1]);
  }
  if (item.kind === "Tech" && bonus !== undefined) type = "tech";
  if (type === "none" && damage.length === 0) return [];
  return [
    {
      type,
      bonus,
      acc,
      damage: damage.length > 0 ? damage : undefined,
      ...(item.tags.some((t) => /Armor-Piercing/.test(t)) && {
        ap: true as const,
      }),
    },
  ];
}

const clip = (s: string) => (s.length > 160 ? `${s.slice(0, 157)}...` : s);

/** Talents and traits that may give accuracy. Off until the player says it applies. */
function situational(sheet: SheetData | undefined, words: RegExp): Modifier[] {
  if (!sheet) return [];
  const sources = [
    ...(sheet.pilot?.talents ?? []).flatMap((t) =>
      t.ranks.map((r) => ({ name: r.name || t.name, text: r.text })),
    ),
    ...sheet.traits,
    ...sheet.bonuses.filter((b) => !b.pick),
    ...sheet.features.filter((f) => f.kind === "Trait"),
  ];
  return sources.flatMap(({ name, text }) => {
    const line = text
      .split(/\n|(?<=\.)\s/)
      .find((l) => /[+−-]\d+ (accuracy|difficulty)/i.test(l) && words.test(l));
    // Difficulty in someone's own ability is nearly always for their enemies.
    const m = line?.match(/\+(\d+) accuracy/i);
    return m
      ? [{ label: name, acc: Number(m[1]), on: false, hint: clip(line!) }]
      : [];
  });
}

const impaired = (unit: Unit): Modifier[] =>
  hasEffect(unit, "Impaired") ? [{ label: "Impaired", acc: -1, on: true }] : [];

/** Bonuses put on this weapon: the player's choice first, then COMP/CON's. */
export const placeOf = (unit: Unit, b: Bonus) => unit.picks[b.id ?? ""] ?? b.at;
export function bonusesOn(unit: Unit, sheet: SheetData, item: Item): Bonus[] {
  const mount = sheet.mounts.findIndex((m) =>
    m.items.some((i) => i.id === item.id),
  );
  return [
    ...(item.mods ?? []),
    ...sheet.bonuses.filter((b) => {
      const at = placeOf(unit, b);
      // A weapon bonus still sitting on a mount is waiting for a choice.
      return (
        at === item.id ||
        (mount >= 0 && at === `m${mount}` && b.pick !== "weapon")
      );
    }),
  ];
}

function bonusDamage(
  name: string,
  key: string,
  text: string,
  once: Once | undefined,
  type: DamagePart["type"],
  unit: Unit,
  round: number,
  on: boolean,
): BonusDamage[] {
  const m = text.match(
    /\+(\d+d\d+(?:\+\d+)?|\d+) (?:(kinetic|energy|explosive|burn|heat) )?bonus damage/i,
  );
  if (!m) return [];
  const used = !!once && isMarked(unit, key, once, round);
  return [
    {
      label: used ? `${name} (used this ${once})` : name,
      dice: m[1],
      type: m[2] ? damageType(m[2]) : type,
      on: on && !used,
      ...(once && { mark: { key, once } }),
    },
  ];
}

export function attackRequest(
  unit: Unit,
  unitId: string,
  sheet: SheetData,
  item: Item,
  attack: Attack,
  round: number,
): RollRequest {
  const tech = attack.type === "tech";
  const pc = unit.kind === "pc";
  const placed = bonusesOn(unit, sheet, item);
  const acc = attack.acc ?? 0;
  const physical = attack.damage?.find(
    (d) => d.type !== "heat" && d.type !== "burn",
  )?.type;
  const mods: Modifier[] = [
    ...(acc !== 0
      ? [{ label: acc > 0 ? "Accurate" : "Inaccurate", acc, on: true }]
      : []),
    ...impaired(unit),
    ...placed.flatMap((b) => {
      const m = b.text.match(/gain \+(\d+) accuracy/i);
      return m ? [{ label: b.name, acc: Number(m[1]), on: true }] : [];
    }),
    ...(attack.type === "ranged" && hasEffect(unit, "Engaged")
      ? [{ label: "Engaged", acc: -1, on: true }]
      : []),
    { label: "Target has Lock On", acc: 1, on: false },
    { label: "Target is Prone", acc: 1, on: false },
    ...(attack.type !== "ranged"
      ? []
      : [
          { label: "Target is in soft cover", acc: -1, on: false },
          { label: "Target is in hard cover", acc: -2, on: false },
        ]),
    ...situational(sheet, tech ? /tech/i : /attack|weapon|melee|ranged/i),
  ];
  const talents = (sheet.pilot?.talents ?? []).flatMap((t) =>
    t.ranks.map((r) => ({ name: r.name || t.name, text: r.text })),
  );
  return {
    title: attack.name ? `${item.name}: ${attack.name}` : item.name,
    kind: tech ? "tech" : attack.type === "none" ? "damage" : "attack",
    unitId,
    bonus: attack.bonus ?? (tech ? unit.techAttack : (sheet.pilot?.grit ?? 0)),
    mods,
    damage: attack.damage,
    extra:
      tech || !physical
        ? []
        : [
            ...placed.flatMap((b) =>
              bonusDamage(
                b.name,
                b.id ?? b.name,
                b.text,
                b.once,
                physical,
                unit,
                round,
                false,
              ),
            ),
            ...talents.flatMap((t) =>
              bonusDamage(
                t.name,
                t.name,
                t.text,
                undefined,
                physical,
                unit,
                round,
                false,
              ),
            ),
          ],
    ap: attack.ap,
    remind: attack.remind,
    noCrit: tech || !pc,
    about: aboutItem(item),
    item,
    hint: [
      unit.gear[item.id]?.destroyed && "This is destroyed.",
      unit.gear[item.id]?.spent &&
        (item.reload === "loading"
          ? "This is not loaded."
          : "This has not recharged."),
    ]
      .filter(Boolean)
      .join(" "),
  };
}

export type Skill = "hull" | "agi" | "sys" | "eng";
export const SKILL_NAMES: Record<Skill, string> = {
  hull: "Hull",
  agi: "Agility",
  sys: "Systems",
  eng: "Engineering",
};
export function checkRequest(
  unit: Unit,
  unitId: string,
  sheet: SheetData | undefined,
  skill: Skill,
): RollRequest {
  const name = SKILL_NAMES[skill];
  return {
    title: `${name} check or save`,
    kind: "check",
    unitId,
    bonus: unit[skill],
    mods: [
      ...impaired(unit),
      ...situational(
        sheet,
        new RegExp(`(${name}|all|any)\\b.*\\b(check|save)`, "i"),
      ),
    ],
    hint: "10 or more succeeds, or beat the save target.",
  };
}

export const isRollable = (dice: string) => !!readFormula(dice);

/** Attacks anyone can make without a weapon. NPCs use their tier (core book p.280). */
export function commonAttack(id: string, unit: Unit): Attack | undefined {
  const tier = Math.min(3, Number(unit.detail.match(/\bT([1-3])\b/)?.[1] ?? 1));
  switch (id) {
    case "act_ram":
    case "act_grapple":
      return { type: "melee" };
    case "act_ram_npc":
    case "act_grapple_npc":
      return { type: "melee", bonus: tier };
    case "act_improvised_attack":
      return { type: "melee", damage: [{ dice: "1d6", type: "kinetic" }] };
    case "act_improvised_attack_npc":
      return {
        type: "melee",
        bonus: tier,
        damage: [{ dice: ["3", "4", "6"][tier - 1], type: "kinetic" }],
      };
    case "act_invade":
      return { type: "tech", damage: [{ dice: "2", type: "heat" }] };
    case "act_invade_npc":
      return {
        type: "tech",
        bonus: unit.sys,
        damage: [{ dice: "2", type: "heat" }],
      };
  }
}
export const isTechAction = (type: string) => /tech|invade/i.test(type);
