import type { Attack } from "./attacks";
import { readCounters } from "./counters";
import { damageType, DamagePart, readFormula } from "./dice";
import { plain } from "./effects";
import { Kind, Library, nameFromId } from "./library";
import { readOnce } from "./marks";
import { RESERVES, shorten } from "./reserves";
import {
  Bonus,
  Counter,
  Entry,
  Item,
  PilotSheet,
  SheetAction,
  SheetData,
} from "./sheetTypes";
import { Reserve } from "./unit";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Any = any;

/** Always a list, without the empty entries some files have. */
export const list = (x: Any): Any[] =>
  (Array.isArray(x) ? x : x ? [x] : []).filter(
    (v) => v !== null && v !== undefined,
  );
const find = (library: Any, id: string): Any =>
  (library as Any[]).find((x) => x.id === id);

const UNKNOWN =
  "The rules for this are missing. Load its content pack in the Tac-Net panel and import the file again, or use a COMP/CON v3 export (Export Pilot).";

/** Turns NPC values listed per tier, "{1/2/3}" or [1,2,3], into the right one. */
const atTier = (value: Any, tier: number): Any =>
  Array.isArray(value) ? (value[tier - 1] ?? value.at(-1)) : value;
const clean = (html: Any, tier: number) =>
  plain(String(html ?? "")).replace(/\{([^{}]*\/[^{}]*)\}/g, (_, options) => {
    const each = options.split("/");
    return each[tier - 1] ?? each.at(-1);
  });

const amounts = (values: Any, tier: number, order: "range" | "damage") =>
  list(values)
    .map((v) => {
      const n = atTier(v.val, tier);
      if (order === "range") return `${v.type} ${n}`;
      return /variable/i.test(v.type) ? `${n} damage` : `${n} ${v.type}`;
    })
    .join(", ");

function tagNames(tags: Any, tier: number, lib: Library): string[] {
  return list(tags).flatMap((t) => {
    const known = lib.get("tags", t);
    // Tags such as "NPC System" only help COMP/CON sort things.
    if (!t.id || /npc_|pilot_weapon|personal_armor/.test(t.id)) return [];
    const name = known?.name ?? nameFromId(t.id);
    return [plain(name.replace("{VAL}", String(atTier(t.val, tier) ?? "")))];
  });
}

function rulesText(data: Any, tier: number): string {
  const parts: string[] = [];
  const add = (label: string, html: Any) => {
    const text = clean(html, tier);
    if (text && !parts.some((p) => p.includes(text)))
      parts.push(label ? `${label}: ${text}` : text);
  };
  add("", data.effect);
  add("On attack", data.on_attack);
  add("On hit", data.on_hit);
  add("On crit", data.on_crit);
  add("Trigger", data.trigger);
  for (const a of list(data.actions))
    add(
      [a.name === data.name ? "" : a.name, a.activation && `(${a.activation})`]
        .filter(Boolean)
        .join(" "),
      [a.trigger && `Trigger: ${a.trigger}`, a.detail]
        .filter(Boolean)
        .join("\n"),
    );
  for (const d of list(data.deployables)) {
    const stats = [
      d.size && `Size ${d.size}`,
      d.hp && `HP ${atTier(d.hp, tier)}`,
      d.evasion && `Evasion ${d.evasion}`,
      d.armor && `Armor ${d.armor}`,
    ].filter(Boolean);
    add(d.name, [stats.join(", "), d.detail].filter(Boolean).join("\n"));
  }
  if (parts.length === 0) add("", data.description);
  return parts.join("\n");
}

/** The most a value can be: 3, or 8 for "1d6+2", which is rolled and typed in. */
const most = (value: Any): number => {
  const dice = String(value).match(/^(\d+)d(\d+)(?:\+(\d+))?$/);
  return dice
    ? Number(dice[1]) * Number(dice[2]) + Number(dice[3] ?? 0)
    : Number(value) || 1;
};

/** A weapon mod, core bonus or trait: something that changes how other things work. */
function toBonus(ref: Any, data: Any): Bonus {
  const id = String((typeof ref === "object" ? ref.id : ref) ?? data?.id ?? "");
  const text = data ? rulesText({ ...data, description: "" }, 1) : UNKNOWN;
  const pick = text.match(/^choose (?:one|a) (weapon|mount)\b/i);
  return {
    id,
    name: data?.name ?? nameFromId(id),
    text: text || plain(data?.description ?? ""),
    ...(readOnce(text) && { once: readOnce(text) }),
    ...(pick && { pick: pick[1].toLowerCase() as "weapon" | "mount" }),
  };
}

