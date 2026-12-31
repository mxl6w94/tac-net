import type { Attack } from "./attacks";
import type { Once } from "./marks";

/** Name and rules text. */
export interface Entry {
  name: string;
  text: string;
}
/** Something to count, from COMP/CON or made by the player. */
export interface Counter {
  id: string;
  name: string;
  min: number;
  max: number;
  start: number;
  /** What it belongs to: an item's ID, or a talent's or trait's name. */
  of?: string;
  /** Goes back to the start when a scene ends, or after a rest. */
  scene?: true;
  rest?: true;
}
/** An action that something on the sheet gives. */
export interface SheetAction {
  name: string;
  /** Quick, Protocol, Reaction and so on. */
  type: string;
  /** The item's ID, or the talent's or trait's name. */
  of: string;
}
/** A core bonus, frame trait and so on. */
export interface Bonus extends Entry {
  /** Missing on sheets imported before 0.5. */
  id?: string;
  once?: Once;
  /** The player chooses what it goes on. */
  pick?: "weapon" | "mount";
  /** Where COMP/CON had it: an item's ID, or "m0" for the first mount. */
  at?: string;
}
export interface Item extends Entry {
  /** Key for its charges and damage in Unit.gear. */
  id: string;
  kind?: string;
  /** Range, damage and attack bonus in one line. */
  stats?: string;
  tags: string[];
  /** Limited uses, before the mech's own bonus. */
  uses?: number;
  /** Needs reloading or recharging after each use. */
  reload?: "loading" | "recharge";
  /** Lowest d6 roll that recharges it. */
  on?: number;
  /** Uses that nothing adds to. */
  fixed?: true;
  /** What kind of action it takes. */
  act?: string;
  once?: Once;
  /** What can be rolled with it. Missing on sheets imported before 0.6. */
  attacks?: Attack[];
  mods?: Bonus[];
  /** System damage can destroy it. Missing on sheets imported before 0.5. */
  target?: "weapon" | "system";
}
export interface PilotSheet {
  name: string;
  player: string;
  background: string;
  level: number;
  grit: number;
  hp: number;
  armor: number;
  evasion: number;
  edef: number;
  speed: number;
  skills: (Entry & { bonus: number })[];
  talents: { name: string; rank: number; ranks: Entry[] }[];
  gear: Item[];
}
/** The part of a sheet that comes from COMP/CON and does not change in play. */
export interface SheetData {
  pilot?: PilotSheet;
  mounts: { name: string; items: Item[]; bonuses?: Bonus[] }[];
  systems: Item[];
  traits: Bonus[];
  core?: {
    name: string;
    passive: string;
    activeName: string;
    activation: string;
    active: string;
  };
  bonuses: Bonus[];
  /** NPCs have one list of features instead of all the above. */
  features: Item[];
  /** Missing on sheets imported before 0.7. */
  counters?: Counter[];
  actions?: SheetAction[];
  /** Special effects its abilities can put on others. */
  effects?: Entry[];
}
