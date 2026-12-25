// Stat formulas and file handling adapted from Witchdice (GPL-3.0),
// https://github.com/wickworks/witchdice, parsePilot.ts and mechStateUtils.ts.
import frames from "@massif/lancer-data/lib/frames.json";
import systems from "@massif/lancer-data/lib/systems.json";
import coreBonuses from "@massif/lancer-data/lib/core_bonuses.json";
import { blankUnit, Unit, withBase } from "./unit";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Any = any;

export interface ImportResult {
  units: Unit[];
  /** Things the user should check by hand. */
  warnings: string[];
}

const find = (list: Any, id: string): Any =>
  (list as Any[]).find((x) => x.id === id);
const idOf = (ref: Any): string =>
  ref && typeof ref === "object" ? ref.id : ref;
const num = (...values: Any[]): number => {
  for (const v of values) {
    if (v === undefined || v === null || v === "") continue;
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return 0;
};

/** The first usable picture. Files without one hold a blank or a placeholder. */
const picture = (...links: Any[]): string | undefined =>
  links.find(
    (l) =>
      typeof l === "string" &&
      l.startsWith("https://") &&
      !l.endsWith("/nodata.png"),
  );
const uploaded = (o: Any) =>
  picture(
    o?.img?.cloud_portrait,
    o?.img?.portrait,
    o?.cloud_portrait,
    o?.portrait,
    o?.img?.avatar?.image?.src,
  );

function bonusTotal(sources: Any[], id: string): number {
  return sources
    .flatMap((s) => (Array.isArray(s?.bonuses) ? s.bonuses : [s?.bonuses]))
    .filter((b) => b?.id === id)
    .reduce((sum, b) => sum + num(b.val), 0);
}

function mechToUnit(pilot: Any, mech: Any, warnings: string[]): Unit {
  const frameId = idOf(mech.frame);
  const frame =
    mech.frameData ?? (mech.frame?.stats ? mech.frame : find(frames, frameId));
  const label = `${pilot.callsign || pilot.name}: ${mech.name}`;
  const s = frame?.stats ?? {};
  if (!frame)
    warnings.push(
      `${label}: unknown frame "${frameId}". Fill in its stats by hand.`,
    );

  const [hull = 0, agi = 0, sys = 0, eng = 0] = (pilot.mechSkills ?? []).map(
    (n: Any) => num(n),
  );
  const grit = Math.ceil(num(pilot.level) / 2);

  const loadout = mech.loadouts?.[mech.active_loadout_index ?? 0];
  const items: Any[] = [];
  for (const item of [
    ...(loadout?.systems ?? []),
    ...(loadout?.integratedSystems ?? []),
  ]) {
    if (item.destroyed) continue;
    const data = item.data ?? find(systems, item.id);
    if (data) items.push(data);
    else
      warnings.push(`${label}: unknown system "${item.id}". Check max stats.`);
  }
  for (const ref of pilot.core_bonuses ?? []) {
    const data =
      ref && typeof ref === "object"
        ? (ref.data ?? ref)
        : find(coreBonuses, ref);
    if (data) items.push(data);
    else warnings.push(`${label}: unknown core bonus "${ref}".`);
  }

  const hpMax =
    num(s.hp) +
    (frameId === "mf_emperor" ? 0 : grit) +
    hull * 2 +
    bonusTotal(items, "hp");
  const repairsMax =
    num(s.repcap) + Math.floor(hull / 2) + bonusTotal(items, "repcap");
  const structureMax = num(s.structure, 4);
  const stressMax = num(s.stress, 4);

  // v3 leaves mech.stats at zero until the mech is used in play.
  const live = num(mech.stats?.max?.hp) > 0 ? mech.stats.current : undefined;

  return withBase({
    ...blankUnit(),
    name: pilot.callsign || pilot.name || "Pilot",
    detail: [mech.name, frame?.name].filter(Boolean).join(" / "),
    kind: "pc",
    hpMax,
    hp: num(live?.hp, mech.current_hp, hpMax),
    heatMax: num(s.heatcap) + eng + bonusTotal(items, "heatcap"),
    heat: num(live?.heat, mech.current_heat),
    structureMax,
    structure: num(live?.structure, mech.current_structure, structureMax),
    stressMax,
    stress: num(live?.stress, mech.current_stress, stressMax),
    armor: num(s.armor) + bonusTotal(items, "armor"),
    overshield: num(live?.overshield, mech.overshield),
    burn: num(live?.burn, mech.burn),
    evasion: num(s.evasion) + agi + bonusTotal(items, "evasion"),
    edef: num(s.edef) + sys + bonusTotal(items, "edef"),
    speed: num(s.speed) + Math.floor(agi / 2) + bonusTotal(items, "speed"),
    save: num(s.save) + grit + bonusTotal(items, "save"),
    sensors: num(s.sensor_range) + bonusTotal(items, "sensor"),
    repairsMax,
    repairs: num(live?.repairCapacity, mech.current_repairs, repairsMax),
    hull,
    agi,
    sys,
    eng,
    techAttack: num(s.tech_attack) + sys + bonusTotal(items, "tech_attack"),
    limited: Math.floor(eng / 2) + bonusTotal(items, "limited_bonus"),
    size: num(s.size, 1),
    portrait: picture(uploaded(mech), frame?.image_url),
    pilotPortrait: uploaded(pilot),
  });
}

function npcToUnit(npc: Any, warnings: string[]): Unit {
  const className = npc.class?.data?.name ?? npc.class?.name;
  const templates = (npc.templates ?? [])
    .map((t: Any) => t?.data?.name ?? t?.name)
    .filter(Boolean);
  const detail = [npc.tier && `T${npc.tier}`, ...templates, className]
    .filter(Boolean)
    .join(" ");
  const name = npc.name || className || "NPC";

  const v3 = npc.combat_data?.stats?.max;
  const max = v3 ?? npc.stats ?? {};
  if (num(max.hp) <= 0)
    warnings.push(`${name}: no HP in this file. Fill in its stats by hand.`);

  // COMP/CON lists template bonuses (Veteran, Elite, Ultra...) but may leave them
  // out of the exported totals. NPCs start from 1, so take whichever is higher.
  const features = (npc.features ?? npc.items ?? []).map(
    (f: Any) => f?.data ?? f,
  );
  const withBonus = (id: string) =>
    Math.max(num(max[id], 1), 1 + bonusTotal(features, id));
  const structure = withBonus("structure");
  const stress = withBonus("stress");

  // NPC files are templates, so every token starts fresh.
  return withBase({
    ...blankUnit(),
    name,
    detail,
    kind: "npc",
    hpMax: num(max.hp),
    hp: num(max.hp),
    heatMax: num(max.heatcap),
    structureMax: structure,
    structure,
    stressMax: stress,
    stress,
    armor: num(max.armor),
    activations: withBonus("activations"),
    evasion: num(max.evasion, max.evade),
    edef: num(max.edef),
    speed: num(max.speed),
    save: num(max.saveTarget, max.save),
    sensors: num(max.sensorRange, max.sensor),
    hull: num(max.hull),
    agi: num(max.agi),
    sys: num(max.sys),
    eng: num(max.eng),
    techAttack: num(max.techAttack) || num(max.sys),
    limited: num(max.limitedBonus),
    size: num(max.size, 1),
    portrait: uploaded(npc),
  });
}

/** Read a COMP/CON pilot (v2 or v3), NPC, or encounter export. */
export function importCompcon(raw: Any): ImportResult {
  const warnings: string[] = [];
  const data =
    raw?.data && typeof raw.data === "object" && !raw.class && !raw.mechs
      ? raw.data
      : raw;

  if (Array.isArray(data?.mechs)) {
    if (data.mechs.length === 0) throw new Error("This pilot has no mechs.");
    return {
      units: data.mechs.map((m: Any) => mechToUnit(data, m, warnings)),
      warnings,
    };
  }
  if (Array.isArray(data?.combatants)) {
    const units: Unit[] = [];
    for (const c of data.combatants) {
      const actor = c.actor ?? c.npc;
      if (Array.isArray(actor?.mechs)) {
        units.push(
          ...actor.mechs.map((m: Any) => mechToUnit(actor, m, warnings)),
        );
        continue;
      }
      if (!actor?.class) {
        warnings.push(
          `Skipped "${actor?.name ?? c.type ?? "combatant"}": not an NPC or pilot.`,
        );
        continue;
      }
      const count = Math.max(1, Math.min(20, num(c.number, 1)));
      const unit = npcToUnit(actor, warnings);
      for (let i = 1; i <= count; i++)
        units.push(count > 1 ? { ...unit, name: `${unit.name} ${i}` } : unit);
    }
    return { units, warnings };
  }
  if (data?.class) return { units: [npcToUnit(data, warnings)], warnings };
  throw new Error("Not a COMP/CON pilot, NPC, or encounter file.");
}