/** Damage that can be rolled. Skips amounts such as "N/A". */
const damageParts = (values: Any, tier: number): DamagePart[] =>
  list(values).flatMap((v) => {
    const dice = String(atTier(v.val, tier) ?? "").replace(/\s/g, "");
    return readFormula(dice) ? [{ dice, type: damageType(v.type ?? "") }] : [];
  });
const REMIND =
  /^(reliable|overkill|knockback|heat|smart|seeking|arcing|inaccurate)/i;

/** Every attack or damage roll that one item can make. */
function toAttacks(
  data: Any,
  kind: Kind,
  tier: number,
  lib: Library,
): Attack[] {
  const from = (p: Any, name: string | undefined, type: Attack["type"]) => {
    const tags = [...list(data.tags), ...(p === data ? [] : list(p.tags))];
    const has = (id: string) => tags.some((t) => t.id === id);
    const values = list(p.damage);
    const damage = damageParts(values, tier);
    const bonus = atTier(p.attack_bonus ?? data.attack_bonus, tier);
    const acc =
      (Number(atTier(p.accuracy ?? data.accuracy, tier)) || 0) +
      (has("tg_accurate") ? 1 : 0) -
      (has("tg_inaccurate") ? 1 : 0);
    const remind = [
      ...(values.some((v) => /variable/i.test(v.type ?? ""))
        ? ["choose the damage type"]
        : []),
      ...tagNames(tags, tier, lib).filter((t) => REMIND.test(t)),
    ];
    const attack: Attack = {
      type,
      ...(name && { name }),
      ...(bonus !== undefined && { bonus: Number(bonus) || 0 }),
      ...(acc !== 0 && { acc }),
      ...(damage.length > 0 && { damage }),
      ...((has("tg_ap") || values.some((v) => v.ap)) && { ap: true as const }),
      ...(remind.length > 0 && { remind }),
    };
    return type === "none" && damage.length === 0 ? [] : [attack];
  };
  const reach = (p: Any): Attack["type"] =>
    /melee/i.test(`${data.type} ${data.weapon_type}`) ||
    (list(p.range).length > 0 &&
      list(p.range).every((r) => /threat/i.test(r.type ?? "")))
      ? "melee"
      : "ranged";
  const profiles = list(data.profiles);
  if (kind === "weapons" || data.type === "Weapon")
    return profiles.length > 0
      ? profiles.flatMap((p) =>
          from(p, profiles.length > 1 ? p.name : undefined, reach(p)),
        )
      : from(data, undefined, reach(data));
  if (kind === "npc_features") {
    if (data.type === "Tech" && data.attack_bonus !== undefined)
      return from(data, undefined, "tech");
    if (data.attack_bonus !== undefined)
      return from(data, undefined, reach(data));
  }
  if (kind === "pilot_gear" && list(data.range).length > 0)
    return from(data, undefined, reach(data));
  const actions = [
    ...list(data.actions).map((a) => ({ ...a, name: a.name || data.name })),
    ...list(data.deployables).flatMap((d) => [
      { ...d, attack_bonus: undefined },
      ...list(d.actions),
    ]),
  ];
  const found = actions.flatMap((a) => {
    const text = `${a.detail ?? ""}`;
    const tech =
      /invade/i.test(a.activation ?? "") ||
      (/tech/i.test(a.activation ?? "") && /tech attack/i.test(text));
    // Where the data and the rules text disagree, the text is what was printed.
    const damage = list(a.damage).map((d) => {
      const said = plain(text).match(
        new RegExp(`(\\d+d\\d+(?:\\+\\d+)?) (?:AP )?${d.type}`, "i"),
      );
      return said ? { ...d, val: said[1] } : d;
    });
    return from(
      { ...a, damage },
      a.name === data.name ? undefined : a.name,
      tech ? "tech" : "none",
    );
  });
  return found.length > 0 ? found : from(data, undefined, "none");
}

