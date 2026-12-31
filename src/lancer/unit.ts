import { Effect, newId } from "./effects";
import type { Counter } from "./sheetTypes";

/** The combat state of one mech or NPC. This is stored on its token and is the only copy of these numbers. */
export type DamageType = "kinetic" | "energy" | "explosive" | "burn" | "heat";
export const DAMAGE_TYPES: DamageType[] = [
  "kinetic",
  "energy",
  "explosive",
  "burn",
  "heat",
];

export interface Check {
  id: string;
  type: "structure" | "overheat";
  /** Dice to roll: total structure or stress lost, including this one. */
  dice: number;
  /** Structure or stress left after this loss. */
  remaining: number;
}

/** Charges and damage of one weapon or system. Missing means untouched. */
export interface GearState {
  used?: number;
  /** Uses when full, if changed by hand. */
  max?: number;
  /** Unloaded, or waiting to recharge. */
  spent?: boolean;
  destroyed?: boolean;
}
export interface Reserve {
  id: string;
  name: string;
  note: string;
  used: boolean;
}

/** What was done on one turn. A new turn has a new number, so it starts empty. */
export interface Turn {
  /** Unit.started when this was written. */
  n: number;
  move?: boolean;
  /** Quick actions taken. */
  quick: number;
  full?: boolean;
  over?: boolean;
  /** IDs of the actions taken. */
  used: string[];
}

/** Everything that undo restores. */
export interface UnitState {
  hp: number;
  hpMax: number;
  heat: number;
  heatMax: number;
  structure: number;
  structureMax: number;
  stress: number;
  stressMax: number;
  armor: number;
  overshield: number;
  burn: number;
  repairs: number;
  repairsMax: number;
  pilotHp: number;
  pilotHpMax: number;
  gear: Record<string, GearState>;
  coreSpent: boolean;
  reserves: Reserve[];
  effects: Effect[];
  resist: DamageType[];
  checks: Check[];
  /** Destroyed by a check or by hand, even with structure left. */
  destroyed: boolean;
  /** "coming" at the end of its next turn, or "stopped" despite having no stress left. */
  meltdown: "" | "coming" | "stopped";
  /** Which weapon or mount a bonus was put on, by bonus ID. */
  picks: Record<string, string>;
  /** When a 1/round or 1/turn ability was last used. See marks.ts. */
  marks: Record<string, string>;
  /** Counters that are not at their starting value, by ID. */
  counters: Record<string, number>;
  /** Counters the player made. */
  custom: Counter[];
  /** Times overcharged since the last Full repair, up to 3. */
  overcharge: number;
  turn?: Turn;
}

/** What the GM has shown the players about an NPC. */
export interface Reveal {
  vitals?: true;
  stats?: true;
  features?: true;
}
export const REVEALS = ["vitals", "stats", "features"] as const;

export interface Unit extends UnitState {
  name: string;
  detail: string;
  kind: "pc" | "npc";
  /** Same pilot and mech in every scene, so damage can follow them. */
  link?: string;
  /** Which saved sheet has this unit's weapons, talents and rules text. */
  sheet?: string;
  activations: number;
  /** Turns finished this round. */
  acted: number;
  /** Turns ever started and ended. One more started than ended means it is going now. */
  started: number;
  ended: number;
  evasion: number;
  edef: number;
  speed: number;
  save: number;
  sensors: number;
  hull: number;
  agi: number;
  sys: number;
  eng: number;
  techAttack: number;
  /** Extra uses for Limited gear. */
  limited: number;
  size: number;
  /** Links to the mech's and pilot's pictures. */
  portrait?: string;
  pilotPortrait?: string;
  /** Maximums and stats as imported, for "Reset". */
  base?: Partial<Record<NumberKey, number>>;
  hidden: boolean;
  /** Only matters for NPCs. Players see everything about each other. */
  reveal: Reveal;
  /** Turn counts just before the last "Next round", for "Back". */
  lastRound?: { acted: number; started: number; ended: number };
  /** Most recent last. */
  history: { label: string; state: UnitState }[];
}

export const MAX_HISTORY = 5;

export const NUMBER_KEYS = [
  "hp",
  "hpMax",
  "heat",
  "heatMax",
  "structure",
  "structureMax",
  "stress",
  "stressMax",
  "armor",
  "overshield",
  "burn",
  "repairs",
  "repairsMax",
  "pilotHp",
  "pilotHpMax",
  "activations",
  "evasion",
  "edef",
  "speed",
  "save",
  "sensors",
] as const;
export type NumberKey = (typeof NUMBER_KEYS)[number];

