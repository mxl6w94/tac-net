import data from "@massif/lancer-data/lib/actions.json";
import { plain } from "./effects";
import { Once, readOnce } from "./marks";
import { Item, SheetData } from "./sheetTypes";
import { Unit } from "./unit";

export interface Action {
  id: string;
  name: string;
  /** Quick, Full, Reaction and so on. */
  type: string;
  terse?: string;
  text: string;
  once?: Once;
}
interface RawAction {
  id: string;
  name: string;
  activation: string;
  terse?: string;
  detail: string;
  trigger?: string;
  frequency?: string;
  pilot?: boolean;
}

export const ACTION_TYPES = [
  "Move",
  "Protocol",
  "Quick",
  "Quick Tech",
  "Invade",
  "Full",
  "Full Tech",
  "Reaction",
  "Free",
  "Jockey",
];
export const byType = (a: string, b: string) => {
  const at = (t: string) => {
    const i = ACTION_TYPES.indexOf(t);
    return i < 0 ? ACTION_TYPES.length : i;
  };
  return at(a) - at(b);
};

const ALL = (data as RawAction[]).map((a): Action & { onFoot: boolean } => ({
  id: a.id,
  name: a.name,
  type: a.activation,
  terse: plain(a.terse ?? ""),
  text: [a.trigger && `Trigger: ${plain(a.trigger)}`, plain(a.detail)]
    .filter(Boolean)
    .join("\n"),
  once: readOnce(a.frequency ?? "") ?? undefined,
  onFoot: !!a.pilot,
}));
const pick = (...ids: string[]) =>
  ids.flatMap((id) => ALL.find((a) => a.id === `act_${id}`) ?? []);

/** The data only says what a pilot can do, not that a mech cannot. */
const ON_FOOT_ONLY = /^act_(search_pilot|reload|mount|fight|jockey(_.*)?)$/;
const MECH = ALL.filter((a) => !/_npc$/.test(a.id) && !ON_FOOT_ONLY.test(a.id));
const PILOT = ALL.filter((a) => a.onFoot);

/** Core book p.280-281: NPCs have a shorter list, with simpler versions. */
const NPC: Action[] = [
  ...pick("move", "boost"),
  ...pick("grapple_npc", "hide", "prepare", "skirmish", "ram_npc"),
  ...pick("quick_tech"),
  {
    id: "act_invade_npc",
    name: "Invade",
    type: "Quick Tech",
    terse: "Systems against E-Defense: 2 heat and Impaired.",
    text: "Make a tech attack with Systems against the E-Defense of a character within Sensors. On a success, the target takes 2 heat and is Impaired until the end of its next turn.",
  },
  ...pick("lockon", "search"),
  ...pick("barrage", "disengage", "full_tech"),
  ...pick("improvised_attack_npc", "stabilize_npc", "overwatch_npc"),
];

export type Body = "mech" | "pilot";
export function commonActions(
  unit: Pick<Unit, "kind">,
  body: Body = "mech",
): Action[] {
  const list = unit.kind === "npc" ? NPC : body === "pilot" ? PILOT : MECH;
  return [...list].sort((a, b) => byType(a.type, b.type));
}

/** An action, with what it comes from if not everyone has it. */
export type FoundAction = Action & { from?: string; item?: Item };

/** The common ones and everything this unit's own gear, talents and frame give. */
export function allActions(
  unit: Unit,
  sheet: SheetData,
  body: Body = "mech",
): FoundAction[] {
  const items = [
    ...sheet.mounts.flatMap((m) => m.items),
    ...sheet.systems,
    ...sheet.features,
  ];
  const texts = [
    ...(sheet.pilot?.talents ?? []).map((t) => ({
      name: t.name,
      text: t.ranks.map((r) => `${r.name}: ${r.text}`).join("\n"),
    })),
    ...sheet.traits,
    ...sheet.bonuses,
    ...(sheet.core
      ? [{ name: sheet.core.name, text: sheet.core.passive }]
      : []),
  ];
  // Sheets from before 0.7 only know the first action of each item.
  const own =
    sheet.actions ??
    items.flatMap((i) =>
      i.act ? [{ name: i.name, type: i.act, of: i.id }] : [],
    );
  const special = own.map((a): FoundAction => {
    const item = items.find((i) => i.id === a.of);
    return {
      id: `${a.of}:${a.name}`,
      name: a.name,
      type: a.type,
      from: item?.name ?? a.of,
      text: item?.text ?? texts.find((t) => t.name === a.of)?.text ?? "",
      item,
    };
  });
  const { core } = sheet;
  if (core?.activeName)
    special.push({
      id: "core",
      name: core.activeName,
      type: core.activation || "Free",
      from: unit.coreSpent ? "Core power, already used" : "Core power",
      text: core.active,
    });
  // Several talents can repeat an action's name, but each needs its own key.
  const seen = new Set<string>();
  return [...commonActions(unit, body), ...(body === "mech" ? special : [])]
    .filter((a) => !seen.has(a.id) && seen.add(a.id))
    .sort((a, b) => byType(a.type, b.type));
}

export function searchActions<A extends Action>(all: A[], query: string): A[] {
  const q = query.trim().toLowerCase();
  if (!q) return all;
  const named = all.filter((a) => a.name.toLowerCase().includes(q));
  return named.length > 0
    ? named
    : all.filter((a) =>
        `${a.type} ${a.terse ?? ""} ${a.text}`.toLowerCase().includes(q),
      );
}
