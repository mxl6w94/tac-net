import bonusData from "@massif/lancer-data/lib/core_bonuses.json";
import frameData from "@massif/lancer-data/lib/frames.json";
import modData from "@massif/lancer-data/lib/mods.json";
import gearData from "@massif/lancer-data/lib/pilot_gear.json";
import skillData from "@massif/lancer-data/lib/skills.json";
import systemData from "@massif/lancer-data/lib/systems.json";
import tagData from "@massif/lancer-data/lib/tags.json";
import talentData from "@massif/lancer-data/lib/talents.json";
import weaponData from "@massif/lancer-data/lib/weapons.json";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Any = any;

export const KINDS = [
  "frames",
  "weapons",
  "systems",
  "mods",
  "talents",
  "core_bonuses",
  "pilot_gear",
  "skills",
  "tags",
  "npc_features",
] as const;
export type Kind = (typeof KINDS)[number];

const BUNDLED: Record<Kind, Any> = {
  frames: frameData,
  weapons: weaponData,
  systems: systemData,
  mods: modData,
  talents: talentData,
  core_bonuses: bonusData,
  pilot_gear: gearData,
  skills: skillData,
  tags: tagData,
  npc_features: [],
};

/** A COMP/CON content pack (.lcp) the user loaded. */
export interface Pack {
  id: string;
  name: string;
  version: string;
  data: Partial<Record<Kind, Any[]>>;
}

/** "ms_armament_redundancy" reads better as "Armament Redundancy". */
export const nameFromId = (id: string) =>
  String(id)
    .replace(/^[a-z]+_/, "")
    .split("_")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");

/** Looks things up in the file itself, then the bundled data, then loaded packs. */
export class Library {
  /** Names of things nothing describes. */
  readonly missing = new Set<string>();
  constructor(private packs: Pack[] = []) {}

  /** A reference is an ID, or an object that may carry the full data. */
  get(kind: Kind, ref: Any): Any {
    if (!ref) return undefined;
    const id = typeof ref === "object" ? ref.id : ref;
    if (typeof ref === "object") {
      if (ref.data && typeof ref.data === "object") return ref.data;
      // Some exports put the data itself where the reference would be.
      if (ref.name && (ref.effect || ref.stats || ref.ranks)) return ref;
    }
    const found = this.find(kind, id);
    if (!found && id && kind !== "tags" && kind !== "skills")
      this.missing.add(ref.flavorName || ref.name || nameFromId(id));
    return found;
  }

  find(kind: Kind, id: string): Any {
    const by = (x: Any) => x?.id === id;
    const own = (BUNDLED[kind] as Any[]).find(by);
    if (own) return own;
    for (const p of this.packs) {
      const found = p.data[kind]?.find(by);
      if (found) return found;
    }
    return undefined;
  }
}