/** One weapon, system, NPC feature or piece of pilot gear. */
function toItem(ref: Any, kind: Kind, lib: Library, tier = 1): Item {
  const data = lib.get(kind, ref);
  const id = ref.instanceId
    ? String(ref.instanceId).slice(0, 8)
    : String(ref.id);
  const base = { id, name: ref.flavorName || data?.name || nameFromId(ref.id) };
  const mod = ref.mod && toBonus(ref.mod, lib.get("mods", ref.mod));
  const mods = mod && mod.id ? { mods: [mod] } : {};
  if (!data)
    return {
      ...base,
      tags: [],
      text: UNKNOWN,
      ...mods,
      ...(kind === "weapons" && { target: "weapon" as const }),
      ...(kind === "systems" && { target: "system" as const }),
    };

  const profiles = list(data.profiles);
  const describe = (p: Any) =>
    [
      amounts(p.range, tier, "range"),
      amounts(p.damage, tier, "damage"),
      p.attack_bonus !== undefined && `Attack +${atTier(p.attack_bonus, tier)}`,
      p.accuracy !== undefined &&
        atTier(p.accuracy, tier) > 0 &&
        `+${atTier(p.accuracy, tier)} accuracy`,
    ]
      .filter(Boolean)
      .join(" · ");
  const tags = [data, ...profiles].flatMap((p) => list(p.tags));
  const limited = tags.find((t) => t.id === "tg_limited");
  const recharge = tags.find((t) => t.id === "tg_recharge");
  const text = [
    rulesText(data, tier),
    ...profiles.map(
      (p) =>
        `${p.name}: ${[describe(p), rulesText({ ...p, description: "" }, tier)].filter(Boolean).join("\n")}`,
    ),
  ]
    .filter(Boolean)
    .join("\n");
  const has = (tag: string) => tags.some((t) => t.id === tag);
  /** "Can only be used once before each Full Repair" works like one charge. */
  const single =
    !limited && /\bonce (?:before|per) (?:each |a )?full repair/i.test(text);
  const attacks = toAttacks(data, kind, tier, lib);
  const target = has("tg_indestructible")
    ? undefined
    : kind === "weapons" || data.type === "Weapon"
      ? "weapon"
      : kind === "systems" || has("tg_npc_system")
        ? "system"
        : undefined;

  return {
    ...base,
    kind: [data.mount, data.type].filter(Boolean).join(" ") || undefined,
    stats:
      describe(data) || (profiles[0] && describe(profiles[0])) || undefined,
    tags: [...new Set(tagNames(tags, tier, lib))],
    text,
    uses: limited ? most(atTier(limited.val, tier)) : single ? 1 : undefined,
    fixed: single || undefined,
    act:
      list(data.actions)[0]?.activation ??
      (data.type === "Reaction" ? "Reaction" : undefined),
    once: readOnce(text) ?? (has("tg_round") ? "round" : undefined),
    attacks,
    target,
    ...mods,
    on: recharge ? Number(atTier(recharge.val, tier)) || 6 : undefined,
    reload: recharge
      ? "recharge"
      : tags.some((t) => /^tg_loading/.test(t.id))
        ? "loading"
        : undefined,
  };
}

/** Mounts while they are being read, with the raw data of each weapon. */
type Mount = Omit<SheetData["mounts"][number], "items"> & {
  items: (Item & { source?: Any })[];
};
function toMounts(loadout: Any, lib: Library): Mount[] {
  const named: [string, Any][] = [
    ...list(loadout?.mounts).map((m): [string, Any] => [m.mount_type, m]),
    ["Improved armament", loadout?.improved_armament],
    ["Integrated weapon", loadout?.integratedWeapon],
    ["Superheavy mount", loadout?.superheavy_mounting],
    ...list(loadout?.integratedMounts).map((m): [string, Any] => [
      "Integrated",
      m,
    ]),
  ];
  return named.flatMap(([name, mount]) => {
    const weapons = [
      ...list(mount?.slots),
      ...list(mount?.extra),
      mount?.weapon ? mount : undefined,
    ]
      .map((slot) => slot?.weapon)
      .filter((w) => w?.id);
    if (weapons.length === 0) return [];
    const bonuses = list(mount.bonus_effects).map((b) =>
      toBonus(b, lib.get("core_bonuses", b)),
    );
    return [
      {
        name,
        items: weapons.map((w) => ({
          ...toItem(w, "weapons", lib),
          source: lib.get("weapons", w),
        })),
        ...(bonuses.length > 0 && { bonuses }),
      },
    ];
  });
}

/**
 * Core bonuses, with where each one was put. COMP/CON keeps them on the mount,
 * even the ones that belong to a single weapon.
 */