export function blankUnit(): Unit {
  return {
    name: "New unit",
    detail: "",
    kind: "npc",
    hp: 10,
    hpMax: 10,
    heat: 0,
    heatMax: 0,
    structure: 1,
    structureMax: 1,
    stress: 1,
    stressMax: 1,
    armor: 0,
    overshield: 0,
    burn: 0,
    repairs: 0,
    repairsMax: 0,
    pilotHp: 0,
    pilotHpMax: 0,
    gear: {},
    coreSpent: false,
    reserves: [],
    effects: [],
    resist: [],
    checks: [],
    destroyed: false,
    meltdown: "",
    picks: {},
    marks: {},
    counters: {},
    custom: [],
    overcharge: 0,
    reveal: {},
    acted: 0,
    started: 0,
    ended: 0,
    activations: 1,
    evasion: 8,
    edef: 8,
    speed: 4,
    save: 10,
    sensors: 10,
    hull: 0,
    agi: 0,
    sys: 0,
    eng: 0,
    techAttack: 0,
    limited: 0,
    size: 1,
    hidden: false,
    history: [],
  };
}

export function snapshot(u: Unit): UnitState {
  return {
    hp: u.hp,
    hpMax: u.hpMax,
    heat: u.heat,
    heatMax: u.heatMax,
    structure: u.structure,
    structureMax: u.structureMax,
    stress: u.stress,
    stressMax: u.stressMax,
    armor: u.armor,
    overshield: u.overshield,
    burn: u.burn,
    repairs: u.repairs,
    repairsMax: u.repairsMax,
    pilotHp: u.pilotHp,
    pilotHpMax: u.pilotHpMax,
    gear: structuredClone(u.gear),
    coreSpent: u.coreSpent,
    reserves: u.reserves.map((r) => ({ ...r })),
    effects: u.effects.map((e) => ({ ...e })),
    resist: [...u.resist],
    checks: u.checks.map((c) => ({ ...c })),
    destroyed: u.destroyed,
    meltdown: u.meltdown,
    picks: { ...u.picks },
    marks: { ...u.marks },
    counters: { ...u.counters },
    custom: u.custom.map((c) => ({ ...c })),
    overcharge: u.overcharge,
    turn: u.turn && { ...u.turn, used: [...u.turn.used] },
  };
}

/** The numbers "Reset" goes back to. What is left (HP, heat...) is refilled instead. */
const BASE_KEYS = [
  "hpMax",
  "heatMax",
  "structureMax",
  "stressMax",
  "repairsMax",
  "pilotHpMax",
  "armor",
  "activations",
  "evasion",
  "edef",
  "speed",
  "save",
  "sensors",
] as const satisfies NumberKey[];
export const withBase = (u: Unit): Unit => ({
  ...u,
  base: Object.fromEntries(BASE_KEYS.map((k) => [k, u[k]])),
});

/** Apply a change and remember the previous state so it can be undone. */
export function change(u: Unit, label: string, patch: Partial<Unit>): Unit {
  return {
    ...u,
    ...patch,
    history: [...u.history, { label, state: snapshot(u) }].slice(-MAX_HISTORY),
  };
}

export function undo(u: Unit): Unit {
  const last = u.history.at(-1);
  if (!last) return u;
  return { ...u, ...last.state, history: u.history.slice(0, -1) };
}

/** Accept data written by an older version, or reject anything that is not a unit. */
export function readUnit(raw: unknown): Unit | undefined {
  if (!raw || typeof raw !== "object" || !("hpMax" in raw)) return undefined;
  const unit = { ...blankUnit(), ...(raw as Partial<Unit>) };
  const { ticked: _ticked, ...rest } = upgrade(unit) as Unit & {
    ticked?: unknown;
  };
  return {
    ...rest,
    lastRound:
      unit.lastRound?.started === undefined ? undefined : unit.lastRound,
    history: unit.history.map((h) => {
      // Version 0.1 kept turn markers in the undo history.
      const {
        acted: _acted,
        ticked: _old,
        ...state
      } = upgrade(h.state) as UnitState & { acted?: number; ticked?: unknown };
      return { ...h, state };
    }),
  };
}

/** The first version stored effects as a list of names called "statuses". */
function upgrade<T extends UnitState>(state: T & { statuses?: string[] }): T {
  const { statuses, ...rest } = state;
  if (!statuses) return state;
  return {
    ...rest,
    effects: statuses.map((name) => ({ id: newId(), name })),
  } as unknown as T;
}
