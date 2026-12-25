/** Name and rules text. */
export interface Entry {
  name: string;
  text: string;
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
  mounts: { name: string; items: Item[] }[];
  systems: Item[];
  traits: Entry[];
  core?: {
    name: string;
    passive: string;
    activeName: string;
    activation: string;
    active: string;
  };
  bonuses: Entry[];
  /** NPCs have one list of features instead of all the above. */
  features: Item[];
}