function placeBonuses(bonuses: Bonus[], mounts: Mount[]): Bonus[] {
  const all = [...bonuses];
  mounts.forEach((mount, i) => {
    for (const b of mount.bonuses ?? []) {
      const only = b.pick === "weapon" && mount.items.length === 1;
      const placed = { ...b, at: only ? mount.items[0].id : `m${i}` };
      const known = all.findIndex((x) => x.id === b.id && !x.at);
      if (known >= 0) all[known] = placed;
      else all.push(placed);
    }
  });
  return all;
}
/** Without what was only needed while reading. */
const bare = (mounts: Mount[]): SheetData["mounts"] =>
  mounts.map(({ name, items }) => ({
    name,
    items: items.map(({ source: _source, ...item }) => item),
  }));

/** Special effects named anywhere in the data, such as "Blinded". */
export function specialEffects(raw: Any): Entry[] {
  const found = new Map<string, Entry>();
  const walk = (x: Any) => {
    if (!x || typeof x !== "object") return;
    if (!Array.isArray(x))
      for (const s of list(x.add_special))
        if (s.attribute)
          found.set(s.attribute, {
            name: plain(String(s.attribute)),
            text: plain(String(s.detail ?? "")),
          });
    for (const v of Object.values(x)) walk(v);
  };
  walk(raw);
  return [...found.values()];
}

function toPilot(pilot: Any, grit: number, lib: Library): PilotSheet {
  const loadout = list(pilot.loadouts ?? pilot.loadout)[0];
  const refs = [
    ...list(loadout?.armor),
    ...list(loadout?.weapons),
    ...list(loadout?.gear),
  ].filter((g) => g?.id);
  const bonuses = refs.flatMap((g) => list(lib.get("pilot_gear", g)?.bonuses));
  // Armor replaces some base values and adds to others.
  const stat = (id: string, start: number) => {
    const mine = bonuses.filter((b) => b.id === id);
    const base = mine.find((b) => b.replace);
    return mine
      .filter((b) => !b.replace)
      .reduce((n, b) => n + Number(b.val), base ? Number(base.val) : start);
  };
  return {
    name: pilot.name || "",
    player: pilot.player_name || "",
    background: nameFromBackground(pilot.background),
    level: Number(pilot.level) || 0,
    grit,
    hp: stat("pilot_hp", 6 + grit),
    armor: stat("pilot_armor", 0),
    evasion: stat("pilot_evasion", 10),
    edef: stat("pilot_edef", 10),
    speed: stat("pilot_speed", 4),
    skills: list(pilot.skills).map((s) => {
      const data = lib.get("skills", s);
      return {
        name: data?.name ?? s.custom_name ?? nameFromId(s.id),
        bonus: (Number(s.rank) || 1) * 2,
        text: plain(data?.detail || data?.description || s.custom_detail || ""),
      };
    }),
    talents: list(pilot.talents).map((t) => {
      const data = lib.get("talents", t);
      const rank = Number(t.rank) || 1;
      return {
        name: data?.name ?? nameFromId(t.id),
        rank,
        ranks: data
          ? list(data.ranks)
              .slice(0, rank)
              .map((r) => ({ name: r.name, text: plain(r.description ?? "") }))
          : [{ name: "", text: UNKNOWN }],
      };
    }),
    gear: refs.map((g) => toItem(g, "pilot_gear", lib)),
  };
}

/** The actions something gives, with those of what it deploys. */
function actionsOf(data: Any, of: string, fallback = ""): SheetAction[] {
  if (!data) return [];
  const own = list(data.actions)
    .filter((a) => a.activation && a.activation !== "None")
    .map((a) => ({
      name: String(a.name || fallback),
      type: String(a.activation),
      of,
    }));
  const deploy = list(data.deployables).flatMap((d) => [
    ...(d.activation
      ? [
          {
            name: `Deploy ${d.name ?? fallback}`,
            type: String(d.activation),
            of,
          },
        ]
      : []),
    ...actionsOf({ actions: d.actions }, of, d.name ?? fallback),
  ]);
  return [...own, ...deploy];
}

const nameFromBackground = (b: Any): string => {
  const text = typeof b === "string" ? b : (b?.data?.name ?? b?.name ?? "");
  return /^pbg_/.test(text) ? nameFromId(text) : text;
};

const trait = (x: Any): Bonus => {
  const text = rulesText({ effect: x.description, actions: x.actions }, 1);
  const once = readOnce(text);
  return {
    id: `trait-${x.name}`,
    name: x.name ?? "",
    text,
    ...(once && { once }),
  };
};

