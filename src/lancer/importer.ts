// Stat formulas and file handling adapted from Witchdice (GPL-3.0),
// https://github.com/wickworks/witchdice, parsePilot.ts and mechStateUtils.ts.
import frames from "@massif/lancer-data/lib/frames.json";
import systems from "@massif/lancer-data/lib/systems.json";
import coreBonuses from "@massif/lancer-data/lib/core_bonuses.json";
import { nameFromId, npcSheet, pilotSheet, readReserves } from "./sheet";
import { SheetData } from "./sheetTypes";
import { blankUnit, Unit, withBase } from "./unit";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Any = any;

export interface ImportResult {
  units: Unit[];
  /** The sheet for each unit, in the same order. */
  sheets: SheetData[];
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

/** Short ID from the text, so identical NPCs share one saved sheet. */
function textId(text: string) {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}

type Imported = { unit: Unit; sheet: SheetData };

function mechToUnit(pilot: Any, mech: Any, warnings: string[]): Imported {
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
      warnings.push(
        `${label}: imported, but "${nameFromId(item.id)}" is from an expansion this file does not describe. Check HP and armor if it changes them.`,
      );
  }
  const coreBonusItems: Any[] = [];
  for (const ref of pilot.core_bonuses ?? []) {
    const data =
      ref && typeof ref === "object"
        ? (ref.data ?? ref)
        : find(coreBonuses, ref);
    if (data) {
      items.push(data);
      coreBonusItems.push(data);
    } else warnings.push(`${label}: unknown core bonus "${ref}".`);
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

  const sheet = pilotSheet({
    pilot,
    loadout,
    frame,
    systems,
    coreBonuses: coreBonusItems,
    grit,
  });
  const pilotHpMax = sheet.pilot!.hp;
  const unit = withBase({
    ...blankUnit(),
    link:
      pilot.id && mech.id
        ? `${String(pilot.id).slice(0, 8)}-${String(mech.id).slice(0, 8)}`
        : undefined,
    pilotHpMax,
    pilotHp: pilotHpMax,
    reserves: readReserves(pilot.reserves),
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
  return { unit, sheet };
}

function npcToUnit(npc: Any, warnings: string[]): Imported {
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
  const unit = withBase({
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
  const tier = Math.max(1, num(npc.tier, 1));
  return { unit, sheet: npcSheet(npc.features ?? npc.items ?? [], tier) };
}

/** Read a COMP/CON pilot (v2 or v3), NPC, or encounter export. */
export function importCompcon(raw: Any): ImportResult {
  const warnings: string[] = [];
  const data =
    raw?.data && typeof raw.data === "object" && !raw.class && !raw.mechs
      ? raw.data
      : raw;

  const found: Imported[] = [];
  const result = (): ImportResult => ({
    units: found.map(({ unit, sheet }) => ({
      ...unit,
      sheet: unit.link ?? textId(JSON.stringify(sheet)),
    })),
    sheets: found.map((f) => f.sheet),
    warnings,
  });

  if (Array.isArray(data?.mechs)) {
    if (data.mechs.length === 0) throw new Error("This pilot has no mechs.");
    for (const m of data.mechs) found.push(mechToUnit(data, m, warnings));
    return result();
  }
  if (Array.isArray(data?.combatants)) {
    for (const c of data.combatants) {
      const actor = c.actor ?? c.npc;
      if (Array.isArray(actor?.mechs)) {
        for (const m of actor.mechs) found.push(mechToUnit(actor, m, warnings));
        continue;
      }
      if (!actor?.class) {
        warnings.push(
          `Skipped "${actor?.name ?? c.type ?? "combatant"}": not an NPC or pilot.`,
        );
        continue;
      }
      const count = Math.max(1, Math.min(20, num(c.number, 1)));
      const { unit, sheet } = npcToUnit(actor, warnings);
      for (let i = 1; i <= count; i++)
        found.push({
          unit: count > 1 ? { ...unit, name: `${unit.name} ${i}` } : unit,
          sheet,
        });
    }
    return result();
  }
  if (data?.class) {
    found.push(npcToUnit(data, warnings));
    return result();
  }
  throw new Error("Not a COMP/CON pilot, NPC, or encounter file.");
}