/** Everything on the sheet that does not change during play. */
export function pilotSheet({
  pilot,
  loadout,
  frame,
  coreBonuses,
  grit,
  lib,
}: {
  pilot: Any;
  loadout: Any;
  frame: Any;
  /** Pairs of the reference in the file and its data, if known. */
  coreBonuses: [Any, Any][];
  grit: number;
  lib: Library;
}): SheetData {
  const core = frame?.core_system;
  const mounts = toMounts(loadout, lib);
  const systems = [
    ...list(loadout?.systems),
    ...list(loadout?.integratedSystems),
  ].filter((s) => s.id);
  const keyOf = (ref: Any) =>
    ref.instanceId ? String(ref.instanceId).slice(0, 8) : String(ref.id);
  /** Everything that can have actions or counters, and the name to file it under. */
  const sources: { data: Any; of: string; name: string; rank?: number }[] = [
    ...list(pilot.talents).flatMap((t) => {
      const data = lib.get("talents", t);
      const rank = Number(t.rank) || 1;
      return list(data?.ranks)
        .slice(0, rank)
        .map((r) => ({ data: r, of: data.name, name: r.name, rank }));
    }),
    ...list(frame?.traits).map((t) => ({ data: t, of: t.name, name: t.name })),
    ...(core
      ? [
          {
            data: { counters: frame.counters },
            of: core.name,
            name: core.name,
          },
          {
            data: { counters: core.counters, actions: core.passive_actions },
            of: core.name,
            name: core.passive_name ?? core.name,
          },
        ]
      : []),
    ...systems.map((s) => {
      const data = lib.get("systems", s);
      return { data, of: keyOf(s), name: data?.name ?? "" };
    }),
    ...mounts.flatMap((m) =>
      m.items.map((i) => ({ data: i.source, of: i.id, name: i.name })),
    ),
    ...coreBonuses.map(([, data]) => ({
      data,
      of: data?.name ?? "",
      name: data?.name ?? "",
    })),
  ];
  const counters = new Map<string, Counter>();
  for (const s of sources)
    for (const c of [
      ...list(s.data?.counters),
      ...list(s.data?.deployables).flatMap((d) => list(d.counters)),
    ])
      for (const read of readCounters(
        [c],
        s.of,
        plain(JSON.stringify(s.data)),
        s.rank,
      ))
        // A higher rank replaces the counter of the one before.
        counters.set(read.id, read);
  return {
    pilot: toPilot(pilot, grit, lib),
    mounts: bare(mounts),
    counters: [...counters.values()],
    actions: sources.flatMap((s) => actionsOf(s.data, s.of, s.name)),
    systems: systems.map((s) => toItem(s, "systems", lib)),
    traits: list(frame?.traits).map(trait),
    core: core && {
      name: core.name,
      passive: rulesText(
        {
          effect: [core.passive_name, core.passive_effect]
            .filter(Boolean)
            .join(": "),
          actions: core.passive_actions,
        },
        1,
      ),
      activeName: core.active_name ?? "",
      activation: core.activation ?? "",
      active: rulesText(
        { effect: core.active_effect, actions: core.active_actions },
        1,
      ),
    },
    bonuses: placeBonuses(
      coreBonuses.map(([ref, data]) => toBonus(ref, data)),
      mounts,
    ),
    features: [],
    effects: specialEffects([pilot.talents, loadout, frame]),
  };
}

export const npcSheet = (
  features: Any[],
  tier: number,
  lib: Library,
): SheetData => ({
  mounts: [],
  systems: [],
  traits: [],
  bonuses: [],
  actions: features.flatMap((f) => {
    const ref = { ...f, id: f.id ?? f.data?.id };
    const data = ref.id && lib.get("npc_features", ref);
    if (!data) return [];
    const of = String(ref.instanceId ?? "").slice(0, 8) || String(ref.id);
    const found = actionsOf(data, of, data.name);
    return found.length > 0 || data.type !== "Reaction"
      ? found
      : [{ name: String(data.name), type: "Reaction", of }];
  }),
  features: features
    .map((f) => ({ ...f, id: f.id ?? f.data?.id }))
    .filter((f) => f.id)
    .map((f) => toItem(f, "npc_features", lib, tier)),
  effects: specialEffects(features).map((e) => ({
    ...e,
    text: clean(e.text, tier),
  })),
});

export const readReserves = (raw: Any): Reserve[] =>
  list(raw).map((r, i) => {
    const data = r.data ?? find(RESERVES, r.id);
    return {
      id: `r${i}`,
      name: r.resource_name || r.name || data?.name || nameFromId(r.id ?? ""),
      note: shorten(
        plain(
          r.resource_note ||
            r.note ||
            data?.note ||
            data?.description ||
            r.description ||
            "",
        ),
      ),
      used: !!r.used,
    };
  });
